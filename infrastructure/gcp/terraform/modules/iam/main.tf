variable "project_id" {
  type = string
}
variable "environment" {
  type = string
}

resource "google_service_account" "runtime" {
  project      = var.project_id
  account_id   = "crmos-telephony-runtime"
  display_name = "CRMos Telephony Runtime Service Account (${var.environment})"
}

resource "google_service_account" "deployment" {
  project      = var.project_id
  account_id   = "crmos-telephony-deployment"
  display_name = "CRMos Telephony CI/CD Deployment Service Account"
}

resource "google_service_account" "recording_worker" {
  project      = var.project_id
  account_id   = "crmos-recording-worker"
  display_name = "CRMos Recording Processing Worker Service Account"
}

resource "google_service_account" "monitoring" {
  project      = var.project_id
  account_id   = "crmos-monitoring"
  display_name = "CRMos Telephony Monitoring Service Account"
}

resource "google_service_account" "backup" {
  project      = var.project_id
  account_id   = "crmos-backup"
  display_name = "CRMos Telephony Backup Service Account"
}

# Least-privilege runtime bindings (NO Owner, NO Editor)
resource "google_project_iam_member" "runtime_logging" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_project_iam_member" "runtime_metrics" {
  project = var.project_id
  role    = "roles/monitoring.metricWriter"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_project_iam_member" "runtime_artifact_reader" {
  project = var.project_id
  role    = "roles/artifactregistry.reader"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_project_iam_member" "deployment_artifact_writer" {
  project = var.project_id
  role    = "roles/artifactregistry.writer"
  member  = "serviceAccount:${google_service_account.deployment.email}"
}

resource "google_project_iam_member" "monitoring_viewer" {
  project = var.project_id
  role    = "roles/monitoring.viewer"
  member  = "serviceAccount:${google_service_account.monitoring.email}"
}

output "runtime_sa_email" {
  value = google_service_account.runtime.email
}
output "deployment_sa_email" {
  value = google_service_account.deployment.email
}
output "recording_worker_sa_email" {
  value = google_service_account.recording_worker.email
}
