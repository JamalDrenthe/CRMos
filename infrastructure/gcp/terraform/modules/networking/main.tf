variable "project_id" {
  type = string
}
variable "region" {
  type = string
}
variable "environment" {
  type = string
}
variable "subnet_cidr" {
  type = string
}

resource "google_compute_network" "vpc" {
  project                 = var.project_id
  name                    = "crmos-telephony-vpc"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
}

resource "google_compute_subnetwork" "subnet" {
  project                  = var.project_id
  name                     = "crmos-telephony-${var.environment}-subnet"
  ip_cidr_range            = var.subnet_cidr
  region                   = var.region
  network                  = google_compute_network.vpc.id
  private_ip_google_access = true

  log_config {
    aggregation_interval = "INTERVAL_5_SEC"
    flow_sampling        = 0.25
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

resource "google_compute_address" "static_ip" {
  project      = var.project_id
  name         = "crmos-telephony-${var.environment}-ip"
  region       = var.region
  address_type = "EXTERNAL"
  network_tier = "PREMIUM"

  lifecycle {
    prevent_destroy = true
  }
}

output "vpc_name" {
  value = google_compute_network.vpc.name
}
output "subnet_self_link" {
  value = google_compute_subnetwork.subnet.self_link
}
output "static_external_ip" {
  value = google_compute_address.static_ip.address
}
