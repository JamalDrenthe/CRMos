# IAM & Service Account Security

Geconfigureerd in `infrastructure/gcp/terraform/modules/iam/main.tf`:
- `crmos-telephony-runtime` — gekoppeld aan Compute Engine voor ADC (`logging.logWriter`, `monitoring.metricWriter`, `artifactregistry.reader`, per-secret `secretmanager.secretAccessor`). **Geen Owner/Editor**.
- `crmos-telephony-deployment` — CI/CD via Workload Identity Federation (`artifactregistry.writer`). Geen permanente JSON keys.
- `crmos-recording-worker` — uitsluitend private Firebase Storage upload & opname-metadata rechten.
- `crmos-monitoring` — `monitoring.viewer`.
- `crmos-backup` — snapshot & backup bucket rechten.

**Belangrijk:** De Firebase Admin SDK omzeilt Firestore Security Rules. Daarom dwingt de Node.js Telephony Service altijd expliciete server-side `organizationId`-autorisatie af bij elke API-aanroep.
