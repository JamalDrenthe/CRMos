#!/usr/bin/env bash
set -euo pipefail

# Bootstrap private, versioned GCS bucket for Terraform remote state.
# Run once per environment with an authenticated GCP admin account.

PROJECT_ID="${1:?Usage: $0 <gcp-project-id> <bucket-name>}"
BUCKET_NAME="${2:?Usage: $0 <gcp-project-id> <bucket-name>}"
REGION="europe-west4"

gcloud storage buckets create "gs://${BUCKET_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --uniform-bucket-level-access \
  --public-access-prevention

gcloud storage buckets update "gs://${BUCKET_NAME}" --versioning

echo "Terraform state bucket gs://${BUCKET_NAME} created with versioning and public access prevention."
