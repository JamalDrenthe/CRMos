variable "project_id" {
  type = string
}
variable "network_name" {
  type = string
}
variable "twilio_signaling_cidrs" {
  type = list(string)
}
variable "enable_coturn_firewall" {
  type = bool
}

# Default deny all ingress (lowest priority catch-all)
resource "google_compute_firewall" "deny_all_ingress" {
  project   = var.project_id
  name      = "crmos-telephony-deny-all-ingress"
  network   = var.network_name
  direction = "INGRESS"
  priority  = 65534

  deny {
    protocol = "all"
  }
  source_ranges = ["0.0.0.0/0"]

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# SSH strictly via Google Identity-Aware Proxy (IAP) — NEVER public SSH
resource "google_compute_firewall" "allow_iap_ssh" {
  project       = var.project_id
  name          = "crmos-telephony-allow-iap-ssh"
  network       = var.network_name
  direction     = "INGRESS"
  priority      = 1000
  target_tags   = ["crmos-telephony"]
  source_ranges = ["35.235.240.0/20"]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# HTTPS API & Secure WebSocket (WSS) on 443 + optional HTTP-01 challenge on 80
resource "google_compute_firewall" "allow_https_wss" {
  project       = var.project_id
  name          = "crmos-telephony-allow-https-wss"
  network       = var.network_name
  direction     = "INGRESS"
  priority      = 1100
  target_tags   = ["crmos-telephony"]
  source_ranges = ["0.0.0.0/0"]

  allow {
    protocol = "tcp"
    ports    = ["443", "80"]
  }
}

# SIP TLS (5061) strictly restricted to official Twilio Elastic SIP Trunking IP ranges
resource "google_compute_firewall" "allow_twilio_sip_tls" {
  project       = var.project_id
  name          = "crmos-telephony-allow-twilio-sip-tls"
  network       = var.network_name
  direction     = "INGRESS"
  priority      = 1200
  target_tags   = ["crmos-telephony"]
  source_ranges = var.twilio_signaling_cidrs

  allow {
    protocol = "tcp"
    ports    = ["5061"]
  }

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}

# Asterisk RTP/SRTP media (10000-20000/udp) — open to dynamic browser/PSTN media endpoints
resource "google_compute_firewall" "allow_rtp_media" {
  project       = var.project_id
  name          = "crmos-telephony-allow-rtp-srtp"
  network       = var.network_name
  direction     = "INGRESS"
  priority      = 1300
  target_tags   = ["crmos-telephony"]
  source_ranges = ["0.0.0.0/0"]

  allow {
    protocol = "udp"
    ports    = ["10000-20000"]
  }
}

# Optional Coturn STUN/TURN ports (enabled only when enable_coturn_firewall = true)
resource "google_compute_firewall" "allow_coturn" {
  count         = var.enable_coturn_firewall ? 1 : 0
  project       = var.project_id
  name          = "crmos-telephony-allow-coturn"
  network       = var.network_name
  direction     = "INGRESS"
  priority      = 1400
  target_tags   = ["crmos-telephony"]
  source_ranges = ["0.0.0.0/0"]

  allow {
    protocol = "udp"
    ports    = ["3478", "49152-49352"]
  }
  allow {
    protocol = "tcp"
    ports    = ["3478", "5349"]
  }
}
