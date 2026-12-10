#!/usr/bin/env bash
# Finite, no-PSTN acceptance probe on the authorized CRMos GCE VM.
set -euo pipefail
umask 077
set +x

readonly gcp_project=crmos-telephony-prod
readonly gcp_zone=europe-west4-a
readonly gcp_instance=crmos-telephony-prod-01
readonly gcp_runtime_sa="crmos-telephony-runtime@${gcp_project}.iam.gserviceaccount.com"
readonly gar_host=europe-west4-docker.pkg.dev
readonly api_repository="$gar_host/$gcp_project/crmos-telephony/telephony-api"
readonly pbx_image=docker.io/andrius/asterisk@sha256:f74d3a4672804485b4c8de19902a9266f3ecdd4f79f137936cf09e317c0b82a2
readonly pbx_name=crmos-asterisk-commission
readonly api_name=crmos-telephony-api-commission
readonly secret_id=crmos-asterisk-ari-password-production
readonly secret_version_name="projects/$gcp_project/secrets/$secret_id/versions"
readonly api_credential_path=/run/crmos-ari-commission/password

die() { printf '%s\n' "$*" >&2; exit 1; }

metadata() {
  curl --noproxy '*' -fsS --connect-timeout 2 --max-time 5 \
    -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/$1"
}

api_image_ref() {
  [[ "$1" =~ ^sha256:[a-f0-9]{64}$ ]] || die 'A reviewed CRMos API image digest is required (sha256, not a mutable tag).'
  printf '%s@%s\n' "$api_repository" "$1"
}

render_configs() {
  local required="$1" password
  [[ -d "$required" && ! -L "$required" ]] || die 'Expected an existing private scratch directory.'
  [[ -z $(find "$required" -mindepth 1 -maxdepth 1 -print -quit) ]] || die 'Refusing to overwrite an existing config directory.'
  # Validate raw bytes before interpolation. Allow one terminal LF when input is
  # written by a secret editor; reject internal whitespace and overlength values.
  password="$(python3 -c 'import re,sys; p=sys.stdin.buffer.read(130).removesuffix(b"\n"); sys.exit(1) if not re.fullmatch(rb"[A-Za-z0-9_-]{32,128}", p) else sys.stdout.buffer.write(p)')" ||
    die 'Invalid ARI secret format. Use a securely generated base64url value, 32-128 characters.'

  printf '%s' "$password" >"$required/password"
  {
    printf '%s\n' '[general]' 'enabled = yes' 'pretty = no' 'allowed_origins ='
    printf '%s\n' '[crmos_ari_commission]' 'type = user' 'read_only = yes' 'password_format = plain'
    printf 'password = %s\n' "$password"
  } >"$required/ari.conf"
  cat >"$required/http.conf" <<'CONF'
[general]
enabled=yes
bindaddr=127.0.0.1
bindport=8088
tlsenable=no
CONF
  cat >"$required/manager.conf" <<'CONF'
[general]
enabled=no
webenabled=no
CONF
  cat >"$required/extensions.conf" <<'CONF'
[general]
static=yes
writeprotect=yes
CONF
  cat >"$required/modules.conf" <<'CONF'
[modules]
autoload=no
require => res_http_websocket.so
require => res_websocket_client.so
require => res_stasis.so
require => res_ari.so
require => res_ari_model.so
require => res_ari_asterisk.so
CONF
  chmod 0600 "$required/"*
}

gcp_access_token() {
  metadata instance/service-accounts/default/token |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"])'
}

