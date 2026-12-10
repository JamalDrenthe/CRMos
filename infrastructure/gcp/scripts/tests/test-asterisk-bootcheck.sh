#!/usr/bin/env bash
set -euo pipefail
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
boot="$script_dir/asterisk-vm-bootcheck.sh"
release="$script_dir/verify-gce-telephony-release.sh"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT

# Offline actions must never call privileged setup, Docker or GCE metadata.
mkdir -p "$scratch/bin" "$scratch/config"
for command in docker curl apt-get systemctl; do
  cat >"$scratch/bin/$command" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$0" >>"$STARTUP_UNEXPECTED_CALLS"
exit 99
STUB
  chmod +x "$scratch/bin/$command"
done
export PATH="$scratch/bin:$PATH"
export STARTUP_UNEXPECTED_CALLS="$scratch/unexpected"
bash "$boot" --render-bootcheck "$scratch/config"
grep -Fxq 'autoload=no' "$scratch/config/modules.conf"
grep -Fxq 'enabled=no' "$scratch/config/http.conf"
grep -Fxq 'enabled=no' "$scratch/config/manager.conf"
[[ $(stat -c '%a' "$scratch/config/http.conf") == 444 ]]
ln -s "$scratch/config" "$scratch/link"
for invalid in "$scratch/config" "$scratch/link" "$scratch/absent"; do
  if bash "$boot" --render-bootcheck "$invalid"; then
    echo 'Config render unexpectedly accepted unsuitable output directory.' >&2
    exit 1
  fi
done
bash "$boot" --print-image | grep -Eq '^docker\.io/andrius/asterisk@sha256:[a-f0-9]{64}$'
digest="sha256:$(printf '%064d' 0)"
[[ $(bash "$boot" --check-api-image "$digest") == "europe-west4-docker.pkg.dev/crmos-telephony-prod/crmos-telephony/telephony-api@$digest" ]]
for invalid in "" latest "sha256:123" "somewhere.invalid/img@$digest"; do
  if bash "$boot" --check-api-image "$invalid" >/dev/null 2>&1; then
    echo 'Artifact pin allowed an unsupported reference.' >&2
    exit 1
  fi
done
printf '%s' '{"code":200,"health":{"status":"ok","draining":false,"telephonyEnabled":false,"livePstnEnabled":false}}' |
  bash "$boot" --check-api-health-fixture
for invalid in \
  '{"code":503,"health":{"status":"ok","draining":false,"telephonyEnabled":false,"livePstnEnabled":false}}' \
  '{"code":200,"health":{"status":"ok","draining":false,"telephonyEnabled":true,"livePstnEnabled":false}}' \
  '{"code":200,"health":{"status":"ok","draining":false,"telephonyEnabled":false,"livePstnEnabled":true}}' \
  '{"code":200,"health":{"status":"ok"}}' 'not json'; do
  if printf '%s' "$invalid" | bash "$boot" --check-api-health-fixture; then
    echo 'Unsafe, missing or malformed health values passed the API probe.' >&2
    exit 1
  fi
done
if bash "$release" >"$scratch/release" 2>&1; then
  echo 'Production release was not stopped even though this is an isolated bootcheck.' >&2
  exit 1
fi
grep -Fq 'release: BLOCKED' "$scratch/release"
[[ ! -e "$STARTUP_UNEXPECTED_CALLS" ]]
echo 'PASS: offline render, isolation config, artifact digest, safe API liveness predicate, release block and no privileged/cloud invocations.'
