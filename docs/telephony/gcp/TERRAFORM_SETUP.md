# Terraform Setup & State Management

Locatie: `infrastructure/gcp/terraform/`.

## Structuur
- `versions.tf`, `providers.tf`, `variables.tf`, `main.tf`, `outputs.tf`, `terraform.tfvars.example`
- `environments/development/backend.hcl` & `environments/production/backend.hcl` (gescheiden GCS state)
- 10 modules: `networking`, `firewall`, `iam`, `secrets`, `compute`, `artifact-registry`, `storage`, `backups`, `monitoring`, `billing`

## Provisioning Volgorde
```bash
# 1. Eenmalig private versioned state bucket aanmaken
./infrastructure/gcp/scripts/bootstrap-state-bucket.sh crmos-telephony-prod crmos-telephony-tfstate-prod

# 2. Terraform initialiseren, valideren en plannen
cd infrastructure/gcp/terraform
terraform fmt -check -recursive
terraform init -backend-config=environments/production/backend.hcl
terraform validate
terraform plan -var-file=terraform.tfvars

# 3. Alleen na expliciete goedkeuring van plan & kosten:
terraform apply -var-file=terraform.tfvars
```

**Beveiligingsregel:** Terraform state en `.tfvars` staan in `.gitignore` en bevatten nooit secret values.
