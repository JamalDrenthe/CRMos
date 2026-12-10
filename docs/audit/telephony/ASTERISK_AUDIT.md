# Asterisk & PJSIP Audit

**Status: `IMPLEMENTED` / Live CLI `BLOCKED`**
- Alle 8 `.conf` templates aanwezig in `telephony/asterisk/config/`: `chan_sip` uitgeschakeld, `direct_media=no`, ARI op `127.0.0.1:8088`, `crmos-agent-restricted` blokkeert directe agent PSTN-dials.
- `asterisk -rx` controles nog uit te voeren na GCE deployment.
