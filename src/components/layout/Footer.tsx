import { Link } from 'react-router-dom';
import { useTranslation } from '@/stores/languageStore';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { ScrollReveal, TactilePress } from '@/components/motion/PublicMotion';
import { ChevronRight } from 'lucide-react';

interface FooterProps {
  hidePreFooter?: boolean;
}

export function Footer({ hidePreFooter = false }: FooterProps) {
  const { t, language } = useTranslation();

  return (
    <footer className="border-t border-border/50 bg-muted/20 text-foreground transition-colors safe-area-pb">
      {/* Calm Enterprise Pre-Footer Callout */}
      {!hidePreFooter && (
        <div className="border-b border-border/40 bg-background/60 py-16 sm:py-20 px-4 sm:px-6 lg:px-8 text-center relative overflow-hidden">
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[240px] bg-primary/[0.06] blur-[120px] rounded-full pointer-events-none"
          />

          <ScrollReveal className="relative mx-auto max-w-3xl space-y-5">
            <span className="enterprise-eyebrow uppercase text-[11px]">
              {t('Start Today')}
            </span>
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.025em] text-foreground text-balance leading-tight">
              {t('Ready to experience CRMos in action?')}
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto leading-relaxed">
              {t('Apply with your business email. Activate your account after approval.')}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <TactilePress className="w-full sm:w-auto">
                <Link
                  to="/register"
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-full bg-primary px-7 py-2.5 text-sm font-medium text-primary-foreground shadow-sm shadow-primary/20 hover:bg-primary/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  <span>{t('Request access')}</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </Link>
              </TactilePress>
              <TactilePress className="w-full sm:w-auto">
                <Link
                  to="/pricing"
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1 rounded-full border border-border/70 bg-background/80 px-7 py-2.5 text-sm font-medium text-foreground hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  <span>{t('View Pricing')}</span>
                </Link>
              </TactilePress>
            </div>
          </ScrollReveal>
        </div>
      )}

      {/* Structured Enterprise Footer Directory */}
      <ScrollReveal className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8" distance={16}>
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-5 text-[13px]">
          {/* Brand Info & Mission */}
          <div className="sm:col-span-2 lg:pr-8 space-y-4">
            <Link
              to="/"
              aria-label="CRMos.one — Startpagina"
              className="inline-flex min-h-[44px] items-center rounded-xl transition-transform hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <CRMosLogo size="sm" lazy />
            </Link>
            <p className="text-xs leading-relaxed text-muted-foreground max-w-sm">
              {language === 'nl'
                ? 'Eén verbonden platform voor sales, klantcontact, werkgebieden en recruitment.'
                : 'One connected platform for sales, contact center, territories and recruitment.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1">
              <Link
                to="/#voordelen"
                className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors underline-offset-4 hover:underline"
              >
                {t('Benefits')}
              </Link>
              <span aria-hidden="true">·</span>
              <Link
                to="/#faq"
                className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors underline-offset-4 hover:underline"
              >
                {t('FAQ')}
              </Link>
            </div>
          </div>

          {/* Solutions & Disciplines */}
          <div>
            <h3 className="font-semibold tracking-[0.06em] text-foreground uppercase text-[11px]">
              Oplossingen
            </h3>
            <ul className="mt-3 space-y-1 text-muted-foreground">
              <li>
                <Link to="/solutions?tab=field-sales" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Field Sales &amp; D2D
                </Link>
              </li>
              <li>
                <Link to="/solutions?tab=callcenter" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Callcenter Software
                </Link>
              </li>
              <li>
                <Link to="/solutions?tab=recruitment" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Recruitment CRM
                </Link>
              </li>
              <li>
                <Link to="/solutions?tab=revenue" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Recruitment to Revenue
                </Link>
              </li>
              <li>
                <Link to="/solutions?tab=automation" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Sales Automation
                </Link>
              </li>
              <li>
                <Link to="/data-intelligence" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors font-medium text-foreground/90">
                  Werkgebieden
                </Link>
              </li>
              <li>
                <Link to="/solutions" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Alle Oplossingen
                </Link>
              </li>
            </ul>
          </div>

          {/* Comparisons */}
          <div>
            <h3 className="font-semibold tracking-[0.06em] text-foreground uppercase text-[11px]">
              Vergelijk Software
            </h3>
            <ul className="mt-3 space-y-1 text-muted-foreground">
              <li>
                <Link to="/compare?competitor=salesdock" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  CRMos vs Salesdock
                </Link>
              </li>
              <li>
                <Link to="/compare?competitor=leaddesk" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  CRMos vs LeadDesk
                </Link>
              </li>
              <li>
                <Link to="/compare?competitor=recruit-crm" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  CRMos vs Recruit CRM
                </Link>
              </li>
              <li>
                <Link to="/compare" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Alles-in-1
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Kostenvergelijking
                </Link>
              </li>
            </ul>
          </div>

          {/* Account & Careers */}
          <div>
            <h3 className="font-semibold tracking-[0.06em] text-foreground uppercase text-[11px]">
              Account &amp; carrière
            </h3>
            <ul className="mt-3 space-y-1 text-muted-foreground">
              <li>
                <Link
                  to="/careers"
                  className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-foreground hover:text-primary transition-colors"
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>Vacatures</span>
                </Link>
              </li>
              <li>
                <Link to="/login" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  {t('Log in')}
                </Link>
              </li>
              <li>
                <Link to="/register" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  Toegang aanvragen
                </Link>
              </li>
              <li>
                <a href="mailto:info@crmos.one" className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors">
                  info@crmos.one
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright & legal row */}
        <div className="mt-10 border-t border-border/40 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>&copy; {new Date().getFullYear()} CRMos Inc. {t('All rights reserved.')}</p>
          <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-1">
            <a
              className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors"
              href="mailto:info@crmos.one?subject=Privacybeleid%20opvragen"
            >
              {t('Privacy Policy')}
            </a>
            <span aria-hidden="true">·</span>
            <a
              className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors"
              href="mailto:info@crmos.one?subject=Algemene%20voorwaarden%20opvragen"
            >
              {t('Terms of Service')}
            </a>
            <span aria-hidden="true">·</span>
            <a
              className="inline-flex min-h-[36px] items-center hover:text-foreground transition-colors"
              href="mailto:info@crmos.one?subject=Beveiliging%20opvragen"
            >
              {t('Security')}
            </a>
          </div>
        </div>
      </ScrollReveal>
    </footer>
  );
}
