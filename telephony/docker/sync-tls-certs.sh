#!/usr/bin/env bash
# Atomically exports Caddy's ACME TLS certificate for sip.crmos.one into the shared
# tls-certs volume (/etc/asterisk/certs) for Asterisk PJSIP/DTLS/WSS and Coturn.
# Reloads Asterisk TLS/PJSIP modules non-disruptively ONLY when the certificate changes
# (never drops active calls).
set -euo pipefail
umask 027

DOMAIN="${TELEPHONY_SIP_DOMAIN:-sip.crmos.one}"
CADDY_DATA_DIR="${CADDY_DATA_DIR:-/var/lib/docker/volumes/docker_caddy-data/_data}"
CERT_TARGET_DIR="${CERT_TARGET_DIR:-/var/lib/docker/volumes/docker_tls-certs/_data}"
ASTERISK_CONTAINER="${ASTERISK_CONTAINER:-crmos-asterisk}"

command -v openssl >/dev/null 2>&1 || { echo "openssl is required." >&2; exit 1; }

CRT_SRC="$(find "$CADDY_DATA_DIR/caddy/certificates" -type f -name "${DOMAIN}.crt" 2>/dev/null | head -n 1 || true)"
KEY_SRC="$(find "$CADDY_DATA_DIR/caddy/certificates" -type f -name "${DOMAIN}.key" 2>/dev/null | head -n 1 || true)"

if [[ -z "$CRT_SRC" || -z "$KEY_SRC" ]]; then
  echo "No ACME certificate found yet for ${DOMAIN} under ${CADDY_DATA_DIR}/caddy/certificates." >&2
  exit 1
fi

# Validate certificate is valid for at least 24 hours and matches expected subject/SAN
openssl x509 -in "$CRT_SRC" -noout -checkend 86400 >/dev/null
if ! openssl x509 -in "$CRT_SRC" -noout -ext subjectAltName | grep -Fq "DNS:${DOMAIN}"; then
  echo "Certificate SAN does not match ${DOMAIN}; refusing sync." >&2
  exit 1
fi

mkdir -p "$CERT_TARGET_DIR"
NEW_FP="$(openssl x509 -in "$CRT_SRC" -noout -fingerprint -sha256)"
OLD_FP=""
if [[ -f "$CERT_TARGET_DIR/fullchain.pem" ]]; then
  OLD_FP="$(openssl x509 -in "$CERT_TARGET_DIR/fullchain.pem" -noout -fingerprint -sha256 2>/dev/null || true)"
fi

if [[ "$NEW_FP" == "$OLD_FP" && -f "$CERT_TARGET_DIR/privkey.pem" ]]; then
  echo "TLS certificate for ${DOMAIN} is up to date (${NEW_FP})."
  exit 0
fi

TMP_CRT="$(mktemp "$CERT_TARGET_DIR/.fullchain.XXXXXX")"
TMP_KEY="$(mktemp "$CERT_TARGET_DIR/.privkey.XXXXXX")"
trap 'rm -f -- "$TMP_CRT" "$TMP_KEY"' EXIT

cp "$CRT_SRC" "$TMP_CRT"
cp "$KEY_SRC" "$TMP_KEY"
chmod 0644 "$TMP_CRT"
chmod 0640 "$TMP_KEY"
mv -f "$TMP_CRT" "$CERT_TARGET_DIR/fullchain.pem"
mv -f "$TMP_KEY" "$CERT_TARGET_DIR/privkey.pem"

echo "Synced updated ACME certificate for ${DOMAIN} (${NEW_FP})."

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -Fxq "$ASTERISK_CONTAINER"; then
  docker exec "$ASTERISK_CONTAINER" asterisk -rx "module reload res_pjsip.so" >/dev/null
  docker exec "$ASTERISK_CONTAINER" asterisk -rx "module reload http" >/dev/null
  echo "Reloaded Asterisk PJSIP and HTTP/WSS TLS configuration without interrupting active calls."
fi
