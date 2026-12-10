# SIP Provider Adapter Architecture

Geïmplementeerd in `telephony/service/src/providers/sipTrunkProvider.ts`.

## Architectuurprincipe
- **Asterisk** verzorgt altijd het opzetten, bridgen, opnemen en beëindigen van gesprekken via PJSIP/ARI.
- De **Provider Adapter** beheert trunk-configuratie, routering (`PJSIP/<e164>@<endpoint>`), provider health, tariefmodellen en gebruiksreconciliatie.
- De Twilio Programmable Voice Calls API wordt **nooit** gebruikt voor outbound gesprekken.

## Geïmplementeerde & Voorbereide Adapters
| Adapter | Status | Gebruik |
|---|---|---|
| `TwilioElasticSipProvider` | Geïmplementeerd | Primaire SIP provider (Model A & B) |
| `GenericSipProvider` | Geïmplementeerd | RFC 3261 BYO SIP Trunk (Model B) |
| `TelnyxSipProvider` | Voorbereid | Alternatieve EU SIP provider |
| `RedworksSipProvider` | Voorbereid | Nederlandse SIP provider |
| `CMComSipProvider` | Voorbereid | Nederlandse SIP provider |
| `DidwwSipProvider` | Voorbereid | Internationale DID/SIP provider |

## Multitenant Routing (`SipProviderRegistry`)
Wanneer een organisatie een eigen **Model B (BYO SIP Trunk)** configureert, krijgt die automatisch voorrang boven de centrale **Model A (CRMos Managed)** trunk, zonder wijzigingen aan Agent Workspace, Power Dialer of opnames.
