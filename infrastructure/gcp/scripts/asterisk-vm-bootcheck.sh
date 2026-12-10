#!/usr/bin/env bash
# GCE startup path for an isolated Asterisk + runtime API bootcheck, not a production release.
# Installs signed Ubuntu packages only when the Terraform bootcheck is explicitly selected.
set -euo pipefail
umask 077

readonly image=docker.io/andrius/asterisk@sha256:f74d3a4672804485b4c8de19902a9266f3ecdd4f79f137936cf09e317c0b82a2
readonly instance=crmos-asterisk-bootcheck
readonly api_instance=crmos-telephony-api-bootcheck
readonly api_registry=europe-west4-docker.pkg.dev
readonly api_repository="$api_registry/crmos-telephony-prod/crmos-telephony/telephony-api"
readonly expected_project=crmos-telephony-prod
readonly expected_vm=crmos-telephony-prod-01
readonly expected_zone=europe-west4-a

metadata() {
  curl --noproxy '*' -fsS --connect-timeout 2 --max-time 5 \
    -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/$1"
}

check_target() {
  local zone
  [[ $(id -u) == 0 ]] || { echo 'Asterisk bootcheck must run as root on the intended GCE VM.' >&2; return 1; }
  [[ $(metadata project/project-id) == "$expected_project" ]] || { echo 'Refusing unexpected GCE project.' >&2; return 1; }
  [[ $(metadata instance/name) == "$expected_vm" ]] || { echo 'Refusing unexpected GCE instance.' >&2; return 1; }
  zone="$(metadata instance/zone)"
  [[ ${zone##*/} == "$expected_zone" ]] || { echo 'Refusing unexpected GCE zone.' >&2; return 1; }
  (
    # shellcheck source=/dev/null
    . /etc/os-release
    [[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 && $(uname -m) == x86_64 ]]
  ) || { echo 'Expected Ubuntu 24.04 x86_64.' >&2; return 1; }
}

write_bootcheck_config() {
  local dir="$1"
  cat >"$dir/modules.conf" <<'CONF'
[modules]
autoload=no
CONF
  cat >"$dir/extensions.conf" <<'CONF'
[general]
static=yes
writeprotect=yes
CONF
  cat >"$dir/http.conf" <<'CONF'
[general]
enabled=no
tlsenable=no
CONF
  cat >"$dir/manager.conf" <<'CONF'
[general]
enabled=no
webenabled=no
CONF
  # The files contain no credentials. Simple read-only binds work even if the image
  # switches unprivileged users after initialization.
  chmod 0755 "$dir"
  chmod 0444 "$dir/"*.conf
}

assert_isolated() {
  [[ $(docker inspect --format '{{.HostConfig.NetworkMode}}' "$instance") == none ]] &&
    [[ $(docker inspect --format '{{.Config.Image}}' "$instance") == "$image" ]] &&
    [[ $(docker inspect --format '{{.HostConfig.Privileged}}' "$instance") == false ]] &&
    [[ $(docker inspect --format '{{.Config.User}}' "$instance") == 1000:1000 ]] &&
    [[ $(docker inspect --format '{{index .Config.Labels "one.crmos.purpose"}}' "$instance") == asterisk-bootcheck ]]
}

wait_for_pbx() {
  local attempts=30 reply
  for ((i=0; i<attempts; i++)); do
    if reply="$(docker exec "$instance" asterisk -rx 'core show uptime' 2>/dev/null)" &&
      [[ "$reply" == *'System uptime:'* ]]; then
      echo 'CRMos Asterisk bootcheck passed: isolated PBX process responded; no SIP, ARI, media or calling readiness claimed.'
      return 0
    fi
    sleep 2
  done
  echo 'Asterisk bootcheck did not receive a CLI response.' >&2
  return 1
}

api_reference() {
  [[ "$1" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo 'A reviewed CRMos Artifact Registry image digest is required.' >&2; return 2; }
  printf '%s@%s\n' "$api_repository" "$1"
}

pull_private_api() (
  # Docker stores credentials in config.json, so use RAM only and remove it even
  # on ordinary failures. Never pass the Google token in an argv or environment value.
  local scratch
  [[ $(findmnt -n -o FSTYPE --target /run) == tmpfs ]] || { echo 'Docker credential staging requires tmpfs.' >&2; return 1; }
  scratch="$(mktemp -d /run/crmos-bootcheck-docker.XXXXXXXX)" || return 1
  trap 'rm -rf -- "$scratch"' EXIT
  if ! metadata instance/service-accounts/default/token |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])' |
    docker --config "$scratch" login --username oauth2accesstoken --password-stdin "https://$api_registry" >/dev/null 2>&1; then
    echo 'Artifact Registry login failed for the attached VM service account.' >&2
    return 1
  fi
  docker --config "$scratch" pull "$1"
)

assert_api_isolated() {
  local reference="$1" env
  [[ $(docker inspect --format '{{.HostConfig.NetworkMode}}' "$api_instance") == none ]] &&
    [[ $(docker inspect --format '{{.Config.Image}}' "$api_instance") == "$reference" ]] &&
    [[ $(docker inspect --format '{{.HostConfig.Privileged}}' "$api_instance") == false ]] &&
    [[ $(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$api_instance") == true ]] &&
    [[ $(docker inspect --format '{{.Config.User}}' "$api_instance") == crmos ]] &&
    [[ $(docker inspect --format '{{index .Config.Labels "one.crmos.purpose"}}' "$api_instance") == telephony-api-bootcheck ]] || return 1
  env="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$api_instance")" || return 1
  local setting
  for setting in NODE_ENV=production FIREBASE_PROJECT_ID=crmosone-dev TELEPHONY_ENABLED=false LIVE_PSTN_ENABLED=false RECORDING_ENABLED=false AI_TRANSCRIPTION_ENABLED=false; do
    grep -Fxq "$setting" <<< "$env" || return 1
  done
}

readonly api_probe='
  try {
    let code, health;
    if (process.argv[1] === "--fixture") {
      let input = "";
      for await (const chunk of process.stdin) input += chunk;
      ({ code, health } = JSON.parse(input));
    } else {
      const res = await fetch("http://127.0.0.1:8090/health", { redirect: "error", signal: AbortSignal.timeout(2000) });
      code = res.status;
      health = await res.json();
    }
    if (code !== 200 || health?.status !== "ok" || health.draining !== false ||
        health.telephonyEnabled !== false || health.livePstnEnabled !== false) process.exit(1);
  } catch { process.exit(1); }'

wait_for_api() {
  # Loopback from within the same networkless runtime container is the only route
  # used. /ready depends on deliberate missing integrations and must not be used here.
  local i
  for ((i=0; i<30; i++)); do
    if docker exec "$api_instance" node --input-type=module -e "$api_probe" >/dev/null 2>&1; then
      echo 'CRMos runtime API bootcheck passed: network-isolated /health returned HTTP 200 with telephony and live PSTN disabled.'
      return 0
    fi
    sleep 2
  done
  echo 'CRMos runtime API did not return the expected safe /health response.' >&2
  return 1
}

start_api_bootcheck() {
  local reference="$1"
  if docker container inspect "$api_instance" >/dev/null 2>&1; then
    assert_api_isolated "$reference" || { echo 'Existing API bootcheck container does not match expected safety settings or digest.' >&2; return 1; }
    docker start "$api_instance" >/dev/null || return 1
  else
    pull_private_api "$reference" || return 1
    docker run --detach --name "$api_instance" --network none \
      --label one.crmos.purpose=telephony-api-bootcheck \
      --user crmos --cap-drop ALL --restart no --security-opt no-new-privileges \
      --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m \
      --log-driver local --log-opt max-size=5m --log-opt max-file=2 \
      --env NODE_ENV=production --env PORT=8090 --env FIREBASE_PROJECT_ID=crmosone-dev \
      --env TELEPHONY_ENABLED=false --env LIVE_PSTN_ENABLED=false \
      --env RECORDING_ENABLED=false --env AI_TRANSCRIPTION_ENABLED=false "$reference" >/dev/null || return 1
  fi
  assert_api_isolated "$reference" || return 1
  if ! wait_for_api; then
    docker stop "$api_instance" >/dev/null || true
    return 1
  fi
}

main() {
  # The offline modes must never install software or invoke Docker.
  if [[ ${1:-} == --render-bootcheck ]]; then
    [[ $# == 2 && -d "$2" && ! -L "$2" ]] || return 2
    # Require an empty scratch directory so the test cannot overwrite existing files.
    [[ -z $(find "$2" -mindepth 1 -maxdepth 1 -print -quit) ]] || return 2
    write_bootcheck_config "$2"
    return
  fi
  if [[ ${1:-} == --print-image ]]; then
    [[ $# == 1 ]] || return 2
    printf '%s\n' "$image"
    return
  fi
  if [[ ${1:-} == --check-api-image ]]; then
    [[ $# == 2 ]] || return 2
    api_reference "$2"
    return
  fi
  if [[ ${1:-} == --check-api-health-fixture ]]; then
    [[ $# == 1 ]] || return 2
    node --input-type=module -e "$api_probe" -- --fixture
    return
  fi
  [[ $# == 0 ]] || return 2
  check_target
  local reference digest
  digest="$(metadata instance/attributes/crmos-telephony-bootcheck-api-digest)"
  reference="$(api_reference "$digest")"
  exec 9>/run/crmos-asterisk-bootcheck.lock
  flock -n 9 || { echo 'Asterisk bootcheck already running.' >&2; return 1; }

  if ! command -v docker >/dev/null; then
    DEBIAN_FRONTEND=noninteractive apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends docker.io
  fi
  systemctl start docker
  if docker container inspect "$instance" >/dev/null 2>&1; then
    assert_isolated || { echo 'Existing Asterisk bootcheck container does not match expected isolation or image.' >&2; return 1; }
    docker start "$instance" >/dev/null
  else
    # /var/lib is needed for bind mounts to survive a host reboot. No runtime secrets
    # or recordings are stored here. Use explicit files so image defaults are not
    # accidentally overwritten and mounting a missing path is an error.
    local dir=/var/lib/crmos-asterisk-bootcheck
    install -d -m 0755 "$dir"
    write_bootcheck_config "$dir"
    docker pull "$image"
    docker run --detach --name "$instance" --network none \
      --label one.crmos.purpose=asterisk-bootcheck \
      --user 1000:1000 --cap-drop ALL --restart no --security-opt no-new-privileges \
      --log-driver local --log-opt max-size=5m --log-opt max-file=2 \
      --mount "type=bind,src=$dir/modules.conf,dst=/etc/asterisk/modules.conf,readonly" \
      --mount "type=bind,src=$dir/extensions.conf,dst=/etc/asterisk/extensions.conf,readonly" \
      --mount "type=bind,src=$dir/http.conf,dst=/etc/asterisk/http.conf,readonly" \
      --mount "type=bind,src=$dir/manager.conf,dst=/etc/asterisk/manager.conf,readonly" \
      --entrypoint asterisk "$image" -f >/dev/null
  fi
  assert_isolated
  if ! wait_for_pbx || ! start_api_bootcheck "$reference"; then
    docker stop "$instance" >/dev/null || true
    return 1
  fi
}

main "$@"
