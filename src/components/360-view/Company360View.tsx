import { useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useCRMStore } from '@/stores/crmStore';
import { useRecruitmentStore } from '@/stores/recruitmentStore';
import { useD2DStore } from '@/stores/d2dStore';
import { useQuotesStore } from '@/stores/quotesStore';
import { useAuthStore } from '@/stores/authStore';
import { formatCompanyTag } from '@/lib/companyAccess';
import type { Activity, Company, Job } from '@/types';
import { toast } from 'sonner';
import {
  Building2,
  MapPin,
  Globe,
  PhoneCall,
  ExternalLink,
  Layers,
  CheckCircle2,
  Clock,
  Hash,
  UserPlus,
  Search,
  Copy,
  Check,
  Briefcase,
  FileText,
  Calendar,
  StickyNote,
  ListTodo,
  Plus,
  Linkedin,
  ChevronRight,
  Users,
  X,
  Edit3,
  Trash2,
} from 'lucide-react';

interface Company360ViewProps {
  companyId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSelectContact?: (contactId: string) => void;
  onEdit?: (company: Company) => void;
  onDelete?: (company: Company) => void;
}

type DetailTab = 'overview' | 'jobs' | 'deals' | 'contacts' | 'quotes' | 'specs';
type ActivityFilter = 'all' | 'notes_calls' | 'tasks' | 'meetings';
type QuickActivityType = 'note' | 'call' | 'task' | 'meeting';

const jobStatusLabel: Record<Job['status'], { label: string; className: string }> = {
  published: {
    label: 'Open',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  },
  draft: {
    label: 'Concept',
    className: 'border-border bg-muted/60 text-muted-foreground',
  },
  'on-hold': {
    label: 'On-hold',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  },
  closed: {
    label: 'Gesloten',
    className: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
  },
};

const quickActionMeta: Record<
  QuickActivityType,
  { label: string; placeholder: string; icon: React.ElementType; pillClass: string }
> = {
  note: {
    label: 'Notitie',
    placeholder: 'Korte notitie over dit bedrijf...',
    icon: StickyNote,
    pillClass:
      'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300 border-emerald-500/25',
  },
  call: {
    label: 'Gesprek',
    placeholder: 'Samenvatting van het telefoongesprek...',
    icon: PhoneCall,
    pillClass:
      'bg-violet-500/15 text-violet-700 hover:bg-violet-500/25 dark:text-violet-300 border-violet-500/25',
  },
  task: {
    label: 'Taak',
    placeholder: 'Welke vervolgactie moet er gebeuren?',
    icon: ListTodo,
    pillClass:
      'bg-sky-500/15 text-sky-700 hover:bg-sky-500/25 dark:text-sky-300 border-sky-500/25',
  },
  meeting: {
    label: 'Afspraak',
    placeholder: 'Onderwerp en uitkomst van de afspraak...',
    icon: Calendar,
    pillClass:
      'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300 border-amber-500/25',
  },
};

function MetaRow({
  label,
  value,
  href,
  mono = false,
}: {
  label: string;
  value?: string | null;
  href?: string;
  mono?: boolean;
}) {
  const display = value?.trim();
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border-b border-border/50 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={`min-w-0 text-xs sm:text-right [overflow-wrap:anywhere] ${mono ? 'font-mono' : 'font-medium'}`}>
        {display ? (
          href ? (
            <a
              href={href}
              target={href.startsWith('http') ? '_blank' : undefined}
              rel={href.startsWith('http') ? 'noreferrer' : undefined}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <span>{display}</span>
              {href.startsWith('http') && <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />}
            </a>
          ) : (
            <span className="text-foreground">{display}</span>
          )
        ) : (
          <span className="font-normal text-muted-foreground/75">Niet beschikbaar</span>
        )}
      </dd>
    </div>
  );
}

function getActivityMeta(type: Activity['type']) {
  switch (type) {
    case 'call':
      return {
        label: 'Gesprek',
        icon: PhoneCall,
        badgeClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25',
      };
    case 'task':
      return {
        label: 'Taak',
        icon: ListTodo,
        badgeClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
      };
    case 'meeting':
      return {
        label: 'Afspraak',
        icon: Calendar,
        badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
      };
    case 'note':
    default:
      return {
        label: type === 'email' ? 'E-mail' : type === 'whatsapp' ? 'WhatsApp' : type === 'sms' ? 'SMS' : 'Notitie',
        icon: StickyNote,
        badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      };
  }
}

