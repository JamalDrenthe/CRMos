# Google Compute Engine Setup (`crmos-telephony-prod-01`)

Geconfigureerd in `infrastructure/gcp/terraform/modules/compute/main.tf`:
- **Instance:** `crmos-telephony-prod-01`
- **Region / Zone:** `europe-west4` / `europe-west4-a`
- **Machine:** `e2-standard-2` (2 vCPU, 8 GB RAM, x86_64)
- **OS:** Ubuntu 24.04 LTS (`ubuntu-os-cloud/ubuntu-2404-lts-amd64`)
- **Boot disk:** 50 GB `pd-balanced` (`auto_delete = false`)
- **Netwerk:** Premium tier, statisch extern IPv4
- **Provisioning:** `STANDARD` (geen Spot VM), `automatic_restart = true`, `deletion_protection = true` (prod)
- **Hardening:** Shielded VM (Secure Boot + vTPM + Integrity Monitoring), OS Login actief, project SSH keys geblokkeerd.

**Capaciteitsopmerking:** `e2-standard-2` is de initiële productieconfiguratie en geen bewezen capaciteitsgarantie; definitieve concurrent-call limieten worden vastgesteld met SIPp + WebRTC belastingtests (`CAPACITY_TESTING.md`).
