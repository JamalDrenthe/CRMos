# SIP Provider Migration Guide

Dankzij de `SipTrunkProvider` adapterarchitectuur (`telephony/service/src/providers/sipTrunkProvider.ts`) blijft CRMos volledig provideronafhankelijk.

## Overstappen naar Telnyx, Redworks, CM.com of DIDWW
1. Voeg een nieuw PJSIP endpoint-blok toe in `telephony/asterisk/config/pjsip.conf` met de Termination URI, TLS/SRTP-instellingen en IP ACL van de nieuwe provider.
2. Voeg de IP-ranges van de nieuwe provider toe aan `twilio_signaling_cidrs` (of een aparte firewallregel) in Terraform.
3. Registreer een nieuwe `SipTrunkConfig` (bijv. `providerType: 'telnyx_sip'`) in `SipProviderRegistry` met een lagere `priority` (hogere voorkeur).
4. Voer de gecontroleerde pre-call en live testgesprekken uit en controleer de facturatie.

**Geen aanpassingen nodig** in React Agent Workspace, Power Dialer, Bellijsten, opnamepipeline of Firestore-structuur.
