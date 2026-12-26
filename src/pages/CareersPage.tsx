import { Navbar } from '@/components/layout/Navbar';
import { useState, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Footer } from '@/components/layout/Footer';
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
import {
  NO_CURE_NO_PAY_JOBS,
  ARBEIDSVOORWAARDEN_STANDAARD,
  type NoCureNoPayJob,
} from '@/data/careersJobsData';
import { collection, addDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { confirmWrite } from '@/lib/persistAction';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  Search,
  CheckCircle2,
  Euro,
  ArrowRight,
  Calendar,
  Globe,
  Send,
  Eye,
  Clock,
  ChevronRight,
  GraduationCap,
  Armchair,
  Laptop,
  Check,
  Copy,
  Briefcase,
} from 'lucide-react';

export function CareersPage() {
  const prefersReducedMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedCompensation, setSelectedCompensation] = useState<string>('all');
  const [activeJobDetail, setActiveJobDetail] = useState<NoCureNoPayJob | null>(null);
  const [applyModalJob, setApplyModalJob] = useState<NoCureNoPayJob | null>(null);

  // Application Form State
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formLinkedIn, setFormLinkedIn] = useState('');
  const [formContractType, setFormContractType] = useState('ZZP / Freelance');
  const [formHours, setFormHours] = useState('32–40 uur per week');
  const [formExperienceYears, setFormExperienceYears] = useState('3-5 jaar');
  const [formMotivation, setFormMotivation] = useState('');
  const [applicationSuccess, setApplicationSuccess] = useState<string | null>(null);

  const filteredJobs = useMemo(() => {
    return NO_CURE_NO_PAY_JOBS.filter((job) => {
      if (selectedCategory !== 'all' && job.category !== selectedCategory) {
        return false;
      }
      if (selectedCompensation !== 'all') {
        const comp = job.compensationModel.toLowerCase();
        if (selectedCompensation === 'succesfee' && !comp.includes('succes')) return false;
        if (selectedCompensation === 'commissie' && !comp.includes('commissie') && !comp.includes('deal')) return false;
        if (selectedCompensation === 'plaatsing' && !comp.includes('plaatsing')) return false;
        if (selectedCompensation === 'marge' && !comp.includes('marge')) return false;
        if (selectedCompensation === 'courtage' && !comp.includes('courtage')) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = job.title.toLowerCase().includes(q);
        const matchDomain = job.domain.toLowerCase().includes(q);
        const matchCode = job.code.includes(q);
        const matchTasks = job.tasks.some((t) => t.toLowerCase().includes(q));
        const matchRequirements = job.requirements.some((r) => r.toLowerCase().includes(q));
        const matchTools = job.toolsAndStack.some((tool) => tool.toLowerCase().includes(q));
        return matchTitle || matchDomain || matchCode || matchTasks || matchRequirements || matchTools;
      }
      return true;
    });
  }, [selectedCategory, selectedCompensation, searchQuery]);

  const handleOpenApply = (job: NoCureNoPayJob) => {
    setApplyModalJob(job);
    setApplicationSuccess(null);
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formFirstName.trim() || !formLastName.trim() || !formEmail.trim() || !formPhone.trim()) {
      toast.error('Vul alle verplichte velden in (naam, e-mail en telefoonnummer)');
      return;
    }

    const targetJob = applyModalJob || NO_CURE_NO_PAY_JOBS[0];
    if (isSubmitting) return;
    setIsSubmitting(true);
    const applications = collection(db, 'recruitment_candidates');
    const application = {
      name: `${formFirstName.trim()} ${formLastName.trim()}`,
      first_name: formFirstName.trim(),
      last_name: formLastName.trim(),
      email: formEmail.trim(),
      phone: formPhone.trim(),
      linkedin: formLinkedIn.trim(),
      motivation: formMotivation.trim(),
      job_code: targetJob.code,
      job_title: targetJob.title,
      contract_type: formContractType,
      hours: formHours,
      experience_years: formExperienceYears,
      org_id: 'default_org',
      status: 'new',
      created_at: new Date().toISOString(),
    };
    let reference = '';
    const saved = await confirmWrite(
      addDoc(applications, application).then((result) => {
        reference = result.id;
      })
    );
    setIsSubmitting(false);
    if (!saved) return;
    setApplicationSuccess(reference);
    toast.success(`Sollicitatie succesvol ingediend voor [${targetJob.code}] ${targetJob.title}!`);
  };

  const getCategoryBadgeClass = (category: NoCureNoPayJob['category']) => {
    switch (category) {
      case 'finance':
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25';
      case 'sales':
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25';
      case 'recruitment':
        return 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/25';
      case 'strategy':
        return 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/25';
    }
  };

  return (
    <PublicPageShell className="selection:bg-primary selection:text-primary-foreground">
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* Hero Section */}
        <section className="relative overflow-x-clip pt-14 pb-16 sm:pt-20 sm:pb-24 border-b border-border/50 bg-gradient-to-b from-background via-muted/20 to-background">
          <div
            aria-hidden="true"
            className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(700px,100%)] h-[320px] bg-primary/[0.06] blur-[140px] rounded-full pointer-events-none"
          />

          <div className="relative mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 text-center">
            <StaggerGroup immediate stagger={0.07} delayChildren={0.02} className="space-y-6">
              <StaggerItem>
                <div className="enterprise-eyebrow">
                  <span>Internationale Tech-, AI- &amp; Vastgoedgroep</span>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400">100% Remote</span>
                </div>
              </StaggerItem>

              <StaggerItem>
                <h1 className="text-[clamp(2rem,1.25rem+3vw,3.75rem)] font-bold tracking-[-0.03em] text-foreground leading-[1.08] text-balance">
                  13 High-Impact Functies met{' '}
                  <span className="text-muted-foreground font-semibold block sm:inline">
                    No Cure No Pay &amp; Prestatiebeloning
                  </span>
                </h1>
              </StaggerItem>

              <StaggerItem>
                <p className="text-sm sm:text-lg text-muted-foreground max-w-3xl mx-auto leading-relaxed text-balance">
                  Directe samenwerking met een snelgroeiend internationaal conglomeraat actief in GPU-compute, AI-software, B2B-recruitment en zakelijke vastgoedclusters. Wij belonen directe executie, netwerk en omzet met transparante succesfees, margedeling en dealcommissies.
                </p>
              </StaggerItem>

              {/* Quick Summary Bar */}
              <StaggerItem>
                <dl className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 max-w-3xl mx-auto">
                  <TactileCard interactive={false} className="enterprise-surface p-4 rounded-2xl text-center">
                    <dd className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">13</dd>
                    <dt className="text-xs text-muted-foreground mt-1">Openstaande Sleutelrollen</dt>
                  </TactileCard>
                  <TactileCard interactive={false} className="enterprise-surface p-4 rounded-2xl text-center">
                    <dd className="text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">100%</dd>
                    <dt className="text-xs text-muted-foreground mt-1">Remote &amp; Flexibel</dt>
                  </TactileCard>
                  <TactileCard interactive={false} className="enterprise-surface p-4 rounded-2xl text-center">
                    <dd className="text-xl sm:text-2xl font-bold text-foreground">ZZP of Vast</dd>
                    <dt className="text-xs text-muted-foreground mt-1">Contract op Maat</dt>
                  </TactileCard>
                  <TactileCard interactive={false} className="enterprise-surface p-4 rounded-2xl text-center">
                    <dd className="text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-400">Directe Fee</dd>
                    <dt className="text-xs text-muted-foreground mt-1">Bij Iedere Succesvolle Deal</dt>
                  </TactileCard>
                </dl>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* Explainer: Hoe werkt het No Cure No Pay & Prestatie Model? */}
        <section className="py-14 sm:py-20 border-b border-border/50 bg-muted/15">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-8">
            <ScrollReveal className="text-center max-w-2xl mx-auto space-y-2.5">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-foreground">
                Transparantie Voorop: Hoe Werkt Ons Beloningsmodel?
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Geen verborgen addertjes of onhaalbare KPI&apos;s. Heldere afspraken waarin jouw inzet en netwerk direct evenredig worden uitbetaald.
              </p>
            </ScrollReveal>

            <StaggerGroup stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <StaggerItem className="flex min-w-0">
                <TactileCard className="enterprise-surface enterprise-surface-interactive p-6 rounded-2xl w-full" innerClassName="space-y-3">
                  <article className="space-y-3">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-mono text-xs font-bold tabular-nums">
                      01
                    </div>
                    <h3 className="font-semibold text-base text-foreground">Salaris + Directe Prestatiefee</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Elke rol combineert een bespreekbaar basistarief of salaris met een directe succesfee (percentage, plaatsingsfee of commissie) over gerealiseerd volume, gesloten contracten of financieringen.
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>

              <StaggerItem className="flex min-w-0">
                <TactileCard className="enterprise-surface enterprise-surface-interactive p-6 rounded-2xl w-full" innerClassName="space-y-3">
                  <article className="space-y-3">
                    <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-mono text-xs font-bold tabular-nums">
                      02
                    </div>
                    <h3 className="font-semibold text-base text-foreground">Heldere &apos;Cure&apos; Criteria</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Per functie is exact vastgelegd wanneer het succes behaald is: bij de gestorte investering, het digitaal getekende sponsorcontract, de startdatum van de specialist of de subsidietoekenning.
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>

              <StaggerItem className="flex min-w-0">
                <TactileCard className="enterprise-surface enterprise-surface-interactive p-6 rounded-2xl w-full" innerClassName="space-y-3">
                  <article className="space-y-3">
                    <div className="h-9 w-9 rounded-xl bg-purple-500/10 text-purple-700 dark:text-purple-400 flex items-center justify-center font-mono text-xs font-bold tabular-nums">
                      03
                    </div>
                    <h3 className="font-semibold text-base text-foreground">ZZP / Freelance of Vast Dienstverband</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      Kies zelf de contractvorm die bij jouw situatie past: als zelfstandig ondernemer (ZZP) met maximale provisie op factuurbasis, of in loondienstverband (24–40 uur) met secundaire arbeidsvoorwaarden.
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* Arbeidsvoorwaarden Grid */}
        <section className="py-14 sm:py-20 border-b border-border/50">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-8">
            <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <span className="text-xs font-semibold text-primary uppercase tracking-[0.06em]">
                  Standaard Pakket
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-foreground mt-1">
                  Arbeidsvoorwaarden &amp; Faciliteiten
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  Deze voorwaarden gelden uniform voor alle 13 functies binnen de internationale groep.
                </p>
              </div>
              <Badge variant="outline" className="self-start sm:self-auto text-xs px-3 py-1.5 rounded-full">
                HBO / WO Werk- en Denkniveau
              </Badge>
            </ScrollReveal>

            <StaggerGroup stagger={0.055} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {ARBEIDSVOORWAARDEN_STANDAARD.map((item) => (
                <StaggerItem key={item.title} className="flex min-w-0">
                  <TactileCard
                    className="enterprise-surface enterprise-surface-interactive p-5 rounded-2xl w-full"
                    innerClassName="space-y-2.5"
                  >
                    <article className="space-y-2.5">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          {item.icon === 'Globe' && <Globe aria-hidden="true" className="h-4 w-4" />}
                          {item.icon === 'Laptop' && <Laptop aria-hidden="true" className="h-4 w-4" />}
                          {item.icon === 'Armchair' && <Armchair aria-hidden="true" className="h-4 w-4" />}
                          {item.icon === 'Calendar' && <Calendar aria-hidden="true" className="h-4 w-4" />}
                          {item.icon === 'GraduationCap' && <GraduationCap aria-hidden="true" className="h-4 w-4" />}
                        </div>
                        <h3 className="font-semibold text-sm text-foreground">{item.title}</h3>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed pl-12">
                        {item.desc}
                      </p>
                    </article>
                  </TactileCard>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </section>

        {/* Main Vacatures Overzicht & Filter Matrix */}
        <section id="vacature-overzicht" className="scroll-mt-20 py-14 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
            <ScrollReveal className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 text-primary">
                  <Briefcase aria-hidden="true" className="h-4 w-4" />
                  <span className="text-xs font-semibold uppercase tracking-[0.06em]">
                    Vacature Overzichtsmatrix
                  </span>
                </div>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-foreground mt-1.5">
                  Alle 13 No Cure No Pay Sleutelposities
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  Kies jouw domein, bekijk de exacte vergoedingsvoorwaarden en dien direct je kandidatuur in.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs" aria-live="polite">
                <span className="text-muted-foreground">Beschikbaar:</span>
                <Badge variant="secondary" className="font-semibold text-xs px-3 py-1 rounded-full tabular-nums">
                  {filteredJobs.length} van {NO_CURE_NO_PAY_JOBS.length} functies
                </Badge>
              </div>
            </ScrollReveal>

            {/* Zoekbalk & Filters */}
            <ScrollReveal>
              <div className="enterprise-surface space-y-3.5 p-4 sm:p-5 rounded-2xl">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1 min-w-0">
                    <label htmlFor="careers-search" className="sr-only">
                      Zoek op functietitel, domein, tools of taken
                    </label>
                    <Search
                      aria-hidden="true"
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
                    />
                    <Input
                      id="careers-search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Zoek op functietitel, domein, tools (bijv. Bloomberg, Python, DocuSign) of taken..."
                      className="pl-10 min-h-[44px] h-11 text-xs sm:text-sm rounded-xl"
                    />
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label htmlFor="careers-compensation-filter" className="sr-only">
                      Filter op vergoedingsmodel
                    </label>
                    <select
                      id="careers-compensation-filter"
                      value={selectedCompensation}
                      onChange={(e) => setSelectedCompensation(e.target.value)}
                      className="w-full sm:w-auto min-h-[44px] h-11 rounded-xl border border-input bg-background px-3.5 text-xs sm:text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <option value="all">Alle Vergoedingsmodellen</option>
                      <option value="succesfee">Succesfee (%)</option>
                      <option value="commissie">Commissie / Dealfee</option>
                      <option value="plaatsing">Plaatsingsfee</option>
                      <option value="marge">Margedeling (Detachering)</option>
                      <option value="courtage">Doorlopende Courtage</option>
                    </select>
                  </div>
                </div>

                {/* Category Filter Pills */}
                <div
                  role="group"
                  aria-label="Filter op vakgebied"
                  className="flex flex-wrap items-center gap-2 pt-1"
                >
                  {[
                    { id: 'all', label: 'Alle 13 Functies' },
                    { id: 'finance', label: 'Corporate Finance & Funding' },
                    { id: 'sales', label: 'Sales, Closing & Growth' },
                    { id: 'recruitment', label: 'Recruitment & Headhunting' },
                    { id: 'strategy', label: 'Strategy & Subsidies' },
                  ].map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={cn(
                          'relative min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98]',
                          active
                            ? 'text-primary-foreground font-semibold'
                            : 'bg-muted/70 text-muted-foreground border border-border/50 hover:bg-muted hover:text-foreground'
                        )}
                      >
                        {active &&
                          (prefersReducedMotion ? (
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-primary shadow-xs"
                            />
                          ) : (
                            <motion.span
                              layoutId="careers-cat-pill"
                              transition={TACTILE_SPRING}
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-primary shadow-xs"
                            />
                          ))}
                        <span className="relative z-10">{cat.label}</span>
                      </button>
                    );
                  })}
                  {(searchQuery || selectedCategory !== 'all' || selectedCompensation !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('all');
                        setSelectedCompensation('all');
                      }}
                      className="min-h-[40px] px-2 text-xs font-medium text-destructive hover:underline ml-1"
                    >
                      Filters herstellen
                    </button>
                  )}
                </div>
              </div>
            </ScrollReveal>

            {/* Matrix Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredJobs.map((job, idx) => (
                <motion.div
                  key={job.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.36,
                    delay: prefersReducedMotion ? 0 : Math.min(idx * 0.03, 0.24),
                    ease: ENTERPRISE_EASE,
                  }}
                  className="flex min-w-0"
                >
                  <TactileCard className="w-full rounded-2xl min-w-0">
                    <Card className="enterprise-surface enterprise-surface-interactive rounded-2xl flex h-full flex-col justify-between group min-w-0">
                      <CardContent className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col justify-between">
                        <div className="space-y-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-muted-foreground bg-muted px-2.5 py-0.5 rounded-md tabular-nums">
                              ID: {job.code}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn('text-[11px] font-semibold', getCategoryBadgeClass(job.category))}
                            >
                              {job.categoryLabel}
                            </Badge>
                          </div>

                          <div>
                            <h3 className="text-base sm:text-lg font-bold text-foreground group-hover:text-primary transition-colors leading-snug">
                              {job.title}
                            </h3>
                            <p className="text-xs text-muted-foreground mt-1 font-medium">
                              {job.domain}
                            </p>
                          </div>

                          <div className="p-3.5 rounded-xl bg-muted/45 border border-border/60 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                              <Euro aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>{job.compensationModel}</span>
                            </div>
                            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                              {job.compensationSummary}
                            </p>
                          </div>

                          <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                            {job.aboutRole}
                          </p>

                          <div className="space-y-1.5 text-xs text-muted-foreground pt-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <Clock aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">{job.hours} · {job.contractType}</span>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <GraduationCap aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">{job.education} ({job.experienceYears})</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-4 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                          <TactilePress className="flex-1 sm:flex-initial">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setActiveJobDetail(job)}
                              className="min-h-[40px] w-full sm:w-auto rounded-full text-xs px-3.5 gap-1.5"
                            >
                              <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                              <span>Details &amp; Taken</span>
                            </Button>
                          </TactilePress>

                          <TactilePress className="flex-1 sm:flex-initial">
                            <Button
                              size="sm"
                              onClick={() => handleOpenApply(job)}
                              className="min-h-[40px] w-full sm:w-auto rounded-full text-xs px-4 gap-1.5 font-semibold"
                            >
                              <span>Solliciteren</span>
                              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                            </Button>
                          </TactilePress>
                        </div>
                      </CardContent>
                    </Card>
                  </TactileCard>
                </motion.div>
              ))}
            </div>

            {filteredJobs.length === 0 && (
              <div className="enterprise-surface p-10 sm:p-12 text-center rounded-2xl border-dashed space-y-3">
                <p className="text-sm font-semibold text-foreground">
                  Geen functies gevonden voor deze zoekopdracht
                </p>
                <p className="text-xs text-muted-foreground">
                  Probeer een andere categorie of herstel de filters.
                </p>
                <TactilePress>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                      setSelectedCompensation('all');
                    }}
                    className="min-h-[40px] rounded-full text-xs px-5"
                  >
                    Alle 13 functies tonen
                  </Button>
                </TactilePress>
              </div>
            )}
          </div>
        </section>

        {/* 4-Stappen Procedure Banner */}
        <section className="py-14 sm:py-16 border-t border-border/50 bg-muted/20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-8">
            <ScrollReveal className="text-center space-y-1.5">
              <span className="text-xs font-semibold text-primary uppercase tracking-[0.06em]">
                Snel &amp; Transparant
              </span>
              <h2 className="text-xl sm:text-3xl font-bold tracking-[-0.02em] text-foreground">
                De Sollicitatie- &amp; Onboardingprocedure
              </h2>
            </ScrollReveal>

            <StaggerGroup stagger={0.065} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              {[
                {
                  step: '01',
                  title: 'Kennismaking',
                  desc: 'Stuur je gegevens of LinkedIn via het formulier met vacature-ID.',
                  accent: 'bg-primary/10 text-primary',
                },
                {
                  step: '02',
                  title: 'Videogesprek (30 min)',
                  desc: 'Scherp gesprek over je trackrecord, beschikbaarheid en fee-structuur.',
                  accent: 'bg-primary/10 text-primary',
                },
                {
                  step: '03',
                  title: 'Contract & Setup',
                  desc: 'Modelovereenkomst (ZZP of vast), apparatuur in bruikleen & academie.',
                  accent: 'bg-primary/10 text-primary',
                },
                {
                  step: '04',
                  title: 'Start 100% Remote',
                  desc: 'Direct aan de slag met warme leads, data en persoonlijke begeleiding.',
                  accent: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
                },
              ].map((item) => (
                <StaggerItem key={item.step} className="flex min-w-0">
                  <TactileCard
                    className="enterprise-surface enterprise-surface-interactive p-5 rounded-2xl w-full text-left sm:text-center"
                    innerClassName="space-y-2"
                  >
                    <span
                      className={cn(
                        'h-8 w-8 rounded-full font-mono font-bold text-xs inline-flex items-center justify-center tabular-nums',
                        item.accent
                      )}
                    >
                      {item.step}
                    </span>
                    <h3 className="font-semibold text-sm text-foreground">{item.title}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                  </TactileCard>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </section>
      </main>

      {/* VACATURE DETAIL MODAL */}
      <Dialog open={!!activeJobDetail} onOpenChange={(open) => !open && setActiveJobDetail(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] max-h-[90dvh] overflow-y-auto rounded-2xl p-5 sm:p-6">
          {activeJobDetail && (
            <div className="space-y-5">
              <DialogHeader>
                <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                  <span className="font-mono text-xs font-bold text-muted-foreground bg-muted px-2.5 py-0.5 rounded-md tabular-nums">
                    VACATURE [{activeJobDetail.code}/13]
                  </span>
                  <Badge variant="outline" className={cn('text-xs', getCategoryBadgeClass(activeJobDetail.category))}>
                    {activeJobDetail.categoryLabel}
                  </Badge>
                </div>
                <DialogTitle className="text-xl sm:text-2xl font-bold text-foreground mt-2 text-left">
                  {activeJobDetail.title}
                </DialogTitle>
                <p className="text-xs sm:text-sm text-primary font-medium text-left">
                  {activeJobDetail.domain}
                </p>
              </DialogHeader>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-muted/45 text-xs">
                <div>
                  <dt className="text-[11px] text-muted-foreground">Locatie</dt>
                  <dd className="font-semibold text-foreground mt-0.5">{activeJobDetail.location}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Uren per week</dt>
                  <dd className="font-semibold text-foreground mt-0.5">{activeJobDetail.hours}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Dienstverband</dt>
                  <dd className="font-semibold text-foreground mt-0.5">{activeJobDetail.contractType}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Opleidingsniveau</dt>
                  <dd className="font-semibold text-foreground mt-0.5">{activeJobDetail.education}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-muted-foreground">Ervaring</dt>
                  <dd className="font-semibold text-foreground mt-0.5">{activeJobDetail.experienceYears}</dd>
                </div>
              </dl>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  Over de Rol
                </h3>
                <p className="text-xs sm:text-sm text-foreground leading-relaxed">
                  {activeJobDetail.aboutRole}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  Concrete Werkzaamheden
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-sm text-foreground">
                  {activeJobDetail.tasks.map((task) => (
                    <li key={task} className="flex items-start gap-2">
                      <Check aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{task}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  Wat Wij Vragen
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-sm text-foreground">
                  {activeJobDetail.requirements.map((req) => (
                    <li key={req} className="flex items-start gap-2">
                      <ChevronRight aria-hidden="true" className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-2 text-xs sm:text-sm">
                <div className="flex items-center gap-2">
                  <Euro aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <strong className="text-emerald-800 dark:text-emerald-300">
                    Beloningsstructuur &amp; No Cure No Pay Fee
                  </strong>
                </div>
                <p className="text-foreground">{activeJobDetail.compensationSummary}</p>
                <div className="p-3 rounded-lg bg-background/80 border border-emerald-500/20 text-xs text-muted-foreground">
                  <strong className="text-foreground block mb-0.5">Rekenvoorbeeld:</strong>
                  {activeJobDetail.compensationExample}
                </div>
                <p className="text-xs text-muted-foreground pt-1">
                  <strong className="text-foreground">Cure criterium:</strong> {activeJobDetail.successCriteria}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                  Gebruikte Tools &amp; Systemen
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {activeJobDetail.toolsAndStack.map((tool) => (
                    <Badge key={tool} variant="secondary" className="text-xs font-mono">
                      {tool}
                    </Badge>
                  ))}
                </div>
              </div>

              <DialogFooter className="pt-4 border-t border-border/50 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveJobDetail(null)}
                  className="min-h-[44px] rounded-full px-5"
                >
                  Sluiten
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const j = activeJobDetail;
                    setActiveJobDetail(null);
                    handleOpenApply(j);
                  }}
                  className="min-h-[44px] rounded-full px-5 gap-1.5 font-semibold"
                >
                  <span>Direct Solliciteren op [{activeJobDetail.code}]</span>
                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* DIRECT SOLLICITATIE MODAL */}
      <Dialog open={!!applyModalJob} onOpenChange={(open) => !open && setApplyModalJob(null)}>
        <DialogContent className="max-w-lg max-h-[92vh] max-h-[92dvh] overflow-y-auto rounded-2xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl font-bold flex items-center gap-2 text-left pr-6">
              <Send aria-hidden="true" className="h-5 w-5 text-primary shrink-0" />
              <span>Solliciteren: [{applyModalJob?.code}] {applyModalJob?.title}</span>
            </DialogTitle>
            <p className="text-xs text-muted-foreground text-left">
              Direct aangesloten op het CRMos recruitment- &amp; partnernetwerk.
            </p>
          </DialogHeader>

          {applicationSuccess ? (
            <div className="py-6 text-center space-y-4">
              <div className="h-14 w-14 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 aria-hidden="true" className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-foreground">Sollicitatie Succesvol Ontvangen!</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Je sollicitatie is opgeslagen voor het recruitmentteam. Bewaar de referentie voor vragen over je aanvraag.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 max-w-xs mx-auto text-left space-y-1">
                <span className="text-[10px] uppercase font-bold text-amber-800 dark:text-amber-400 block">
                  Referentie van je sollicitatie
                </span>
                <div className="flex items-center justify-between gap-2 font-mono text-xs font-bold text-foreground">
                  <span className="truncate">{applicationSuccess}</span>
                  <button
                    type="button"
                    aria-label="Kopieer sollicitatiereferentie"
                    onClick={() => {
                      navigator.clipboard.writeText(applicationSuccess);
                      toast.success('Referentie gekopieerd');
                    }}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-500/15"
                  >
                    <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-muted/40 border text-xs text-left text-muted-foreground space-y-1">
                <strong className="text-foreground block">Volgende stap:</strong>
                Binnen 24 uur ontvang je een uitnodiging voor een virtueel kennismakingsgesprek van 30 minuten.
              </div>

              <Button
                onClick={() => {
                  setApplyModalJob(null);
                  setApplicationSuccess(null);
                }}
                className="min-h-[44px] rounded-full w-full"
              >
                Sluiten
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmitApplication} className="space-y-3.5 py-2 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="apply-first-name" className="text-xs font-semibold">Voornaam *</Label>
                  <Input
                    id="apply-first-name"
                    required
                    autoComplete="given-name"
                    value={formFirstName}
                    onChange={(e) => setFormFirstName(e.target.value)}
                    placeholder="bijv. Alex"
                    className="h-10 text-xs sm:text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="apply-last-name" className="text-xs font-semibold">Achternaam *</Label>
                  <Input
                    id="apply-last-name"
                    required
                    autoComplete="family-name"
                    value={formLastName}
                    onChange={(e) => setFormLastName(e.target.value)}
                    placeholder="bijv. Jansen"
                    className="h-10 text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="apply-email" className="text-xs font-semibold">E-mailadres *</Label>
                  <Input
                    id="apply-email"
                    required
                    type="email"
                    autoComplete="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="naam@domein.nl"
                    className="h-10 text-xs sm:text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="apply-phone" className="text-xs font-semibold">Telefoonnummer *</Label>
                  <Input
                    id="apply-phone"
                    required
                    type="tel"
                    autoComplete="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+31 6 12345678"
                    className="h-10 text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="apply-contract" className="text-xs font-semibold">Gewenste Contractvorm</Label>
                  <select
                    id="apply-contract"
                    value={formContractType}
                    onChange={(e) => setFormContractType(e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="ZZP / Freelance">ZZP / Freelance (Overeenkomst van Opdracht)</option>
                    <option value="Vast / Hybride">Vast Contract / Hybride (Salaris + Fee)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="apply-hours" className="text-xs font-semibold">Beschikbaarheid</Label>
                  <select
                    id="apply-hours"
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="32–40 uur per week">Fulltime (32–40 uur)</option>
                    <option value="24–32 uur per week">Parttime (24–32 uur)</option>
                    <option value="Flexibel per project">Flexibel per project</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="apply-experience" className="text-xs font-semibold">Ervaringsniveau in dit domein</Label>
                <select
                  id="apply-experience"
                  value={formExperienceYears}
                  onChange={(e) => setFormExperienceYears(e.target.value)}
                  className="w-full h-10 rounded-md border border-input bg-background px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="1-3 jaar">1–3 jaar relevante ervaring</option>
                  <option value="3-5 jaar">3–5 jaar relevante ervaring</option>
                  <option value="5-8 jaar">5–8 jaar relevante ervaring (Senior)</option>
                  <option value="8+ jaar">8+ jaar aantoonbaar topniveau (Lead / Principal)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="apply-linkedin" className="text-xs font-semibold">LinkedIn Profiel of CV URL (Optioneel)</Label>
                <Input
                  id="apply-linkedin"
                  type="url"
                  autoComplete="url"
                  value={formLinkedIn}
                  onChange={(e) => setFormLinkedIn(e.target.value)}
                  placeholder="https://linkedin.com/in/jouwnaam"
                  className="h-10 text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="apply-motivation" className="text-xs font-semibold">Korte Motivatie &amp; Trackrecord</Label>
                <Textarea
                  id="apply-motivation"
                  value={formMotivation}
                  onChange={(e) => setFormMotivation(e.target.value)}
                  placeholder="Beschrijf beknopt jouw ervaring, netwerk en waarom dit No Cure No Pay / succesfeemodel jou aanspreekt..."
                  className="min-h-[84px] text-xs sm:text-sm resize-none"
                />
              </div>

              <DialogFooter className="pt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setApplyModalJob(null)}
                  className="min-h-[44px] rounded-full px-5"
                >
                  Annuleren
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  size="sm"
                  className="min-h-[44px] rounded-full px-5 font-semibold gap-1.5"
                >
                  <Send aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Sollicitatie Indienen</span>
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </PublicPageShell>
  );
}
