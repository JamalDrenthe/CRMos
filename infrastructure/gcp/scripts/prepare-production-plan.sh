#!/usr/bin/env bash
# Prepare a reviewed Terraform plan. Never run terraform apply from this script.
set -euo pipefail
umask 077
PROJECT_ID=crmos-telephony-prod
PROJECT_NUMBER=576471770172
BUCKET=crmos-telephony-tfstate-prod
# Pin the reviewed infrastructure after both the snapshot and VM startup merges.
REV=e22adeda930576950cdc86ca6a33c6aa545e83a1

usage() {
  printf '%s\n' 'Usage: prepare-production-plan.sh [--check-local | --inspect | --plan-existing-state | --bootstrap-state-and-plan]' \
    'Default --check-local validates the pinned revision without Google Cloud access.' \
    '--inspect checks project, billing, enabled APIs and existing resources without changing them.' \
    '--plan-existing-state validates and plans against existing private state; it never creates/updates the bucket or enables APIs.' \
    '--bootstrap-state-and-plan can enable APIs and create or update state storage after confirmation; never runs apply.'
}
(( $# <= 1 )) || { usage >&2; exit 2; }
mode="${1:---check-local}"
case "$mode" in
  --check-local|--inspect|--plan-existing-state|--bootstrap-state-and-plan) ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac
if [[ "$mode" != --inspect ]]; then
  command -v git >/dev/null
  command -v python3 >/dev/null
  # Cloud Shell can expose an installer shim named terraform that exits zero.
  # Require machine-readable version output from the CLI used by CI.
  if ! terraform version -json 2>/dev/null | python3 -c 'import json,sys; v=json.load(sys.stdin); sys.exit(0 if v.get("terraform_version") == "1.9.8" else 1)' 2>/dev/null; then
    echo "Terraform CLI 1.9.8 was not detected. Install it and put the real binary first in PATH. No cloud changes were made." >&2
    exit 1
  fi
  for tf_override in ${!TF_CLI_ARGS*} ${!TF_VAR_*}; do
    echo "Unexpected Terraform override: $tf_override. Unset it before retrying." >&2
    exit 1
  done
  echo "=== Download pinned CRMos revision and validate locally ==="
  WORKDIR="$(mktemp -d "$HOME/crmos-plan.XXXXXXXX")"
  git clone --quiet --no-checkout https://github.com/JamalDrenthe/CRMos.git "$WORKDIR/repo"
  git -C "$WORKDIR/repo" checkout --quiet --detach "$REV"
  cd "$WORKDIR/repo/infrastructure/gcp/terraform"
  export TF_DATA_DIR="$WORKDIR/terraform-local"
  terraform fmt -check -recursive
  terraform init -input=false -backend=false -lockfile=readonly
  terraform validate
  echo "Local validation complete for $REV. No Google Cloud changes made."
  [[ "$mode" != --check-local ]] || exit 0
fi
command -v gcloud >/dev/null
command -v python3 >/dev/null
echo "=== Verify project and billing ==="
[[ "$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")" == "$PROJECT_NUMBER" ]] || { echo "Wrong project number."; exit 1; }
billing_enabled="$(gcloud billing projects describe "$PROJECT_ID" --format="value(billingEnabled)")"
[[ "${billing_enabled,,}" == true ]] || { echo "Billing is not active."; exit 1; }
account="$(gcloud billing projects describe "$PROJECT_ID" --format="value(billingAccountName)")"
[[ "$account" == billingAccounts/* ]] || { echo "No linked billing account."; exit 1; }
account="${account#billingAccounts/}"
currency="$(gcloud billing accounts describe "$account" --format="value(currencyCode)")"
if [[ "$currency" != EUR ]]; then
  echo "Budget currency is not verified as EUR (reported: ${currency:-unknown}). Stop and review billing currency before planning."
  exit 1
fi
echo "=== Inspect enabled APIs and existing resources ==="
services="$(gcloud services list --enabled --project="$PROJECT_ID" --format="value(config.name)")"
printf '%s\n' "$services"
if grep -Fxq compute.googleapis.com <<< "$services"; then
  gcloud compute instances list --project="$PROJECT_ID"
  gcloud compute addresses list --project="$PROJECT_ID"
fi
if grep -Fxq storage.googleapis.com <<< "$services"; then
  gcloud storage buckets list --project="$PROJECT_ID" --format="table(name,location)"
fi
if [[ "$mode" == --inspect ]]; then
  gcloud iam service-accounts list --project="$PROJECT_ID" --format="table(email,disabled)"
  gcloud iam workload-identity-pools describe crmos-github --project="$PROJECT_ID" --location=global --format="yaml(name,state,disabled)"
  gcloud iam workload-identity-pools providers describe github --project="$PROJECT_ID" --location=global --workload-identity-pool=crmos-github --format="yaml(name,state,disabled,oidc,attributeMapping,attributeCondition)"
  exit 0
fi
if [[ "$mode" == --bootstrap-state-and-plan ]]; then
  echo "This prepares a plan for a 100 EUR monthly alert budget. It is not a spending cap."
  echo "The only billable resource this script may create is a private Terraform state bucket (small storage/operation charges possible)."
  read -r -p "Approve state bucket setup and API activation? Type YES: " consent
  [[ "$consent" == YES ]] || { echo "No changes made."; exit 0; }
  gcloud services enable compute.googleapis.com iam.googleapis.com iamcredentials.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com logging.googleapis.com monitoring.googleapis.com iap.googleapis.com oslogin.googleapis.com storage.googleapis.com firestore.googleapis.com cloudbilling.googleapis.com billingbudgets.googleapis.com serviceusage.googleapis.com cloudresourcemanager.googleapis.com --project="$PROJECT_ID"

  echo "=== Existing resources ==="
  gcloud compute instances list --project="$PROJECT_ID"
  gcloud compute addresses list --project="$PROJECT_ID"
fi

echo "=== Private versioned state bucket ==="
buckets="$(gcloud storage buckets list --project="$PROJECT_ID" --format="value(name)")"
if ! grep -Fxq "$BUCKET" <<< "$buckets"; then
  [[ "$mode" == --bootstrap-state-and-plan ]] || { echo "Expected state bucket is missing; nothing created." >&2; exit 1; }
  gcloud storage buckets create "gs://$BUCKET" --project="$PROJECT_ID" --location=europe-west4 --uniform-bucket-level-access --public-access-prevention
fi
metadata="$(gcloud storage buckets describe "gs://$BUCKET" --raw --format=json)"
printf "%s" "$metadata" | python3 -c 'import json,sys; b=json.load(sys.stdin); iam=b.get("iamConfiguration",{}); ok=(str(b.get("projectNumber"))==sys.argv[1] and b.get("location","").lower()=="europe-west4" and iam.get("publicAccessPrevention")=="enforced" and iam.get("uniformBucketLevelAccess",{}).get("enabled") is True); print("Bucket ownership and privacy verified." if ok else "Existing bucket settings differ; stopping."); sys.exit(0 if ok else 1)' "$PROJECT_NUMBER"
check_versioning() {
  python3 -c 'import json,sys; b=json.load(sys.stdin); sys.exit(0 if b.get("versioning",{}).get("enabled") is True else 1)'
}
if ! check_versioning <<< "$metadata"; then
  [[ "$mode" == --bootstrap-state-and-plan ]] || { echo "Expected state bucket is not versioned; nothing changed." >&2; exit 1; }
  gcloud storage buckets update "gs://$BUCKET" --versioning --project="$PROJECT_ID"
  metadata="$(gcloud storage buckets describe "gs://$BUCKET" --raw --format=json --project="$PROJECT_ID")"
  check_versioning <<< "$metadata"
fi

export TF_DATA_DIR="$WORKDIR/terraform-production"
terraform init -input=false -lockfile=readonly -backend-config=environments/production/backend.hcl
terraform validate

echo "=== Terraform plan only ==="
echo "Revision: $REV"
if terraform plan -input=false -lock-timeout=30s -no-color -out="$WORKDIR/production.tfplan" -var="project_id=$PROJECT_ID" -var="billing_account_id=$account" -var="monthly_budget_eur=100" > "$WORKDIR/plan.log" 2>&1; then
  [[ -s "$WORKDIR/production.tfplan" ]] || { echo "Terraform did not write a plan file." >&2; exit 1; }
  terraform show -json "$WORKDIR/production.tfplan" | python3 -c 'import json,sys,collections; p=json.load(sys.stdin); counts=collections.Counter(); print("Planned resource changes:"); changes=[r for r in p.get("resource_changes",[]) if r.get("mode")=="managed" and r["change"]["actions"]!=["no-op"]]; [(counts.update(r["change"]["actions"]), print(r["address"], ": "+",".join(r["change"]["actions"]))) for r in changes]; print("Totals:",dict(counts)); print("REVIEW REQUIRED: destructive changes present." if counts["delete"] else "No planned deletions.")'
  grep "^Plan:" "$WORKDIR/plan.log" || true
  echo "PLAN_READY: $WORKDIR/production.tfplan"
  echo "No VM or other planned resources have been applied."
else
  echo "PLAN_FAILED. Local log: $WORKDIR/plan.log"
  tail -25 "$WORKDIR/plan.log"
  exit 1
fi
echo "Do not apply this plan until it has been reviewed and the cost budget is explicitly approved."
