import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { crmosPlanPrices, formatCrmosPrice } from '@/lib/crmosPricing';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import {
  ENTERPRISE_EASE,
  PublicPageShell,
  ScrollReveal,
  StaggerGroup,
  StaggerItem,
  TACTILE_SPRING,
  TactileCard,
  TactilePress,
} from '@/components/motion/PublicMotion';
import { cn } from '@/lib/utils';
import { Check, X, ChevronRight } from 'lucide-react';

const VALID_COMPETITORS = ['all', 'salesdock', 'leaddesk', 'recruit-crm'] as const;
type CompetitorId = (typeof VALID_COMPETITORS)[number];

export function ComparePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const rawComp = searchParams.get('competitor');
  const initialComp: CompetitorId =
    rawComp && (VALID_COMPETITORS as readonly string[]).includes(rawComp)
      ? (rawComp as CompetitorId)
      : 'all';
  const [activeCompetitor, setActiveCompetitor] = useState<CompetitorId>(initialComp);

  useEffect(() => {
    const param = searchParams.get('competitor');
    if (param && (VALID_COMPETITORS as readonly string[]).includes(param)) {
      setActiveCompetitor(param as CompetitorId);
    } else if (!param) {
      setActiveCompetitor('all');
    }
  }, [searchParams]);

  const handleCompetitorChange = (id: CompetitorId) => {
    setActiveCompetitor(id);
    if (id === 'all') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ competitor: id }, { replace: true });
    }
  };

  const competitors = [
    {
      id: 'all' as const,
      name: 'Alles-in-Eén Overzicht',
      badge: 'Volledige Vergelijking',
      headline: 'Waarom 3 losse tools vervangen door CRMos?',
      summary:
        'In plaats van Salesdock voor buitendienst, LeadDesk voor belteams en Recruit CRM voor werving, brengt CRMos alle disciplines samen in één centrale database.',
    },
    {
      id: 'salesdock' as const,
      name: 'CRMos vs Salesdock',
      badge: 'Field Sales Alternatief',
      headline: 'CRMos versus Salesdock',
      summary:
        'Salesdock richt zich primair op verkoop aan de deur. Maar wat als je diezelfde verkopers ook wilt werven, onboarden en laten nabellen vanuit een callcenter? CRMos verbindt alles.',
    },
    {
      id: 'leaddesk' as const,
      name: 'CRMos vs LeadDesk',
      badge: 'Callcenter Alternatief',
      headline: 'CRMos versus LeadDesk',
      summary:
        'LeadDesk is een krachtige beltool, maar mist integratie met buitendienstverkoop aan de deur en interne recruitment. Met CRMos bellen, bezoeken en werven je teams vanuit één database.',
    },
    {
      id: 'recruit-crm' as const,
      name: 'CRMos vs Recruit CRM',
      badge: 'Recruitment Alternatief',
      headline: 'CRMos versus Recruit CRM',
      summary:
        'Recruit CRM stopt zodra een kandidaat is aangenomen. CRMos trekt de keten door: van kandidaat tot actieve sales agent, campagne-uitvoering en geregistreerde omzet.',
    },
  ];

  const comparisonRows = [
    {
      feature: 'Geïntegreerd CRM & Klantbeheer',
      crmos: true,
      salesdock: true,
      leaddesk: 'Beperkt (alleen contactlijsten)',
      recruitcrm: 'Beperkt (alleen ATS)',
    },
    {
      feature: 'Field Sales & Deur-tot-Deur (Gebiedsbeheer)',
      crmos: true,
      salesdock: true,
      leaddesk: false,
      recruitcrm: false,
    },
    {
      feature: 'Callcenter Workspace & Belscripts (Pitch Flows)',
      crmos: true,
      salesdock: false,
      leaddesk: true,
      recruitcrm: false,
    },
    {
      feature: 'Recruitment ATS & Kandidaatpijplijnen',
      crmos: true,
      salesdock: false,
      leaddesk: false,
      recruitcrm: true,
    },
    {
      feature: 'Recruitment to Revenue Keten',
      crmos: true,
      salesdock: false,
      leaddesk: false,
      recruitcrm: false,
    },
    {
      feature: 'Gamificatie, Streaks & Team Leaderboards',
      crmos: true,
      salesdock: 'Beperkt',
      leaddesk: 'Beperkt',
      recruitcrm: false,
    },
    {
      feature: 'Gegevens delen met je team',
      crmos: true,
      salesdock: false,
      leaddesk: false,
      recruitcrm: false,
    },
    {
      feature: 'Offerte & Productencatalogus',
      crmos: true,
      salesdock: true,
      leaddesk: false,
      recruitcrm: false,
    },
  ];

  const headToHead: Record<
    Exclude<CompetitorId, 'all'>,
    {
      crmosPoints: string[];
      otherTitle: string;
      otherIntro: string;
      otherPoints: string[];
    }
  > = {
    salesdock: {
      crmosPoints: [
        'Volledig field sales en deur-tot-deur gebiedsbeheer',
        'Inclusief ingebouwd callcenter voor nabellen van niet-thuis leads',
        'Inclusief recruitment module om continu nieuwe verkopers aan te trekken',
        'Geen extra connectors of API-abonnementen nodig',
      ],
      otherTitle: 'Salesdock Alleen',
      otherIntro:
        'Salesdock is een sterke nichetool voor buitendienstorders, maar heeft beperkingen voor groeiende organisaties:',
      otherPoints: [
        'Geen ingebouwd recruitment ATS voor werving van verkopers',
        'Geen softphone callcenter workspace of dynamische pitch flows',
        'Leads die niet thuis zijn moeten handmatig worden geëxporteerd naar beltools',
      ],
    },
    leaddesk: {
      crmosPoints: [
        'Volledig callcenter met dynamische pitch flows & bezwaarafhandeling',
        'Directe koppeling naar buitendienst voor afspraakbevestigingen',
        'Werving en selectie van telemarketeers direct in hetzelfde systeem',
        'Eenvoudige transparante prijzen zonder verborgen seat-kosten',
      ],
      otherTitle: 'LeadDesk Alleen',
      otherIntro:
        'LeadDesk focust strikt op telefonie en dialers, maar mist de totale commerciële samenhang:',
      otherPoints: [
        'Geen field sales of deur-tot-deur postcode gebiedsbeheer',
        'Geen recruitment module of kandidaat-onboarding',
        'Complexe licentiestructuren en hoge instapkosten',
      ],
    },
    'recruit-crm': {
      crmosPoints: [
        'Kandidaatpijplijnen, vacatures en CV-beheer van werving tot plaatsing',
        'Unieke ‘Recruitment to Revenue’ keten: zet kandidaten direct in op campagnes',
        'Directe prestatiemeting van geplaatste verkopers en agents',
        'Geïntegreerd met verkoopfunnels en callcenter belscripts',
      ],
      otherTitle: 'Recruit CRM Alleen',
      otherIntro:
        'Recruit CRM is puur een uitzend-/headhuntersbureau tool en mist de operationele commerciële opvolging:',
      otherPoints: [
        'Geen field sales, deur-tot-deur registraties of gebiedskaarten',
        'Geen actieve callcenteromgeving of belscripts',
        'Geen inzicht in de omzet die geworven personeel realiseert',
      ],
    },
  };

  const currentComp = competitors.find((c) => c.id === activeCompetitor) || competitors[0];

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % competitors.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + competitors.length) % competitors.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = competitors.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      handleCompetitorChange(competitors[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const renderCell = (value: boolean | string) => {
    if (value === true) {
      return (
        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
          <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>Ja</span>
        </span>
      );
    }
    if (value === false) {
      return (
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <X aria-hidden="true" className="h-4 w-4 shrink-0 text-red-500/80" />
          <span>Nee</span>
        </span>
      );
    }
    return <span className="text-muted-foreground">{value}</span>;
  };

  return (
    <PublicPageShell>
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* ===================================================================== */}
        {/* HERO: COMPARE HEADER */}
        {/* ===================================================================== */}
        <section className="relative overflow-x-clip pt-14 pb-16 sm:pt-20 sm:pb-24 border-b border-border/50 bg-gradient-to-b from-background via-muted/20 to-background">
          <div
            aria-hidden="true"
            className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(650px,100%)] h-[300px] bg-primary/[0.07] blur-[150px] rounded-full pointer-events-none -z-10"
          />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
            <StaggerGroup immediate stagger={0.07} delayChildren={0.02}>
              <StaggerItem>
                <div className="enterprise-eyebrow mb-6">
                  <CRMosLogo size="xs" showText={false} />
                  <span>Vergelijk CRMos</span>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <span className="text-primary">Buitendienst, Binnendienst en Werving Verenigd</span>
                </div>
              </StaggerItem>

              <StaggerItem>
                <h1 className="text-[clamp(2.125rem,1.25rem+3.4vw,4.25rem)] font-bold tracking-[-0.03em] text-foreground max-w-4xl mx-auto leading-[1.06] text-balance">
                  Geen drie versnipperde tools.{' '}
                  <span className="text-muted-foreground font-semibold">
                    Eén verbonden platform.
                  </span>
                </h1>
              </StaggerItem>

              <StaggerItem>
                <p className="mt-6 text-base sm:text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed text-balance">
                  Ontdek waarom commerciële organisaties kiezen voor CRMos in plaats van losse abonnementen
                  op Salesdock, LeadDesk en Recruit CRM.
                </p>
              </StaggerItem>

              {/* Accessible Segmented Competitor Switcher */}
              <StaggerItem className="mt-10 max-w-full overflow-x-auto no-scrollbar pb-1">
                <div
                  role="tablist"
                  aria-label="Kies een softwarevergelijking"
                  className="inline-flex items-center gap-1.5 p-1.5 rounded-full bg-muted/70 border border-border/60 backdrop-blur-lg"
                >
                  {competitors.map((item, idx) => {
                    const selected = activeCompetitor === item.id;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          tabRefs.current[idx] = el;
                        }}
                        id={`compare-tab-${item.id}`}
                        role="tab"
                        type="button"
                        aria-selected={selected}
                        aria-controls={`compare-panel-${item.id}`}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => handleCompetitorChange(item.id)}
                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                        className={cn(
                          'relative inline-flex min-h-[44px] shrink-0 items-center px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98]',
                          selected
                            ? 'text-foreground font-semibold'
                            : 'text-muted-foreground hover:text-foreground hover:bg-background/40'
                        )}
                      >
                        {selected &&
                          (prefersReducedMotion ? (
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/80"
                            />
                          ) : (
                            <motion.span
                              layoutId="compare-tab-pill"
                              transition={TACTILE_SPRING}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/80"
                            />
                          ))}
                        <span className="relative z-10">{item.name}</span>
                      </button>
                    );
                  })}
                </div>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* COST COMPARISON CALLOUT */}
        {/* ===================================================================== */}
        <section className="py-10 sm:py-12 bg-muted/15 border-b border-border/50">
          <ScrollReveal className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <TactileCard
              interactive={false}
              className="enterprise-surface rounded-3xl border-primary/35 p-6 sm:p-8"
              innerClassName="flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
            >
              <div className="space-y-2 text-left min-w-0">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                  <span>CRM, recruitment en klantcontact op één platform</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground tabular-nums">
                  CRMos vanaf {formatCrmosPrice(crmosPlanPrices.starter.annual)} per maand bij jaarfacturatie
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-xl leading-relaxed">
                  Vergelijk per pakket welke modules en functies je krijgt. Telefonie is een aparte add-on. Bedragen zijn exclusief btw.
                </p>
              </div>
              <TactilePress className="w-full md:w-auto shrink-0">
                <Button
                  size="lg"
                  onClick={() => navigate('/pricing')}
                  className="w-full md:w-auto min-h-[48px] rounded-full px-6 text-sm font-medium shrink-0"
                >
                  <span>Bekijk tarieven</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 ml-1" />
                </Button>
              </TactilePress>
            </TactileCard>
          </ScrollReveal>
        </section>

        {/* ===================================================================== */}
        {/* COMPARISON CONTENT BASED ON SELECTED TAB */}
        {/* ===================================================================== */}
        <section className="py-16 sm:py-24">
          <div
            role="tabpanel"
            id={`compare-panel-${currentComp.id}`}
            aria-labelledby={`compare-tab-${currentComp.id}`}
            className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeCompetitor}
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                transition={{ duration: 0.32, ease: ENTERPRISE_EASE }}
              >
                <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14 space-y-3">
                  <span className="text-xs font-semibold uppercase tracking-[0.06em] text-primary">
                    {currentComp.badge}
                  </span>
                  <h2 className="text-[clamp(1.625rem,1.2rem+1.6vw,2.5rem)] font-bold tracking-[-0.02em] text-foreground">
                    {currentComp.headline}
                  </h2>
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                    {currentComp.summary}
                  </p>
                </div>

                {/* TAB 1: ALL-IN-ONE MATRIX */}
                {activeCompetitor === 'all' && (
                  <div className="space-y-3">
                    <p className="text-xs text-muted-foreground md:hidden text-right">
                      Veeg horizontaal om alle kolommen te bekijken →
                    </p>
                    <div
                      tabIndex={0}
                      role="region"
                      aria-labelledby="compare-matrix-caption"
                      className="enterprise-surface overflow-x-auto overscroll-x-contain rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <table className="w-full min-w-[680px] text-left border-collapse">
                        <caption id="compare-matrix-caption" className="sr-only">
                          Functievergelijking tussen CRMos, Salesdock, LeadDesk en Recruit CRM
                        </caption>
                        <thead>
                          <tr className="border-b border-border/60 bg-muted/50 text-xs sm:text-sm">
                            <th
                              scope="col"
                              className="sticky left-0 z-10 bg-muted/95 backdrop-blur-sm p-4 sm:p-5 font-semibold text-foreground min-w-[200px]"
                            >
                              Functionaliteit / Module
                            </th>
                            <th scope="col" className="p-4 sm:p-5 font-bold text-foreground bg-primary/[0.06]">
                              <div className="flex items-center gap-2">
                                <CRMosLogo size="xs" showText={false} />
                                <span>CRMos</span>
                              </div>
                            </th>
                            <th scope="col" className="p-4 sm:p-5 font-semibold text-muted-foreground">
                              Salesdock
                            </th>
                            <th scope="col" className="p-4 sm:p-5 font-semibold text-muted-foreground">
                              LeadDesk
                            </th>
                            <th scope="col" className="p-4 sm:p-5 font-semibold text-muted-foreground">
                              Recruit CRM
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50 text-xs sm:text-sm">
                          {comparisonRows.map((row) => (
                            <tr key={row.feature} className="hover:bg-muted/30 transition-colors">
                              <th
                                scope="row"
                                className="sticky left-0 z-10 bg-card/95 backdrop-blur-sm p-4 sm:p-5 font-medium text-foreground text-left"
                              >
                                {row.feature}
                              </th>
                              <td className="p-4 sm:p-5 bg-primary/[0.04] font-semibold text-emerald-700 dark:text-emerald-400">
                                <span className="inline-flex items-center gap-1.5">
                                  <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
                                  <span>Inclusief</span>
                                </span>
                              </td>
                              <td className="p-4 sm:p-5">{renderCell(row.salesdock)}</td>
                              <td className="p-4 sm:p-5">{renderCell(row.leaddesk)}</td>
                              <td className="p-4 sm:p-5">{renderCell(row.recruitcrm)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* HEAD-TO-HEAD TABS (SALESDOCK / LEADDESK / RECRUIT CRM) */}
                {activeCompetitor !== 'all' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 max-w-5xl mx-auto">
                    <TactileCard
                      className="enterprise-surface enterprise-surface-interactive p-6 sm:p-8 rounded-3xl border-primary/50 ring-1 ring-primary/15"
                      innerClassName="flex flex-col justify-between gap-6"
                    >
                      <article className="flex h-full flex-col justify-between gap-6">
                        <div className="space-y-5">
                          <div className="flex items-center justify-between gap-2">
                            <CRMosLogo size="sm" showTagline={false} />
                            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                              Aanbevolen
                            </span>
                          </div>
                          <h3 className="text-2xl font-bold tracking-tight text-foreground">CRMos Platform</h3>
                          <ul className="space-y-3 text-sm text-foreground/90">
                            {headToHead[activeCompetitor].crmosPoints.map((point) => (
                              <li key={point} className="flex items-start gap-2.5">
                                <Check aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                <span>{point}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <TactilePress className="w-full">
                          <Button
                            size="lg"
                            onClick={() => navigate('/register')}
                            className="w-full min-h-[48px] rounded-full text-sm font-medium"
                          >
                            Kies CRMos
                          </Button>
                        </TactilePress>
                      </article>
                    </TactileCard>

                    <TactileCard
                      className="enterprise-surface enterprise-surface-interactive p-6 sm:p-8 rounded-3xl"
                      innerClassName="space-y-5"
                    >
                      <article className="space-y-5">
                        <h3 className="text-2xl font-bold tracking-tight text-foreground">
                          {headToHead[activeCompetitor].otherTitle}
                        </h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {headToHead[activeCompetitor].otherIntro}
                        </p>
                        <ul className="space-y-3 text-sm text-muted-foreground">
                          {headToHead[activeCompetitor].otherPoints.map((point) => (
                            <li key={point} className="flex items-start gap-2.5">
                              <X aria-hidden="true" className="h-4 w-4 text-red-500/80 shrink-0 mt-0.5" />
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </article>
                    </TactileCard>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* PRE-FOOTER CALL TO ACTION */}
        {/* ===================================================================== */}
        <section className="border-t border-border/50 bg-muted/15 py-20 text-center px-4 sm:px-6">
          <ScrollReveal className="max-w-3xl mx-auto space-y-6">
            <h2 className="text-[clamp(1.625rem,1.2rem+1.6vw,2.5rem)] font-bold tracking-[-0.02em] text-foreground text-balance">
              Klaar om te migreren naar het alles-in-één platform?
            </h2>
            <p className="text-muted-foreground text-sm sm:text-base max-w-xl mx-auto">
              Test CRMos 14 dagen gratis en ervaar het verschil van één verbonden commerciële werkomgeving.
            </p>
            <div className="flex flex-col sm:flex-row justify-center items-center gap-3.5 pt-2">
              <TactilePress className="w-full sm:w-auto">
                <Button
                  size="lg"
                  onClick={() => navigate('/register')}
                  className="w-full sm:w-auto min-h-[48px] rounded-full px-8 text-sm font-medium shadow-md shadow-primary/20"
                >
                  <span>Start gratis proefperiode</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 ml-1" />
                </Button>
              </TactilePress>
              <TactilePress className="w-full sm:w-auto">
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => navigate('/solutions')}
                  className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium"
                >
                  <span>Bekijk alle oplossingen</span>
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
