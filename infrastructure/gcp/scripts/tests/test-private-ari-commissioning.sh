#!/usr/bin/env bash
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
script="$root/commission-private-ari.sh"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/ok" "$tmp/extra" "$tmp/bad" "$tmp/bin"
export COMMAND_LOG="$tmp/invoked"
for cmd in curl docker gcloud; do
  cat >"$tmp/bin/$cmd" <<'STUB'
#!/usr/bin/env bash
echo "$0" >>"$COMMAND_LOG"
exit 100
STUB
  chmod +x "$tmp/bin/$cmd"
done
export PATH="$tmp/bin:$PATH"

fixture='synthetic_private_ARI_commissioning_fixture'
printf '%s' "$fixture" | bash "$script" --render-offline "$tmp/ok"
grep -Fxq 'read_only = yes' "$tmp/ok/ari.conf"
grep -Fxq 'bindaddr=127.0.0.1' "$tmp/ok/http.conf"
grep -Fxq 'tlsenable=no' "$tmp/ok/http.conf"
grep -Fxq 'enabled=no' "$tmp/ok/manager.conf"
grep -Fxq 'autoload=no' "$tmp/ok/modules.conf"
! grep -Eq 'pjsip|chan_sip|mixmonitor' "$tmp/ok/modules.conf"
[[ $(<"$tmp/ok/password") == "$fixture" ]]
[[ $(stat -c '%a' "$tmp/ok/password") == 600 ]]
[[ $(stat -c '%a' "$tmp/ok/ari.conf") == 600 ]]

if printf '%s\nport = 5000\n' "$fixture" | bash "$script" --render-offline "$tmp/bad" >/dev/null 2>&1; then
  echo 'Unexpectedly accepted a malformed fixture.' >&2
  exit 1
fi
[[ -z $(find "$tmp/bad" -mindepth 1 -print -quit) ]]
if printf '%s' "$fixture" | bash "$script" --render-offline "$tmp/ok" >/dev/null 2>&1; then
  echo 'Overwrote an existing fixture.' >&2
  exit 1
fi
if printf '%0130d' 0 | bash "$script" --render-offline "$tmp/extra" >/dev/null 2>&1; then
  echo 'Unexpectedly accepted an oversized fixture.' >&2
  exit 1
fi
digest="sha256:$(printf '%064d' 0)"
[[ $(bash "$script" --check-image "$digest") == "europe-west4-docker.pkg.dev/crmos-telephony-prod/crmos-telephony/telephony-api@$digest" ]]
if bash "$script" --run "$digest" latest >/dev/null 2>&1; then
  echo 'Unexpectedly accepted an unpinned Secret Manager version.' >&2
  exit 1
fi
[[ ! -e "$COMMAND_LOG" ]]
echo 'PASS: offline private ARI renderer and pinned input validation; no Docker or Google Cloud calls.'
