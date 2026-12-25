import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink, Link, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  LayoutDashboard,
  Users,
  PhoneCall,
  GraduationCap,
  Settings,
} from 'lucide-react';

// Lazy Loaded Pages for Instant Performance & Code Splitting
const Dashboard = lazy(() => import('@/pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const ContactsPage = lazy(() => import('@/pages/crm/ContactsPage').then((m) => ({ default: m.ContactsPage })));
const CompaniesPage = lazy(() => import('@/pages/crm/CompaniesPage').then((m) => ({ default: m.CompaniesPage })));
const DealsPage = lazy(() => import('@/pages/crm/DealsPage').then((m) => ({ default: m.DealsPage })));
const ActivitiesPage = lazy(() => import('@/pages/crm/ActivitiesPage').then((m) => ({ default: m.ActivitiesPage })));
const CandidatesPage = lazy(() => import('@/pages/recruitment/CandidatesPage').then((m) => ({ default: m.CandidatesPage })));
const JobsPage = lazy(() => import('@/pages/recruitment/JobsPage').then((m) => ({ default: m.JobsPage })));
const QuotesPage = lazy(() => import('@/pages/sales/QuotesPage').then((m) => ({ default: m.QuotesPage })));
const ProductsPage = lazy(() => import('@/pages/sales/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const AgentWorkspace = lazy(() => import('@/pages/contact-center/AgentWorkspace').then((m) => ({ default: m.AgentWorkspace })));
const CallListsPage = lazy(() => import('@/pages/contact-center/CallListsPage').then((m) => ({ default: m.CallListsPage })));
const CampaignsPage = lazy(() => import('@/pages/contact-center/CampaignsPage').then((m) => ({ default: m.CampaignsPage })));
const PitchFlowsPage = lazy(() => import('@/pages/contact-center/PitchFlowsPage').then((m) => ({ default: m.PitchFlowsPage })));
const TelephonyAdminPage = lazy(() => import('@/pages/contact-center/TelephonyAdminPage').then((m) => ({ default: m.TelephonyAdminPage })));
const RecordingsPage = lazy(() => import('@/pages/contact-center/RecordingsPage').then((m) => ({ default: m.RecordingsPage })));
const View360Page = lazy(() => import('@/pages/enhanced/View360Page').then((m) => ({ default: m.View360Page })));
const GamificationPage = lazy(() => import('@/pages/enhanced/GamificationPage').then((m) => ({ default: m.GamificationPage })));
const TerritoriesPage = lazy(() => import('@/pages/enhanced/TerritoriesPage').then((m) => ({ default: m.TerritoriesPage })));
const WorkflowsPage = lazy(() => import('@/pages/enhanced/WorkflowsPage').then((m) => ({ default: m.WorkflowsPage })));
const DashboardBuilderPage = lazy(() => import('@/pages/enhanced/DashboardBuilderPage').then((m) => ({ default: m.DashboardBuilderPage })));
const AuditLogsPage = lazy(() => import('@/pages/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const IntegrationsPage = lazy(() => import('@/pages/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage })));
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const LandingPage = lazy(() => import('@/pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const PricingPage = lazy(() => import('@/pages/PricingPage').then((m) => ({ default: m.PricingPage })));
const SolutionsPage = lazy(() => import('@/pages/SolutionsPage').then((m) => ({ default: m.SolutionsPage })));
const ComparePage = lazy(() => import('@/pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const RegisterPage = lazy(() => import('@/pages/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const DataIntelligencePage = lazy(() => import('@/pages/DataIntelligencePage').then((m) => ({ default: m.DataIntelligencePage })));
const CareersPage = lazy(() => import('@/pages/CareersPage').then((m) => ({ default: m.CareersPage })));

function PageLoader() {
  return (
    <div className="flex h-[45vh] w-full items-center justify-center">
      <div className="flex flex-col items-center gap-2.5">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span className="text-xs text-muted-foreground animate-pulse font-medium">Laden...</span>
      </div>
    </div>
  );
}

import { GlobalSearch } from '@/components/search/GlobalSearch';
import { useAuthStore } from '@/stores/authStore';
import { useCRMStore } from '@/stores/crmStore';
import { useRecruitmentStore } from '@/stores/recruitmentStore';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { useD2DStore } from '@/stores/d2dStore';
import { useQuotesStore } from '@/stores/quotesStore';
import { useEnhancedStore } from '@/stores/enhancedStore';
import { useThemeStore } from '@/stores/themeStore';
import {
  canAccessDefaultCoreOrg,
  formatCompanyTag,
  getEffectiveOrgId,
  isSuperAdminUser,
} from '@/lib/companyAccess';
import { isFirebaseConfigured } from '@/lib/firebase';
import { cn } from '@/lib/utils';

function Layout({ children }: { children: React.ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const location = useLocation();

  // Global Spotlight Keyboard Listener (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="flex h-screen h-[100dvh] w-full max-w-full overflow-hidden bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Direct naar hoofdinhoud
      </a>
      <Sidebar 
        isCollapsed={sidebarCollapsed} 
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        isMobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        <Header 
          onOpenSearch={() => setSearchOpen(true)}
          onToggleMobileMenu={() => setMobileSidebarOpen(true)}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            "flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 md:p-6 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-6 transition-all duration-300 focus:outline-none",
          )}
        >
          <RouteErrorBoundary key={location.pathname}>{children}</RouteErrorBoundary>
        </main>
      </div>

      {/* Apple-style Mobile Bottom Navigation Bar (md:hidden) */}
      <nav
        aria-label="Mobiele navigatie"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-background/90 backdrop-blur-xl border-t border-border/60 px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] flex items-center justify-around shadow-2xl"
      >
        <NavLink
          to="/dashboard"
          className={({ isActive }) =>
            cn(
              "flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-200 text-[11px] font-medium gap-0.5",
              isActive
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )
          }
        >
          {({ isActive }) => (
            <>
              <div className={cn("p-1 rounded-lg transition-colors", isActive ? "bg-primary/10" : "")}>
                <LayoutDashboard aria-hidden="true" className="h-4 w-4" />
              </div>
              <span>Home</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/crm/contacts"
          className={({ isActive }) =>
            cn(
              "flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-200 text-[11px] font-medium gap-0.5",
              isActive
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )
          }
        >
          {({ isActive }) => (
            <>
              <div className={cn("p-1 rounded-lg transition-colors", isActive ? "bg-primary/10" : "")}>
                <Users aria-hidden="true" className="h-4 w-4" />
              </div>
              <span>CRM</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/contact-center/workspace"
          className={({ isActive }) =>
            cn(
              "flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-200 text-[11px] font-medium gap-0.5",
              isActive
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )
          }
        >
          {({ isActive }) => (
            <>
              <div className={cn("p-1 rounded-lg transition-colors", isActive ? "bg-primary/10" : "")}>
                <PhoneCall aria-hidden="true" className="h-4 w-4" />
              </div>
              <span>Bellen</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/recruitment/candidates"
          className={({ isActive }) =>
            cn(
              "flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-200 text-[11px] font-medium gap-0.5",
              isActive
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )
          }
        >
          {({ isActive }) => (
            <>
              <div className={cn("p-1 rounded-lg transition-colors", isActive ? "bg-primary/10" : "")}>
                <GraduationCap aria-hidden="true" className="h-4 w-4" />
              </div>
              <span>Werving</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            cn(
              "flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center py-1 px-1 rounded-xl transition-all duration-200 text-[11px] font-medium gap-0.5",
              isActive
                ? "text-primary font-semibold"
                : "text-muted-foreground hover:text-foreground"
            )
          }
        >
          {({ isActive }) => (
            <>
              <div className={cn("p-1 rounded-lg transition-colors", isActive ? "bg-primary/10" : "")}>
                <Settings aria-hidden="true" className="h-4 w-4" />
              </div>
              <span>Account</span>
            </>
          )}
        </NavLink>
      </nav>

      <GlobalSearch isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();
  
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search + location.hash }} replace />;
  }

  return <Layout>{children}</Layout>;
}

const PAGE_TITLE_LABELS: Record<string, string> = {
  login: 'Inloggen',
  register: 'Toegang aanvragen',
  pricing: 'Prijzen',
  solutions: 'Oplossingen',
  'data-intelligence': 'Werkgebieden',
  compare: 'Vergelijken',
  careers: 'Vacatures',
  vacatures: 'Vacatures',
  contacts: 'Contacten',
  companies: 'Bedrijven',
  quotes: 'Offertes',
  candidates: 'Kandidaten',
  workspace: 'Belwerkplek',
};

function PageTitle() {
  const { pathname, hash } = useLocation();
  const last = pathname.split('/').filter(Boolean).pop() || '';
  useEffect(() => {
    const title = PAGE_TITLE_LABELS[last] || last.replace(/-/g, ' ');
    document.title = title ? title.charAt(0).toUpperCase() + title.slice(1) + ' · CRMos' : 'CRMos · Sales, klantcontact en recruitment';
  }, [last]);

  useEffect(() => {
    if (!hash) return;
    const rawId = hash.slice(1).toLowerCase();
    const targetId = rawId === 'features' || rawId === 'pijlers' ? 'voordelen' : rawId;
    const scrollToTarget = () => {
      const el = document.getElementById(targetId) || document.getElementById(hash.slice(1));
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return true;
      }
      return false;
    };
    if (!scrollToTarget()) {
      const timer = window.setTimeout(scrollToTarget, 220);
      return () => window.clearTimeout(timer);
    }
  }, [pathname, hash]);

  return null;
}

function App() {
  const { initAuthListener, organization, user, isAuthenticated, updateUser } = useAuthStore();
  const { syncWithFirestore, contacts, isFirestoreSynced, addContact, updateContact, ensureEcosystemCompaniesInCRM, ensureTeamsAndCoreReferralsInCRM } = useCRMStore();
  const { syncWithFirestore: syncRecruitment } = useRecruitmentStore();
  const { syncWithFirestore: syncContactCenter } = useContactCenterStore();
  const { syncWithFirestore: syncD2D } = useD2DStore();
  const { syncWithFirestore: syncQuotes } = useQuotesStore();
  const { 
    syncWorkflowsWithFirestore: syncWorkflows, 
    syncTerritoriesWithFirestore: syncTerritories, 
    syncAuditLogsWithFirestore: syncAuditLogs 
  } = useEnhancedStore();
  const { theme } = useThemeStore();

  const isSuperAdmin = isSuperAdminUser(user);
  const canAccessCorePool = canAccessDefaultCoreOrg(user);

  // Zorg dat alle 13 ecosysteem-bedrijven én referral-teams alleen worden ge-seed voor bevoegde core/admin sessies
  useEffect(() => {
    if (isFirebaseConfigured() && (!isAuthenticated || !canAccessCorePool || !isFirestoreSynced)) {
      return;
    }
    ensureEcosystemCompaniesInCRM();
    ensureTeamsAndCoreReferralsInCRM();
  }, [
    isAuthenticated,
    canAccessCorePool,
    isFirestoreSynced,
    ensureEcosystemCompaniesInCRM,
    ensureTeamsAndCoreReferralsInCRM,
  ]);

  // Sync theme class on document element
  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  }, [theme]);

  // Initialize Firebase Auth listener on app start
  useEffect(() => {
    const unsubAuth = initAuthListener();
    return () => {
      if (typeof unsubAuth === 'function') {
        unsubAuth();
      }
    };
  }, [initAuthListener]);

  // Garandeer dat elk aangemeld profiel een unieke VVC tag én bedrijfstag heeft én direct als Contact met die tags in het CRM staat
  useEffect(() => {
    if (!isAuthenticated || !user || !user.email) return;

    const cleanId = (user.id || user.email.split('@')[0] || 'usr')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 10);
    const effectiveVvcTag = user.vvc_tag || `vvc-usr-${cleanId}`;
    const defaultCompanyTag = formatCompanyTag(user.company_name || organization?.name || 'CRMos');
    const currentUserCompanyTags = Array.isArray(user.company_tags) ? user.company_tags : [];

    if (!user.vvc_tag || (defaultCompanyTag && !currentUserCompanyTags.includes(defaultCompanyTag))) {
      updateUser({
        vvc_tag: effectiveVvcTag,
        company_tags: Array.from(new Set([defaultCompanyTag, ...currentUserCompanyTags].filter(Boolean))),
      });
    }

    // Wacht in Firebase-modus altijd tot initiële Firestore snapshot binnen is om dubbele/race writes te voorkomen
    if (isFirebaseConfigured() && !isFirestoreSynced) return;

    const contactId = `contact_usr_${user.id}`;
    const existingContact = contacts.find(
      (c) =>
        c.id === contactId ||
        (c.email && c.email.toLowerCase() === user.email.toLowerCase()) ||
        (c.vvc_tag && c.vvc_tag.toLowerCase() === effectiveVvcTag.toLowerCase())
    );

    const effectiveCompanyTags = Array.from(new Set([defaultCompanyTag, ...currentUserCompanyTags].filter(Boolean)));

    if (!existingContact) {
      const nameParts = (user.name || '').trim().split(/\s+/);
      const firstName = nameParts[0] || user.name || 'CRMos';
      const lastName = nameParts.slice(1).join(' ') || 'Gebruiker';
      addContact({
        id: contactId,
        first_name: firstName,
        last_name: lastName,
        email: user.email,
        company: user.company_name || organization?.name || 'CRMos',
        title: user.role || 'agent',
        status: 'partner',
        source: 'CRMos Account Aanmelding',
        vvc_tag: effectiveVvcTag,
        company_tags: effectiveCompanyTags,
        tags: [effectiveVvcTag, ...effectiveCompanyTags, 'Aanmelding', 'CRMos Profiel'],
        custom_fields: { user_id: user.id, registration_type: 'account', vvc_tag: effectiveVvcTag },
      });
    } else {
      const contactTag = existingContact.vvc_tag || effectiveVvcTag;
      const currentTags = Array.isArray(existingContact.tags) ? existingContact.tags : [];
      const currentCompTags = Array.isArray(existingContact.company_tags) ? existingContact.company_tags : [];
      const mergedCompTags = Array.from(new Set([...currentCompTags, ...effectiveCompanyTags]));
      const hasVvcInTags = currentTags.some((t) => t.toLowerCase() === contactTag.toLowerCase());
      const hasAllCompTags = mergedCompTags.every((ct) => currentCompTags.includes(ct));

      if (existingContact.vvc_tag !== contactTag || !hasVvcInTags || !hasAllCompTags) {
        updateContact(existingContact.id, {
          vvc_tag: contactTag,
          company_tags: mergedCompTags,
          tags: Array.from(new Set([contactTag, ...mergedCompTags, ...currentTags, 'Aanmelding'])),
        });
      }
      if (user.vvc_tag !== contactTag) {
        updateUser({ vvc_tag: contactTag });
      }
    }
  }, [isAuthenticated, user, isFirestoreSynced, contacts, organization, updateUser, addContact, updateContact]);

  // Admin has master view to see all data, other organizations are strictly isolated
  useEffect(() => {
    if (isAuthenticated && user?.org_id) return useEnhancedStore.getState().syncTeamContent();
  }, [isAuthenticated, user?.id, user?.org_id]);

  const effectiveOrgId = getEffectiveOrgId(user, organization);

  // Sync CRM, Recruitment, Contact Center, D2D, Quotes, Workflows, Territories & (admin-only) Audit Logs with Firestore
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubCRM = syncWithFirestore(effectiveOrgId);
    const unsubRec = syncRecruitment(effectiveOrgId);
    const unsubCC = syncContactCenter(effectiveOrgId);
    const unsubD2D = syncD2D(effectiveOrgId);
    const unsubQuotes = syncQuotes(effectiveOrgId);
    const unsubWorkflows = syncWorkflows(effectiveOrgId);
    const unsubTerritories = syncTerritories(effectiveOrgId);
    // Audit logs zijn in firestore.rules beperkt tot isPrivileged() (super-admins)
    const unsubAuditLogs = isSuperAdmin ? syncAuditLogs(effectiveOrgId) : () => {};

    return () => {
      if (typeof unsubCRM === 'function') unsubCRM();
      if (typeof unsubRec === 'function') unsubRec();
      if (typeof unsubCC === 'function') unsubCC();
      if (typeof unsubD2D === 'function') unsubD2D();
      if (typeof unsubQuotes === 'function') unsubQuotes();
      if (typeof unsubWorkflows === 'function') unsubWorkflows();
      if (typeof unsubTerritories === 'function') unsubTerritories();
      if (typeof unsubAuditLogs === 'function') unsubAuditLogs();
    };
  }, [
    effectiveOrgId,
    isAuthenticated,
    isSuperAdmin,
    syncWithFirestore,
    syncRecruitment,
    syncContactCenter,
    syncD2D,
    syncQuotes,
    syncWorkflows,
    syncTerritories,
    syncAuditLogs,
  ]);

  return (
    <TooltipProvider>
      <BrowserRouter>
        <PageTitle />
        <Suspense fallback={<PageLoader />}>
          <Routes>
          {/* Public Routes */}
          <Route
            path="/"
            element={
              isAuthenticated ? (
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              ) : (
                <LandingPage />
              )
            }
          />
          <Route path="/landing" element={<LandingPage />} />
          <Route path="/solutions" element={<SolutionsPage />} />
          <Route path="/data-intelligence" element={<DataIntelligencePage />} />
          <Route path="/data-engine" element={<Navigate to="/data-intelligence" replace />} />
          <Route path="/geodata" element={<Navigate to="/data-intelligence" replace />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/careers" element={<CareersPage />} />
          <Route path="/vacatures" element={<CareersPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* Dedicated Dashboard Route */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          {/* Section Root Redirects */}
          <Route path="/crm" element={<Navigate to="/crm/contacts" replace />} />
          <Route path="/recruitment" element={<Navigate to="/recruitment/candidates" replace />} />
          <Route path="/sales" element={<Navigate to="/sales/quotes" replace />} />
          <Route path="/contact-center" element={<Navigate to="/contact-center/workspace" replace />} />

          {/* CRM Routes */}
          <Route
            path="/crm/contacts"
            element={
              <ProtectedRoute>
                <ContactsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/crm/companies"
            element={
              <ProtectedRoute>
                <CompaniesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/crm/deals"
            element={
              <ProtectedRoute>
                <DealsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/crm/activities"
            element={
              <ProtectedRoute>
                <ActivitiesPage />
              </ProtectedRoute>
            }
          />

          {/* Recruitment Routes */}
          <Route
            path="/recruitment/candidates"
            element={
              <ProtectedRoute>
                <CandidatesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/recruitment/jobs"
            element={
              <ProtectedRoute>
                <JobsPage />
              </ProtectedRoute>
            }
          />

          {/* Sales Routes */}
          <Route
            path="/sales/quotes"
            element={
              <ProtectedRoute>
                <QuotesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/sales/products"
            element={
              <ProtectedRoute>
                <ProductsPage />
              </ProtectedRoute>
            }
          />

          {/* Contact Center Routes */}
          <Route
            path="/contact-center/workspace"
            element={
              <ProtectedRoute>
                <AgentWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/call-lists"
            element={
              <ProtectedRoute>
                <CallListsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/campaigns"
            element={
              <ProtectedRoute>
                <CampaignsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/pitch-flows"
            element={
              <ProtectedRoute>
                <PitchFlowsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/telephony-settings"
            element={
              <ProtectedRoute>
                <TelephonyAdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/providers"
            element={
              <ProtectedRoute>
                <TelephonyAdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/phone-numbers"
            element={
              <ProtectedRoute>
                <TelephonyAdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/usage"
            element={
              <ProtectedRoute>
                <TelephonyAdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/costs"
            element={
              <ProtectedRoute>
                <TelephonyAdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/contact-center/recordings"
            element={
              <ProtectedRoute>
                <RecordingsPage />
              </ProtectedRoute>
            }
          />

          {/* Enhanced Feature Routes */}
          <Route
            path="/360-view"
            element={
              <ProtectedRoute>
                <View360Page />
              </ProtectedRoute>
            }
          />
          <Route
            path="/gamification"
            element={
              <ProtectedRoute>
                <GamificationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/game"
            element={
              <ProtectedRoute>
                <GamificationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/territories"
            element={
              <ProtectedRoute>
                <TerritoriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/workflows"
            element={
              <ProtectedRoute>
                <WorkflowsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard-builder"
            element={
              <ProtectedRoute>
                <DashboardBuilderPage />
              </ProtectedRoute>
            }
          />

          {/* Admin Routes */}
          <Route
            path="/admin/audit-logs"
            element={
              <ProtectedRoute>
                <AuditLogsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/integrations"
            element={
              <ProtectedRoute>
                <IntegrationsPage />
              </ProtectedRoute>
            }
          />

          {/* Catch all */}
          <Route path="*" element={<main className="mx-auto max-w-xl px-5 py-20 space-y-4"><h1 className="text-3xl font-semibold">Pagina niet gevonden</h1><p>Controleer de link of ga terug naar CRMos.</p><Link className="underline" to="/">Naar de startpagina</Link></main>} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster position="top-center" closeButton richColors />
    </TooltipProvider>
  );
}

export default App;
