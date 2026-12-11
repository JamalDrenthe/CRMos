#!/bin/sh
# Renders /etc/asterisk/templates/*.conf into /etc/asterisk/*.conf at container start.
# Replaces ONLY explicit infrastructure variables so Asterisk dialplan expressions
# like ${EXTEN}, ${CALLERID(num)}, and ${ARG1} remain untouched.
set -eu
umask 027

TEMPLATE_DIR="${ASTERISK_TEMPLATE_DIR:-/etc/asterisk/templates}"
TARGET_DIR="${ASTERISK_CONF_DIR:-/etc/asterisk}"
CERT_FILE="${ASTERISK_TLS_CERT:-/etc/asterisk/certs/fullchain.pem}"
KEY_FILE="${ASTERISK_TLS_KEY:-/etc/asterisk/certs/privkey.pem}"

for required_var in TELEPHONY_PUBLIC_IP TWILIO_TERMINATION_URI ASTERISK_ARI_USERNAME ASTERISK_ARI_PASSWORD; do
  eval "val=\${$required_var:-}"
  if [ -z "$val" ]; then
    echo "FATAL: Required environment variable $required_var is empty or unset." >&2
    exit 1
  fi
done

if [ ! -s "$CERT_FILE" ] || [ ! -s "$KEY_FILE" ]; then
  echo "FATAL: TLS certificate ($CERT_FILE) or private key ($KEY_FILE) is missing." >&2
  exit 1
fi

mkdir -p "$TARGET_DIR"

escape_sed() {
  printf '%s' "$1" | sed -e 's/[\/&]/\\&/g'
}

PUB_IP_ESC="$(escape_sed "$TELEPHONY_PUBLIC_IP")"
TWILIO_URI_ESC="$(escape_sed "$TWILIO_TERMINATION_URI")"
ARI_USER_ESC="$(escape_sed "$ASTERISK_ARI_USERNAME")"
ARI_PASS_ESC="$(escape_sed "$ASTERISK_ARI_PASSWORD")"
TWILIO_USER_VAL="${TWILIO_SIP_USERNAME:-}"
TWILIO_PASS_VAL="${TWILIO_SIP_PASSWORD:-}"
TWILIO_USER_ESC="$(escape_sed "$TWILIO_USER_VAL")"
TWILIO_PASS_ESC="$(escape_sed "$TWILIO_PASS_VAL")"

for src in "$TEMPLATE_DIR"/*.conf; do
  [ -f "$src" ] || continue
  base="$(basename "$src")"
  dst="$TARGET_DIR/$base"

  sed \
    -e "s/\${TELEPHONY_PUBLIC_IP}/$PUB_IP_ESC/g" \
    -e "s/\${TWILIO_TERMINATION_URI}/$TWILIO_URI_ESC/g" \
    -e "s/\${ASTERISK_ARI_USERNAME}/$ARI_USER_ESC/g" \
    -e "s/\${ASTERISK_ARI_PASSWORD}/$ARI_PASS_ESC/g" \
    -e "s/\${TWILIO_SIP_USERNAME}/$TWILIO_USER_ESC/g" \
    -e "s/\${TWILIO_SIP_PASSWORD}/$TWILIO_PASS_ESC/g" \
    "$src" > "$dst"

  # When Twilio IP ACL authentication is used without SIP digest credentials,
  # remove outbound_auth and the [twilio-elastic-trunk-auth] block from pjsip.conf.
  if [ "$base" = "pjsip.conf" ] && [ -z "$TWILIO_USER_VAL" ]; then
    sed -i \
      -e '/^outbound_auth=twilio-elastic-trunk-auth$/d' \
      -e '/^\[twilio-elastic-trunk-auth\]$/,/^$/d' \
      "$dst"
  fi

  chmod 0640 "$dst"
done

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

exec asterisk -f
