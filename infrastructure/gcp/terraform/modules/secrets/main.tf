variable "project_id" {
  type = string
}
variable "environment" {
  type = string
}
variable "runtime_sa_email" {
  type = string
}
variable "recording_worker_sa_email" {
  type = string
}
variable "labels" {
  type = map(string)
}

# Provision secret shells ONLY — actual secret values are added outside Terraform
# so sensitive credentials NEVER enter Terraform state.
locals {
  secret_names = toset([
    "crmos-twilio-account-sid",
    "crmos-twilio-api-key",
    "crmos-twilio-api-secret",
    "crmos-twilio-sip-username",
    "crmos-twilio-sip-password",
    "crmos-asterisk-ari-password",
    "crmos-turn-secret",
    "crmos-telephony-signing-secret",
    "crmos-cloudflare-dns-token",
  ])
}

resource "google_secret_manager_secret" "telephony" {
  for_each  = local.secret_names
  project   = var.project_id
  secret_id = "${each.value}-${var.environment}"
  labels    = var.labels

  replication {
    user_managed {
      replicas {
        location = "europe-west4"
      }
    }
  }
}

resource "google_secret_manager_secret_iam_member" "runtime_accessor" {
  for_each  = google_secret_manager_secret.telephony
  project   = var.project_id
  secret_id = each.value.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${var.runtime_sa_email}"
}

output "secret_ids" {
  value = [for s in google_secret_manager_secret.telephony : s.secret_id]
}
