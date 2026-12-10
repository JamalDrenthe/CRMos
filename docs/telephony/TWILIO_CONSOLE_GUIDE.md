# Twilio Console Installatiehandleiding (Projecteigenaar)

Volg deze 17 stappen in de Twilio Console nadat het statische GCP IPv4-adres via Terraform is gereserveerd.

1. **Twilio account configureren:** Log in op https://console.twilio.com met 2FA actief en verifieer bedrijfs- en factuurgegevens.
2. **Elastic SIP Trunking openen:** Ga naar *Elastic SIP Trunking → Manage → Trunks*.
3. **Nieuwe SIP Trunk aanmaken:** Klik op *Create new SIP Trunk* (bijv. `crmos-nl-prod`).
4. **Termination URI configureren:** Stel onder *Termination* een unieke URI in, bijv. `crmos-nl.pstn.twilio.com`.
5. **IP Access Control Lists configureren:** Voeg uitsluitend het statische Google Cloud IPv4-adres van `crmos-telephony-prod-01` (`/32`) toe.
6. **Credential Lists (optioneel):** Maak alleen een Credential List aan indien dubbele authenticatie gewenst is; sla het wachtwoord op in Google Secret Manager (`crmos-twilio-sip-password-production`).
7. **Secure Trunking inschakelen:** Activeer *Secure Trunking* (verplicht TLS signalling + SRTP media).
8. **Nederlands nummer of Caller ID:** Schaf een Nederlands zakelijk nummer aan (referentie mobiel: `$7,70/maand`) of verifieer een zakelijk EER Caller ID.
9. **Nummer koppelen (Origination):** Koppel het nummer aan de trunk onder *Numbers* als inkomend verkeer gewenst is.
10. **Origination URI configureren:** Stel `sip:trunk.crmos.one:5061;transport=tls` in.
11. **Nederlandse bestemmingen toestaan:** Ga naar *Voice → Settings → Geo Permissions* en vink **Netherlands (+31)** aan.
12. **Internationale bestemmingen blokkeren:** Laat alle overige landen en high-risk bestemmingen **uitgeschakeld** (toll fraud preventie).
13. **Twilio Call Recording uitschakelen:** Zorg dat *Call Recording* op de SIP Trunk op **Disabled** staat (Asterisk neemt lokaal op voor `$0`).
14. **Betaalde add-ons uitschakelen:** Activeer geen Voice Insights, Conversation Intelligence of Twilio Transcription.
15. **Europese netwerklocatie:** Gebruik een Europese Edge (Frankfurt `frankfurt` of Dublin `dublin`) via DNS-koppeling en meet latency.
16. **Gecontroleerd testgesprek:** Voer 1 kort testgesprek uit naar een geautoriseerd NL mobiel en 1 naar een NL vast testnummer.
17. **Werkelijke facturatie controleren:** Verifieer in *Monitor → Logs → Calls* en *Billing → Usage* dat:
    - NL mobiel op het EER-tarief (`~$0,0201/min`) staat en **niet** op `$0,2723/min`,
    - er geen tweede betaalde agent-leg is gefactureerd,
    - opnamekosten `$0,00` zijn.

## Twilio Region vs. Twilio Edge
- **Twilio Edge** bepaalt het dichtstbijzijnde netwerkknooppunt voor SIP/RTP-verkeer (bijv. Frankfurt of Dublin voor lage latency richting `europe-west4`).
- **Twilio Region** (bijv. Ireland `ie1`) bepaalt waar API-verwerking en data-at-rest plaatsvinden. Controleer in de Twilio Console welke regionale Elastic SIP Trunking features voor jouw account beschikbaar zijn (https://www.twilio.com/docs/global-infrastructure/regional-sip-trunks).

## Gebruiksvoorwaarden & Compliance
Controleer vóór commerciële campagnes of multitenant dienstverlening (Model A) de Twilio Acceptable Use Policy, Telemarketing/Bel-me-niet/Recht-van-verzet-regels (Telecommunicatiewet) en Nederlandse Caller ID-verificatie-eisen.
