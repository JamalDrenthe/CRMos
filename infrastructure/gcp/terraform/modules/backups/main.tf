variable "project_id" {
  type = string
}
variable "region" {
  type = string
}
variable "zone" {
  type = string
}
variable "disk_name" {
  type = string
}

resource "google_compute_resource_policy" "daily_snapshots" {
  project = var.project_id
  name    = "crmos-telephony-daily-snapshots"
  region  = var.region

  snapshot_schedule_policy {
    schedule {
      daily_schedule {
        days_in_cycle = 1
        start_time    = "03:00"
      }
    }

    retention_policy {
      # One schedule per disk: retain daily restore points across four weeks.
      max_retention_days    = 28
      on_source_disk_delete = "KEEP_AUTO_SNAPSHOTS"
    }

    snapshot_properties {
      storage_locations = [var.region]
      # No verified guest pre/post snapshot hooks yet; do not claim application consistency.
      guest_flush = false
    }
  }
}

resource "google_compute_disk_resource_policy_attachment" "daily" {
  project = var.project_id
  name    = google_compute_resource_policy.daily_snapshots.name
  disk    = basename(var.disk_name)
  zone    = var.zone
}
