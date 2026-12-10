mock_provider "google" {}

variables {
  project_id = "crmos-test-fixture"
  region     = "europe-west4"
  zone       = "europe-west4-a"
  disk_name  = "https://www.googleapis.com/compute/v1/projects/crmos-test-fixture/zones/europe-west4-a/disks/telephony"
}

run "single_attached_schedule_retains_four_weeks" {
  command = plan
  module {
    source = "./modules/backups"
  }

  assert {
    condition     = google_compute_disk_resource_policy_attachment.daily.disk == "telephony"
    error_message = "The schedule attachment must target the boot disk name extracted from the Compute URI."
  }

  assert {
    condition     = google_compute_disk_resource_policy_attachment.daily.name == google_compute_resource_policy.daily_snapshots.name
    error_message = "The daily snapshot policy must be attached to the boot disk."
  }

  assert {
    condition = (
      one(one(one(google_compute_resource_policy.daily_snapshots.snapshot_schedule_policy).schedule).daily_schedule).days_in_cycle == 1 &&
      one(one(google_compute_resource_policy.daily_snapshots.snapshot_schedule_policy).retention_policy).max_retention_days == 28 &&
      one(one(google_compute_resource_policy.daily_snapshots.snapshot_schedule_policy).snapshot_properties).guest_flush == false
    )
    error_message = "Keep daily crash-consistent restore points for 28 days; do not claim application consistency."
  }
}
