# Production Acceptance Tests — CRMos Telephony V1.1

Eerlijke status van de 28 acceptatiecriteria op basis van uitgevoerde verificaties:

| # | Test | Status | Toelichting |
|---|---|---|---|
| 1 | CRMos agent authenticatie | VERIFIED | Firebase Auth + Firestore rules emulator |
| 2 | SIP.js verbinding met Asterisk | NOT VERIFIED | Vereist gedeployde GCE Asterisk + WSS TLS |
| 3 | WebRTC audio twee richtingen | NOT VERIFIED | Vereist gedeployde GCE Asterisk + browser test |
| 4 | Asterisk ↔ Twilio Elastic SIP Trunk | NOT VERIFIED | Vereist Twilio account + GCE static IP |
| 5 | NL mobiel bellen | NOT VERIFIED | Vereist live PSTN + geautoriseerd testnummer |
| 6 | NL vast bellen | NOT VERIFIED | Vereist live PSTN + geautoriseerd testnummer |
| 7 | Zakelijk Caller ID weergave | NOT VERIFIED | Vereist live PSTN test |
| 8 | Werkelijke Twilio EER tarieven | NOT VERIFIED | Vereist Twilio Billing check na live test |
| 9 | Geen betaalde agent-leg bij Twilio | IMPLEMENTED | Architectuur gebruikt WebRTC ↔ Asterisk; live check na deploy |
| 10 | Lokale Asterisk opname | IMPLEMENTED | MixMonitor + ARI geconfigureerd; live check na deploy |
| 11 | Twilio Call Recording uit | NOT VERIFIED | Te bevestigen in Twilio Console |
| 12 | Opname naar Firebase Storage | PARTIALLY VERIFIED | `RecordingPipelineWorker` unit test geslaagd; live bucket na deploy |
| 13 | Geautoriseerd terugluisteren | NOT VERIFIED | Vereist live Storage + playback test |
| 14 | Hangup detectie | PARTIALLY VERIFIED | `PowerDialerEngine.handleHangup` getest; live ARI test na deploy |
| 15 | Power Dialer volgende lead | PARTIALLY VERIFIED | Unit test geslaagd; live ARI na deploy |
| 16 | Pauzeren stopt belpogingen | VERIFIED | `PowerDialerEngine` unit test |
| 17 | Meerdere agents gelijktijdig | PARTIALLY VERIFIED | Concurrency unit test geslaagd; loadtest na deploy |
| 18 | Geen dubbele leadreservering | VERIFIED | `PowerDialerEngine` unit test |
| 19 | Onbevoegde bestemmingen geblokkeerd | VERIFIED | Premium (0900) & US geblokkeerd in unit test |
| 20 | Kostenlimieten server-side | VERIFIED | `TelephonyCostProtectionEngine` unit test |
| 21 | Tenant-isolatie telefonie | VERIFIED | `firestore.rules` + emulator tests |
| 22 | Ongeldige Caller ID geweigerd | VERIFIED | `validateCallerIdForEeaProtection` unit test |
| 23 | Hoog non-EER tarief geblokkeerd | VERIFIED | Non-EER Caller ID geblokkeerd in unit test |
| 24 | Inkomend gesprek routering | IMPLEMENTED | `from-twilio` Stasis context; live test na deploy |
| 25 | Providerstoring zonder storm | IMPLEMENTED | Health check + pause; live test na deploy |
| 26 | Bestaande CRMos operationeel | VERIFIED | `tsc -b`, `npm run build`, `test:firestore-rules` geslaagd |
| 27 | Alternatieve SIP provider zonder rewrite | VERIFIED | `SipProviderRegistry` + `TelnyxSipProvider` unit test |
| 28 | Compliance-gate vóór bellen | VERIFIED | `complianceApproved=false` geblokkeerd in unit test |
