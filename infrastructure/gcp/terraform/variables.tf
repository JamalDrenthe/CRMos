variable "project_id" {
  description = "Dedicated Google Cloud Project ID for CRMos Telephony infrastructure"
  type        = string
}

variable "billing_account_id" {
  description = "Google Cloud Billing Account ID (optional; required to provision billing budget)"
  type        = string
  default     = ""
}

variable "environment" {
  description = "Deployment environment (development or production)"
  type        = string
  default     = "production"
  validation {
    condition     = contains(["development", "production"], var.environment)
    error_message = "environment must be development or production."
  }
}

variable "region" {
  description = "Primary GCP region"
  type        = string
  default     = "europe-west4"
}

variable "zone" {
  description = "Primary GCP zone"
  type        = string
  default     = "europe-west4-a"
}

variable "instance_name" {
  description = "Compute Engine instance name"
  type        = string
  default     = "crmos-telephony-prod-01"
}

variable "machine_type" {
  description = "Initial Compute Engine machine type"
  type        = string
  default     = "e2-standard-2"
}

variable "boot_disk_size_gb" {
  description = "Balanced Persistent Disk boot size in GB"
  type        = number
  default     = 50
}

variable "subnet_cidr" {
  description = "Custom VPC subnet CIDR block"
  type        = string
  default     = "10.40.10.0/24"
}

variable "enable_coturn_firewall" {
  description = "Enable firewall rules for optional Coturn STUN/TURN ports (3478, 5349, 49152-49352)"
  type        = bool
  default     = false
}

variable "monthly_budget_eur" {
  description = "Monthly GCP infrastructure budget in EUR"
  type        = number
  default     = 100
}

variable "twilio_signaling_cidrs" {
  description = "Official Twilio Elastic SIP Trunking regional /30 signaling IP ranges"
  type        = list(string)
  default = [
    "35.156.191.128/30",
    "54.171.127.192/30",
    "54.172.60.0/30",
    "54.244.51.0/30",
    "54.252.254.64/30",
    "54.65.63.192/30",
    "54.169.127.128/30",
    "177.71.206.192/30",
  ]
}

variable "enable_isolated_asterisk_bootcheck" {
  description = "Install Docker and start only network-isolated, digest-pinned Asterisk and CRMos API processes after authorized provisioning. No production telephony."
  type        = bool
  default     = false
}

variable "isolated_bootcheck_api_image_digest" {
  description = "Approved sha256 digest from the CRMos telephony API repository in Artifact Registry. Required only for the opt-in isolated GCE bootcheck."
  type        = string
  default     = null
  validation {
    condition     = var.isolated_bootcheck_api_image_digest == null ? true : can(regex("^sha256:[a-f0-9]{64}$", var.isolated_bootcheck_api_image_digest))
    error_message = "Use an immutable and reviewed CRMos telephony API sha256 digest, not a tag."
  }
}
