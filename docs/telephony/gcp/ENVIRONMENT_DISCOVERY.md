# Google Cloud Environment Discovery Report

Uitgevoerd op: 2026-12-10 (Antigravity VM sandbox).

## Lokale Tooling & Credentials
| Component | Status | Bevinding |
|---|---|---|
| `node` / `npm` | VERIFIED | Node.js 22 + npm actief |
| `docker` | VERIFIED | `/usr/bin/docker` aanwezig |
| `gcloud` CLI | BLOCKED | Niet geïnstalleerd in sandbox VM |
| `terraform` CLI | BLOCKED | Niet geïnstalleerd in sandbox VM |
| GCP / ADC Credentials | BLOCKED | Geen GCP service account of OAuth token gemount |
| Firebase Project (repo) | VERIFIED | `.firebaserc`: `crmosone-dev` (default), `crmosone-prod` |
| Cloudflare DNS API | BLOCKED | Geen Cloudflare token gemount in sandbox |

## Benodigde Toegang voor Live Provisioning
Om `terraform apply` en Docker deployment daadwerkelijk op GCP uit te voeren zijn nodig:
1. Geauthenticeerde `gcloud` CLI (`gcloud auth login` + `gcloud auth application-default login`) met rollen *Project Owner* of *Compute Admin + Network Admin + Security Admin + Service Account Admin + Secret Manager Admin + Artifact Registry Admin + Monitoring Editor*.
2. Actief GCP Billing Account ID (`gcloud billing accounts list`) en expliciete goedkeuring van het maandbudget (€100/maand voorstel).
3. Cloudflare API Token beperkt tot `Zone:DNS:Edit` op `crmos.one`.
