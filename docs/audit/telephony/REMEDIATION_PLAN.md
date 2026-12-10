# Remediation Plan

## P0 — Critical Production Blockers
1. **REM-001 (P0 — Agent/Dev):** Installeer `sip.js` en bouw een echte route-persistente WebRTC softphone + Power Dialer UI in CRMos frontend.
2. **REM-002 (P0 — Agent/Dev):** Voeg `firebase-admin` toe aan `telephony/service` voor live Firebase Auth ID-token verificatie, Firestore `resolveContact`, Firestore-transacties voor budgetreservering, en ARI WebSocket event loop.
3. **REM-003 (P0 — Projecteigenaar):** Authenticeer `gcloud` + `terraform`, keur €100/mnd GCP budget goed, en voer `terraform apply` uit voor `crmos-telephony-prod-01`.
4. **REM-004 (P0 — Projecteigenaar):** Configureer Twilio Elastic SIP Trunk (17 stappen), Cloudflare DNS (`telephony/sip/trunk` DNS Only), Secret Manager waarden, en valideer EER-tarief op echte Twilio factuur.

## P1 — High Priority
5. **REM-005 (P1 — Agent/Dev):** Implementeer FFmpeg transcoding + Firebase Storage uploader in `RecordingPipelineWorker` + signed-URL audio-player in `/contact-center/recordings`.
6. **REM-006 (P1 — Agent/Dev):** Voeg beltijden-check (NL Telecommunicatiewet) en DNC-register toe, plus CSV/Excel bulk-import voor Bellijsten.
7. **REM-007 (P1 — Projecteigenaar + Dev):** Voer SIPp capaciteitstest (1–50 calls) en 1 staging restoretest uit.