export function Company360View({
  companyId,
  isOpen,
  onClose,
  onSelectContact,
  onEdit,
  onDelete,
}: Company360ViewProps) {
  const { companies, contacts, deals, activities, addActivity, completeActivity, inviteContactToCompany } =
    useCRMStore();
  const { jobs } = useRecruitmentStore();
  const { pins } = useD2DStore();
  const { quotes } = useQuotesStore();
  const { user, organization } = useAuthStore();

  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [activityQuery, setActivityQuery] = useState('');
  const [composerType, setComposerType] = useState<QuickActivityType | null>(null);
  const [composerTitle, setComposerTitle] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const inviteInputRef = useRef<HTMLInputElement>(null);

  const company = useMemo(() => companies.find((c) => c.id === companyId) || null, [companyId, companies]);

  const companyTag = useMemo(
    () => (company ? company.company_tag || formatCompanyTag(company.name) : '#crmos'),
    [company]
  );

  // Linked contacts (including matches by #bedrijfstag)
  const linkedContacts = useMemo(() => {
    if (!company) return [];
    const tagLower = companyTag.toLowerCase();
    const compNameLower = company.name.toLowerCase();
    return contacts.filter(
      (c) =>
        c.company_id === company.id ||
        (c.company && c.company.toLowerCase() === compNameLower) ||
        (c.company_tags || []).some((t) => t.toLowerCase() === tagLower) ||
        (c.tags || []).some((t) => t.toLowerCase() === tagLower)
    );
  }, [company, companyTag, contacts]);

  const linkedDeals = useMemo(() => {
    if (!company) return [];
    const compNameLower = company.name.toLowerCase();
    return deals.filter(
      (d) => d.company_id === company.id || (d.company_name && d.company_name.toLowerCase() === compNameLower)
    );
  }, [company, deals]);

  const linkedQuotes = useMemo(() => {
    if (!company) return [];
    const compNameLower = company.name.toLowerCase();
    return quotes.filter(
      (q) => q.company_id === company.id || (q.customer_name && q.customer_name.toLowerCase() === compNameLower)
    );
  }, [company, quotes]);

  const linkedJobs = useMemo(() => {
    if (!company) return [];
    const compNameLower = company.name.toLowerCase();
    const tagLower = companyTag.toLowerCase();
    return jobs.filter(
      (j) =>
        (j.company_name && j.company_name.toLowerCase() === compNameLower) ||
        (j.allowed_companies || []).some((ac) => ac.toLowerCase() === compNameLower || ac.toLowerCase() === tagLower)
    );
  }, [company, companyTag, jobs]);

  const totalDealValue = useMemo(
    () => linkedDeals.reduce((sum, d) => sum + (Number(d.value) || 0), 0),
    [linkedDeals]
  );

  // Activities linked directly to this company or its contacts
  const linkedActivities = useMemo(() => {
    if (!company) return [];
    const contactIds = new Set(linkedContacts.map((c) => c.id));
    const compNameLower = company.name.toLowerCase();
    return activities
      .filter(
        (a) =>
          (a.related_to?.type === 'company' && a.related_to.id === company.id) ||
          (a.related_to?.type === 'contact' && contactIds.has(a.related_to.id)) ||
          (a.contact_id && contactIds.has(a.contact_id)) ||
          (a.company_name && a.company_name.toLowerCase() === compNameLower)
      )
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [activities, company, linkedContacts]);

  const activityCounts = useMemo(() => {
    const notesCalls = linkedActivities.filter((a) => a.type === 'note' || a.type === 'call' || a.type === 'email').length;
    const tasks = linkedActivities.filter((a) => a.type === 'task').length;
    const meetings = linkedActivities.filter((a) => a.type === 'meeting').length;
    return { all: linkedActivities.length, notesCalls, tasks, meetings };
  }, [linkedActivities]);

  const filteredActivities = useMemo(() => {
    const q = activityQuery.trim().toLowerCase();
    return linkedActivities.filter((a) => {
      if (activityFilter === 'notes_calls' && !['note', 'call', 'email'].includes(a.type)) return false;
      if (activityFilter === 'tasks' && a.type !== 'task') return false;
      if (activityFilter === 'meetings' && a.type !== 'meeting') return false;
      if (!q) return true;
      return `${a.title} ${a.description || ''}`.toLowerCase().includes(q);
    });
  }, [activityFilter, activityQuery, linkedActivities]);

  const matchedPin = useMemo(() => {
    if (!company || pins.length === 0) return null;
    const compNameLower = company.name?.toLowerCase().trim();
    if (compNameLower) {
      for (const p of pins) {
        if (p.business_name && p.business_name.toLowerCase().trim() === compNameLower) return p;
      }
    }
    if (company.address?.street && company.address.postal_code) {
      const compAddr = company.address.street.toLowerCase().replace(/\s+/g, '');
      for (const p of pins) {
        const pinAddr = `${p.street}${p.house_number}`.toLowerCase().replace(/\s+/g, '');
        if (compAddr.includes(pinAddr) || pinAddr.includes(compAddr)) return p;
      }
    }
    return null;
  }, [company, pins]);

  if (!company) return null;

  const shortId = company.id.length > 12 ? `${company.id.slice(0, 12)}…` : company.id;
  const formattedUpdated = company.updated_at || company.created_at
    ? new Date(company.updated_at || company.created_at).toLocaleString('nl-NL', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const websiteHref = company.website
    ? company.website.startsWith('http')
      ? company.website
      : `https://${company.website}`
    : undefined;

  const fullAddress = [
    company.address?.street,
    [company.address?.postal_code, company.address?.city].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ');

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(company.id);
      setCopiedId(true);
      toast.success(`Bedrijfs-ID gekopieerd: ${company.id}`);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      toast.error('Kopiëren mislukt');
    }
  };

  const handleCopyTag = async () => {
    try {
      await navigator.clipboard.writeText(companyTag);
      toast.success(`Bedrijfstag gekopieerd: ${companyTag}`);
    } catch {
      toast.error('Kopiëren mislukt');
    }
  };

  const handleOpenInvite = () => {
    setActiveTab('contacts');
    setTimeout(() => inviteInputRef.current?.focus(), 60);
  };

  const handleSaveActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerType) return;
    const title = composerTitle.trim() || `${quickActionMeta[composerType].label}: ${company.name}`;
    addActivity({
      type: composerType,
      title,
      description: composerBody.trim() || undefined,
      status: composerType === 'task' ? 'pending' : 'completed',
      due_date: new Date().toISOString(),
      completed_at: composerType === 'task' ? undefined : new Date().toISOString(),
      assigned_to: user?.id || 'user1',
      performed_by: user?.name || 'CRMos Gebruiker',
      related_to: { type: 'company', id: company.id },
      org_id: user?.org_id || organization?.id || 'default_org',
      company_name: company.name,
    });
    toast.success(`${quickActionMeta[composerType].label} toegevoegd aan tijdlijn`);
    setComposerTitle('');
    setComposerBody('');
    setComposerType(null);
  };

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="flex h-[100dvh] w-full flex-col gap-0 overflow-hidden bg-background p-0 sm:max-w-3xl lg:max-w-6xl"
      >
        <SheetTitle className="sr-only">{company.name} — 360° Bedrijfsprofiel</SheetTitle>
        <SheetDescription className="sr-only">
          Overzicht van bedrijfsgegevens, contacten, vacatures, deals, offertes en activiteiten.
        </SheetDescription>

        {/* Top Breadcrumb & ID Strip */}
        <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-4 py-2.5 pr-12 text-xs text-muted-foreground sm:px-6 sm:pr-14">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="font-medium text-foreground/80">Bedrijven</span>
            <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-60" />
            <button
              type="button"
              onClick={handleCopyId}
              aria-label="Kopieer bedrijfs-ID"
              title={`Kopieer ID: ${company.id}`}
              className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-border/70 bg-background px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <span>ID · {shortId}</span>
              {copiedId ? (
                <Check aria-hidden="true" className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy aria-hidden="true" className="h-3 w-3 opacity-60" />
              )}
            </button>
          </div>
          {formattedUpdated && (
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Clock aria-hidden="true" className="h-3 w-3 shrink-0" />
              <span>{formattedUpdated}</span>
            </div>
          )}
        </div>

        {/* Main Split Workspace (Single column on mobile/tablet, 2/3 + 1/3 on lg+) */}
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_22rem] lg:overflow-hidden">
          {/* LEFT / CENTER: Entity Detail Column */}
          <div className="flex min-w-0 flex-col lg:min-h-0 lg:overflow-y-auto">
            {/* Company Identity Header */}
            <div className="border-b bg-card/60 px-4 py-5 sm:px-6">
              <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <Building2 aria-hidden="true" className="h-7 w-7" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="min-w-0 text-xl font-bold tracking-tight text-foreground [overflow-wrap:anywhere]">
                        {company.name}
                      </h2>
                      {matchedPin?.is_commercial && (
                        <Badge
                          variant="secondary"
                          className="border-sky-500/30 bg-sky-500/15 text-[10px] text-sky-700 dark:text-sky-300"
                        >
                          B2B Pand
                        </Badge>
                      )}
                    </div>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {company.address?.city || 'Nederland'}
                        {company.address?.postal_code ? ` · ${company.address.postal_code}` : ''}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={handleCopyTag}
                        aria-label={`Kopieer bedrijfstag ${companyTag}`}
                        className="inline-flex min-h-7 items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-700 transition-colors hover:bg-sky-500/20 dark:text-sky-400"
                      >
                        <Hash aria-hidden="true" className="h-3 w-3" />
                        <span>{companyTag.replace(/^#/, '')}</span>
                      </button>
                      {company.industry && (
                        <Badge variant="outline" className="text-[11px] font-medium">
                          {company.industry}
                        </Badge>
                      )}
                      {company.linkedin && (
                        <a
                          href={company.linkedin.startsWith('http') ? company.linkedin : `https://${company.linkedin}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`LinkedIn van ${company.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                        >
                          <Linkedin aria-hidden="true" className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {websiteHref && (
                        <a
                          href={websiteHref}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Website van ${company.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                        >
                          <Globe aria-hidden="true" className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onEdit && (
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      aria-label={`Bewerk ${company.name}`}
                      title="Bedrijf bewerken"
                      onClick={() => onEdit(company)}
                      className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl"
                    >
                      <Edit3 aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  )}
                  {onDelete && (
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      aria-label={`Verwijder ${company.name}`}
                      title="Bedrijf verwijderen"
                      onClick={() => onDelete(company)}
                      className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setActiveTab('contacts')}
                    className="min-h-10 shrink-0 gap-1.5 rounded-xl px-4 text-xs font-semibold sm:min-h-9"
                  >
                    <Users aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Bekijk contacten ({linkedContacts.length})</span>
                  </Button>
                </div>
              </div>

              {/* Contacts Avatar Strip (Recruit CRM inspired) */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Contacten
                  </span>
                  <div className="flex items-center -space-x-1.5">
                    {linkedContacts.slice(0, 5).map((c) => {
                      const initials = `${c.first_name?.[0] || ''}${c.last_name?.[0] || ''}`.toUpperCase() || '?';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          title={`${c.first_name} ${c.last_name}`}
                          aria-label={`Open contactprofiel ${c.first_name} ${c.last_name}`}
                          onClick={() => {
                            if (onSelectContact) {
                              onClose();
                              onSelectContact(c.id);
                            } else {
                              setActiveTab('contacts');
                            }
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-rose-500/15 text-[11px] font-bold text-rose-700 transition-transform hover:z-10 hover:scale-105 dark:text-rose-300"
                        >
                          {initials}
                        </button>
                      );
                    })}
                    {linkedContacts.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('contacts')}
                        aria-label={`Bekijk alle ${linkedContacts.length} contacten`}
                        className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-muted text-[10px] font-semibold text-foreground"
                      >
                        +{linkedContacts.length - 5}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleOpenInvite}
                      aria-label="Contact uitnodigen voor dit bedrijf"
                      title="Contact zoeken & uitnodigen"
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-border bg-background text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                    >
                      <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('contacts')}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Alle contacten
                  </button>
                </div>
                {company.assigned_to && (
                  <p className="text-[11px] text-muted-foreground">
                    Eigenaar: <span className="font-medium text-foreground">{company.assigned_to}</span>
                  </p>
                )}
              </div>

              {/* KPI Strip */}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="min-w-0 rounded-xl border bg-background p-2.5 text-center">
                  <p className="truncate text-[10px] font-medium text-muted-foreground">Pijplijnwaarde</p>
                  <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    €{totalDealValue.toLocaleString('nl-NL')}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl border bg-background p-2.5 text-center">
                  <p className="truncate text-[10px] font-medium text-muted-foreground">Vacatures</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">{linkedJobs.length}</p>
                </div>
                <div className="min-w-0 rounded-xl border bg-background p-2.5 text-center">
                  <p className="truncate text-[10px] font-medium text-muted-foreground">Deals</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">{linkedDeals.length}</p>
                </div>
                <div className="min-w-0 rounded-xl border bg-background p-2.5 text-center">
                  <p className="truncate text-[10px] font-medium text-muted-foreground">Offertes</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">{linkedQuotes.length}</p>
                </div>
              </div>
            </div>

            {/* Underline Navigation Tabs */}
            <div className="sticky top-0 z-10 border-b bg-card px-4 sm:px-6">
              <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DetailTab)} className="w-full">
                <div className="overflow-x-auto overscroll-x-contain">
                  <TabsList className="h-auto w-max min-w-full justify-start gap-1 border-b-0 bg-transparent p-0 sm:gap-3">
                    {(
                      [
                        { id: 'overview', label: '360° Overzicht' },
                        { id: 'jobs', label: 'Vacatures', count: linkedJobs.length },
                        { id: 'deals', label: 'Deals', count: linkedDeals.length },
                        { id: 'contacts', label: 'Contacten', count: linkedContacts.length },
                        { id: 'quotes', label: 'Offertes', count: linkedQuotes.length },
                        { id: 'specs', label: 'Pandspecificaties' },
                      ] as const
                    ).map((tab) => (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        className="min-h-11 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent px-2.5 py-2 text-xs font-semibold whitespace-nowrap data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
                      >
                        <span>{tab.label}</span>
                        {'count' in tab && (
                          <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-semibold tabular-nums text-muted-foreground">
                            {tab.count}
                          </span>
                        )}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>
              </Tabs>
            </div>

            {/* Tab Content Area */}
            <div className="min-w-0 flex-1 space-y-4 p-4 sm:p-6">
              {activeTab === 'overview' && (
                <div className="space-y-4">
                  {/* 2-Column Metadata Grid (Recruit CRM inspired) */}
                  <Card className="rounded-2xl border shadow-xs">
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                        <Building2 aria-hidden="true" className="h-4 w-4 text-primary" />
                        Over bedrijf
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                        <MetaRow label="Website" value={company.domain || company.website} href={websiteHref} />
                        <MetaRow label="Volledig adres" value={fullAddress} />
                        <MetaRow label="Branche" value={company.industry} />
                        <MetaRow label="Postcode" value={company.address?.postal_code} mono />
                        <MetaRow label="Bedrijfsgrootte" value={company.size} />
                        <MetaRow label="Stad" value={company.address?.city} />
                        <MetaRow label="Telefoon" value={company.phone} href={company.phone ? `tel:${company.phone}` : undefined} mono />
                        <MetaRow label="Land" value={company.address?.country || 'Nederland'} />
                        <MetaRow label="KvK-nummer" value={company.kvk_number} mono />
                        <MetaRow label="Bedrijfstag" value={companyTag} mono />
                      </dl>
                    </CardContent>
                  </Card>

                  {/* Quick Summary: Open Vacancies */}
                  {linkedJobs.length > 0 && (
                    <Card className="rounded-2xl border shadow-xs">
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center justify-between gap-2 text-sm font-semibold">
                          <span className="flex items-center gap-2">
                            <Briefcase aria-hidden="true" className="h-4 w-4 text-amber-600" />
                            Actieve vacatures ({linkedJobs.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveTab('jobs')}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Alle vacatures
                          </button>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {linkedJobs.slice(0, 2).map((job) => {
                          const badge = jobStatusLabel[job.status];
                          return (
                            <div
                              key={job.id}
                              className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 p-3"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold">{job.title}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {job.location} · {job.candidates_count || 0} kandidaten
                                </p>
                              </div>
                              <Badge variant="outline" className={`text-[10px] ${badge.className}`}>
                                {badge.label}
                              </Badge>
                            </div>
                          );
                        })}
                      </CardContent>
                    </Card>
                  )}

                  {/* Field Sales D2D Status Card */}
                  {matchedPin && (
                    <Card className="rounded-2xl border shadow-xs">
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                          <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-600" />
                          Field Sales D2D Status
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-muted-foreground">Laatste bezoekstatus:</span>
                          <Badge variant="outline" className="font-semibold">
                            {matchedPin.current_status}
                          </Badge>
                        </div>
                        {matchedPin.last_visit_at && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-muted-foreground">Bezocht op:</span>
                            <span>{new Date(matchedPin.last_visit_at).toLocaleString('nl-NL')}</span>
                          </div>
                        )}
                        {matchedPin.assigned_agent_name && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-muted-foreground">Toegewezen vertegenwoordiger:</span>
                            <span>{matchedPin.assigned_agent_name}</span>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}

                  {matchedPin?.opening_hours && (
                    <Card className="rounded-2xl border shadow-xs">
                      <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-xs">
                        <span className="flex items-center gap-2 text-muted-foreground">
                          <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                          Openingstijden
                        </span>
                        <span className="font-medium">{matchedPin.opening_hours}</span>
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}

              {activeTab === 'jobs' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {linkedJobs.length} {linkedJobs.length === 1 ? 'vacature' : 'vacatures'} gekoppeld aan {company.name}
                    </p>
                    <Button asChild size="sm" variant="outline" className="min-h-9 rounded-xl text-xs">
                      <Link to="/recruitment/jobs">Beheer alle vacatures</Link>
                    </Button>
                  </div>
                  {linkedJobs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed bg-muted/20 p-8 text-center text-xs text-muted-foreground">
                      Nog geen vacatures gekoppeld aan {company.name}. Maak er een aan via Recruitment → Vacatures.
                    </div>
                  ) : (
                    linkedJobs.map((job) => {
                      const badge = jobStatusLabel[job.status];
                      return (
                        <Card key={job.id} className="rounded-2xl border shadow-xs transition-colors hover:border-primary/40">
                          <CardContent className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-start gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                <Briefcase aria-hidden="true" className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <p className="truncate text-sm font-semibold text-foreground">{job.title}</p>
                                <p className="text-xs text-muted-foreground">
                                  {job.location} · {job.department}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  Manager: <span className="font-medium text-foreground">{job.hiring_manager || 'Onbekend'}</span> ·{' '}
                                  <span className="tabular-nums font-medium text-foreground">{job.candidates_count || 0}</span> kandidaten
                                </p>
                              </div>
                            </div>
                            <Badge variant="outline" className={`w-fit shrink-0 text-[11px] font-semibold ${badge.className}`}>
                              {badge.label}
                            </Badge>
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </div>
              )}

              {activeTab === 'deals' && (
                <div className="space-y-3">
                  {linkedDeals.length === 0 ? (
                    <div className="rounded-2xl border border-dashed bg-muted/20 p-8 text-center text-xs text-muted-foreground">
                      Geen actieve deals gekoppeld aan dit bedrijf.
                    </div>
                  ) : (
                    linkedDeals.map((deal) => (
                      <div
                        key={deal.id}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5 shadow-xs transition-colors hover:border-primary/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{deal.name}</p>
                          <p className="text-xs text-muted-foreground">
                            Fase: <span className="font-medium capitalize">{deal.stage}</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            €{(Number(deal.value) || 0).toLocaleString('nl-NL')}
                          </p>
                          <Badge variant="outline" className="mt-0.5 text-[10px]">
                            {deal.probability}% kans
                          </Badge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'quotes' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {linkedQuotes.length} {linkedQuotes.length === 1 ? 'offerte' : 'offertes'} gekoppeld aan {company.name}
                    </p>
                    <Button asChild size="sm" variant="outline" className="min-h-9 rounded-xl text-xs">
                      <Link to="/sales/quotes">Naar offertes</Link>
                    </Button>
                  </div>
                  {linkedQuotes.length === 0 ? (
                    <div className="rounded-2xl border border-dashed bg-muted/20 p-8 text-center text-xs text-muted-foreground">
                      Geen offertes gekoppeld aan dit bedrijf.
                    </div>
                  ) : (
                    linkedQuotes.map((q) => (
                      <div
                        key={q.id}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5 shadow-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <FileText aria-hidden="true" className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">
                              {q.quote_number}: {q.title}
                            </p>
                            <p className="text-xs capitalize text-muted-foreground">Status: {q.status}</p>
                          </div>
                        </div>
                        <span className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          €{(Number(q.total) || 0).toLocaleString('nl-NL')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'contacts' && (
                <div className="space-y-4">
                  {/* Search by company tag & invite */}
                  <div className="space-y-2.5 rounded-2xl border border-sky-500/30 bg-sky-500/[0.04] p-3.5">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Hash aria-hidden="true" className="h-3.5 w-3.5 text-sky-500" />
                      <span>Medewerkers zoeken &amp; uitnodigen ({companyTag})</span>
                    </span>
                    <div className="relative">
                      <Search aria-hidden="true" className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        ref={inviteInputRef}
                        aria-label={`Zoek contacten om uit te nodigen voor ${company.name}`}
                        value={employeeQuery}
                        onChange={(e) => setEmployeeQuery(e.target.value)}
                        placeholder={`Zoek accounts op ${companyTag}, naam of e-mail...`}
                        className="min-h-10 rounded-xl pl-8 text-base sm:min-h-9 sm:text-xs"
                      />
                    </div>
                    {employeeQuery.trim() && (
                      <div className="max-h-48 space-y-1.5 overflow-y-auto pt-1">
                        {contacts
                          .filter((c) => {
                            const q = employeeQuery.trim().toLowerCase();
                            return (
                              `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) ||
                              c.email.toLowerCase().includes(q) ||
                              (c.company_tags || []).some((t) => t.toLowerCase().includes(q)) ||
                              (c.tags || []).some((t) => t.toLowerCase().includes(q))
                            );
                          })
                          .slice(0, 8)
                          .map((c) => (
                            <div
                              key={c.id}
                              className="flex min-w-0 items-center justify-between gap-2 rounded-xl border bg-background p-2 text-xs"
                            >
                              <div className="min-w-0 truncate">
                                <span className="font-semibold">
                                  {c.first_name} {c.last_name}
                                </span>
                                <span className="ml-1.5 text-muted-foreground">({c.email})</span>
                              </div>
                              <Button
                                size="sm"
                                onClick={() => {
                                  const inv = inviteContactToCompany(company.id, c.id, 'Medewerker');
                                  if (inv) {
                                    toast.success(`${c.first_name} ${c.last_name} uitgenodigd voor ${company.name}!`);
                                    setEmployeeQuery('');
                                  }
                                }}
                                className="min-h-9 shrink-0 gap-1 rounded-full bg-sky-600 px-3 text-[11px] text-white hover:bg-sky-700 sm:min-h-7"
                              >
                                <UserPlus aria-hidden="true" className="h-3 w-3" />
                                <span>Uitnodigen</span>
                              </Button>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  {linkedContacts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed bg-muted/20 p-8 text-center text-xs text-muted-foreground">
                      Geen individuele contactpersonen geregistreerd onder dit bedrijf of met bedrijfstag {companyTag}.
                    </div>
                  ) : (
                    linkedContacts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectContact?.(c.id);
                        }}
                        className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5 text-left shadow-xs transition-colors hover:border-primary/40"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                            {c.first_name?.[0] || ''}
                            {c.last_name?.[0] || ''}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-sm font-semibold">
                                {c.first_name} {c.last_name}
                              </p>
                              <Badge
                                variant="outline"
                                className="border-sky-500/30 bg-sky-500/10 font-mono text-[10px] text-sky-600"
                              >
                                {companyTag}
                              </Badge>
                            </div>
                            <p className="truncate text-xs text-muted-foreground">{c.title || c.email}</p>
                          </div>
                        </div>
                        {c.phone && <span className="font-mono text-xs text-muted-foreground">{c.phone}</span>}
                      </button>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'specs' && (
                <div className="space-y-4">
                  <Card className="rounded-2xl border shadow-xs">
                    <CardHeader className="pb-3">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                        <Layers aria-hidden="true" className="h-4 w-4 text-sky-600" />
                        Pandspecificaties &amp; Vestiging
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      <div className="grid grid-cols-1 gap-3 rounded-xl bg-muted/40 p-3 sm:grid-cols-2">
                        <div>
                          <span className="text-muted-foreground">Type pand / bestemming:</span>
                          <p className="mt-0.5 font-semibold">
                            {matchedPin?.bag_gebruiksdoel || company.industry || 'Bedrijfspand'}
                          </p>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Vloeroppervlakte:</span>
                          <p className="mt-0.5 font-semibold">
                            {matchedPin?.surface_area_m2
                              ? `${matchedPin.surface_area_m2} m²`
                              : company.size || 'Onbekend'}
                          </p>
                        </div>
                      </div>
                      {matchedPin?.build_year && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 p-2.5">
                          <span className="text-muted-foreground">Bouwjaar pand:</span>
                          <span className="font-semibold">{matchedPin.build_year}</span>
                        </div>
                      )}
                      {matchedPin?.pand_identificatie && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 p-2.5">
                          <span className="text-muted-foreground">Pand referentienummer:</span>
                          <span className="font-mono text-[11px]">{matchedPin.pand_identificatie}</span>
                        </div>
                      )}
                      {company.bag_id && !matchedPin?.pand_identificatie && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 p-2.5">
                          <span className="text-muted-foreground">BAG-ID:</span>
                          <span className="font-mono text-[11px]">{company.bag_id}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Activity & Timeline Panel (Recruit CRM inspired) */}
          <aside
            aria-label="Activiteiten en tijdlijn"
            className="flex min-w-0 flex-col border-t bg-muted/15 lg:min-h-0 lg:overflow-hidden lg:border-l lg:border-t-0"
          >
            {/* 4 Pastel Quick-Action Buttons */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                {(['note', 'call', 'task', 'meeting'] as QuickActivityType[]).map((type) => {
                  const meta = quickActionMeta[type];
                  const Icon = meta.icon;
                  const active = composerType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setComposerType(active ? null : type)}
                      aria-label={`${meta.label} toevoegen`}
                      aria-pressed={active}
                      title={`${meta.label} toevoegen`}
                      className={`flex h-11 w-11 items-center justify-center rounded-full border transition-all ${meta.pillClass} ${
                        active ? 'ring-2 ring-primary ring-offset-2 ring-offset-card' : ''
                      }`}
                    >
                      <Icon aria-hidden="true" className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">Snelacties</span>
            </div>

            {/* Inline Quick-Activity Composer */}
            {composerType && (
              <form onSubmit={handleSaveActivity} className="shrink-0 space-y-2 border-b bg-card p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    Nieuwe {quickActionMeta[composerType].label.toLowerCase()}
                  </span>
                  <button
                    type="button"
                    aria-label="Composer sluiten"
                    onClick={() => setComposerType(null)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
                <Input
                  aria-label="Titel van activiteit"
                  value={composerTitle}
                  onChange={(e) => setComposerTitle(e.target.value)}
                  placeholder={`${quickActionMeta[composerType].label} titel`}
                  className="min-h-10 rounded-lg text-base sm:min-h-8 sm:text-xs"
                />
                <Textarea
                  aria-label="Omschrijving van activiteit"
                  value={composerBody}
                  onChange={(e) => setComposerBody(e.target.value)}
                  placeholder={quickActionMeta[composerType].placeholder}
                  rows={2}
                  className="min-h-16 rounded-lg text-base sm:text-xs"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setComposerType(null)} className="h-8 text-xs">
                    Annuleren
                  </Button>
                  <Button type="submit" size="sm" className="h-8 rounded-lg text-xs">
                    Opslaan
                  </Button>
                </div>
              </form>
            )}

            {/* Activity Sub-Tabs */}
            <div className="shrink-0 border-b bg-card px-2">
              <div className="flex items-center gap-1 overflow-x-auto overscroll-x-contain py-1" role="tablist" aria-label="Filter activiteiten">
                {(
                  [
                    { id: 'all', label: 'Alles', count: activityCounts.all },
                    { id: 'notes_calls', label: 'Notities & Calls', count: activityCounts.notesCalls },
                    { id: 'tasks', label: 'Taken', count: activityCounts.tasks },
                    { id: 'meetings', label: 'Afspraken', count: activityCounts.meetings },
                  ] as const
                ).map((sub) => {
                  const isSelected = activityFilter === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setActivityFilter(sub.id)}
                      className={`min-h-9 shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        isSelected
                          ? 'bg-primary/10 font-semibold text-primary'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      {sub.label} ({sub.count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inline Activity Search */}
            <div className="shrink-0 border-b bg-card/60 p-3">
              <div className="relative">
                <Search aria-hidden="true" className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label="Zoek in activiteiten"
                  value={activityQuery}
                  onChange={(e) => setActivityQuery(e.target.value)}
                  placeholder="Zoek in tijdlijn..."
                  className="min-h-9 rounded-lg bg-background pl-8 text-base sm:min-h-8 sm:text-xs"
                />
              </div>
            </div>

            {/* Timeline Feed */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {filteredActivities.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-card/60 px-4 py-10 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <FileText aria-hidden="true" className="h-5 w-5" />
                  </div>
                  <p className="text-xs font-semibold text-foreground">Nog geen activiteiten vastgelegd</p>
                  <p className="mt-1 max-w-[22ch] text-[11px] leading-relaxed text-muted-foreground">
                    Gebruik de snelacties hierboven om een notitie, gesprek, taak of afspraak toe te voegen.
                  </p>
                </div>
              ) : (
                filteredActivities.map((act) => {
                  const meta = getActivityMeta(act.type);
                  const Icon = meta.icon;
                  return (
                    <div key={act.id} className="rounded-xl border bg-card p-3 shadow-xs space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <Badge variant="outline" className={`gap-1 text-[10px] ${meta.badgeClass}`}>
                          <Icon aria-hidden="true" className="h-2.5 w-2.5" />
                          <span>{meta.label}</span>
                        </Badge>
                        {act.type === 'task' && act.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => {
                              completeActivity(act.id);
                              toast.success('Taak afgerond');
                            }}
                            aria-label={`Markeer taak ${act.title} als afgerond`}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                          >
                            <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                            <span>Afronden</span>
                          </button>
                        )}
                      </div>
                      <p className={`text-xs font-semibold text-foreground ${act.status === 'completed' && act.type === 'task' ? 'line-through opacity-70' : ''}`}>
                        {act.title}
                      </p>
                      {act.description && (
                        <p className="text-[11px] leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                          {act.description}
                        </p>
                      )}
                      <p className="text-[10px] text-muted-foreground/80">
                        {new Date(act.created_at).toLocaleString('nl-NL', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {act.performed_by ? ` · ${act.performed_by}` : ''}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}
