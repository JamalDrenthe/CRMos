#!/usr/bin/env bash
# Prepare a reviewed Terraform plan. Never run terraform apply from this script.
set -euo pipefail
umask 077
PROJECT_ID=crmos-telephony-prod
PROJECT_NUMBER=576471770172
BUCKET=crmos-telephony-tfstate-prod
REV=b1d73740fe53d2880f376b14f80683df53743657

echo "=== Verify project and billing ==="
[[ "$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")" == "$PROJECT_NUMBER" ]] || { echo "Wrong project number."; exit 1; }
[[ "$(gcloud billing projects describe "$PROJECT_ID" --format="value(billingEnabled)")" == True ]] || { echo "Billing is not active."; exit 1; }
account="$(gcloud billing projects describe "$PROJECT_ID" --format="value(billingAccountName)")"
[[ "$account" == billingAccounts/* ]] || { echo "No linked billing account."; exit 1; }
account="${account#billingAccounts/}"
currency="$(gcloud billing accounts describe "$account" --format="value(currencyCode)")"
if [[ "$currency" != EUR ]]; then
  echo "Budget currency is not verified as EUR (reported: ${currency:-unknown}). Stop and review billing currency before planning."
  exit 1
fi
command -v terraform >/dev/null
command -v git >/dev/null
echo "This prepares a plan for a 100 EUR monthly alert budget. It is not a spending cap."
echo "The only billable resource this script may create is a private Terraform state bucket (small storage/operation charges possible)."
read -r -p "Approve state bucket setup and API activation? Type YES: " consent
[[ "$consent" == YES ]] || { echo "No changes made."; exit 0; }
gcloud services enable compute.googleapis.com iam.googleapis.com iamcredentials.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com logging.googleapis.com monitoring.googleapis.com iap.googleapis.com oslogin.googleapis.com storage.googleapis.com firestore.googleapis.com cloudbilling.googleapis.com billingbudgets.googleapis.com serviceusage.googleapis.com cloudresourcemanager.googleapis.com --project="$PROJECT_ID"

echo "=== Existing resources ==="
gcloud compute instances list --project="$PROJECT_ID"
gcloud compute addresses list --project="$PROJECT_ID"

echo "=== Private versioned state bucket ==="
buckets="$(gcloud storage buckets list --project="$PROJECT_ID" --format="value(name)")"
if ! grep -Fxq "$BUCKET" <<< "$buckets"; then
  gcloud storage buckets create "gs://$BUCKET" --project="$PROJECT_ID" --location=europe-west4 --uniform-bucket-level-access --public-access-prevention
fi
metadata="$(gcloud storage buckets describe "gs://$BUCKET" --raw --format=json)"
printf "%s" "$metadata" | python3 -c 'import json,sys; b=json.load(sys.stdin); iam=b.get("iamConfiguration",{}); ok=(str(b.get("projectNumber"))==sys.argv[1] and b.get("location","").lower()=="europe-west4" and iam.get("publicAccessPrevention")=="enforced" and iam.get("uniformBucketLevelAccess",{}).get("enabled") is True); print("Bucket ownership and privacy verified." if ok else "Existing bucket settings differ; stopping."); sys.exit(0 if ok else 1)' "$PROJECT_NUMBER"
gcloud storage buckets update "gs://$BUCKET" --versioning --project="$PROJECT_ID"

echo "=== Download pinned CRMos revision ==="
WORKDIR="$(mktemp -d "$HOME/crmos-plan.XXXXXXXX")"
git clone --quiet --no-checkout https://github.com/JamalDrenthe/CRMos.git "$WORKDIR/repo"
git -C "$WORKDIR/repo" checkout --quiet --detach "$REV"
cd "$WORKDIR/repo/infrastructure/gcp/terraform"
terraform fmt -check -recursive
terraform init -input=false -backend-config=environments/production/backend.hcl
terraform validate

echo "=== Terraform plan only ==="
echo "Revision: $REV"
if terraform plan -input=false -no-color -out="$WORKDIR/production.tfplan" -var="project_id=$PROJECT_ID" -var="billing_account_id=$account" -var="monthly_budget_eur=100" > "$WORKDIR/plan.log" 2>&1; then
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