run_suite() (
  local ref="$1" secret_version="$2" zone tmp api_uid pbx_id i
  [[ $(id -u) == 0 ]] || die 'Run only as root on the authorized GCE host.'
  [[ $(metadata project/project-id) == "$gcp_project" && $(metadata instance/name) == "$gcp_instance" ]] || die 'Unexpected GCE project or VM.'
  zone="$(metadata instance/zone)"
  [[ ${zone##*/} == "$gcp_zone" ]] || die 'Unexpected GCE zone.'
  [[ $(metadata instance/service-accounts/default/email) == "$gcp_runtime_sa" ]] || die 'Unexpected GCE runtime identity.'
  [[ $(findmnt -rn -o FSTYPE --target /run) == tmpfs ]] || die 'Private secret staging requires RAM-backed /run.'
  command -v docker >/dev/null || die 'Run the authorized isolated bootcheck to install Docker first.'
  docker info >/dev/null 2>&1 || die 'Docker daemon is not ready.'
  exec 9>/run/crmos-ari-commission.lock
  flock -n 9 || die 'Commissioning already in progress.'
  ! docker container inspect "$pbx_name" >/dev/null 2>&1 || die 'An existing commissioning PBX must be reviewed manually.'
  ! docker container inspect "$api_name" >/dev/null 2>&1 || die 'An existing commissioning API must be reviewed manually.'

  tmp="$(mktemp -d /run/crmos-ari-commission.XXXXXXXX)"
  cleanup() {
    local rc=$? cleanup_error=0
    trap - EXIT
    local cid_file cid
    for cid_file in "$tmp/api.cid" "$tmp/pbx.cid"; do
      if [[ -s "$cid_file" ]]; then
        cid="$(<"$cid_file")"
        if [[ "$cid" =~ ^[a-f0-9]{64}$ ]]; then
          docker rm -f "$cid" >/dev/null 2>&1 || cleanup_error=1
        else
          cleanup_error=1
        fi
      fi
    done
    rm -rf -- "$tmp"
    if (( cleanup_error )); then echo 'Review temporary commissioning container cleanup.' >&2; exit 1; fi
    exit "$rc"
  }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  install -d -m 0700 "$tmp/config" "$tmp/docker"
  if ! gcp_access_token | docker --config "$tmp/docker" login --username oauth2accesstoken --password-stdin "https://$gar_host" >/dev/null 2>&1; then
    die 'Artifact Registry login failed for the attached VM identity.'
  fi
  docker --config "$tmp/docker" pull "$ref"
  rm -f -- "$tmp/docker/config.json"
  docker pull "$pbx_image"
  api_uid="$(docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges --entrypoint id "$ref" -u crmos)"
  [[ "$api_uid" =~ ^[1-9][0-9]{0,5}$ ]] || die 'The reviewed API image does not identify a non-root crmos user.'

  # Secrets move from Secret Manager to stdin and RAM only. Do not copy the GCP
  # token to a CLI argument or Docker environment. Use the numerically pinned version.
  if ! gcp_access_token |
    awk 'NR == 1 {print "Authorization: Bearer " $0}' |
    curl --noproxy '*' -fsS --proto '=https' --connect-timeout 4 --max-time 10 --header @- \
      "https://secretmanager.googleapis.com/v1/$secret_version_name/$secret_version:access" |
    python3 -c 'import base64,json,sys; p=json.load(sys.stdin)["payload"]["data"]; sys.stdout.buffer.write(base64.b64decode(p,validate=True))' |
    render_configs "$tmp/config"; then
    die 'Could not load and validate the approved Secret Manager version.'
  fi
  chown 1000 "$tmp/config/"*.conf
  chown "$api_uid" "$tmp/config/password"

  docker run --detach --cidfile "$tmp/pbx.cid" --name "$pbx_name" --network none --user 1000:1000 \
    --cap-drop ALL --security-opt no-new-privileges --log-driver local \
    --mount "type=bind,src=$tmp/config/modules.conf,dst=/etc/asterisk/modules.conf,readonly" \
    --mount "type=bind,src=$tmp/config/extensions.conf,dst=/etc/asterisk/extensions.conf,readonly" \
    --mount "type=bind,src=$tmp/config/http.conf,dst=/etc/asterisk/http.conf,readonly" \
    --mount "type=bind,src=$tmp/config/manager.conf,dst=/etc/asterisk/manager.conf,readonly" \
    --mount "type=bind,src=$tmp/config/ari.conf,dst=/etc/asterisk/ari.conf,readonly" \
    --entrypoint asterisk "$pbx_image" -f >/dev/null
  pbx_id="$(<"$tmp/pbx.cid")"
  [[ "$pbx_id" =~ ^[a-f0-9]{64}$ && $(docker inspect --format '{{.HostConfig.NetworkMode}}' "$pbx_id") == none ]] || die 'PBX isolation verification failed.'

  docker run --detach --cidfile "$tmp/api.cid" --name "$api_name" --network "container:$pbx_id" --user crmos \
    --cap-drop ALL --security-opt no-new-privileges --read-only \
    --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m --log-driver local \
    --env NODE_ENV=production --env PORT=8090 --env FIREBASE_PROJECT_ID=crmosone-dev \
    --env TELEPHONY_ENABLED=false --env LIVE_PSTN_ENABLED=false \
    --env RECORDING_ENABLED=false --env RECORDING_PLAYBACK_ENABLED=false --env AI_TRANSCRIPTION_ENABLED=false \
    --mount "type=bind,src=$tmp/config/password,dst=$api_credential_path,readonly" \
    "$ref" >/dev/null
  [[ $(docker inspect --format '{{.HostConfig.NetworkMode}}' "$api_name") == "container:$pbx_id" ]] || die 'API network namespace verification failed.'

  for ((i=0;i<30;i++)); do
    if docker exec "$api_name" node --input-type=module -e '
      try { const r=await fetch("http://127.0.0.1:8090/health",{redirect:"error",signal:AbortSignal.timeout(2000)});
        const s=await r.json(); if(r.status!==200||s.status!=="ok"||s.telephonyEnabled!==false||s.livePstnEnabled!==false) process.exit(1);
      } catch { process.exit(1); }' &&
      docker exec "$api_name" node /app/dist/ari/commissioningProbe.js; then
        echo 'Private ARI commissioning verified API liveness and authenticated read-only PBX access. No public traffic, calls, or recordings were enabled.'
        return 0
    fi
    sleep 2
  done
  die 'Private ARI commissioning failed; no telephony flags were enabled.'
)

case "${1:-}" in
  --render-offline)
    [[ $# == 2 ]] || die 'Usage: commission-private-ari.sh --render-offline DIRECTORY'
    render_configs "$2"
    ;;
  --check-image)
    [[ $# == 2 ]] || die 'Usage: commission-private-ari.sh --check-image DIGEST'
    api_image_ref "$2"
    ;;
  --run)
    [[ $# == 3 && "$3" =~ ^[1-9][0-9]{0,8}$ ]] || die 'Usage: commission-private-ari.sh --run REVIEWED_DIGEST NUMERIC_SECRET_VERSION'
    ref="$(api_image_ref "$2")"
    run_suite "$ref" "$3"
    ;;
  *) die 'Use --render-offline or --check-image locally. Only an authorized operator may use --run on the intended GCE VM.' ;;
esac
