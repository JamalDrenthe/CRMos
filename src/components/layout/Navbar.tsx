import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/stores/languageStore';
import { Menu, X, LayoutDashboard, ChevronRight } from 'lucide-react';

export function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuthStore();
  const { t, language } = useTranslation();
  const [menuLocation, setMenuLocation] = useState<string | null>(null);
  const menuOpen = menuLocation === location.key;
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    firstLinkRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setMenuLocation(null);
      toggleRef.current?.focus();
    };
    const closeMenu = () => setMenuLocation(null);
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) {
        closeMenu();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('popstate', closeMenu);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('popstate', closeMenu);
    };
  }, [menuOpen]);

  return (
    <header ref={headerRef} className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/70 backdrop-blur-xl transition-all duration-300">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand Logo (Deel 1 + Deel 2) */}
        <Link
          onClick={() => setMenuLocation(null)}
          to="/"
          className="inline-flex min-h-[44px] items-center rounded-xl transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CRMosLogo size="sm" />
        </Link>

        <div className="flex items-center gap-2">
          <Button
            ref={toggleRef}
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 rounded-full"
            onClick={() => setMenuLocation(menuOpen ? null : location.key)}
            aria-label={language === 'nl' ? 'Navigatiemenu' : 'Navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="public-nav"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4 text-foreground" />}
          </Button>
        </div>
      </div>

      <div id="public-nav" hidden={!menuOpen} className="absolute right-4 top-full max-h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom,0px))] w-[min(22rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-b-xl border border-border/40 bg-background/95 px-5 py-4 shadow-xl backdrop-blur-2xl sm:right-6 lg:right-8">
          <nav aria-label={language === 'nl' ? 'Hoofdnavigatie' : 'Main navigation'} className="flex flex-col space-y-0.5 pb-3 text-sm font-medium">
            <Link
              ref={firstLinkRef}
              to="/"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              {t('Overview')}
            </Link>
            <Link
              to="/solutions"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              Oplossingen
            </Link>
            <Link
              to="/data-intelligence"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              Werkgebieden
            </Link>
            <Link
              to="/compare"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              Vergelijk
            </Link>
            <Link
              to="/pricing"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              {t('Pricing')}
            </Link>
            <Link
              to="/careers"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center justify-between rounded-lg px-2 text-primary font-medium hover:bg-muted/50 hover:text-primary transition-colors"
            >
              <span>Vacatures</span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-500 border border-emerald-500/20">
                100% Remote
              </span>
            </Link>
            <a
              href="/#features"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              Pijlers
            </a>
            <a
              href="/#faq"
              onClick={() => setMenuLocation(null)}
              className="flex min-h-[44px] items-center rounded-lg px-2 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
            >
              {t('FAQ')}
            </a>
          </nav>

          <div className="flex items-center justify-between gap-3 border-t border-border/40 py-3">
            <LanguageToggle />
            <ThemeToggle />
          </div>
          <div className="border-t border-border/40 pt-4 flex flex-col gap-2.5">
            {isAuthenticated ? (
              <Button
                onClick={() => {
                  setMenuLocation(null);
                  navigate('/dashboard');
                }}
                className="w-full min-h-[44px] h-11 rounded-full gap-2 text-sm font-medium"
              >
                <LayoutDashboard aria-hidden="true" className="h-4 w-4" />
                <span>{t('Go to Dashboard')}</span>
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setMenuLocation(null);
                    navigate('/login');
                  }}
                  className="w-full min-h-[44px] h-11 rounded-full text-sm font-medium"
                >
                  {t('Log in')}
                </Button>
                <Button
                  onClick={() => {
                    setMenuLocation(null);
                    navigate('/register');
                  }}
                  className="w-full min-h-[44px] h-11 rounded-full gap-1.5 text-sm font-medium"
                >
                  <span>{t('Request access')}</span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </Button>
              </>
            )}
          </div>
      </div>
    </header>
  );
}
