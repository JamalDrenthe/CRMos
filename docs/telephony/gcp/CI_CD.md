# CI/CD & Deployment Automation

Geïmplementeerd in:
- `.github/workflows/telephony-ci.yml` — Draait `npm run typecheck`, `npm test` (6 unit tests), Docker build verificatie, en pusht na merge op `main` (in protected `production` environment) naar Artifact Registry via Workload Identity Federation.
- `.github/workflows/telephony-terraform.yml` — Draait `terraform fmt -check`, `terraform init -backend=false`, `terraform validate`, en een gecontroleerde `terraform plan` (nooit automatische `apply` zonder goedkeuring).

## Onafhankelijkheid & Drain Procedure
- Frontend-deploys op Cloudflare Pages herstarten Asterisk **nooit**.
- Vóór een telefonie-herstart: roep `POST /api/v1/telephony/admin/drain` aan zodat nieuwe gesprekken geblokkeerd worden terwijl actieve gesprekken veilig worden afgerond.
