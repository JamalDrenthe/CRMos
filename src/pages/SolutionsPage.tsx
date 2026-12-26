import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { WorkspaceDemoFrame } from '@/components/common/WorkspaceDemoFrame';
import {
  ENTERPRISE_EASE,
  PublicPageShell,
  ScrollParallaxFrame,
  ScrollReveal,
  StaggerGroup,
  StaggerItem,
  TACTILE_SPRING,
  TactileCard,
  TactilePress,
} from '@/components/motion/PublicMotion';
import { cn } from '@/lib/utils';
import {
  MapPin,
  PhoneCall,
  UserCheck,
  TrendingUp,
  Workflow,
  ChevronRight,
  CheckCircle2,
  X,
  Check,
} from 'lucide-react';

const VALID_TABS = ['field-sales', 'callcenter', 'recruitment', 'revenue', 'automation'] as const;
type DisciplineId = (typeof VALID_TABS)[number];

export function SolutionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const rawTab = searchParams.get('tab');
  const initialTab: DisciplineId =
    rawTab && (VALID_TABS as readonly string[]).includes(rawTab)
      ? (rawTab as DisciplineId)
      : 'field-sales';
  const [activeTab, setActiveTab] = useState<DisciplineId>(initialTab);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab && (VALID_TABS as readonly string[]).includes(tab)) {
      setActiveTab(tab as DisciplineId);
    }
  }, [searchParams]);

  const handleTabChange = (key: DisciplineId) => {
    setActiveTab(key);
    setSearchParams({ tab: key }, { replace: true });
  };

  const disciplines = [
    {
      id: 'field-sales' as const,
      title: 'Field Sales & Deur-tot-Deur',
      shortTitle: 'Field Sales',
      subtitle: 'Bezoeken plannen en bestellingen opnemen',
      icon: MapPin,
      badge: 'Buitendienst & D2D',
      description:
        'Volledig overzicht over buitendienstteams, gebiedsindeling op postcodeniveau, snelle mobiele verkoopflows en directe orderregistratie aan de deur met digitale handtekening.',
      demoWindowTitle: 'CRMos Werkruimte · Werkgebieden & Buitendienst',
      demoImageSrc: '/demo-screenshots/workspace-territories.webp',
      demoImageAlt:
        'Offline demo-weergave van de CRMos werkgebieden-werkruimte met synthetische voorbeeldregio’s en adresstatussen.',
      demoCaption:
        'Overzicht van toegewezen regio’s, postcodes en bezoekstatussen in één centrale werkruimte.',
      features: [
        {
          name: 'Werkgebieden verdelen',
          desc: 'Wijs wijken en straten visueel toe aan vertegenwoordigers en voorkom overlap of conflicten.',
        },
        {
          name: 'Mobiele Deur-tot-Deur Verkoopflows',
          desc: 'Overzichtelijke intakeformulieren voor iPad en mobiel met directe digitale handtekening en SEPA-validatie.',
        },
        {
          name: 'Directe Bezoekregistratie',
          desc: 'Leg direct statussen vast zoals "Niet thuis", "Geen interesse" of "Sale gesloten" met GPS-tijdstempels.',
        },
        {
          name: 'Commissies & Prestatierapporten',
          desc: 'Automatische bonusberekening per gesloten deal, team en verkoopcampagne.',
        },
      ],
      advantages:
        'Elk bezoek aan de deur wordt direct vastgelegd. Niet-thuis adressen stromen automatisch door naar het belteam.',
      benefits:
        'Geen administratieve rompslomp aan het eind van de dag. Je weet direct welke straten zijn bezocht en welke deals zijn getekend.',
    },
    {
      id: 'callcenter' as const,
      title: 'Callcenter & Telemarketing',
      shortTitle: 'Callcenter',
      subtitle: 'Belcampagnes, interactieve belscripts en agentbeheer',
      icon: PhoneCall,
      badge: 'Contact Center & Bellen',
      description:
        'Campagnebeheer, interactieve belscripts met bezwaarafhandeling, realtime agent-monitoring en directe koppeling naar buitendienstnotities.',
      demoWindowTitle: 'CRMos Werkruimte · Belscripts (Pitch Flows)',
      demoImageSrc: '/demo-screenshots/workspace-pitch-flows.webp',
      demoImageAlt:
        'Offline demo-weergave van de CRMos belscripts (Pitch Flows) met voorbeeldstappen en bezwaarafhandeling.',
      demoCaption:
        'Interactieve belscripts met vertakkingen, gespreksstappen en directe aansluiting op campagnes.',
      features: [
        {
          name: 'Campagnes & Belijsten',
          desc: 'Importeer leads, filter op doelgroep en wijs batches automatisch toe aan beschikbare telemarketeers.',
        },
        {
          name: 'Belscripts',
          desc: 'Dynamische scripts met doorklik-scenario’s en gerichte bezwaarafhandeling tijdens het telefoongesprek.',
        },
        {
          name: 'Gespreksnotities & Terugbelacties',
          desc: 'Eenvoudige gespreksstatussen, geplande terugbelherinneringen en directe notities bij het contactprofiel.',
        },
        {
          name: 'Resultaten per medewerker',
          desc: 'Volg gespreksduur, bereikratio’s, conversiepercentages en productiviteit per medewerker.',
        },
      ],
      advantages:
        'Telefonische acquisitie en buitendienstcommunicatie delen exact hetzelfde klant- en contactdossier.',
      benefits:
        'Telemarketeers weten exact wat er aan de deur is besproken, wat leidt tot betere gesprekken en een hogere conversie.',
    },
    {
      id: 'recruitment' as const,
      title: 'Werving en selectie',
      shortTitle: 'Werving',
      subtitle: 'Van eerste sollicitatie tot aanname',
      icon: UserCheck,
      badge: 'Werving & Selectie',
      description:
        'Kandidaatpijplijnen van eerste sollicitatie tot plaatsing, cv-beheer, vacatures en directe doorstroom naar actieve verkoopteams.',
      demoWindowTitle: 'CRMos Werkruimte · Kandidaten & ATS',
      demoImageSrc: '/demo-screenshots/workspace-recruitment.webp',
      demoImageAlt:
        'Offline demo-weergave van de CRMos kandidatenpijplijn met voorbeeldfasen Nieuw, Screening, Interview, Aanbod en Aangenomen.',
      demoCaption:
        'Visueel kandidaatoverzicht per sollicitatiefase, gekoppeld aan vacatures en vaardigheden.',
      features: [
        {
          name: 'Sollicitaties volgen',
          desc: 'Verplaats kandidaten overzichtelijk door fasen: Sourcing, Screening, Gesprek, Aanbod en Aangenomen.',
        },
        {
          name: 'CV- & Profielbeheer',
          desc: 'Centrale opslag van vaardigheden, gewenst salaris, ervaring en documenten.',
        },
        {
          name: 'Vacatures & Opdrachtgevers',
          desc: 'Koppel vacatures aan opdrachtgevers en match kandidaten op basis van relevante verkoopvaardigheden.',
        },
        {
          name: 'Directe Doorstroom naar Sales',
          desc: 'Geef een nieuwe collega toegang tot een belcampagne of werkgebied.',
        },
      ],
      advantages:
        'Het volledige sollicitatieproces verloopt binnen dezelfde werkomgeving als de dagelijkse salesoperatie.',
      benefits:
        'Nieuwe collega’s zien aan welke campagne ze meewerken.',
    },
    {
      id: 'revenue' as const,
      title: 'Van sollicitatie naar eerste verkoop',
      shortTitle: 'Nieuwe medewerkers',
      subtitle: 'Van werving tot gerealiseerde verkoopmarge',
      icon: TrendingUp,
      badge: 'Verbonden Keten',
      description:
        'De directe link tussen personeel en omzet: van sollicitant naar opgeleide agent, actieve campagne-inzet tot getekende contracten en gerealiseerde marge.',
      demoWindowTitle: 'CRMos Werkruimte · Overzichtsdashboard',
      demoImageSrc: '/demo-screenshots/workspace-dashboard.webp',
      demoImageAlt:
        'Offline demo-weergave van het CRMos werkoverzichtsdashboard met voorbeelddata voor verkoop, buitendienst, werving en contactcenter.',
      demoCaption:
        'Gecombineerd werkoverzicht waarin verkoop, buitendienst, werving en contactcenter samenkomen.',
      features: [
        {
          name: 'Kandidaat Activeren als Agent',
          desc: 'Zodra iemand is aangenomen, worden inlogrechten, belprofiel en werkgebied direct geactiveerd.',
        },
        {
          name: 'Campagnetoewijzing & Targets',
          desc: 'Wijs de agent toe aan een buitendienst- of callcentercampagne met gekoppelde verkoopdoelen.',
        },
        {
          name: 'Prestaties & Gesloten Deals',
          desc: 'Elke gesloten deal wordt direct geregistreerd onder de verkoper en zijn wervingsbron.',
        },
        {
          name: 'Kosten versus Opbrengst',
          desc: 'Zie exact wat een nieuwe medewerker aan werving kostte versus de omzet die hij maandelijks genereert.',
        },
      ],
      advantages:
        'Werving en commerciële uitvoering zijn direct met elkaar verbonden in plaats van twee gescheiden werelden.',
      benefits:
        'Inzicht in welke recruiters of wervingskanalen de meest productieve en winstgevende verkopers aanleveren.',
    },
    {
      id: 'automation' as const,
      title: 'Workflows & Automatisering',
      shortTitle: 'Automations',
      subtitle: 'Minder handwerk, snellere opvolging',
      icon: Workflow,
      badge: 'Automatisering',
      description:
        'Geautomatiseerde statusovergangen, taken, herinneringen en directe data-uitwisseling via webhooks en REST API’s.',
      demoWindowTitle: 'CRMos Werkruimte · Workflows & Automatisering',
      demoImageSrc: '/demo-screenshots/workspace-workflows.webp',
      demoImageAlt:
        'Offline demo-weergave van de CRMos workflows-werkruimte met voorbeeldtriggers en geautomatiseerde opvolgacties.',
      demoCaption:
        'Overzicht van actieve triggers, opvolgtaken en statusovergangen tussen afdelingen.',
      features: [
        {
          name: 'Trigger-gebaseerde Acties',
          desc: 'Stuur automatisch een bevestiging na een positief verkoopgesprek of maak een follow-up taak aan.',
        },
        {
          name: 'Slimme Lead Distributie',
          desc: 'Verdeel binnengekomen leads automatisch op basis van postcodegebied of beschikbaarheid van agents.',
        },
        {
          name: 'Statusovergangen & Notificaties',
          desc: 'Houd teamleiders direct op de hoogte bij grote deals of behaalde weektargets.',
        },
        {
          name: 'Open API & Webhooks',
          desc: 'Koppel eenvoudig met je boekhoudpakket, VOIP-centrale of e-mailsoftware.',
        },
      ],
      advantages:
        'Terugkerende administratieve handelingen worden automatisch uitgevoerd op de achtergrond.',
      benefits:
        'Geen vertraging tussen buitendienst en binnendienst, minder menselijke fouten en meer tijd voor verkopen.',
    },
  ];

  const currentDiscipline = disciplines.find((d) => d.id === activeTab) || disciplines[0];

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % disciplines.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + disciplines.length) % disciplines.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = disciplines.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      handleTabChange(disciplines[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <PublicPageShell>
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* ===================================================================== */}
        {/* HERO: SOLUTIONS HEADER */}
        {/* ===================================================================== */}
        <section className="relative overflow-x-clip pt-14 pb-16 sm:pt-20 sm:pb-24 border-b border-border/50 bg-gradient-to-b from-background via-muted/20 to-background">
          <div
            aria-hidden="true"
            className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(640px,100%)] h-[300px] bg-primary/[0.07] blur-[140px] rounded-full pointer-events-none -z-10"
          />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
            <StaggerGroup immediate stagger={0.07} delayChildren={0.02}>
              <StaggerItem>
                <div className="enterprise-eyebrow mb-6">
                  <CRMosLogo size="xs" showText={false} />
                  <span>Oplossingen &amp; Disciplines</span>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <span className="text-primary">Eén verbonden werkomgeving</span>
                </div>
              </StaggerItem>

              <StaggerItem>
                <h1 className="text-[clamp(2.125rem,1.25rem+3.4vw,4.25rem)] font-bold tracking-[-0.03em] text-foreground max-w-4xl mx-auto leading-[1.06] text-balance">
                  Drie disciplines.{' '}
                  <span className="text-muted-foreground font-semibold">
                    Eén verbonden platform.
                  </span>
                </h1>
              </StaggerItem>

              <StaggerItem>
                <p className="mt-6 text-base sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed text-balance">
                  CRMos brengt field sales (zoals Salesdock), callcenters (zoals LeadDesk) en recruitment (zoals Recruit CRM)
                  samen in één centrale werkomgeving. Van eerste kandidaat tot getekende deal.
                </p>
              </StaggerItem>

              {/* Accessible Segmented Discipline Switcher */}
              <StaggerItem className="mt-10 max-w-full overflow-x-auto no-scrollbar pb-1">
                <div
                  role="tablist"
                  aria-label="Kies een CRMos discipline"
                  className="inline-flex items-center gap-1.5 p-1.5 rounded-full bg-muted/70 border border-border/60 backdrop-blur-lg"
                >
                  {disciplines.map((item, idx) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          tabRefs.current[idx] = el;
                        }}
                        id={`solution-tab-${item.id}`}
                        role="tab"
                        type="button"
                        aria-selected={isActive}
                        aria-controls={`solution-panel-${item.id}`}
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => handleTabChange(item.id)}
                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                        className={cn(
                          'relative inline-flex min-h-[44px] shrink-0 items-center gap-2 px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98]',
                          isActive
                            ? 'text-foreground font-semibold'
                            : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
                        )}
                      >
                        {isActive &&
                          (prefersReducedMotion ? (
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/80"
                            />
                          ) : (
                            <motion.span
                              layoutId="solutions-tab-pill"
                              transition={TACTILE_SPRING}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/80"
                            />
                          ))}
                        <Icon aria-hidden="true" className="relative z-10 h-4 w-4 shrink-0" />
                        <span className="relative z-10">{item.shortTitle}</span>
                      </button>
                    );
                  })}
                </div>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* ACTIVE DISCIPLINE DEEP-DIVE */}
        {/* ===================================================================== */}
        <section className="py-16 sm:py-24">
          <div
            role="tabpanel"
            id={`solution-panel-${currentDiscipline.id}`}
            aria-labelledby={`solution-tab-${currentDiscipline.id}`}
            className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              {/* Left Column: Context & Features */}
              <div className="lg:col-span-6 min-w-0">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={currentDiscipline.id}
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                    transition={{ duration: 0.34, ease: ENTERPRISE_EASE }}
                    className="space-y-6"
                  >
                    <div className="space-y-3">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                        <currentDiscipline.icon aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>{currentDiscipline.badge}</span>
                      </div>
                      <h2 className="text-[clamp(1.75rem,1.25rem+1.8vw,2.75rem)] font-bold tracking-[-0.025em] text-foreground leading-tight">
                        {currentDiscipline.title}
                      </h2>
                      <p className="text-sm sm:text-base font-medium text-primary">
                        {currentDiscipline.subtitle}
                      </p>
                      <p className="text-sm sm:text-base text-muted-foreground leading-relaxed pt-1">
                        {currentDiscipline.description}
                      </p>
                    </div>

                    {/* Features Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                      {currentDiscipline.features.map((feature) => (
                        <TactileCard
                          key={feature.name}
                          className="enterprise-surface enterprise-surface-interactive p-4 rounded-2xl min-w-0"
                          innerClassName="space-y-1.5"
                        >
                          <h3 className="flex items-start gap-2 text-foreground font-semibold text-sm">
                            <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span>{feature.name}</span>
                          </h3>
                          <p className="text-xs text-muted-foreground leading-relaxed pl-6">
                            {feature.desc}
                          </p>
                        </TactileCard>
                      ))}
                    </div>

                    {/* Advantages & Benefits Box */}
                    <TactileCard
                      interactive={false}
                      className="enterprise-surface rounded-2xl p-5 sm:p-6"
                      innerClassName="space-y-4"
                    >
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-[0.06em] text-primary">
                          Wat dit brengt in de praktijk
                        </span>
                        <p className="text-sm text-foreground/90 mt-1.5 leading-relaxed">
                          {currentDiscipline.advantages}
                        </p>
                      </div>
                      <div className="border-t border-border/50 pt-4">
                        <span className="text-xs font-semibold uppercase tracking-[0.06em] text-emerald-700 dark:text-emerald-400">
                          Direct resultaat voor het team
                        </span>
                        <p className="text-sm text-foreground/90 mt-1.5 leading-relaxed">
                          {currentDiscipline.benefits}
                        </p>
                      </div>
                    </TactileCard>

                    {/* CTAs */}
                    <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                      <TactilePress className="w-full sm:w-auto">
                        <Button
                          size="lg"
                          onClick={() => navigate('/register')}
                          className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium gap-1.5 shadow-md shadow-primary/20"
                        >
                          <span>Vraag toegang aan</span>
                          <ChevronRight aria-hidden="true" className="h-4 w-4" />
                        </Button>
                      </TactilePress>
                      <TactilePress className="w-full sm:w-auto">
                        <Button
                          size="lg"
                          variant="outline"
                          onClick={() => navigate('/compare')}
                          className="w-full sm:w-auto min-h-[48px] rounded-full px-6 text-sm font-medium"
                        >
                          <span>Bekijk vergelijking</span>
                        </Button>
                      </TactilePress>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Right Column: Real Anonymized Offline Workspace Screenshot */}
              <div className="lg:col-span-6 lg:sticky lg:top-24 min-w-0">
                <ScrollParallaxFrame>
                  <WorkspaceDemoFrame
                    priority
                    windowTitle={currentDiscipline.demoWindowTitle}
                    imageSrc={currentDiscipline.demoImageSrc}
                    imageAlt={currentDiscipline.demoImageAlt}
                    caption={currentDiscipline.demoCaption}
                  />
                </ScrollParallaxFrame>
              </div>
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* WHY THE COMBINATION WORKS: THE VALUE PROPOSITION */}
        {/* ===================================================================== */}
        <section className="border-t border-border/50 bg-muted/20 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <ScrollReveal className="text-center max-w-3xl mx-auto mb-14 space-y-4">
              <span className="enterprise-eyebrow">
                <span>De waardepropositie</span>
              </span>
              <h2 className="text-[clamp(1.75rem,1.25rem+1.8vw,2.75rem)] font-bold tracking-[-0.025em] text-foreground text-balance leading-tight">
                Minder versnippering. Meer samenhang. Betere controle.
              </h2>
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                Niet simpelweg meer losse software, maar een samenhangende manier om je hele commerciële organisatie
                te laten werken.
              </p>
            </ScrollReveal>

            <StaggerGroup stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <StaggerItem className="flex min-w-0">
                <TactileCard className="enterprise-surface enterprise-surface-interactive p-7 rounded-3xl w-full" innerClassName="space-y-4">
                  <article className="space-y-4">
                    <div className="h-11 w-11 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-600 dark:text-red-400">
                      <X aria-hidden="true" className="h-5 w-5" />
                    </div>
                    <h3 className="text-xl font-bold tracking-tight text-foreground">Het Oude Model: Silo&apos;s</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Drie losse abonnementen: een wervingstool, een beltool en een sales CRM. Data raakt versnipperd,
                      leads raken kwijt tussen afdelingen en licentiekosten lopen op.
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>

              <StaggerItem className="flex min-w-0">
                <TactileCard className="enterprise-surface enterprise-surface-interactive p-7 rounded-3xl border-primary/45 ring-1 ring-primary/15 w-full" innerClassName="space-y-4">
                  <article className="space-y-4">
                    <div className="h-11 w-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                      <Check aria-hidden="true" className="h-5 w-5" />
                    </div>
                    <h3 className="text-xl font-bold tracking-tight text-foreground">Het CRMos Model: Hybride</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Eén centrale operationele omgeving waarin mensen, activiteiten, data en resultaten direct met elkaar
                      verbonden zijn. Van kandidaat tot omzet.
                    </p>
                    <p className="pt-1 text-xs font-semibold text-primary">
                      Je team ziet dezelfde afspraken
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>

              <StaggerItem className="flex min-w-0">
                <TactileCard className="enterprise-surface enterprise-surface-interactive p-7 rounded-3xl w-full" innerClassName="space-y-4">
                  <article className="space-y-4">
                    <div className="h-11 w-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                      <TrendingUp aria-hidden="true" className="h-5 w-5" />
                    </div>
                    <h3 className="text-xl font-bold tracking-tight text-foreground">Het Resultaat: Groei</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Minder administratieve overdrachten, snellere onboarding van verkopers en callcenter agents,
                      en direct realtime inzicht in de totale commerciële operatie.
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* BUILT FOR COMMERCIAL OPERATIONS */}
        {/* ===================================================================== */}
        <section className="py-20 sm:py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ScrollReveal className="text-center max-w-3xl mx-auto mb-12 space-y-3">
            <span className="enterprise-eyebrow uppercase text-[11px]">Doelgroepen</span>
            <h2 className="text-[clamp(1.625rem,1.2rem+1.6vw,2.5rem)] font-bold tracking-[-0.02em] text-foreground">
              Ontwikkeld voor commerciële organisaties
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              Ontwikkeld voor bedrijven met actieve buitendienstlopers, telefonische acquisitie en continue werving.
            </p>
          </ScrollReveal>

          <StaggerGroup stagger={0.055} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { title: 'Deur-tot-deur organisaties', desc: 'Directe verkoopteams met gebiedsindeling' },
              { title: 'Callcenters & Telemarketing', desc: 'Binnendienst met intensieve belcampagnes' },
              { title: 'Recruitmentbureaus', desc: 'Personeelsbemiddelaars en uitzendorganisaties' },
              { title: 'Commerciële dienstverleners', desc: 'B2B advies, consultancy en mediaverkoop' },
              { title: 'Hybride bureaus', desc: 'Organisaties die werving combineren met sales' },
            ].map((audience, i) => (
              <StaggerItem key={audience.title} className="flex min-w-0">
                <TactileCard
                  className="enterprise-surface enterprise-surface-interactive p-5 rounded-2xl text-left sm:text-center w-full min-w-0"
                  innerClassName="space-y-2.5"
                >
                  <div className="h-8 w-8 rounded-full bg-primary/10 text-primary sm:mx-auto flex items-center justify-center text-xs font-mono font-bold tabular-nums">
                    0{i + 1}
                  </div>
                  <h3 className="font-semibold text-sm text-foreground">{audience.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{audience.desc}</p>
                </TactileCard>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </section>

        {/* ===================================================================== */}
        {/* PRE-FOOTER CALL TO ACTION */}
        {/* ===================================================================== */}
        <section className="border-t border-border/50 bg-muted/15 py-20 text-center px-4 sm:px-6">
          <ScrollReveal className="max-w-3xl mx-auto space-y-6">
            <h2 className="text-[clamp(1.625rem,1.2rem+1.6vw,2.5rem)] font-bold tracking-[-0.02em] text-foreground text-balance">
              Ontdek hoe CRMos jouw commerciële operatie verbindt
            </h2>
            <p className="text-muted-foreground text-sm sm:text-base max-w-xl mx-auto">
              Vraag toegang aan voor je team of bekijk de pakketten.
            </p>
            <div className="flex flex-col sm:flex-row justify-center items-center gap-3.5 pt-2">
              <TactilePress className="w-full sm:w-auto">
                <Button
                  size="lg"
                  onClick={() => navigate('/register')}
                  className="w-full sm:w-auto min-h-[48px] rounded-full px-8 text-sm font-medium shadow-md shadow-primary/20"
                >
                  <span>Vraag toegang aan</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 ml-1" />
                </Button>
              </TactilePress>
              <TactilePress className="w-full sm:w-auto">
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => navigate('/pricing')}
                  className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium"
                >
                  <span>Bekijk prijzen</span>
                </Button>
              </TactilePress>
            </div>
          </ScrollReveal>
        </section>
      </main>

      <Footer hidePreFooter />
    </PublicPageShell>
  );
}
