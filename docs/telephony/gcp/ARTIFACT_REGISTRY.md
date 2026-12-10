# Google Artifact Registry

Geconfigureerd in `infrastructure/gcp/terraform/modules/artifact-registry/main.tf`:
- **Regio:** `europe-west4`
- **Repository:** `crmos-telephony` (Docker, private)
- **URL:** `europe-west4-docker.pkg.dev/<project_id>/crmos-telephony`
- **Cleanup Policies:** Behoud de 10 meest recente getagde releases; verwijder ongetagde images ouder dan 7 dagen automatisch om onbeperkte opslagkosten te voorkomen.
- **Immutability:** Releases worden gepusht met 12-karakter Git SHA tags via GitHub Actions + Workload Identity Federation.
