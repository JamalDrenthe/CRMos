# VPC Networking & Static IPv4

Geconfigureerd in `infrastructure/gcp/terraform/modules/networking/main.tf`:
- **Custom VPC:** `crmos-telephony-vpc` (`auto_create_subnetworks = false`, `REGIONAL`)
- **Subnet:** `crmos-telephony-production-subnet` (`10.40.10.0/24`, `europe-west4`, Private Google Access aan, VPC Flow Logs aan)
- **Static IPv4:** `crmos-telephony-production-ip` (`PREMIUM` tier, `lifecycle { prevent_destroy = true }`)

## IP Migratie & Disaster Recovery
Omdat het statische IP los staat van de VM (`google_compute_address`), blijft het IP behouden bij VM-herstart of volledige vervanging. Bij een noodzakelijke IP-migratie: voeg eerst het nieuwe IP toe in Twilio IP ACL en Cloudflare DNS, schakel verkeer om, en verwijder het oude IP pas na 24 uur.
