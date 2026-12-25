import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/stores/languageStore';
import { Menu, X, LayoutDashboard, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PublicNavItem {
  id: string;
  label: string;
  compactLabel?: string;
  to: string;
  hash?: string;
  matchPaths?: string[];
  badge?: string;
}

export function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuthStore();
  const { t, language } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);

  const navItems: PublicNavItem[] = [
    {
      id: 'overview',
      label: t('Overview'),
      to: '/',
      matchPaths: ['/', '/landing'],
    },
    {
      id: 'solutions',
      label: language === 'nl' ? 'Oplossingen' : 'Solutions',
      to: '/solutions',
      matchPaths: ['/solutions'],
    },
    {
      id: 'territories',
      label: language === 'nl' ? 'Werkgebieden' : 'Territories',
      to: '/data-intelligence',
      matchPaths: ['/data-intelligence'],
    },
    {
      id: 'compare',
      label: language === 'nl' ? 'Vergelijk' : 'Compare',
      to: '/compare',
      matchPaths: ['/compare'],
    },
    {
      id: 'pricing',
      label: t('Pricing'),
      to: '/pricing',
      matchPaths: ['/pricing'],
    },
    {
      id: 'careers',
      label: language === 'nl' ? 'Vacatures' : 'Careers',
      to: '/careers',
      matchPaths: ['/careers', '/vacatures'],
      badge: '100% Remote',
    },
    {
      id: 'benefits',
      label: t('Benefits'),
      to: '/#voordelen',
      hash: '#voordelen',
    },
    {
      id: 'faq',
      label: t('FAQ'),
      compactLabel: 'FAQ',
      to: '/#faq',
      hash: '#faq',
    },
  ];

  const isItemActive = (item: PublicNavItem) => {
    if (item.hash) {
      const normalizedHash = location.hash.toLowerCase();
      if (item.id === 'benefits') {
        return (
          (location.pathname === '/' || location.pathname === '/landing') &&
          (normalizedHash === '#voordelen' || normalizedHash === '#features' || normalizedHash === '#pijlers')
        );
      }
      return (location.pathname === '/' || location.pathname === '/landing') && normalizedHash === item.hash;
    }
    if (item.id === 'overview') {
      return (
        (location.pathname === '/' || location.pathname === '/landing') &&
        !location.hash
      );
    }
    return item.matchPaths?.includes(location.pathname) ?? false;
  };

  // Close mobile/compact menu when route or hash changes
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.hash, location.search]);

  useEffect(() => {
    if (!menuOpen) return;
    firstLinkRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setMenuOpen(false);
      toggleRef.current?.focus();
    };
    const closeMenu = () => setMenuOpen(false);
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

  const handleHashClick = (item: PublicNavItem) => {
    setMenuOpen(false);
    if (item.hash && (location.pathname === '/' || location.pathname === '/landing')) {
      const targetId = item.hash.slice(1);
      const targetEl = document.getElementById(targetId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur-xl transition-colors duration-200 safe-area-pt"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        {language === 'nl' ? 'Direct naar hoofdinhoud' : 'Skip to main content'}
      </a>

      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Brand Logo (Deel 1 + Deel 2) */}
        <Link
          onClick={() => setMenuOpen(false)}
          to="/"
          aria-label="CRMos.one — Startpagina"
          className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <CRMosLogo size="sm" wordmarkVisibility="xs-up" />
        </Link>

        {/* Desktop Inline Enterprise Navigation (>= 1280px) */}
        <nav
          aria-label={language === 'nl' ? 'Hoofdnavigatie' : 'Main navigation'}
          className="hidden xl:flex items-center gap-0.5 min-w-0"
        >
          {navItems.map((item) => {
            const active = isItemActive(item);
            return (
              <Link
                key={item.id}
                to={item.to}
                onClick={() => handleHashClick(item)}
                aria-current={active ? 'page' : undefined}
                aria-label={item.compactLabel ? item.label : undefined}
                className={cn(
                  'relative inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  active
                    ? 'bg-secondary text-foreground font-semibold shadow-xs ring-1 ring-border/80'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <span>{item.compactLabel ?? item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Desktop Actions & Controls (>= 1280px) */}
        <div className="hidden xl:flex shrink-0 items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
          <div className="h-5 w-px bg-border/60 mx-0.5" aria-hidden="true" />
          {isAuthenticated ? (
            <Button
              size="sm"
              onClick={() => navigate('/dashboard')}
              className="min-h-[40px] rounded-full px-4 gap-1.5 text-xs font-medium shadow-xs"
            >
              <LayoutDashboard aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t('Go to Dashboard')}</span>
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => navigate('/login')}
                className="min-h-[40px] rounded-full px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {t('Log in')}
              </Button>
              <Button
                size="sm"
                onClick={() => navigate('/register')}
                className="min-h-[40px] rounded-full px-4 gap-1 text-xs font-medium shadow-sm shadow-primary/15"
              >
                <span>{t('Request access')}</span>
                <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>

        {/* Compact / Tablet / Mobile Header Controls (< 1280px) */}
        <div className="flex xl:hidden items-center gap-2 shrink-0">
          {isAuthenticated ? (
            <Button
              size="sm"
              onClick={() => {
                setMenuOpen(false);
                navigate('/dashboard');
              }}
              className="hidden sm:inline-flex min-h-[40px] rounded-full px-4 gap-1.5 text-xs font-medium"
            >
              <LayoutDashboard aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t('Go to Dashboard')}</span>
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => {
                setMenuOpen(false);
                navigate('/register');
              }}
              className="hidden sm:inline-flex min-h-[40px] rounded-full px-4 gap-1 text-xs font-medium shadow-sm shadow-primary/15"
            >
              <span>{t('Request access')}</span>
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            ref={toggleRef}
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 rounded-full border border-border/60 bg-background/70 hover:bg-muted/70"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={
              menuOpen
                ? language === 'nl'
                  ? 'Sluit navigatiemenu'
                  : 'Close navigation menu'
                : language === 'nl'
                  ? 'Open navigatiemenu'
                  : 'Open navigation menu'
            }
            aria-expanded={menuOpen}
            aria-controls="public-nav"
          >
            {menuOpen ? (
              <X aria-hidden="true" className="h-4 w-4 text-foreground" />
            ) : (
              <Menu aria-hidden="true" className="h-4 w-4 text-foreground" />
            )}
          </Button>
        </div>
      </div>

      {/* Unified CRMos Menu Popover (< 1280px) */}
      <div
        id="public-nav"
        hidden={!menuOpen}
        className="xl:hidden absolute right-4 top-full mt-1.5 max-h-[calc(100vh-4.5rem)] max-h-[calc(100dvh-4.5rem-env(safe-area-inset-bottom,0px))] w-[min(22rem,calc(100%-2rem))] overflow-y-auto overscroll-contain rounded-2xl border border-border/60 bg-background/95 px-4 py-4 shadow-2xl backdrop-blur-2xl sm:right-6 lg:right-8"
      >
        <nav
          aria-label={language === 'nl' ? 'Mobiele hoofdnavigatie' : 'Mobile main navigation'}
          className="flex flex-col space-y-0.5 pb-3 text-sm font-medium"
        >
          {navItems.map((item, idx) => {
            const active = isItemActive(item);
            return (
              <Link
                key={item.id}
                ref={idx === 0 ? firstLinkRef : undefined}
                to={item.to}
                onClick={() => handleHashClick(item)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-[44px] items-center justify-between rounded-xl px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  active
                    ? 'bg-secondary text-foreground font-semibold ring-1 ring-border/70'
                    : item.id === 'careers'
                      ? 'text-foreground hover:bg-muted/60'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-between gap-3 border-t border-border/50 py-3 px-1">
          <LanguageToggle />
          <ThemeToggle />
        </div>

        <div className="border-t border-border/50 pt-3.5 flex flex-col gap-2.5">
          {isAuthenticated ? (
            <Button
              onClick={() => {
                setMenuOpen(false);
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
                  setMenuOpen(false);
                  navigate('/login');
                }}
                className="w-full min-h-[44px] h-11 rounded-full text-sm font-medium"
              >
                {t('Log in')}
              </Button>
              <Button
                onClick={() => {
                  setMenuOpen(false);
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
