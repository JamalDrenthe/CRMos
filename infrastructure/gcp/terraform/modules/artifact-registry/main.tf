variable "project_id" {
  type = string
}
variable "region" {
  type = string
}
variable "labels" {
  type = map(string)
}

resource "google_artifact_registry_repository" "telephony" {
  project       = var.project_id
  location      = var.region
  repository_id = "crmos-telephony"
  description   = "Private Docker images for CRMos Enterprise Telephony"
  format        = "DOCKER"
  labels        = var.labels

  cleanup_policies {
    id     = "keep-recent-releases"
    action = "KEEP"
    most_recent_versions {
      keep_count = 10
    }
  }

  cleanup_policies {
    id     = "delete-untagged"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "604800s" # 7 days
    }
  }
}

output "repository_url" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.telephony.repository_id}"
}
