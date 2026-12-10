# Docker Compose Deployment

Locatie: `telephony/docker/docker-compose.yml` + `telephony/docker/Caddyfile`.

> **Release geblokkeerd:** het Terraform [GCE-bootcheckpad](GCE_BOOTCHECK.md) start alleen afzonderlijk netwerkgeïsoleerde Asterisk- en API-processen. De actieve Compose-route hieronder is geen geverifieerde productieprocedure. De productiecheck moet slagen voordat een operator die route gebruikt.

## Containers (geen floating `:latest`)
- `asterisk` (`docker.io/andrius/asterisk@sha256:3fda8b60ee11ecf53d98c34bca80da54e3b854af46df0dcf8aeedb4c1db09c61`) — `network_mode: host` voor probleemloze WebRTC ICE & UDP 10000-20000 RTP.
- `telephony-api` (`europe-west4-docker.pkg.dev/.../telephony-api:<sha>`) — non-root (`crmos`), `read_only: true`, `cap_drop: [ALL]`, healthcheck op `/health`.
- `recording-worker` — eigen container met toegang tot `asterisk-recordings` volume; ruimt lokale WAV pas op ná bevestigde Firebase Storage upload + SHA-256 check.
- `reverse-proxy` (`caddy:2.9.1-alpine`) — automatische Let's Encrypt TLS voor `telephony.crmos.one` en `sip.crmos.one`.
- `coturn` (`coturn/coturn:4.6.3-alpine`, profile `coturn`) — optioneel, alleen activeren bij strenge bedrijfsfirewalls.

## Ontwerp voor later (niet uitvoeren zolang release geblokkeerd is)
```bash
sudo /opt/crmos/scripts/fetch-secrets-to-tmpfs.sh production
docker compose -f /opt/crmos/telephony/docker/docker-compose.yml up -d
```
