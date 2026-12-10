#!/usr/bin/env bash
set -euo pipefail

# Fetches runtime telephony secrets from Google Secret Manager into RAM-backed tmpfs (/run/crmos-secrets).
# Never writes secrets to persistent disk or logs.

ENVIRONMENT="${1:-production}"
SECRET_DIR="/run/crmos-secrets"
ENV_FILE="${SECRET_DIR}/telephony.env"

mkdir -p "${SECRET_DIR}"
chmod 700 "${SECRET_DIR}"
umask 077

fetch_secret() {
  local name="$1"
  gcloud secrets versions access latest --secret="${name}-${ENVIRONMENT}" 2>/dev/null || echo ""
}

cat > "${ENV_FILE}" <<EOF
NODE_ENV=${ENVIRONMENT}
TELEPHONY_ENABLED=false
LIVE_PSTN_ENABLED=false
RECORDING_ENABLED=false
ASTERISK_ARI_USERNAME=crmos_ari
ASTERISK_ARI_PASSWORD=$(fetch_secret crmos-asterisk-ari-password)
TWILIO_ACCOUNT_SID=$(fetch_secret crmos-twilio-account-sid)
TWILIO_API_KEY_SID=$(fetch_secret crmos-twilio-api-key)
TWILIO_API_KEY_SECRET=$(fetch_secret crmos-twilio-api-secret)
TWILIO_SIP_USERNAME=$(fetch_secret crmos-twilio-sip-username)
TWILIO_SIP_PASSWORD=$(fetch_secret crmos-twilio-sip-password)
TURN_SERVER_SECRET=$(fetch_secret crmos-turn-secret)
TELEPHONY_SIGNING_SECRET=$(fetch_secret crmos-telephony-signing-secret)
EOF

chmod 600 "${ENV_FILE}"
echo "Secrets loaded into ${ENV_FILE} (tmpfs)."
