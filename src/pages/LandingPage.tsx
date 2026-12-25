import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { WorkspaceDemoFrame } from '@/components/common/WorkspaceDemoFrame';
import { useTranslation } from '@/stores/languageStore';
import { cn } from '@/lib/utils';
import {
  Users,
  Phone,
  Trophy,
  CheckCircle2,
  ChevronRight,
  Layers,
  MapPin,
  TrendingUp,
  Database,
  Minus,
  Plus,
} from 'lucide-react';

type ShowcaseTabId = 'crm' | 'ats' | 'contact' | 'gamification';

interface ShowcaseTab {
  id: ShowcaseTabId;
  labelKey?: string;
  label: string;
  icon: typeof Layers;
  windowTitle: string;
  imageSrc: string;
  imageAlt: string;
  caption: string;
  highlights: string[];
}

export function LandingPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>('crm');
  const [activeChainStep, setActiveChainStep] = useState<number>(1);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(0);
  const showcaseTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chainTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const showcaseTabs: ShowcaseTab[] = [
    {
      id: 'crm',
      label: t('Sales CRM & Pipelines'),
      icon: Layers,
      windowTitle: 'CRMos Werkruimte · Sales Pipeline',
      imageSrc: '/demo-screenshots/workspace-deals.webp',
      imageAlt:
        'Offline demo-weergave van de CRMos sales pipeline werkruimte met voorbeeldfasen Lead, Gekwalificeerd, Offerte, Onderhandeling en Gewonnen.',
      caption:
        'Sales pipeline met kolommen per fase, dealoverzicht en directe koppeling met bedrijven en contactpersonen.',
      highlights: ['Visueel pijplijnoverzicht', 'Gedeelde contacthistorie', 'Directe koppeling met offertes'],
    },
    {
      id: 'ats',
      label: 'Recruitment & ATS',
      icon: Users,
      windowTitle: 'CRMos Werkruimte · Kandidaten & ATS',
      imageSrc: '/demo-screenshots/workspace-recruitment.webp',
      imageAlt:
        'Offline demo-weergave van de CRMos recruitment- en kandidatenwerkruimte met synthetische voorbeeldprofielen en sollicitatiefasen.',
      caption:
        'Kandidaatpijplijnen, vaardigheden en vacatures in dezelfde werkomgeving als je verkoopteams.',
      highlights: ['Kandidaatfasen van screening tot aanname', 'Centraal profielbeheer', 'Doorstroom naar actieve teams'],
    },
    {
      id: 'contact',
      label: 'Contact Center & Scripts',
      icon: Phone,
      windowTitle: 'CRMos Werkruimte · Belscripts (Pitch Flows)',
      imageSrc: '/demo-screenshots/workspace-pitch-flows.webp',
      imageAlt:
        'Offline demo-weergave van de CRMos belscripts- en pitch flow werkruimte met visuele gespreksstappen.',
      caption:
        'Interactieve belscripts (Pitch Flows) met beslisstappen en bezwaarafhandeling voor het belteam.',
      highlights: ['Visuele beslisbomen', 'Gerichte bezwaarafhandeling', 'Gekoppeld aan campagnes en belijsten'],
    },
    {
      id: 'gamification',
      label: 'Teamresultaten',
      icon: Trophy,
      windowTitle: 'CRMos Werkruimte · Dashboard & Overzicht',
      imageSrc: '/demo-screenshots/workspace-dashboard.webp',
      imageAlt:
        'Offline demo-weergave van het CRMos overzichtsdashboard met voorbeelddata voor sales, werving en activiteiten.',
      caption:
        'Centraal overzicht van commerciële activiteiten, deals, werving en teamvoortgang op één scherm.',
      highlights: ['Overzicht per discipline', 'Activiteiten en opvolging', 'Heldere teamvoortgang'],
    },
  ];

  const activeShowcase = showcaseTabs.find((tab) => tab.id === activeTab) ?? showcaseTabs[0];

  const handleTabListKeyDown = <T,>(
    event: React.KeyboardEvent,
    items: T[],
    currentIndex: number,
    onSelect: (item: T, index: number) => void,
    refs: React.MutableRefObject<Array<HTMLButtonElement | null>>
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      onSelect(items[nextIndex], nextIndex);
      refs.current[nextIndex]?.focus();
    }
  };

  const quickDisciplines = [
    {
      to: '/solutions?tab=field-sales',
      icon: MapPin,
      iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      tag: 'Salesdock kracht',
      title: 'Field Sales & D2D',
      desc: 'Verdeel adressen over je team en noteer hoe elk bezoek ging.',
      featured: false,
    },
    {
      to: '/solutions?tab=callcenter',
      icon: Phone,
      iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
      tag: 'LeadDesk kracht',
      title: 'Callcenter Operations',
      desc: 'Campagnes, interactieve belscripts (Pitch Flows), terugbelacties en realtime gespreksmonitoring.',
      featured: false,
    },
    {
      to: '/solutions?tab=recruitment',
      icon: Users,
      iconBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
      tag: 'Recruit CRM kracht',
      title: 'Recruitment & ATS',
      desc: 'Kandidaatpijplijnen, CV-beheer, vacatures en directe doorstroom naar actieve verkoopteams.',
      featured: false,
    },
    {
      to: '/data-intelligence',
      icon: Database,
      iconBg: 'bg-primary/10 text-primary',
      tag: 'Werkgebieden',
      title: 'Adressen op de kaart',
      desc: 'Bekijk welke adressen bij je gebied horen en plan je volgende bezoek.',
      featured: true,
    },
  ];

  const chainSteps = [
    {
      step: 1,
      shortLabel: '1. Kandidaat Werven',
      badge: 'Stap 1 · Recruitment & ATS',
      badgeClass: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20',
      title: 'Kandidaat Werven & Matchen',
      desc: 'Je plaatst een vacature voor sales professionals of telemarketeers. Sollicitanten komen binnen via vacaturesites of directe sourcing. Het CV wordt geanalyseerd en gekoppeld aan de kandidaatpijplijn.',
      result: 'Resultaat: Geschikte kandidaat aangenomen zonder losse softwarelicentie voor Recruit CRM.',
    },
    {
      step: 2,
      shortLabel: '2. Onboarding als Agent',
      badge: 'Stap 2 · Automatische Onboarding',
      badgeClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
      title: 'Directe Omzetting naar Actieve Medewerker',
      desc: 'Met één klik zet je de aangenomen kandidaat om naar een volwaardig teamlid. Loginrechten, telefoonextensie en verkoopdoelstellingen worden geactiveerd binnen exact hetzelfde platform.',
      result: 'Resultaat: Geen handmatige accountaanmaak of synchronisatiefouten tussen HR en Sales.',
    },
    {
      step: 3,
      shortLabel: '3. Campagne & Werkgebied',
      badge: 'Stap 3 · Campagne- & Gebiedsindeling',
      badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
      title: 'Kies een belcampagne of werkgebied',
      desc: 'De agent krijgt direct toegang tot zijn aangewezen postcodes voor deur-tot-deur verkoop of wordt gekoppeld aan de outbound callcentercampagne met het bijbehorende interactieve belscript (Pitch Flow).',
      result: 'Resultaat: Verkopers kunnen snel na onboarding aan de slag in hun toegewezen gebied of campagne.',
    },
    {
      step: 4,
      shortLabel: '4. Buitendienst & Bellen',
      badge: 'Stap 4 · Buitendienst & Callcenter Uitvoering',
      badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
      title: 'Klantinteractie & Live Registratie',
      desc: 'Aan de deur registreert de verkoper direct de order met digitale handtekening. Was de prospect niet thuis? Dan verschijnt het adres direct in de terugbellijst van het callcenter om telefonisch te worden opgevolgd.',
      result: 'Resultaat: Geen enkele lead verdwijnt meer in de vergetelheid.',
    },
    {
      step: 5,
      shortLabel: '5. Deal & Omzet',
      badge: 'Stap 5 · Realtime Omzet & Commissie',
      badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
      title: 'Geregistreerde Omzet & Prestatiebeloning',
      desc: 'De deal wordt geregistreerd in de centrale pipeline, de omzet telt mee voor de organisatie en de verkoper ontvangt automatisch gamificatie XP en provisie. Het management ziet direct de winstgevendheid per werknemer.',
      result: 'Resultaat: From People to Performance. Volledig inzicht in de commerciële keten.',
    },
  ];

  const activeChain = chainSteps.find((s) => s.step === activeChainStep) ?? chainSteps[0];

  const benefits = [
    {
      number: '01',
      title: 'Centraal Relatiebeheer',
      subtitle: 'Alle klantinteracties op één plek',
      desc: 'Beheer leads, zakelijke klanten, contactpersonen en de complete communicatiehistorie zonder versnippering.',
      advantage: 'Geen verspreide notities of losse spreadsheets: elk contactmoment is direct inzichtelijk.',
      benefit: 'Je team beschikt altijd over de meest actuele context vóórdat ze aanbellen of bellen.',
    },
    {
      number: '02',
      title: 'Field Sales & Deur-tot-Deur',
      subtitle: 'Gebiedskaarten & mobiele orderintake',
      desc: 'Wijs postcodes toe aan vertegenwoordigers, navigeer op de loopkaart en leg getekende orders met SEPA vast.',
      advantage: 'Volledige buitendienstregistratie met GPS-validatie en digitale handtekening op tablet of mobiel.',
      benefit: 'Geen papierwerk meer: orders zijn direct gevalideerd en klaar voor facturatie of oplevering.',
    },
    {
      number: '03',
      title: 'Callcenter & Telemarketing',
      subtitle: 'Dynamische belscripts & campagnes',
      desc: 'Organiseer belcampagnes, volg niet-thuis adressen telefonisch op en navigeer soepel door bezwaarafhandeling.',
      advantage: 'Bellers zien exact welke notities de buitendienst heeft gemaakt en handelen direct in dezelfde flow.',
      benefit: 'Hogere bereikbaarheid en directe opvolging van prospects die aan de deur werden gemist.',
    },
    {
      number: '04',
      title: 'Recruitment & ATS',
      subtitle: 'Werving en selectie van commercieel talent',
      desc: 'Beheer vacatures, behandel sollicitaties via kanban-fasen en bouw een actieve talentpool op.',
      advantage: 'Aangenomen kandidaten stromen direct door als actieve agent zonder handmatige accountcreatie.',
      benefit: 'Snellere onboarding en direct inzetbare verkopers voor je actieve campagnes.',
    },
    {
      number: '05',
      title: 'Geautomatiseerde Triggers',
      subtitle: 'Automatische acties tussen afdelingen',
      desc: 'Stel slimme triggers in: een gesloten deal stuurt direct een bevestiging en wijst follow-up taken toe.',
      advantage: 'Geen vergeten follow-ups of administratieve vertraging tussen de buitendienst en binnendienst.',
      benefit: 'Consistente opvolging van elke prospect zonder extra handmatige administratie.',
    },
    {
      number: '06',
      title: 'Recruitment to Revenue',
      subtitle: 'Van aanname tot gerealiseerde marge',
      desc: 'Koppel personeelskosten direct aan de behaalde omzet per agent, campagne en verkoopregio.',
      advantage: 'Inzicht in de volledige levenscyclus: wervingskosten versus daadwerkelijk gerealiseerde marge.',
      benefit: 'Stuur gericht op winstgevendheid per medewerker en ontdek welke wervingskanalen het beste presteren.',
    },
    {
      number: '07',
      title: 'Prestatie-inzichten & Gamificatie',
      subtitle: 'Realtime dashboards en motivatie',
      desc: 'Motiveer je teams met ranglijsten, ervaringspunten (XP) en inzichtelijke conversie-statistieken.',
      advantage: 'Commerciële targets en dagelijkse resultaten zijn realtime zichtbaar voor agenten en managers.',
      benefit: 'Gezonde teamcompetitie, hogere motivatie en direct zicht op coachingbehoeften.',
    },
  ];

  const faqs = [
    {
      question: 'Wat maakt CRMos anders dan een standaard CRM?',
      answer:
        'Je buitendienst, belteam en recruiters werken in hetzelfde overzicht. Collega’s zien wie al contact heeft gehad en welke afspraak er ligt.',
    },
    {
      question: 'Hoe start mijn team?',
      answer:
        'Vraag toegang aan met je zakelijke e-mailadres. Na goedkeuring kun je je account activeren.',
    },
    {
      question: 'Hoe gaat een nieuwe collega aan de slag?',
      answer:
        'Als je iemand aanneemt, kun je die collega een werkgebied of belcampagne toewijzen.',
    },
    {
      question: 'Kan CRMos Salesdock, LeadDesk en recruitmenttools vervangen?',
      answer:
        'Ja. CRMos combineert de kaart- en orderintake van Salesdock, de belscripts en campagnes van LeadDesk en het kandidaatbeheer van een modern ATS. Hierdoor heb je geen losse abonnementen en API-koppelingen meer nodig.',
    },
    {
      question: 'Hoe krijg ik toegang tot CRMos?',
      answer:
        'Dien een aanvraag in met je zakelijke e-mailadres. Na goedkeuring kun je een wachtwoord instellen en je e-mailadres verifiëren.',
    },
  ];

  return (
    <div className="adaptive-page bg-background text-foreground flex flex-col selection:bg-primary/20 selection:text-primary">
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* ===================================================================== */}
        {/* HERO SECTION: OVERVIEW & FOUR DISCIPLINES */}
        {/* ===================================================================== */}
        <section className="relative overflow-hidden pt-14 pb-20 sm:pt-20 sm:pb-24 lg:pt-24 lg:pb-28">
          <div
            aria-hidden="true"
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[min(780px,100%)] h-[360px] bg-primary/[0.06] blur-[140px] rounded-full pointer-events-none -z-10"
          />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
            <div className="mb-6">
              <span className="enterprise-eyebrow">
                <span>Sales · Klantcontact · Werkgebieden · Recruitment</span>
              </span>
            </div>

            <h1 className="mx-auto max-w-5xl text-[clamp(2.125rem,1.25rem+3.8vw,4.75rem)] font-bold tracking-[-0.035em] text-foreground leading-[1.05] text-balance">
              Eén CRM voor sales, klantcontact en recruitment
            </h1>

            <p className="mt-6 text-base sm:text-xl text-muted-foreground font-normal tracking-tight max-w-3xl mx-auto leading-relaxed text-balance">
              Volg een klant van het eerste gesprek tot de offerte. Geef het belteam en de buitendienst toegang tot dezelfde afspraken en contacthistorie.
            </p>

            {/* Primary & Secondary CTA Row */}
            <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5">
              <Button
                size="lg"
                onClick={() => navigate('/register')}
                className="w-full sm:w-auto min-h-[48px] rounded-full px-8 text-sm font-medium shadow-md shadow-primary/20 transition-all hover:scale-[1.015] active:scale-[0.985] gap-1.5"
              >
                <span>{t('Request access')}</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => navigate('/pricing')}
                className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium"
              >
                <span>Bekijk prijzen</span>
              </Button>
            </div>

            {/* 4 Disciplines & Werkgebieden Quick Cards */}
            <h2 className="sr-only">Vier verbonden disciplines binnen CRMos</h2>
            <div className="mt-14 max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left">
              {quickDisciplines.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.title}
                    to={card.to}
                    className={cn(
                      'enterprise-surface enterprise-surface-interactive flex flex-col justify-between p-5 rounded-2xl group min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      card.featured && 'border-primary/40 bg-primary/[0.03] dark:bg-primary/[0.06]'
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0', card.iconBg)}>
                          <Icon aria-hidden="true" className="h-4 w-4" />
                        </div>
                        <span className="text-[11px] font-semibold text-muted-foreground group-hover:text-foreground transition-colors inline-flex items-center gap-0.5 text-right">
                          <span>{card.tag}</span>
                          <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                      <h3 className="font-semibold text-base text-foreground tracking-tight">
                        {card.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
                        {card.desc}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* ================================================================= */}
            {/* REAL CRMOS WORKSPACE DEMO SHOWCASE (ISOLATED OFFLINE DEMO) */}
            {/* ================================================================= */}
            <div className="mt-16 mx-auto max-w-6xl">
              <div
                role="tabpanel"
                id={`showcase-panel-${activeShowcase.id}`}
                aria-labelledby={`showcase-tab-${activeShowcase.id}`}
              >
                <WorkspaceDemoFrame
                  priority
                  windowTitle={activeShowcase.windowTitle}
                  imageSrc={activeShowcase.imageSrc}
                  imageAlt={activeShowcase.imageAlt}
                  caption={activeShowcase.caption}
                  toolbar={
                    <div
                      role="tablist"
                      aria-label="CRMos werkruimte demo-onderdelen"
                      className="flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
                    >
                      {showcaseTabs.map((tab, index) => {
                        const Icon = tab.icon;
                        const selected = activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            ref={(el) => {
                              showcaseTabRefs.current[index] = el;
                            }}
                            id={`showcase-tab-${tab.id}`}
                            role="tab"
                            type="button"
                            aria-selected={selected}
                            aria-controls={`showcase-panel-${tab.id}`}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => setActiveTab(tab.id)}
                            onKeyDown={(e) =>
                              handleTabListKeyDown(
                                e,
                                showcaseTabs,
                                index,
                                (next) => setActiveTab(next.id),
                                showcaseTabRefs
                              )
                            }
                            className={cn(
                              'inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80',
                              selected
                                ? 'bg-white text-neutral-950 font-semibold shadow-sm'
                                : 'text-neutral-300 hover:text-white hover:bg-white/10'
                            )}
                          >
                            <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  }
                  footer={
                    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-neutral-300">
                      {activeShowcase.highlights.map((item) => (
                        <li key={item} className="inline-flex items-center gap-1.5">
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  }
                />
              </div>
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* THE PROBLEM: VERSNIPPERING VS. SAMENHANG */}
        {/* ===================================================================== */}
        <section className="border-t border-border/50 bg-muted/20 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              <div className="lg:col-span-6 space-y-5 min-w-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-700 dark:text-red-400 border border-red-500/20">
                  Het Probleem
                </span>
                <h2 className="text-[clamp(1.75rem,1.25rem+2vw,3rem)] font-bold tracking-[-0.025em] text-foreground leading-[1.1] text-balance">
                  Drie losse tools.{' '}
                  <span className="text-muted-foreground block font-normal mt-1">
                    Drie keer zoveel complexiteit.
                  </span>
                </h2>
                <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                  Salesorganisaties, callcenters en recruitmentbureaus werken vaak met verschillende systemen voor
                  klantbeheer, telefonie, verkoopregistratie en personeelswerving.
                </p>
                <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                  Daardoor raken gegevens versnipperd, ontstaan dubbele administratieve werkzaamheden en kost het
                  moeite om inzicht te krijgen in de volledige bedrijfsvoering.
                </p>
              </div>

              <div className="lg:col-span-6 min-w-0">
                <div className="enterprise-surface rounded-3xl p-6 sm:p-8 border-emerald-500/35 space-y-5">
                  <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-emerald-700 dark:text-emerald-400 font-semibold text-xs">
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                    <span>De CRMos Oplossing</span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
                    Minder versnippering. Meer samenhang. Betere controle.
                  </h3>
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                    Eén verbonden systeem voor je hele commerciële organisatie. Buitendienst, belteam en recruiters werken in hetzelfde klant- en kandidaatdossier zonder losse exports.
                  </p>
                  <div className="pt-2 flex flex-wrap gap-3">
                    <Button
                      variant="outline"
                      onClick={() => navigate('/solutions')}
                      className="min-h-[44px] rounded-full px-5 text-xs sm:text-sm font-medium gap-1.5"
                    >
                      <span>Bekijk alle oplossingen</span>
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => navigate('/compare')}
                      className="min-h-[44px] rounded-full px-4 text-xs sm:text-sm font-medium"
                    >
                      <span>Vergelijk met losse tools</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* INTERACTIVE WORKFLOW: RECRUITMENT TO REVENUE CHAIN */}
        {/* ===================================================================== */}
        <section className="border-t border-border/40 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14 space-y-4">
              <span className="enterprise-eyebrow">
                <TrendingUp aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
                <span>The Connected Workflow</span>
              </span>
              <h2 className="text-[clamp(1.75rem,1.25rem+2vw,3rem)] font-bold tracking-[-0.025em] text-foreground text-balance leading-tight">
                Recruitment to Revenue Chain
              </h2>
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
                Van vacature tot gerealiseerde verkoop. Bekijk hoe personeelswerving en commerciële uitvoering
                direct op elkaar aansluiten in één overzichtelijke keten.
              </p>
            </div>

            {/* Chain Step Switcher Tabs */}
            <div
              role="tablist"
              aria-label="Stappen in de Recruitment to Revenue keten"
              className="flex items-center justify-start lg:justify-center gap-2 overflow-x-auto no-scrollbar pb-2 mb-8"
            >
              {chainSteps.map((item, index) => {
                const selected = activeChainStep === item.step;
                return (
                  <button
                    key={item.step}
                    ref={(el) => {
                      chainTabRefs.current[index] = el;
                    }}
                    id={`chain-tab-${item.step}`}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-controls={`chain-panel-${item.step}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveChainStep(item.step)}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        chainSteps,
                        index,
                        (next) => setActiveChainStep(next.step),
                        chainTabRefs
                      )
                    }
                    className={cn(
                      'inline-flex min-h-[44px] shrink-0 items-center rounded-full px-4 py-2 text-xs sm:text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                      selected
                        ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                        : 'bg-muted/70 text-muted-foreground border border-border/60 hover:text-foreground hover:bg-muted'
                    )}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Chain Content Card */}
            <div
              role="tabpanel"
              id={`chain-panel-${activeChain.step}`}
              aria-labelledby={`chain-tab-${activeChain.step}`}
              className="enterprise-surface rounded-3xl p-6 sm:p-10 max-w-4xl mx-auto space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cn('inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border', activeChain.badgeClass)}>
                  {activeChain.badge}
                </span>
                <span className="text-xs font-mono text-muted-foreground tabular-nums">
                  Stap {activeChain.step} / {chainSteps.length}
                </span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {activeChain.title}
              </h3>

              <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
                {activeChain.desc}
              </p>

              <div className="p-4 rounded-2xl bg-muted/40 border border-border/60 flex items-start gap-2.5 text-xs sm:text-sm text-foreground/90">
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>{activeChain.result}</span>
              </div>
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* VOORDELEN (HERNOEMD VAN PIJLERS; OUDE ANCHORS #features & #pijlers BEHOUDEN) */}
        {/* ===================================================================== */}
        <section
          id="voordelen"
          className="scroll-mt-20 border-t border-border/50 bg-muted/15 py-20 sm:py-28 relative"
        >
          {/* Preserved legacy anchors for backwards compatibility */}
          <span id="features" className="sr-only scroll-mt-20" aria-hidden="true" />
          <span id="pijlers" className="sr-only scroll-mt-20" aria-hidden="true" />

          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-16 space-y-4">
              <span className="enterprise-eyebrow">
                <span>Voordelen</span>
              </span>
              <h2 className="text-[clamp(1.75rem,1.25rem+2vw,3rem)] font-bold tracking-[-0.025em] text-foreground text-balance leading-tight">
                Zeven kernmodules. Gebouwd voor commerciële grip.
              </h2>
              <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                Elke module pakt een concreet knelpunt aan in het veldwerk, belwerk of wervingsproces van je commerciële organisatie.
              </p>
            </div>

            {/* Balanced 12-column grid: 3 cards on row 1, 4 cards on row 2 on lg; zero orphan card */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
              {benefits.map((item, idx) => (
                <article
                  key={item.number}
                  className={cn(
                    'enterprise-surface enterprise-surface-interactive rounded-3xl p-6 flex flex-col justify-between gap-5 min-w-0',
                    idx < 3 ? 'lg:col-span-4' : 'lg:col-span-3',
                    idx === 6 && 'md:col-span-2 lg:col-span-3'
                  )}
                >
                  <div className="space-y-3">
                    <span className="inline-flex items-center justify-center rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-mono font-bold text-primary tabular-nums">
                      {item.number}
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                      {item.title}
                    </h3>
                    <p className="text-xs font-semibold text-primary/90">
                      {item.subtitle}
                    </p>
                    <p className="text-xs sm:text-[13px] text-muted-foreground leading-relaxed">
                      {item.desc}
                    </p>
                  </div>

                  <div className="border-t border-border/50 pt-4 space-y-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-foreground">In de praktijk:</span>{' '}
                      <span className="text-muted-foreground">{item.advantage}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">Resultaat:</span>{' '}
                      <span className="text-foreground/90">{item.benefit}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* PRICING PREVIEW BANNER */}
        {/* ===================================================================== */}
        <section className="py-20 border-t border-border/50 bg-muted/25 text-center">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-6">
            <span className="enterprise-eyebrow uppercase text-[11px]">
              Transparante Prijzen
            </span>
            <h2 className="text-[clamp(1.625rem,1.2rem+1.6vw,2.5rem)] font-bold tracking-[-0.02em] text-foreground text-balance">
              Geen verborgen seat-kosten. Eerlijk en schaalbaar.
            </h2>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
              <Button
                size="lg"
                onClick={() => navigate('/pricing')}
                className="w-full sm:w-auto min-h-[48px] rounded-full px-8 text-sm font-medium shadow-md shadow-primary/20"
              >
                <span>Bekijk Prijzen &amp; Pakketten</span>
                <ChevronRight aria-hidden="true" className="h-4 w-4 ml-1" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => navigate('/compare')}
                className="w-full sm:w-auto min-h-[48px] rounded-full px-7 text-sm font-medium"
              >
                <span>Vergelijk met alternatieven</span>
              </Button>
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* VEELGESTELDE VRAGEN (ACCESSIBLE ACCORDION) */}
        {/* ===================================================================== */}
        <section id="faq" className="scroll-mt-20 py-20 sm:py-28 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12 sm:mb-14 space-y-3">
            <span className="enterprise-eyebrow">
              {t('Frequently Asked Questions')}
            </span>
            <h2 className="text-[clamp(1.75rem,1.25rem+1.8vw,2.75rem)] font-bold tracking-[-0.025em] text-foreground">
              Vragen en antwoorden.
            </h2>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, idx) => {
              const isOpen = expandedFaq === idx;
              const triggerId = `faq-trigger-${idx}`;
              const panelId = `faq-panel-${idx}`;
              return (
                <div
                  key={faq.question}
                  className={cn(
                    'enterprise-surface rounded-2xl overflow-hidden transition-colors',
                    isOpen && 'border-primary/35'
                  )}
                >
                  <h3 className="m-0">
                    <button
                      id={triggerId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setExpandedFaq(isOpen ? null : idx)}
                      className="w-full min-h-[56px] px-5 py-4 sm:px-6 sm:py-5 text-left flex items-center justify-between gap-4 font-semibold text-sm sm:text-base text-foreground hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <span>{faq.question}</span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background/70 text-muted-foreground transition-colors',
                          isOpen && 'bg-primary text-primary-foreground border-primary'
                        )}
                      >
                        {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  </h3>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    hidden={!isOpen}
                    className="px-5 pb-5 sm:px-6 sm:pb-6 pt-3 text-sm text-muted-foreground leading-relaxed border-t border-border/40"
                  >
                    {faq.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
