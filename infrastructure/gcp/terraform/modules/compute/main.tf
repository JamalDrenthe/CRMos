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

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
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
