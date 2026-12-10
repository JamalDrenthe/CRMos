# Telephony Cost Protection Engine

Geïmplementeerd in `telephony/service/src/cost/costProtectionEngine.ts`.

## Ondersteunde Limieten (Integer micro-USD: `1 USD = 1_000_000`)
- `max_cost_per_minute`
- `max_call_duration`
- `max_daily_spend`
- `max_monthly_spend`
- `max_campaign_spend`
- `max_concurrent_calls`
- `allowed_destination_countries` (standaard `['NL']`)
- `blocked_destination_prefixes` (standaard inclusief `+31900`, `+31906`, `+31909`, `+3118`, `+3184`, `+3187`, `+3197`)
- `allowed_caller_ids`
- `provider_rate_version`

## Pre-Call Budgetreservering
Vóór elk gesprek reserveert `authorizeAndReserve()` atomisch de worst-case kosten (`rate * ceil(max_call_duration / 60)`). Gelijktijdig bellende agents kunnen daardoor gezamenlijk nooit het budget overschrijden.

## Actie bij Budgetuitputting
1. Nieuwe gesprekken worden direct geblokkeerd (`allowed: false`).
2. `pauseDialer: true` pauzeert actieve Power Dialer-sessies.
3. Audit event `budget_exhausted` wordt geregistreerd.
4. Bestaande gesprekken worden afgehandeld volgens `activeCallLimitAction` (`allow_finish` standaard).
