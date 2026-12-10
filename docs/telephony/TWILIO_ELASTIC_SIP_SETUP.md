# Twilio Elastic SIP Trunking Setup — CRMos V1.1

## Architectuurkeuze
CRMos gebruikt **Twilio Elastic SIP Trunking** uitsluitend als externe PSTN-telecomprovider tussen **Asterisk PBX** en het openbare telefoonnetwerk. **Twilio Programmable Voice**, Twilio Voice JS SDK, Flex, Studio, TaskRouter en Twilio Call Recording worden expliciet **niet** gebruikt.

```text
CRMos Agent Workspace (React 19 + SIP.js + WebRTC/WSS)
        |
Asterisk PBX / PJSIP (DTLS-SRTP <-> SIP TLS/SRTP)
        |
Twilio Elastic SIP Trunk (<trunk-name>.pstn.twilio.com)
        |
PSTN (Klant mobiel / vast)
```

## Termination (Uitgaand — Prioriteit 1)
- **Termination URI:** `<trunk-name>.pstn.twilio.com` (geen `SIP REGISTER` nodig).
- **Authenticatie:** IP Access Control List (statisch GCP IPv4-adres) + optionele SIP Credential List.
- **Transport & Media:** SIP over TLS (TCP 5061) + SDES SRTP (`media_encryption_optimistic=no`).
- **Health Checks:** SIP `OPTIONS` elke 30s (`qualify_frequency=30`), DNS-gebaseerde failover via Twilio EU edges (Frankfurt/Dublin).
- **Nummerformaat:** Strikt E.164 (`+316...`, `+3120...`).

## Origination (Inkomend — Prioriteit 2)
- Configureer `sip:trunk.crmos.one:5061;transport=tls` als Origination URI richting Asterisk (`context=from-twilio`).
- Asterisk routeert inkomende oproepen via Stasis ARI naar de juiste CRMos-organisatie, wachtrij of voicemail.

## Referenties
- https://www.twilio.com/docs/sip-trunking
- https://www.twilio.com/docs/sip-trunking/sending-sip-to-twilio-best-practices
