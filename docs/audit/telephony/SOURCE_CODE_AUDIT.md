# Source Code Audit

- Mock/Stub scan uitgevoerd op `telephony/`, `src/pages/contact-center/`, `src/services/telephonyClient.ts`, `src/components/telephony/`.
- **Bevinding:** `src/pages/contact-center/AgentWorkspace.tsx:57-94` gebruikt nog een gesimuleerde `setInterval` call-timer en `window.location.href = tel:...` i.p.v. een echte SIP.js WebRTC softphone.
- **Positief:** Geen Twilio secrets, SIP-wachtwoorden of ARI-credentials gevonden in frontend, `VITE_*` variabelen of git commits.
