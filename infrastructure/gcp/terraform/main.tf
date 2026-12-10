locals {
  common_labels = {
    app         = "crmos"
    component   = "telephony"
    environment = var.environment
    managed_by  = "terraform"
  }

  required_apis = toset([
    "compute.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "secretmanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "iap.googleapis.com",
    "oslogin.googleapis.com",
    "storage.googleapis.com",
    "firestore.googleapis.com",
    "cloudbilling.googleapis.com",
    "billingbudgets.googleapis.com",
    "serviceusage.googleapis.com",
  ])
}

resource "google_project_service" "required" {
  for_each           = local.required_apis
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

module "networking" {
  source      = "./modules/networking"
  project_id  = var.project_id
  region      = var.region
  environment = var.environment
  subnet_cidr = var.subnet_cidr
  depends_on  = [google_project_service.required]
}

module "firewall" {
  source                 = "./modules/firewall"
  project_id             = var.project_id
  network_name           = module.networking.vpc_name
  twilio_signaling_cidrs = var.twilio_signaling_cidrs
  enable_coturn_firewall = var.enable_coturn_firewall
}

module "iam" {
  source      = "./modules/iam"
  project_id  = var.project_id
  environment = var.environment
  depends_on  = [google_project_service.required]
}

module "secrets" {
  source                    = "./modules/secrets"
  project_id                = var.project_id
  environment               = var.environment
  runtime_sa_email          = module.iam.runtime_sa_email
  recording_worker_sa_email = module.iam.recording_worker_sa_email
  labels                    = local.common_labels
  depends_on                = [google_project_service.required]
}

module "artifact_registry" {
  source     = "./modules/artifact-registry"
  project_id = var.project_id
  region     = var.region
  labels     = local.common_labels
  depends_on = [google_project_service.required]
}

module "storage" {
  source      = "./modules/storage"
  project_id  = var.project_id
  region      = var.region
  environment = var.environment
  labels      = local.common_labels
  depends_on  = [google_project_service.required]
}

module "compute" {
  source                     = "./modules/compute"
  project_id                 = var.project_id
  region                     = var.region
  zone                       = var.zone
  instance_name              = var.instance_name
  machine_type               = var.machine_type
  boot_disk_size_gb          = var.boot_disk_size_gb
  subnet_self_link           = module.networking.subnet_self_link
  static_ip_address          = module.networking.static_external_ip
  runtime_sa_email           = module.iam.runtime_sa_email
  labels                     = local.common_labels
  deletion_protection        = var.environment == "production"
  bootcheck_api_image_digest = var.isolated_bootcheck_api_image_digest
  startup_script             = var.environment == "production" && var.enable_isolated_asterisk_bootcheck ? file("${path.module}/../scripts/asterisk-vm-bootcheck.sh") : null
  depends_on                 = [module.networking, module.firewall, module.iam]
}

module "backups" {
  source     = "./modules/backups"
  project_id = var.project_id
  region     = var.region
  zone       = var.zone
  disk_name  = module.compute.boot_disk_name
  depends_on = [module.compute]
}

module "monitoring" {
  source        = "./modules/monitoring"
  project_id    = var.project_id
  instance_name = var.instance_name
  depends_on    = [google_project_service.required, module.compute]
}

module "billing" {
  count              = var.billing_account_id != "" ? 1 : 0
  source             = "./modules/billing"
  project_id         = var.project_id
  billing_account_id = var.billing_account_id
  monthly_budget_eur = var.monthly_budget_eur
  depends_on         = [google_project_service.required]
}
