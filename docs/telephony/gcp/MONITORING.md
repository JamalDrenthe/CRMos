# Cloud Monitoring & Alerting

Geconfigureerd in `infrastructure/gcp/terraform/modules/monitoring/main.tf`:
- **Google Cloud Ops Agent** op `crmos-telephony-prod-01` verzamelt CPU, RAM, Disk I/O, netwerk en Asterisk logs.
- **Initiële Alert Policies:**
  - CPU > 70% gedurende 5 minuten
  - RAM > 80% gedurende 5 minuten
  - Disk > 75% gedurende 5 minuten
- **Applicatie-health:** `/health` en `/ready` (ARI ping + SIP trunk status). Interne metrics worden nooit publiek blootgesteld.
- Optimaliseer drempelwaarden op basis van werkelijke belastingtests (`CAPACITY_TESTING.md`).
