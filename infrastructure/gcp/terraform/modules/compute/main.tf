variable "project_id" {
  type = string
}
variable "region" {
  type = string
}
variable "zone" {
  type = string
}
variable "instance_name" {
  type = string
}
variable "machine_type" {
  type = string
}
variable "boot_disk_size_gb" {
  type = number
}
variable "subnet_self_link" {
  type = string
}
variable "static_ip_address" {
  type = string
}
variable "runtime_sa_email" {
  type = string
}
variable "labels" {
  type = map(string)
}
variable "deletion_protection" {
  type = bool
}

variable "startup_script" {
  type    = string
  default = null
}

variable "bootcheck_api_image_digest" {
  type    = string
  default = null
}

resource "google_compute_instance" "telephony" {
  project                   = var.project_id
  name                      = var.instance_name
  machine_type              = var.machine_type
  zone                      = var.zone
  tags                      = ["crmos-telephony"]
  labels                    = var.labels
  deletion_protection       = var.deletion_protection
  allow_stopping_for_update = true

  boot_disk {
    auto_delete = false
    initialize_params {
      image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"
      size  = var.boot_disk_size_gb
      type  = "pd-balanced"
    }
  }

  network_interface {
    subnetwork = var.subnet_self_link
    access_config {
      nat_ip       = var.static_ip_address
      network_tier = "PREMIUM"
    }
  }

  scheduling {
    preemptible         = false
    provisioning_model  = "STANDARD"
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
  }

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  metadata = merge(
    {
      enable-oslogin         = "TRUE"
      block-project-ssh-keys = "TRUE"
    },
    var.startup_script == null ? {} : {
      startup-script                       = var.startup_script
      crmos-telephony-bootcheck-api-digest = coalesce(var.bootcheck_api_image_digest, "missing")
    }
  )

  lifecycle {
    precondition {
      condition     = var.startup_script == null || var.bootcheck_api_image_digest != null
      error_message = "The isolated bootcheck requires a reviewed CRMos API Artifact Registry digest; leave it off for cost-only plans."
    }
  }

  service_account {
    email  = var.runtime_sa_email
    scopes = ["https://www.googleapis.com/auth/cloud-platform"]
  }
}

output "instance_name" {
  value = google_compute_instance.telephony.name
}
output "boot_disk_name" {
  value = google_compute_instance.telephony.boot_disk[0].source
}
