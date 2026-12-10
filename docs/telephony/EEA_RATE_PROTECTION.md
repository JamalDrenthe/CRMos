# EER Tariefbescherming (EEA Rate Protection)

Geïmplementeerd in `telephony/service/src/cost/eeaRateProtection.ts` en geverifieerd via unit tests (`telephony.test.ts`).

## Financieel Risico
Het voordelige EER-tarief bij Twilio hangt af van de **herkomstclassificatie van het Caller ID**, niet alleen van de serverlocatie in `europe-west4`:
- **NL mobiel vanuit EER:** `$0,0201 / minuut` (`$72,36` per 60 uur)
- **NL mobiel buiten EER-classificatie:** `$0,2723 / minuut` (`$980,28` per 60 uur — ruim 13x duurder)

## Verplichte Validatie vóór elk Gesprek
1. Strikt E.164 formaat (`^\+[1-9]\d{7,14}$`).
2. Caller ID staat op de geautoriseerde `allowedCallerIds`-lijst van de organisatie.
3. Herkomstclassificatie is `eea` (EU + IS/LI/NO). Zonder EER-classificatie wordt het gesprek standaard **geblokkeerd** tenzij een expliciete beheerders-override actief is.
4. Verwacht tarief (`lookupEstimatedRate`) mag `max_cost_per_minute` niet overschrijden.

## Productievalidatie
Controleer na het eerste live testgesprek in de echte Twilio facturatie (niet alleen SIP 200 OK) dat het EER-tarief daadwerkelijk is toegepast.
