# Google Cloud Compute Engine Telephony Architecture

```text
Cloudflare Pages (crmos.one) + Firebase Auth
        | HTTPS / WSS
Google Compute Engine (crmos-telephony-prod-01, europe-west4-a, e2-standard-2)
  |-- Caddy Reverse Proxy (443 -> 8090 API / 8089 WSS)
  |-- Node.js Telephony Service (127.0.0.1:8090)
  |-- Asterisk 20 LTS (PJSIP + ARI 127.0.0.1:8088 + MixMonitor)
  |-- Recording Worker (FFmpeg -> Private Firebase Storage)
  |-- Optional Coturn (3478/5349, profile: coturn)
  |-- Google Cloud Ops Agent (Logging + Monitoring)
        | SIP TLS (5061) + SRTP (10000-20000/udp)
Twilio Elastic SIP Trunk -> PSTN
```

## Architectuurbeslissing: Afzonderlijk GCP Telefonieproject
Aanbevolen wordt een afzonderlijk GCP-project (`crmos-telephony-prod`) voor Compute Engine, VPC, Secret Manager en Artifact Registry, zodat telefoniekosten, firewallrechten en operationele risico's strikt gescheiden blijven van het bestaande Firebase-project (`crmosone-dev` / `crmosone-prod`). De bestaande Firestore-database en Firebase Auth worden hergebruikt zonder datamigratie.
Geen Kubernetes/GKE in fase 1.
