import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/stores/languageStore';
import { Menu, X, LayoutDashboard, ChevronRight } from 'lucide-react';

export function Navbar() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthStore();
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);


  return (
    <header onKeyDown={e => { if (e.key === 'Escape') { setMobileMenuOpen(false); e.currentTarget.querySelector<HTMLButtonElement>('[aria-controls="mobile-nav"]')?.focus(); } }} className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/70 backdrop-blur-xl transition-all duration-300">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Apple-style Brand Logo */}
        <Link
          to="/"
          className="flex items-center gap-2.5 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]"
        >
          <CRMosLogo size="sm" showTagline={false} />
        </Link>

        {/* Mobile menu trigger */}
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Navigatiemenu" aria-expanded={mobileMenuOpen} aria-controls="mobile-nav"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4 text-foreground" />}
          </Button>
        </div>
      </div>

      {/* Mobile Apple-style Dropdown Menu */}
      {mobileMenuOpen && (
        <div className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-border/40 bg-background/95 backdrop-blur-2xl px-5 py-5 animate-in slide-in-from-top-2 duration-200">
          <nav id="mobile-nav" className="flex flex-col space-y-3 pb-4 text-sm font-medium">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('Overview')}
            </Link>
            <Link
              to="/solutions"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              Oplossingen
            </Link>
            <Link
              to="/data-intelligence"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              Data Intelligence
            </Link>
            <Link
              to="/compare"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              Vergelijk
            </Link>
            <Link
              to="/pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('Pricing')}
            </Link>
            <Link
              to="/careers"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-primary font-medium hover:text-primary transition-colors flex items-center justify-between"
            >
              <span>Vacatures (13 No Cure No Pay)</span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-500 border border-emerald-500/20">
                100% Remote
              </span>
            </Link>
            <a
              href="/#features"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              Pijlers
            </a>
            <a
              href="/#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 text-muted-foreground hover:text-foreground transition-colors"
            >
              {t('FAQ')}
            </a>
          </nav>

          <div className="border-t border-border/40 pt-4 flex flex-col gap-2.5">
            {isAuthenticated ? (
              <Button
                onClick={() => {
                  setMobileMenuOpen(false);
                  navigate('/dashboard');
                }}
                className="w-full h-9 rounded-full gap-2 text-xs font-medium"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>{t('Go to Dashboard')}</span>
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/login');
                  }}
                  className="w-full h-9 rounded-full text-xs font-medium"
                >
                  {t('Log in')}
                </Button>
                <Button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/register');
                  }}
                  className="w-full h-9 rounded-full gap-1.5 text-xs font-medium"
                >
                  <span>{t('Request access')}</span>
                  <ChevronRight className="h-3 w-3" />
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
