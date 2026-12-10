# FinOps & Cloud Cost Estimation

Controleer altijd actuele tarieven via https://cloud.google.com/products/calculator vóór provisioning.

## Basis Google Cloud Infrastructuur (`europe-west4`, indicatief per maand)
- **Compute Engine `e2-standard-2` (24/7):** ~$55 – $65 USD/maand (lager bij 1-jaars CUD)
- **50 GB Balanced Persistent Disk (`pd-balanced`):** ~$5,50 USD/maand
- **Static External IPv4 (gekoppeld aan draaiende VM):** ~$3,65 USD/maand
- **Snapshots (7 daily + 4 weekly, incrementeel):** ~$2 – $5 USD/maand
- **Secret Manager / Artifact Registry / Logging / Monitoring:** ~$2 – $10 USD/maand
- **Totaal basis GCP (excl. egress/TURN/AI):** ~**€60 – €85 / maand** (binnen €100 voorgesteld budget)

## Netwerk & Opslag (per actief gesprek)
- **Audio codec bandbreedte (2 legs: WebRTC Opus ~40 kbps + Twilio PCMA ~87 kbps incl. RTP/UDP/IP overhead):** ~127 kbps (~0,95 MB/minuut per gesprek, x2 bij TURN relay).
- **Opnameopslag (mono/stereo Opus/MP3 na FFmpeg @ 32–64 kbps):** ~0,24 – 0,48 MB/minuut (~14 – 29 MB/beluur).

## Twilio Externe Belkosten Scenario's (EER-tarief: NL mobiel `$0,0201/min`, NL vast `$0,0139/min`)
| Agents | 30 uur/agent (Mobiel) | 60 uur/agent (Mobiel) | 100 uur/agent (Mobiel) | 160 uur/agent (Mobiel) |
|---|---|---|---|---|
| 1 agent | $36,18 | $72,36 | $120,60 | $192,96 |
| 5 agents | $180,90 | $361,80 | $603,00 | $964,80 |
| 10 agents | $361,80 | $723,60 | $1.206,00 | $1.929,60 |
| 25 agents | $904,50 | $1.809,00 | $3.015,00 | $4.824,00 |
| 50 agents | $1.809,00 | $3.618,00 | $6.030,00 | $9.648,00 |
| 100 agents | $3.618,00 | $7.236,00 | $12.060,00 | $19.296,00 |

*Opmerking: Onderscheid geregistreerde agents vs. gelijktijdig actieve agents; schaal VM pas op basis van bewezen SIPp capaciteitstests.*
