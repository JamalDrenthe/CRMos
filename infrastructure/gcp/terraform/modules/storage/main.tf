variable "project_id" {
  type = string
}
variable "region" {
  type = string
}
variable "environment" {
  type = string
}
variable "labels" {
  type = map(string)
}

resource "google_storage_bucket" "config_backups" {
  project                     = var.project_id
  name                        = "${var.project_id}-telephony-backups-${var.environment}"
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  labels                      = var.labels

  versioning {
    enabled = true
  }

  lifecycle_rule {
    condition {
      num_newer_versions = 10
    }
    action {
      type = "Delete"
    }
  }
}

output "backup_bucket_name" {
  value = google_storage_bucket.config_backups.name
}
