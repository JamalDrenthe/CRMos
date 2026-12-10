variable "project_id" {
  type = string
}
variable "billing_account_id" {
  type = string
}
variable "monthly_budget_eur" {
  type = number
}

data "google_project" "telephony" {
  project_id = var.project_id
}

resource "google_billing_budget" "telephony_monthly" {
  billing_account = var.billing_account_id
  display_name    = "CRMos Telephony Monthly GCP Budget (${var.monthly_budget_eur} EUR)"

  budget_filter {
    projects = ["projects/${data.google_project.telephony.number}"]
  }

  amount {
    specified_amount {
      currency_code = "EUR"
      units         = tostring(var.monthly_budget_eur)
    }
  }

  threshold_rules {
    threshold_percent = 0.50
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 0.75
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 0.90
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 1.00
    spend_basis       = "CURRENT_SPEND"
  }
  threshold_rules {
    threshold_percent = 1.00
    spend_basis       = "FORECASTED_SPEND"
  }
}
