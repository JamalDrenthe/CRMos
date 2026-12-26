import { Fragment, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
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
import { useTranslation } from '@/stores/languageStore';
import { crmosPlanPrices, crmosTelephonyPrices, formatCrmosPrice } from '@/lib/crmosPricing';
import { cn } from '@/lib/utils';
import { Check, X, ChevronRight, PhoneCall } from 'lucide-react';

export function PricingPage() {
  const navigate = useNavigate();
  const { t, language } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const priceLabel = (amount: number) => formatCrmosPrice(amount, language);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');

  const plans = [
    {
      id: 'starter',
      name: t('Starter'),
      description: t('For solopreneurs and small sales teams that need clean deal & relationship management.'),
      prices: crmosPlanPrices.starter,
      badge: null,
      popular: false,
      features: [
        t('Up to 5 team members'),
        t('2,500 Contacts & Companies'),
        t('Visual Sales Kanban Pipeline'),
        t('Activity & Task Tracking'),
        t('Basic Dashboards & Reports'),
        t('Email & Communication Log'),
        t('Community Support'),
      ],
      notIncluded: [
        t('Recruitment (ATS) Module'),
        t('Contact Center Workspace & Pitch Flows'),
        t('Game & Commissions'),
        t('Territory management'),
        t('Custom Workflows & Automations'),
      ],
      cta: t('Request access'),
      buttonVariant: 'outline' as const,
    },
    {
      id: 'pro',
      name: t('Professional'),
      description: t('For ambitious commercial and recruitment teams scaling operations.'),
      prices: crmosPlanPrices.pro,
      badge: t('Most Popular'),
      popular: true,
      features: [
        t('Up to 15 team members'),
        t('Unlimited Contacts, Companies & Deals'),
        t('Full ATS Recruitment (Candidates & Jobs)'),
        t('Contact Center Workspace & Campaigns'),
        t('Interactive Pitch Flows (Calling scripts)'),
        t('Sales Quotes & Product Catalog'),
        t('No-Code Workflow Automations'),
        t('360° Contact Profile & Scoring'),
        t('Priority Email & Chat Support'),
      ],
      notIncluded: [
        t('Game & Streak System'),
        t('Maps by postcode'),
        t('Dedicated Cloud Infrastructure'),
      ],
      cta: t('Request access'),
      buttonVariant: 'default' as const,
    },
    {
      id: 'enterprise',
      name: t('Enterprise'),
      description: t('For large organizations, call centers and multi-branch agencies needing full control.'),
      prices: crmosPlanPrices.enterprise,
      badge: t('Enterprise features'),
      popular: false,
      features: [
        t('Unlimited team members & seats'),
        t('Everything in Professional included'),
        t('Full Game, Badges & Commissions'),
        t('Territory Management & Postcode Assignment'),
        t('Custom Dashboard Builder with KPI widgets'),
        t('Audit Logs & Compliance Tracking'),
        t('Custom Webhooks & REST API Access'),
        t('99.9% SLA & Dedicated Account Manager'),
        t('Personal Onboarding & Migration Assistance'),
      ],
      notIncluded: [],
      cta: t('Request access'),
      buttonVariant: 'outline' as const,
    },
  ];

  const comparisonFeatures = [
    {
      category: t('CRM & Sales Pipeline'),
      items: [
        { name: t('Visual Kanban Pipeline'), starter: true, pro: true, enterprise: true },
        { name: t('Unlimited Contacts & Companies'), starter: false, pro: true, enterprise: true },
        { name: t('360° Contact Insights & Score'), starter: false, pro: true, enterprise: true },
        { name: t('Quote Generator & Products'), starter: false, pro: true, enterprise: true },
      ],
    },
    {
      category: t('Recruitment (ATS)'),
      items: [
        { name: t('Candidate Pipeline & Tracking'), starter: false, pro: true, enterprise: true },
        { name: t('Job Opening Management'), starter: false, pro: true, enterprise: true },
        { name: t('Candidate Skills & Match Score'), starter: false, pro: true, enterprise: true },
      ],
    },
    {
      category: t('Contact Center & Telephony'),
      items: [
        { name: t('Agent Call Workspace & Timer'), starter: false, pro: true, enterprise: true },
        { name: t('Inbound & Outbound Campaigns'), starter: false, pro: true, enterprise: true },
        { name: t('Interactive Pitch Flow Decision Trees'), starter: false, pro: true, enterprise: true },
      ],
    },
    {
      category: t('Advanced Operations'),
      items: [
        { name: t('No-Code Workflow Triggers'), starter: false, pro: true, enterprise: true },
        { name: t('Game, Badges & Streaks'), starter: false, pro: false, enterprise: true },
        { name: t('Territory Postcode Polygon Maps'), starter: false, pro: false, enterprise: true },
        { name: t('Dashboard Widget Builder'), starter: false, pro: false, enterprise: true },
        { name: t('Audit Logs & Compliance'), starter: false, pro: false, enterprise: true },
      ],
    },
  ];

  const pricingFaqs = [
    {
      q: t('Can I switch or cancel my plan at any time?'),
      a: 'Ja, je kunt op elk moment upgraden, downgraden of je abonnement stopzetten. Bij een jaarlijks abonnement blijft je toegang actief tot het einde van de facturatieperiode.',
    },
    {
      q: t('Does telephony have a setup fee?'),
      a: `${t('Managed telephony is a separate add-on with a one-time setup fee of')} ${priceLabel(crmosTelephonyPrices.setup)}. ${t('Twilio bills its own charges separately.')}`,
    },
    {
      q: t('How does the 14-day free trial work?'),
      a: 'Vraag het gewenste pakket aan met je zakelijke e-mailadres. CRMos beoordeelt de aanvraag. Na goedkeuring activeer je je account.',
    },
  ];

  const includedSrLabel = language === 'nl' ? 'Inbegrepen' : 'Included';
  const notIncludedSrLabel = language === 'nl' ? 'Niet inbegrepen' : 'Not included';

  return (
    <PublicPageShell>
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 pb-20 focus:outline-none">
        {/* ===================================================================== */}
        {/* PRICING HEADER */}
        {/* ===================================================================== */}
        <section className="relative pt-14 pb-12 sm:pt-20 sm:pb-16 text-center px-4 sm:px-6 lg:px-8 overflow-x-clip">
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(600px,100%)] h-[280px] bg-primary/[0.06] blur-[140px] rounded-full pointer-events-none -z-10"
          />

          <StaggerGroup immediate stagger={0.07} delayChildren={0.02} className="max-w-3xl mx-auto space-y-5">
            <StaggerItem>
              <span className="enterprise-eyebrow">
                <span>{t('Transparent Pricing')}</span>
              </span>
            </StaggerItem>
            <StaggerItem>
              <h1 className="text-[clamp(2.125rem,1.25rem+3.2vw,4rem)] font-bold tracking-[-0.03em] text-foreground leading-[1.06] text-balance">
                {t('Simple, transparent pricing for every team')}
              </h1>
            </StaggerItem>
            <StaggerItem>
              <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl mx-auto">
                {t('Apply with your business email. Activate your account after approval.')}
                <span className="block mt-2 text-sm font-medium text-foreground/80">
                  {t('All prices exclude VAT.')}
                </span>
              </p>
            </StaggerItem>

            {/* Accessible Billing Cycle Toggle */}
            <StaggerItem className="pt-4 flex items-center justify-center">
              <div
                role="group"
                aria-label={language === 'nl' ? 'Facturatieperiode kiezen' : 'Choose billing cycle'}
                className="inline-flex items-center rounded-full border border-border/70 bg-muted/60 p-1 backdrop-blur-md"
              >
                <button
                  type="button"
                  aria-pressed={billingCycle === 'monthly'}
                  onClick={() => setBillingCycle('monthly')}
                  className={cn(
                    'relative min-h-[40px] whitespace-nowrap rounded-full px-3.5 sm:px-5 py-1.5 text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98]',
                    billingCycle === 'monthly'
                      ? 'text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {billingCycle === 'monthly' &&
                    (prefersReducedMotion ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/70"
                      />
                    ) : (
                      <motion.span
                        layoutId="pricing-billing-pill"
                        transition={TACTILE_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/70"
                      />
                    ))}
                  <span className="relative z-10">{t('Monthly')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={billingCycle === 'annual'}
                  onClick={() => setBillingCycle('annual')}
                  className={cn(
                    'relative min-h-[40px] whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3.5 sm:px-5 py-1.5 text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98]',
                    billingCycle === 'annual'
                      ? 'text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {billingCycle === 'annual' &&
                    (prefersReducedMotion ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/70"
                      />
                    ) : (
                      <motion.span
                        layoutId="pricing-billing-pill"
                        transition={TACTILE_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-border/70"
                      />
                    ))}
                  <span className="relative z-10">{t('Annual')}</span>
                  <span className="relative z-10 whitespace-nowrap rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 text-[11px] font-semibold">
                    {t('Save 20%')}
                  </span>
                </button>
              </div>
            </StaggerItem>
          </StaggerGroup>
        </section>

        {/* ===================================================================== */}
        {/* PRICING CARDS */}
        {/* ===================================================================== */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-16 sm:pb-20">
          <StaggerGroup
            immediate
            delayChildren={0.14}
            stagger={0.07}
            className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch"
          >
            {plans.map((plan) => {
              const price = plan.prices[billingCycle];

              return (
                <StaggerItem key={plan.id} className="flex min-w-0">
                  <TactileCard
                    className={cn(
                      'w-full rounded-3xl min-w-0',
                      plan.popular && 'lg:-translate-y-1.5'
                    )}
                  >
                    <Card
                      className={cn(
                        'enterprise-surface relative flex h-full flex-col justify-between rounded-3xl min-w-0',
                        plan.popular
                          ? 'border-primary/70 ring-1 ring-primary/25 shadow-xl'
                          : 'border-border/70'
                      )}
                    >
                      {plan.badge && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20">
                          <span
                            className={cn(
                              'whitespace-nowrap rounded-full font-semibold text-[11px] px-3.5 py-1 shadow-sm',
                              plan.popular
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-secondary text-foreground border border-border/80'
                            )}
                          >
                            {plan.badge}
                          </span>
                        </div>
                      )}

                      <div className="p-6 sm:p-8 flex-1 flex flex-col">
                        <CardHeader className="p-0 pb-6">
                          <CardTitle className="text-2xl font-bold tracking-tight">{plan.name}</CardTitle>
                          <CardDescription className="text-xs sm:text-sm mt-1.5 min-h-[40px] text-muted-foreground leading-relaxed">
                            {plan.description}
                          </CardDescription>
                          <div className="mt-6 flex flex-wrap items-baseline gap-1.5 tabular-nums">
                            <AnimatePresence mode="wait" initial={false}>
                              <motion.span
                                key={`${plan.id}-${billingCycle}`}
                                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                                transition={{ duration: 0.22, ease: ENTERPRISE_EASE }}
                                className="inline-block text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-foreground"
                              >
                                {priceLabel(price)}
                              </motion.span>
                            </AnimatePresence>
                            <span className="text-sm font-medium text-muted-foreground">/{t('month')}</span>
                            {billingCycle === 'annual' && (
                              <span className="w-full sm:w-auto sm:ml-1 text-xs text-muted-foreground">
                                ({t('billed annually')})
                              </span>
                            )}
                          </div>
                        </CardHeader>

                        <CardContent className="p-0 space-y-6 flex-1 flex flex-col">
                          <TactilePress className="w-full">
                            <Button
                              size="lg"
                              variant={plan.buttonVariant}
                              className={cn(
                                'w-full min-h-[48px] rounded-full font-medium text-sm transition-colors',
                                plan.popular && 'shadow-md shadow-primary/20'
                              )}
                              onClick={() => navigate(`/register?plan=${plan.id}`)}
                            >
                              <span>{plan.cta}</span>
                              <ChevronRight aria-hidden="true" className="h-4 w-4 ml-1" />
                            </Button>
                          </TactilePress>

                          <div className="space-y-3 pt-6 border-t border-border/50 flex-1">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                              {t('What is included:')}
                            </p>
                            <ul className="space-y-2.5">
                              {plan.features.map((feature) => (
                                <li key={feature} className="flex items-start gap-2.5 text-xs sm:text-sm">
                                  <Check aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <span className="text-foreground">{feature}</span>
                                </li>
                              ))}
                            </ul>

                            {plan.notIncluded.length > 0 && (
                              <ul className="pt-3 border-t border-border/40 space-y-2.5">
                                {plan.notIncluded.map((feature) => (
                                  <li key={feature} className="flex items-start gap-2.5 text-xs sm:text-sm text-muted-foreground/80">
                                    <X aria-hidden="true" className="h-4 w-4 text-muted-foreground/60 shrink-0 mt-0.5" />
                                    <span>{feature}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </CardContent>
                      </div>
                    </Card>
                  </TactileCard>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </section>

        {/* ===================================================================== */}
        {/* MANAGED TELEPHONY ADD-ON */}
        {/* ===================================================================== */}
        <section aria-labelledby="telephony-pricing-title" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          <ScrollReveal>
            <TactileCard
              interactive={false}
              className="enterprise-surface rounded-3xl border-primary/35 p-6 sm:p-8 lg:p-10"
            >
              <div className="max-w-3xl space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 border border-primary/20 px-3 py-1 text-xs font-semibold text-primary">
                  <PhoneCall aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{t('Separate add-on · In preparation')}</span>
                </div>
                <h2 id="telephony-pricing-title" className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-foreground">
                  {t('Managed CRMos telephony')}
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-muted-foreground">
                  {t('We set up a separate Twilio account in your company’s name and connect it to CRMos. The add-on is not yet available to activate.')}
                </p>
              </div>

              <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: t('Connection and setup'), amount: crmosTelephonyPrices.setup, unit: t('one time per company') },
                  { label: t('Platform and management'), amount: crmosTelephonyPrices.monthly, unit: t('per company per month') },
                  { label: t('Each additional calling agent'), amount: crmosTelephonyPrices.extraAgentMonthly, unit: t('per agent per month') },
                ].map(({ label, amount, unit }) => (
                  <div key={label} className="rounded-2xl border border-border/70 bg-background/60 p-5 transition-colors hover:border-primary/30">
                    <dt className="text-sm font-medium text-foreground">{label}</dt>
                    <dd className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                      {priceLabel(amount)}
                    </dd>
                    <dd className="mt-1 text-xs sm:text-sm text-muted-foreground">{unit}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-sm text-muted-foreground">
                {crmosTelephonyPrices.includedAgents} {t('calling agents are included in the monthly management fee.')}
              </p>

              <div className="mt-8 border-t border-border/60 pt-6">
                <h3 className="text-lg font-semibold text-foreground">{t('Choose one CRMos calling option')}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('This option is charged in addition to the monthly telephony management fee.')}
                </p>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border/60 bg-muted/40 p-5 transition-colors hover:border-primary/30">
                    <dt className="text-sm font-medium text-foreground">{t('Pay per minute')}</dt>
                    <dd className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                      {priceLabel(crmosTelephonyPrices.perMinute)}{' '}
                      <span className="text-sm font-medium text-muted-foreground">{t('per minute')}</span>
                    </dd>
                  </div>
                  <div className="rounded-2xl border border-border/60 bg-muted/40 p-5 transition-colors hover:border-primary/30">
                    <dt className="text-sm font-medium text-foreground">{t('Unlimited CRMos minutes')}</dt>
                    <dd className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                      {priceLabel(crmosTelephonyPrices.unlimitedMonthly)}{' '}
                      <span className="text-sm font-medium text-muted-foreground">{t('per company per month')}</span>
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 max-w-3xl text-xs sm:text-sm leading-relaxed text-muted-foreground">
                  {t('For regular Dutch landline and mobile numbers only. Premium and international numbers are excluded. Unlimited means no CRMos per-minute charge. Twilio numbers and usage are billed separately by Twilio, including on the unlimited option. A CRMos subscription is separate. All prices exclude VAT.')}
                </p>
              </div>
            </TactileCard>
          </ScrollReveal>
        </section>

        {/* ===================================================================== */}
        {/* DETAILED FEATURE COMPARISON TABLE */}
        {/* ===================================================================== */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <ScrollReveal className="text-center max-w-3xl mx-auto mb-10 space-y-2">
            <h2 className="text-[clamp(1.5rem,1.15rem+1.5vw,2.25rem)] font-bold tracking-[-0.02em] text-foreground">
              {t('Compare all plan capabilities')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('A complete overview of modules, limits and features.')}
            </p>
          </ScrollReveal>

          <p className="text-xs text-muted-foreground md:hidden text-right mb-2">
            Veeg horizontaal om alle pakketten te vergelijken →
          </p>

          <ScrollReveal>
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="pricing-table-caption"
              className="enterprise-surface rounded-3xl overflow-x-auto overscroll-x-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <table className="w-full min-w-[640px] text-left border-collapse">
                <caption id="pricing-table-caption" className="sr-only">
                  Functievergelijking tussen Starter, Professional en Enterprise pakketten
                </caption>
                <thead>
                  <tr className="border-b border-border/60 bg-muted/50">
                    <th
                      scope="col"
                      className="sticky left-0 z-10 bg-muted/95 backdrop-blur-sm py-4 px-5 sm:px-6 text-xs sm:text-sm font-semibold text-foreground min-w-[200px]"
                    >
                      {t('Features')}
                    </th>
                    {plans.map((plan) => (
                      <th
                        key={plan.id}
                        scope="col"
                        className={cn(
                          'py-4 px-4 sm:px-6 text-xs sm:text-sm font-semibold text-center text-foreground tabular-nums',
                          plan.popular && 'bg-primary/[0.06]'
                        )}
                      >
                        <span className="block">{plan.name}</span>
                        <span className="block text-xs font-normal text-muted-foreground mt-0.5">
                          {priceLabel(plan.prices[billingCycle])}/{t('month')}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 text-xs sm:text-sm">
                  {comparisonFeatures.map((category) => (
                    <Fragment key={category.category}>
                      <tr className="bg-muted/30">
                        <th
                          scope="colgroup"
                          colSpan={4}
                          className="py-3 px-5 sm:px-6 font-semibold text-[11px] tracking-[0.06em] uppercase text-muted-foreground text-left"
                        >
                          {category.category}
                        </th>
                      </tr>
                      {category.items.map((item) => (
                        <tr key={item.name} className="hover:bg-muted/25 transition-colors">
                          <th
                            scope="row"
                            className="sticky left-0 z-10 bg-card/95 backdrop-blur-sm py-3.5 px-5 sm:px-6 font-medium text-foreground text-left"
                          >
                            {item.name}
                          </th>
                          <td className="py-3.5 px-4 sm:px-6 text-center">
                            {item.starter ? (
                              <>
                                <Check aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                                <span className="sr-only">{includedSrLabel}</span>
                              </>
                            ) : (
                              <>
                                <X aria-hidden="true" className="h-4 w-4 text-muted-foreground/45 mx-auto" />
                                <span className="sr-only">{notIncludedSrLabel}</span>
                              </>
                            )}
                          </td>
                          <td className="py-3.5 px-4 sm:px-6 text-center bg-primary/[0.04]">
                            {item.pro ? (
                              <>
                                <Check aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                                <span className="sr-only">{includedSrLabel}</span>
                              </>
                            ) : (
                              <>
                                <X aria-hidden="true" className="h-4 w-4 text-muted-foreground/45 mx-auto" />
                                <span className="sr-only">{notIncludedSrLabel}</span>
                              </>
                            )}
                          </td>
                          <td className="py-3.5 px-4 sm:px-6 text-center">
                            {item.enterprise ? (
                              <>
                                <Check aria-hidden="true" className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                                <span className="sr-only">{includedSrLabel}</span>
                              </>
                            ) : (
                              <>
                                <X aria-hidden="true" className="h-4 w-4 text-muted-foreground/45 mx-auto" />
                                <span className="sr-only">{notIncludedSrLabel}</span>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </ScrollReveal>
        </section>

        {/* ===================================================================== */}
        {/* PRICING FAQ */}
        {/* ===================================================================== */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-8">
          <ScrollReveal className="text-center mb-10 space-y-2">
            <span className="enterprise-eyebrow">{t('Frequently Asked Questions')}</span>
            <h2 className="text-[clamp(1.5rem,1.15rem+1.5vw,2.25rem)] font-bold tracking-[-0.02em] text-foreground">
              Vragen over tarieven en toegang
            </h2>
          </ScrollReveal>
          <StaggerGroup stagger={0.07} className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {pricingFaqs.map((faq) => (
              <StaggerItem key={faq.q} className="flex min-w-0">
                <TactileCard
                  className="enterprise-surface enterprise-surface-interactive rounded-2xl p-6 w-full"
                  innerClassName="space-y-2.5"
                >
                  <article className="space-y-2.5">
                    <h3 className="font-semibold text-sm sm:text-base text-foreground leading-snug">
                      {faq.q}
                    </h3>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {faq.a}
                    </p>
                  </article>
                </TactileCard>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </section>
      </main>

      <Footer />
    </PublicPageShell>
  );
}
