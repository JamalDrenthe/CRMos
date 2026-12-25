import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HeaderQuickDial } from '@/components/telephony/HeaderQuickDial';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useAuthStore } from '@/stores/authStore';
import { useCRMStore } from '@/stores/crmStore';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { cn } from '@/lib/utils';
import {
  Search,
  Bell,
  Settings,
  LogOut,
  User,
  Phone,
  Plus,
  CheckCircle2,
  Command,
  Cloud,
  CloudOff,
  Menu,
  Blocks,
  Building2,
  Database,
  ChevronRight,
  Tag,
  Copy,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import {
  type AccessRequest,
  isFirebaseConfigured,
  isOnline,
  onConnectivityChange,
  subscribeToAccessRequests,
} from '@/lib/firebase';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { LanguageToggle } from '@/components/common/LanguageToggle';
import { CRMosLogo } from '@/components/common/CRMosLogo';
import { useTranslation } from '@/stores/languageStore';
import { isCoreEcosystemCompany } from '@/types';
import { CORE_PARTNER_OPTIONS, filterRecordsForUser, isSuperAdminUser } from '@/lib/companyAccess';
import { toast } from 'sonner';

interface HeaderProps {
  onOpenSearch?: () => void;
  onToggleMobileMenu?: () => void;
}

export function Header({ onOpenSearch, onToggleMobileMenu }: HeaderProps = {}) {
  const navigate = useNavigate();
  const { user, organization, logout, adminCompanyFilter, setAdminCompanyFilter } = useAuthStore();
  const { searchContacts, searchCompanies, searchDeals, companies, syncStatus } = useCRMStore();
  const { activeCall } = useContactCenterStore();
  const { t } = useTranslation();

  const [online, setOnline] = useState<boolean>(isOnline());

  useEffect(() => {
    return onConnectivityChange((isNowOnline) => {
      setOnline(isNowOnline);
    });
  }, []);

  const isSuperAdmin = isSuperAdminUser(user);
  const [pendingAccessRequests, setPendingAccessRequests] = useState<AccessRequest[]>([]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setPendingAccessRequests([]);
      return;
    }
    return subscribeToAccessRequests((items) => {
      setPendingAccessRequests(items.filter((item) => item.status === 'pending'));
    });
  }, [isSuperAdmin]);

  const userCompanyName = user?.company_name || organization?.name || 'CRMos';
  const isCorePartner = isCoreEcosystemCompany(userCompanyName);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    contacts: ReturnType<typeof searchContacts>;
    companies: ReturnType<typeof searchCompanies>;
    deals: ReturnType<typeof searchDeals>;
  }>({ contacts: [], companies: [], deals: [] });
  const [showSearch, setShowSearch] = useState(false);
  const [notifications, setNotifications] = useState([
    { id: '1', title: 'Nieuwe lead toegewezen', message: 'Daan van Vliet - Singel 240', time: '5 min geleden', read: false },
    { id: '2', title: 'Deal status gewijzigd', message: 'Q4 Glasvezel pilot gesloten', time: '1 uur geleden', read: false },
    { id: '3', title: 'Terugbelherinnering', message: 'Rotterdam Logistics nabellen om 14:00', time: '2 uur geleden', read: true },
  ]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    if (query.length >= 2) {
      setSearchResults({
        contacts: filterRecordsForUser(user, searchContacts(query), adminCompanyFilter).slice(0, 5),
        companies: filterRecordsForUser(user, searchCompanies(query), adminCompanyFilter).slice(0, 3),
        deals: filterRecordsForUser(user, searchDeals(query), adminCompanyFilter).slice(0, 3),
      });
      setShowSearch(true);
    } else {
      setShowSearch(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      toast.success(t('Log out') + ' succesvol');
      navigate('/login');
    } catch (e) {
      console.error(e);
      navigate('/login');
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length + pendingAccessRequests.length;

  return (
    <header className="flex min-h-14 sm:min-h-16 shrink-0 min-w-0 items-center justify-between border-b bg-card/80 backdrop-blur-xl px-3 sm:px-6 pt-[env(safe-area-inset-top,0px)] transition-all">
      {/* Left side - Mobile Hamburger + Brand Logo + Search */}
      <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
        {/* Sidebar Hamburger Toggle */}
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleMobileMenu}
          aria-label="Open navigatiemenu"
          className="h-10 w-10 rounded-full text-foreground hover:bg-muted shrink-0"
          title="Open Menu"
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
        </Button>

        {/* Responsive Brand Logo: Deel 1 op mobiel (<md), Deel 1 + Deel 2 op desktop/tablet (md+) */}
        <Link
          to="/"
          className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl px-0.5 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <CRMosLogo size={30} wordmarkVisibility="md-up" />
        </Link>

        {/* Global Spotlight Search Trigger */}
        <div className="relative w-full max-w-md hidden sm:block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t('Search contacts, companies, deals...')}
            className="pl-10 pr-12 h-9 rounded-full text-xs bg-muted/40 border-border/60"
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            onFocus={() => searchQuery.length >= 2 && setShowSearch(true)}
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <button
              type="button"
              onClick={onOpenSearch}
              className="cursor-pointer focus:outline-none"
              title="Global Spotlight Search (Cmd + K)"
            >
              <kbd className="hidden rounded border bg-background/80 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground sm:inline-block hover:text-foreground transition-colors">
                <Command className="inline h-2.5 w-2.5 mr-0.5" />K
              </kbd>
            </button>
          </div>

          {/* Search Results Popover */}
          {showSearch && (
            <div className="absolute top-full z-50 mt-1 w-full rounded-2xl border bg-popover/95 backdrop-blur-xl shadow-xl overflow-hidden animate-in fade-in">
              <ScrollArea className="max-h-80">
                {searchResults.contacts.length > 0 && (
                  <div className="p-2">
                    <p className="mb-1 px-2 text-[11px] font-semibold text-muted-foreground uppercase">Contacten</p>
                    {searchResults.contacts.map((contact) => (
                      <div
                        key={contact.id}
                        className="flex items-center gap-3 rounded-xl p-2 hover:bg-accent cursor-pointer transition-colors text-xs"
                        onClick={() => {
                          navigate('/crm/contacts');
                          setShowSearch(false);
                        }}
                      >
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={contact.avatar} />
                          <AvatarFallback className="text-[10px]">{contact.first_name?.[0] || '?'}</AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-semibold text-foreground">{contact.first_name} {contact.last_name}</p>
                          <p className="text-[11px] text-muted-foreground">{contact.company || contact.email}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {searchResults.deals.length > 0 && (
                  <div className="p-2 border-t">
                    <p className="mb-1 px-2 text-[11px] font-semibold text-muted-foreground uppercase">Deals</p>
                    {searchResults.deals.map((deal) => (
                      <div
                        key={deal.id}
                        className="flex items-center justify-between rounded-xl p-2 hover:bg-accent cursor-pointer transition-colors text-xs"
                        onClick={() => {
                          navigate('/crm/deals');
                          setShowSearch(false);
                        }}
                      >
                        <div>
                          <p className="font-semibold text-foreground">{deal.name}</p>
                          <p className="text-[11px] text-muted-foreground">{deal.company_name}</p>
                        </div>
                        <span className="font-bold text-primary">€{deal.value?.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </div>
          )}
        </div>

        {/* Mobile Search Icon Button */}
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenSearch}
          aria-label="Zoeken"
          className="sm:hidden h-10 w-10 rounded-full text-muted-foreground hover:text-foreground shrink-0"
          title="Zoeken"
        >
          <Search aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>

      {/* Right side - Actions & Account Centrum */}
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-2.5">
        {/* Company Switcher for Admin OR Company Badge for Users */}
        {isSuperAdmin ? (
          <div className="hidden lg:flex items-center gap-1.5">
            <div className="flex items-center gap-1.5 bg-muted/60 border border-border/80 rounded-full px-2.5 py-1 text-xs">
              <Building2 aria-hidden="true" className="h-3.5 w-3.5 text-primary shrink-0" />
              <select
                value={adminCompanyFilter}
                onChange={(e) => setAdminCompanyFilter(e.target.value)}
                aria-label="Admin bedrijfsfilter"
                className="bg-transparent border-none text-[11px] font-semibold text-foreground focus:outline-none cursor-pointer pr-1"
                title="Admin Bedrijfsfilter: Wissel weergave tussen bedrijven of bekijk alle data"
              >
                <option value="all">🏢 Alle Bedrijven (Admin Masterview)</option>
                <option value="crmos_core">CRMos Core Ecosysteem</option>
                {CORE_PARTNER_OPTIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
                {companies
                  .filter((c) => !CORE_PARTNER_OPTIONS.includes(c.name as (typeof CORE_PARTNER_OPTIONS)[number]))
                  .map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="hidden lg:flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-2.5 py-1 text-xs font-medium text-primary">
            <Building2 className="h-3.5 w-3.5" />
            <span className="font-semibold text-[11px] max-w-[120px] truncate">{userCompanyName}</span>
            {isCorePartner && (
              <Badge variant="outline" className="text-[9px] px-1 py-0 bg-emerald-500/10 text-emerald-600 border-emerald-500/30">
                Core
              </Badge>
            )}
          </div>
        )}

        {/* Apple-Style Realtime & Offline Connection Status Pill */}
        {(() => {
          if (!isFirebaseConfigured()) {
            return (
              <div 
                title="Je gebruikt de demo op dit apparaat."
                className="hidden md:flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400 backdrop-blur-md shadow-xs"
              >
                <CloudOff className="h-3 w-3" />
                <span className="text-[11px] font-medium">Demo</span>
              </div>
            );
          }

          if (!online) {
            return (
              <div 
                title="Je bent offline. Wijzigingen worden bijgewerkt zodra je weer verbinding hebt."
                className="hidden xl:flex items-center gap-1.5 rounded-full bg-zinc-500/15 border border-zinc-500/30 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 backdrop-blur-md shadow-xs"
              >
                <WifiOff className="h-3 w-3 text-zinc-400" />
                <span className="text-[11px] font-medium">Offline</span>
              </div>
            );
          }

          if (syncStatus === 'denied' || syncStatus === 'failed') {
            const statusMessage = syncStatus === 'denied' ? 'Geen toegang tot CRM-gegevens' : 'Gegevens laden mislukt';
            return <button type="button" aria-label={`${statusMessage}. Opnieuw proberen`} title={statusMessage} onClick={() => window.location.reload()}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted sm:w-auto sm:px-2">
              <RefreshCw aria-hidden="true" className="h-4 w-4 sm:hidden" />
              <span className="hidden max-w-32 truncate text-xs underline sm:inline">{statusMessage}</span>
            </button>;
          }
          if (syncStatus === 'idle' || syncStatus === 'offline') return null;
          if (syncStatus === 'syncing') {
            return (
              <div 
                title="Realtime gegevens aan het synchroniseren..."
                className="hidden xl:flex items-center gap-1.5 rounded-full bg-sky-500/10 border border-sky-500/25 px-2.5 py-1 text-xs font-medium text-sky-600 dark:text-sky-400 backdrop-blur-md shadow-xs"
              >
                <RefreshCw className="h-3 w-3 animate-spin text-sky-500" />
                <span className="text-[11px] font-medium">Bijwerken…</span>
              </div>
            );
          }

          return (
            <div 
                title="Contacten, bedrijven, deals en activiteiten zijn geladen."
              className="hidden xl:flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 backdrop-blur-md shadow-xs"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <Cloud className="h-3 w-3 text-emerald-500" />
              <span className="text-[11px] font-semibold">CRM bijgewerkt</span>
            </div>
          );
        })()}

        {/* Active Call Indicator */}
        {activeCall && (
          <div className="hidden sm:flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1">
            <Phone className="h-3.5 w-3.5 animate-pulse text-emerald-500" />
            <span className="text-xs font-semibold text-emerald-500">
              {Math.floor((Date.now() - new Date(activeCall.started_at).getTime()) / 1000 / 60)}:
              {String(Math.floor((Date.now() - new Date(activeCall.started_at).getTime()) / 1000 % 60)).padStart(2, '0')}
            </span>
          </div>
        )}

        {/* Language & Theme Controls (Hidden on mobile header, available in Account Menu on mobile) */}
        <div className="hidden sm:flex items-center gap-1">
          <LanguageToggle />
          <ThemeToggle />
        </div>

        {user && (
          <>
            <HeaderQuickDial />
            <Button asChild aria-label={t('Create contact')} title={t('Create contact')}
              className="h-10 w-10 shrink-0 rounded-full p-0">
              <Link to="/crm/contacts?new=1">
                <Plus aria-hidden="true" className="h-5 w-5" />
              </Link>
            </Button>
          </>
        )}

        {/* Notifications Popover */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={unreadCount > 0 ? `${t('Notifications')} (${unreadCount})` : t('Notifications')}
              className="relative h-10 w-10 rounded-full shrink-0"
            >
              <Bell aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
              {unreadCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                  {unreadCount}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(20rem,calc(100dvw-1.5rem))] p-0 rounded-2xl shadow-xl border-border/60 bg-popover/95 backdrop-blur-xl" align="end">
            <div className="flex items-center justify-between border-b border-border/50 p-3.5">
              <p className="font-semibold text-xs sm:text-sm">{t('Notifications')}</p>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs h-7"
                onClick={() => {
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  toast.success('Alle meldingen als gelezen gemarkeerd');
                }}
              >
                {t('Mark all read')}
              </Button>
            </div>
            <ScrollArea className="h-64">
              {isSuperAdmin &&
                pendingAccessRequests.map((req) => (
                  <div
                    key={`req_${req.id}`}
                    onClick={() => navigate('/settings?tab=access-requests')}
                    className="flex items-start gap-3 border-b border-amber-500/20 bg-amber-500/10 p-3 text-xs transition-colors cursor-pointer hover:bg-amber-500/15"
                  >
                    <div className="mt-1">
                      <div className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
                    </div>
                    <div className="flex-1 space-y-0.5 min-w-0">
                      <p className="font-semibold text-foreground">
                        Toegangsaanvraag: {req.company_name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {req.name} ({req.email}){req.seat_count ? ` • ${req.seat_count}` : ''}
                      </p>
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                        Klik om dossier te beoordelen →
                      </p>
                    </div>
                  </div>
                ))}
              {notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() =>
                    setNotifications((prev) =>
                      prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
                    )
                  }
                  className={cn(
                    'flex items-start gap-3 border-b border-border/30 p-3 last:border-0 text-xs transition-colors cursor-pointer hover:bg-muted/40',
                    !n.read && 'bg-primary/5'
                  )}
                >
                  <div className="mt-1">
                    {!n.read ? (
                      <div className="h-2 w-2 rounded-full bg-primary animate-ping" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 space-y-0.5">
                    <p className="font-semibold text-foreground">{n.title}</p>
                    <p className="text-[11px] text-muted-foreground">{n.message}</p>
                    <p className="text-[10px] text-muted-foreground/80">{n.time}</p>
                  </div>
                </div>
              ))}
            </ScrollArea>
          </PopoverContent>
        </Popover>

        {/* ===================================================================== */}
        {/* APPLE-STYLE ACCOUNT CENTRUM DROPDOWN / POPOVER */}
        {/* ===================================================================== */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              aria-label="Accountmenu openen"
              className="relative h-10 w-10 shrink-0 rounded-full p-0 border border-border/60 hover:border-primary/50 transition-colors"
            >
              <Avatar className="h-8 w-8">
                <AvatarImage src={user?.avatar} />
                <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
                  {user?.name?.charAt(0) || 'J'}
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>

          {/* Quick Direct Logout Button in Header Bar */}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            aria-label={t('Log out')}
            className="hidden sm:inline-flex h-10 w-10 shrink-0 rounded-full text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
            title={t('Log out')}
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
          </Button>

          <DropdownMenuContent
            className="w-72 sm:w-80 p-2.5 rounded-3xl border border-border/60 bg-card/95 backdrop-blur-2xl shadow-2xl"
            align="end"
            forceMount
          >
            {/* Header User Card (Apple ID Style) */}
            <DropdownMenuLabel className="p-2 mb-1">
              <div className="flex items-center gap-3">
                <Avatar className="h-11 w-11 border border-border/60 shadow-xs">
                  <AvatarImage src={user?.avatar} />
                  <AvatarFallback className="bg-primary/10 text-primary font-bold text-sm">
                    {user?.name?.charAt(0) || 'J'}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 overflow-hidden">
                  <div className="flex items-center gap-1.5">
                    <p className="font-bold text-sm text-foreground truncate">
                      {user?.name || 'Jamal Drenthe'}
                    </p>
                    <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-primary/10 text-primary uppercase font-bold border-primary/20 shrink-0">
                      {user?.role || 'admin'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{user?.email || 'info@crmos.one'}</p>
                  <div className="flex items-center gap-1 mt-1">
                    <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="text-[11px] font-medium text-foreground truncate">
                      {userCompanyName}
                    </span>
                    {isCorePartner ? (
                      <span className="text-[9px] px-1 rounded bg-emerald-500/10 text-emerald-600 font-semibold border border-emerald-500/20 shrink-0">
                        Ecosysteem
                      </span>
                    ) : (
                      <span className="text-[9px] px-1 rounded bg-blue-500/10 text-blue-600 font-semibold border border-blue-500/20 shrink-0">
                        Geïsoleerd
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const tag =
                          user?.vvc_tag ||
                          `vvc-usr-${(user?.id || 'user1').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`;
                        navigator.clipboard.writeText(tag);
                        toast.success(`VVC Profiel Tag gekopieerd: ${tag}`);
                      }}
                      title="Klik om je VVC Profiel Tag te kopiëren"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
                    >
                      <Tag className="h-2.5 w-2.5 text-amber-500 shrink-0" />
                      <span>
                        {user?.vvc_tag ||
                          `vvc-usr-${(user?.id || 'user1').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`}
                      </span>
                      <Copy className="h-2.5 w-2.5 opacity-60" />
                    </button>
                  </div>
                </div>
              </div>
            </DropdownMenuLabel>

            <DropdownMenuSeparator className="my-1.5" />

            {/* Account Centrum Quick Actions */}
            <div className="space-y-0.5 text-xs">
              <DropdownMenuItem
                onClick={() => navigate('/settings?tab=profile')}
                className="rounded-xl py-2 px-2.5 cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <User className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">Mijn Profiel</span>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              </DropdownMenuItem>

              <DropdownMenuItem onClick={() => navigate('/settings?tab=addons')} className="rounded-xl py-2 px-2.5 cursor-pointer">
                Add-ons aanvragen
              </DropdownMenuItem>
              {/* INTEGRATIES PILL - 9 OFFICIAL INTEGRATIONS */}
              <DropdownMenuItem
                onClick={() => navigate('/settings?tab=integrations')}
                className="rounded-xl py-2 px-2.5 cursor-pointer flex items-center justify-between bg-primary/5 hover:bg-primary/10 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Blocks className="h-4 w-4 text-primary" />
                  <span className="font-semibold text-foreground">Integraties</span>
                </div>
                <span className="rounded-full bg-primary/20 text-primary px-2 py-0.5 text-[10px] font-bold">
                  9 Partners
                </span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => navigate('/settings?tab=organization')}
                className="rounded-xl py-2 px-2.5 cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">Organisatie &amp; Teams</span>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => navigate('/settings?tab=data')}
                className="rounded-xl py-2 px-2.5 cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <Database className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">Data &amp; Cloud Sync</span>
                </div>
                <span className="text-[10px] text-emerald-500 font-semibold">Live</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => navigate('/settings')}
                className="rounded-xl py-2 px-2.5 cursor-pointer flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <Settings className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">Account Centrum</span>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              </DropdownMenuItem>
            </div>

            {/* Mobile inline Theme and Language selectors */}
            <div className="sm:hidden border-t border-border/40 my-1.5 pt-1.5 flex items-center justify-between px-2">
              <span className="text-xs text-muted-foreground">Voorkeuren:</span>
              <div className="flex items-center gap-1">
                <LanguageToggle />
                <ThemeToggle />
              </div>
            </div>

            <DropdownMenuSeparator className="my-1.5" />

            {/* Logout */}
            <DropdownMenuItem
              onClick={handleLogout}
              className="rounded-xl py-2 px-2.5 cursor-pointer text-red-500 hover:text-red-600 hover:bg-red-500/10 focus:text-red-500 focus:bg-red-500/10 text-xs font-semibold"
            >
              <LogOut className="mr-2 h-4 w-4" />
              <span>{t('Log out')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
