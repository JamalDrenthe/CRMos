output "static_external_ip" {
  description = "Reserved static IPv4 address for Twilio IP ACL, SIP, WebRTC, and DNS records"
  value       = module.networking.static_external_ip
}

output "vpc_name" {
  value = module.networking.vpc_name
}

output "instance_name" {
  value = module.compute.instance_name
}

output "runtime_service_account" {
  value = module.iam.runtime_sa_email
}

output "artifact_registry_repository" {
  value = module.artifact_registry.repository_url
}

output "secret_ids" {
  description = "Provisioned Google Secret Manager secret IDs (values managed securely outside Terraform)"
  value       = module.secrets.secret_ids
}
