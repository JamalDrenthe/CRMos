# Twilio Usage Reconciliation

Geïmplementeerd in `telephony/service/src/reconciliation/usageReconciliation.ts`.

## Correlatievelden
`crm_call_id`, `asterisk_channel_id`, `asterisk_linked_id`, `sip_call_id`, `twilio_call_sid`, `twilio_trunk_sid`, `provider_id`, `organization_id`, `campaign_id`, `agent_id`, `destination_masked`, `estimated_cost_micro_usd`, `actual_cost_micro_usd`, `currency`, `billing_increment`, `billing_status`.

## Geen Fictieve Koppelingen
Matching gebeurt uitsluitend op geverifieerde `twilio_call_sid` of `sip_call_id`. Wanneer een match ontbreekt, blijft het record `pending` of `unavailable`.

## Financiële Statussen
`estimated` → `pending` → `confirmed` / `reconciled` / `disputed` / `unavailable`.
Alle berekeningen gebruiken integer micro-USD zonder floating-point afrondingsfouten.
