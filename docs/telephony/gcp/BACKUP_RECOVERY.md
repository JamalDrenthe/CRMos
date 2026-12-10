# Backup & Disaster Recovery

Geconfigureerd in `infrastructure/gcp/terraform/modules/backups/main.tf` en `modules/storage/main.tf`:
- **Disk Snapshots:** Dagelijks om 03:00 (7 dagen retentie) + wekelijks op zondag 04:00 (28 dagen / 4 weken retentie), `guest_flush = true`.
- **Config & State Backups:** Private versioned GCS buckets zonder opgeslagen secrets.
- **Recording Spool:** Lokale WAV-opnames blijven op persistent volume totdat upload + SHA-256 verificatie in Firebase Storage is bevestigd.

## Doelstellingen (Single-VM Architectuur)
- **RPO:** 24 uur (VM boot disk) / 0 sec voor reeds geüploade Firebase Storage opnames & Firestore CDR's.
- **RTO:** ~15–30 minuten via Terraform VM-recreatie met behoud van het statische IPv4-adres (`prevent_destroy = true`).
- **Beperking:** Eén Compute Engine instance is géén High Availability (HA) architectuur. Voer minimaal één restoretest uit op een staging-VM vóór productieacceptatie.
