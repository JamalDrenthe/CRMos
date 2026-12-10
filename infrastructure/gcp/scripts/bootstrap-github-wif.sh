#!/usr/bin/env bash
# Bootstrap only the identity federation; no compute, billing, state bucket or deploy.
set -euo pipefail
PROJECT_ID=crmos-telephony-prod
PROJECT_NUMBER=576471770172
POOL_ID=crmos-github
PROVIDER_ID=github
CONDITION="assertion.repository_id == '1356148955' && assertion.repository_owner_id == '242806396' && assertion.ref == 'refs/heads/main'"
ISSUER=https://token.actions.githubusercontent.com
POOL_PATH="projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL_ID"
PROVIDER_PATH="$POOL_PATH/providers/$PROVIDER_ID"

echo "=== Verify target project ==="
actual="$(gcloud projects describe "$PROJECT_ID" --format="value(projectNumber)")"
[[ "$actual" == "$PROJECT_NUMBER" ]] || { echo "Project number mismatch; stopping." >&2; exit 1; }
gcloud config set project "$PROJECT_ID"
gcloud billing projects describe "$PROJECT_ID" --format="value(billingEnabled)"

echo "=== Enable identity APIs ==="
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT_ID"

echo "=== Workload identity pool ==="
pools="$(gcloud iam workload-identity-pools list --project="$PROJECT_ID" --location=global --format="value(name)")"
if ! grep -Fxq "$POOL_PATH" <<< "$pools"; then
  gcloud iam workload-identity-pools create "$POOL_ID" --project="$PROJECT_ID" --location=global --display-name="CRMos GitHub Actions"
fi
pool_state="$(gcloud iam workload-identity-pools describe "$POOL_ID" --project="$PROJECT_ID" --location=global --format="value(state)")"
[[ "$pool_state" == ACTIVE ]] || { echo "Pool is not active; stopping." >&2; exit 1; }

echo "=== GitHub OIDC provider ==="
providers="$(gcloud iam workload-identity-pools providers list --project="$PROJECT_ID" --location=global --workload-identity-pool="$POOL_ID" --format="value(name)")"
if ! grep -Fxq "$PROVIDER_PATH" <<< "$providers"; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER_ID" --project="$PROJECT_ID" --location=global --workload-identity-pool="$POOL_ID" --display-name="CRMos GitHub Provider" --issuer-uri="$ISSUER" --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_id=assertion.repository_id" --attribute-condition="$CONDITION"
fi
provider_json="$(gcloud iam workload-identity-pools providers describe "$PROVIDER_ID" --project="$PROJECT_ID" --location=global --workload-identity-pool="$POOL_ID" --format=json)"
printf "%s" "$provider_json" | python3 -c 'import json,sys; p=json.load(sys.stdin); expected=sys.argv[1]; ok=(p.get("state")=="ACTIVE" and not p.get("disabled",False) and p.get("oidc",{}).get("issuerUri")=="https://token.actions.githubusercontent.com" and p.get("attributeCondition")==expected and p.get("attributeMapping",{}).get("attribute.repository_id")=="assertion.repository_id" and p.get("attributeMapping",{}).get("google.subject")=="assertion.sub"); print("Provider configuration verified." if ok else "Existing provider configuration differs; no automatic changes made."); sys.exit(0 if ok else 1)' "$CONDITION"

echo "=== Read-only infrastructure discovery ==="
services="$(gcloud services list --enabled --project="$PROJECT_ID" --format="value(config.name)")"
if grep -Fxq compute.googleapis.com <<< "$services"; then
  gcloud compute instances list --project="$PROJECT_ID" --format="table(name,zone.basename(),machineType.basename(),status)"
else
  echo "Compute API not enabled; VM discovery deferred."
fi
gcloud iam service-accounts list --project="$PROJECT_ID" --format="table(email,disabled)"
if grep -Fxq storage.googleapis.com <<< "$services"; then
  gcloud storage buckets list --project="$PROJECT_ID" --format="table(name,location)"
else
  echo "Storage API not enabled; bucket discovery deferred."
fi
echo "GCP_TELEPHONY_PROJECT_ID=$PROJECT_ID"
echo "GCP_WIF_PROVIDER=$PROVIDER_PATH"
echo "WIF bootstrap complete. Service account binding and Terraform deployment remain separate."
echo "No VM, state bucket, public IP, billing budget, or secrets created."
