#!/usr/bin/env bash
# Real Docker process smoke. No credentials, ports, GCP or Twilio.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
bootcheck="$root/infrastructure/gcp/scripts/asterisk-vm-bootcheck.sh"
scratch="$(mktemp -d)"
asterisk="crmos-ci-asterisk-$$"
api="crmos-ci-api-$$"
image="crmos-telephony-api:startup-smoke-$$"
cleanup() {
  docker rm -f "$asterisk" "$api" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT
bash "$bootcheck" --render-bootcheck "$scratch"
api_health='fetch("http://127.0.0.1:8090/health", {signal: AbortSignal.timeout(2000)}).then(async r=>{const x=await r.json(); if(r.status!==200||x.telephonyEnabled!==false||x.livePstnEnabled!==false) process.exitCode=1;}).catch(()=>process.exitCode=1)'
poll() {
  local name="$1" i; shift
  for ((i=0;i<30;i++)); do
    if "$@"; then return 0; fi
    sleep 2
  done
  docker logs --tail 60 "$name" >&2 || true
  return 1
}
pbx_image="$(bash "$bootcheck" --print-image)"
docker pull "$pbx_image"
docker run -d --name "$asterisk" --network none \
  --user 1000:1000 --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=bind,src=$scratch/modules.conf,dst=/etc/asterisk/modules.conf,readonly" \
  --mount "type=bind,src=$scratch/extensions.conf,dst=/etc/asterisk/extensions.conf,readonly" \
  --mount "type=bind,src=$scratch/http.conf,dst=/etc/asterisk/http.conf,readonly" \
  --mount "type=bind,src=$scratch/manager.conf,dst=/etc/asterisk/manager.conf,readonly" \
  --entrypoint asterisk "$pbx_image" -f >/dev/null
check_asterisk() { docker exec "$asterisk" asterisk -rx 'core show uptime' 2>/dev/null | grep -F 'System uptime:'; }
poll "$asterisk" check_asterisk

docker build -t "$image" "$root/telephony/service"
docker run -d --name "$api" --network none \
  --user crmos --cap-drop ALL --security-opt no-new-privileges \
  --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m \
  --env NODE_ENV=production --env PORT=8090 --env FIREBASE_PROJECT_ID=crmosone-dev \
  --env TELEPHONY_ENABLED=false --env LIVE_PSTN_ENABLED=false \
  --env RECORDING_ENABLED=false --env AI_TRANSCRIPTION_ENABLED=false "$image" >/dev/null
poll "$api" docker exec "$api" node -e "$api_health"
echo "Isolated Docker process smoke passed: Asterisk CLI and safe API health answered."
