# GCP Infrastructure Production Acceptance Criteria

| Criterium | Status |
|---|---|
| Terraform IaC reproduceerbaar (10 modules, dev/prod state) | IMPLEMENTED (`terraform validate` wacht op `terraform` CLI in CI/lokaal) |
| Compute Engine `crmos-telephony-prod-01` operationeel | BLOCKED (geen GCP credentials in sandbox) |
| Statisch IPv4 gereserveerd & beschermd | IMPLEMENTED in Terraform; `BLOCKED` voor live apply |
| Default-deny firewall + IAP-only SSH + Twilio SIP TLS | IMPLEMENTED in Terraform; `BLOCKED` voor live apply |
| Secret Manager resources zonder waarden in state | IMPLEMENTED in Terraform; `BLOCKED` voor live apply |
| Asterisk + Telephony API + Recording Worker containers | IMPLEMENTED; unit tests `VERIFIED` (6/6) |
| Live SIP.js / WebRTC / Twilio PSTN / Opname playback | NOT VERIFIED (wacht op GCE + Twilio live setup) |
| Cloud Monitoring, Logging, Backup schedule & Restoretest | IMPLEMENTED in Terraform; `NOT VERIFIED` live |
| Bewezen capaciteitslimiet (SIPp) | NOT VERIFIED |
