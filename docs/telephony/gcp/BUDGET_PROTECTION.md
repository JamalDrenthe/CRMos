# Google Cloud Budget Protection

Geconfigureerd in `infrastructure/gcp/terraform/modules/billing/main.tf`:
- **Voorgesteld Maandbudget:** `€100 EUR` (vereist goedkeuring projecteigenaar + `billing_account_id`)
- **Alert Thresholds:** `50%`, `75%`, `90%`, `100%` (Actual) + `100%` (Forecasted)

## Belangrijke Waarschuwing
Google Cloud Billing Budgets sturen notificaties maar **blokkeren GCP-gebruik niet automatisch**. Schakel de productie-VM nooit automatisch uit tijdens actieve gesprekken. Gebruik in plaats daarvan:
1. De server-side `TelephonyCostProtectionEngine` (harde dag/maand/campagne budgetreserveringen per organisatie).
2. `POST /api/v1/telephony/admin/drain` om nieuwe gesprekken direct te pauzeren terwijl actieve gesprekken netjes afronden.
