import { Link } from 'react-router-dom';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { WorkspaceDemoFrame } from '@/components/common/WorkspaceDemoFrame';
import {
  PublicPageShell,
  ScrollParallaxFrame,
  ScrollReveal,
  StaggerGroup,
  StaggerItem,
  TactileCard,
  TactilePress,
} from '@/components/motion/PublicMotion';
import { MapPin, Route, ClipboardCheck, PhoneCall, Users, ChevronRight } from 'lucide-react';

const steps = [
  {
    number: '01',
    icon: MapPin,
    title: 'Verdeel het werk',
    description:
      'Wijs een postcodegebied toe aan een collega. Zo weet iedereen wie waar op pad gaat.',
  },
  {
    number: '02',
    icon: Route,
    title: 'Plan je bezoek',
    description:
      'Zoek een adres op de kaart en bekijk de route ernaartoe.',
  },
  {
    number: '03',
    icon: ClipboardCheck,
    title: 'Leg de afspraak vast',
    description:
      'Noteer hoe het bezoek ging. Je collega ziet bij het volgende contact wat er is afgesproken.',
  },
];

const connections = [
  {
    icon: MapPin,
    title: 'Gebiedsindeling per postcode',
    desc: 'Wijs regio’s en straten overzichtelijk toe aan buitendienstmedewerkers en voorkom dubbele bezoeken.',
  },
  {
    icon: PhoneCall,
    title: 'Directe opvolging door het belteam',
    desc: 'Adressen met status niet thuis of vervolgafspraak zijn direct zichtbaar voor telefonische opvolging in hetzelfde overzicht.',
  },
  {
    icon: Users,
    title: 'Gedeelde contacthistorie',
    desc: 'Alle notities, bezoekstatussen en afspraken worden vastgelegd in het centrale klant- en relatiebeheer.',
  },
];

export function DataIntelligencePage() {
  return (
    <PublicPageShell>
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* Hero Section */}
        <section className="relative overflow-x-clip border-b border-border/50 pt-14 pb-16 sm:pt-20 sm:pb-24 bg-gradient-to-b from-background via-muted/20 to-background">
          <div
            aria-hidden="true"
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[min(640px,100%)] h-[280px] bg-primary/[0.07] blur-[140px] rounded-full pointer-events-none -z-10"
          />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <StaggerGroup immediate stagger={0.07} delayChildren={0.02} className="max-w-3xl space-y-6">
              <StaggerItem>
                <span className="enterprise-eyebrow">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
                  <span>Werkgebieden · Field Sales &amp; Adresbeheer</span>
                </span>
              </StaggerItem>

              <StaggerItem>
                <h1 className="text-[clamp(2.125rem,1.25rem+3.4vw,4.25rem)] font-bold tracking-[-0.03em] leading-[1.06] text-foreground text-balance">
                  Met je team op pad
                </h1>
              </StaggerItem>

              <StaggerItem>
                <p className="max-w-2xl text-base sm:text-xl text-muted-foreground leading-relaxed">
                  Op de kaart zie je welke adressen bij jouw werkgebied horen en waar je nog langs wilt gaan.
                </p>
              </StaggerItem>

              <StaggerItem className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3.5">
                <TactilePress className="w-full sm:w-auto">
                  <Button asChild size="lg" className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium shadow-md shadow-primary/20">
                    <Link to="/register" className="inline-flex items-center gap-1.5">
                      <span>Vraag toegang aan</span>
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  </Button>
                </TactilePress>
                <TactilePress className="w-full sm:w-auto">
                  <Button asChild size="lg" variant="outline" className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium">
                    <Link to="/solutions?tab=field-sales">
                      Meer over de buitendienst
                    </Link>
                  </Button>
                </TactilePress>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* Three Practical Steps */}
        <section className="py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
            <ScrollReveal className="max-w-2xl space-y-3">
              <span className="text-xs font-semibold uppercase tracking-[0.06em] text-primary">
                Werkwijze in drie stappen
              </span>
              <h2 className="text-[clamp(1.625rem,1.2rem+1.6vw,2.5rem)] font-bold tracking-[-0.02em] text-foreground">
                Van postcodeverdeling tot vastgelegde afspraak
              </h2>
            </ScrollReveal>

            <StaggerGroup stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <StaggerItem key={step.title} className="flex min-w-0">
                    <TactileCard
                      className="enterprise-surface enterprise-surface-interactive rounded-3xl p-6 sm:p-7 w-full"
                      innerClassName="space-y-4"
                    >
                      <article className="space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                            <Icon aria-hidden="true" className="h-5 w-5" />
                          </div>
                          <span className="text-xs font-mono font-bold text-muted-foreground tabular-nums">
                            {step.number}
                          </span>
                        </div>
                        <h3 className="text-xl font-semibold tracking-tight text-foreground">
                          {step.title}
                        </h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {step.description}
                        </p>
                      </article>
                    </TactileCard>
                  </StaggerItem>
                );
              })}
            </StaggerGroup>
          </div>
        </section>

        {/* Real Anonymized Offline Workspace Demo */}
        <section className="border-t border-border/50 bg-muted/20 py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-8">
            <ScrollReveal className="max-w-2xl space-y-3">
              <span className="enterprise-eyebrow">Werkruimte-overzicht</span>
              <h2 className="text-[clamp(1.5rem,1.15rem+1.5vw,2.25rem)] font-bold tracking-[-0.02em] text-foreground">
                Eén overzicht voor werkgebieden en bezoekstatussen
              </h2>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                Bekijk hieronder een geanonimiseerde offline demo-weergave van de werkgebiedenmodule binnen CRMos.
              </p>
            </ScrollReveal>

            <ScrollParallaxFrame>
              <WorkspaceDemoFrame
                windowTitle="CRMos Werkruimte · Werkgebieden"
                imageSrc="/demo-screenshots/workspace-territories.webp"
                imageAlt="Offline demo-weergave van het CRMos werkgebiedenoverzicht met synthetische voorbeeldregio’s en adresstatussen."
                caption="Tabeloverzicht van werkgebieden, postcodes en vastgelegde bezoekstatussen binnen de geïsoleerde demo."
              />
            </ScrollParallaxFrame>
          </div>
        </section>

        {/* Connected with CRMos */}
        <section className="border-t border-border/50 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-10">
            <ScrollReveal className="max-w-2xl space-y-3">
              <h2 className="text-[clamp(1.5rem,1.15rem+1.5vw,2.25rem)] font-bold tracking-[-0.02em] text-foreground">
                Direct verbonden met buitendienst, belteam en CRM
              </h2>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                Werkgebieden zijn geen losse kaarttool, maar onderdeel van hetzelfde CRMos-dossier.
              </p>
            </ScrollReveal>

            <StaggerGroup stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {connections.map((item) => {
                const Icon = item.icon;
                return (
                  <StaggerItem key={item.title} className="flex min-w-0">
                    <TactileCard
                      className="enterprise-surface enterprise-surface-interactive rounded-2xl p-6 w-full"
                      innerClassName="space-y-3"
                    >
                      <article className="space-y-3">
                        <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                          <Icon aria-hidden="true" className="h-4 w-4" />
                        </div>
                        <h3 className="text-base font-semibold text-foreground">{item.title}</h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
                      </article>
                    </TactileCard>
                  </StaggerItem>
                );
              })}
            </StaggerGroup>
          </div>
        </section>
      </main>

      <Footer />
    </PublicPageShell>
  );
}
