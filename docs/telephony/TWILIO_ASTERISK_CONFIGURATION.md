# Asterisk PJSIP & ARI Configuratie voor Twilio Elastic SIP Trunking

Alle configuratietemplates staan in `telephony/asterisk/config/`:
- `pjsip.conf` — TLS transport (5061), WSS transport (8089), `twilio-elastic-trunk` (zonder `SIP REGISTER`), `webrtc-agent-template` (DTLS-SRTP, ICE, Opus/PCMA/PCMU, `direct_media=no`).
- `extensions.conf` — Gescheiden contexts: `crmos-agent-restricted` (blokkeert directe PSTN-dials door agents!), `from-twilio` (inbound Stasis), `crmos-record-sub` (MixMonitor).
- `ari.conf` — Interne ARI-gebruiker geladen vanuit Secret Manager.
- `http.conf` — ARI strikt gebonden op `127.0.0.1:8088` (nooit publiek), WSS TLS op `8089`.
- `rtp.conf` — UDP poorten `10000-20000`, `icesupport=yes`, `strict_rtp=yes`.
- `modules.conf` — Legacy `chan_sip.so` expliciet uitgeschakeld (`noload`); alleen noodzakelijke PJSIP/ARI/MixMonitor modules.
- `logger.conf` — Console + security-log voor Google Cloud Ops Agent.
- `manager.conf` — AMI uitgeschakeld (`enabled = no`, `bindaddr = 127.0.0.1`).

## Waarom `direct_media=no` verplicht is
Door media altijd via Asterisk te routeren blijven **server-side MixMonitor opnames**, **nummerafscherming**, **DTMF** en **Opus ↔ PCMA/PCMU transcoding** gegarandeerd werken.
