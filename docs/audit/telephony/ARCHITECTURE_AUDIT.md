# Architecture Audit

- **Conform:** React 19 + TS, Node.js + TS Telephony Service, Asterisk PJSIP/ARI configs, Twilio Elastic SIP Trunking (geen Programmable Voice), Terraform GCP Compute Engine (`e2-standard-2`), Docker Compose, Secret Manager, Firestore + Firebase Auth.
- **Afwijkingen / Open Gaps:** `sip.js` ontbreekt in `package.json`; `firebase-admin` ontbreekt nog in `telephony/service/package.json` voor live Storage upload & ID-token verificatie; Whisper/Gemini AI worker nog niet geïmplementeerd.
