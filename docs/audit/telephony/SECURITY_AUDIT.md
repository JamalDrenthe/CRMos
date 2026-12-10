# Deep Security Audit

## Opgeloste Bevindingen (Tijdens Deze Audit)
| Finding ID | Severity | Titel | Status |
|---|---|---|---|
| SEC-001 | Critical (P0) | Ontbrekende Bearer-authenticatie op `/api/v1/telephony/calls/authorize` en `/admin/drain` | **VERIFIED FIXED** (HTTP 401/403 integratietests) |
| SEC-002 | Critical (P0) | Client-supplied `resolvedDestinationE164` omzeilde nummerafscherming | **VERIFIED FIXED** (server-side `contactRefId` resolutie + 403 block) |
| SEC-003 | High (P1) | Ontbrekende Firestore emulator-tests voor `telephony_*` en `crm_call_lists` | **VERIFIED FIXED** (`scripts/test-firestore-rules.mjs`) |

## Openstaande Bevindingen
| Finding ID | Severity | Titel | Remediation |
|---|---|---|---|
| SEC-004 | Critical (P0) | Productie-entrypoint `server.ts` moet `firebase-admin` `verifyIdToken` en Firestore `resolveContact` injecteren | Voeg `firebase-admin` toe aan `telephony/service` vóór GCE deploy |
| SEC-005 | High (P1) | In-memory rate-limiting & idempotency cache in `server.ts` zijn niet persistent over herstarts | Verplaats naar Firestore/Redis vóór productie |
