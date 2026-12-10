// Dashboard page
import { useState, useMemo, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useCRMStore } from '@/stores/crmStore';
import { useRecruitmentStore } from '@/stores/recruitmentStore';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { useEnhancedStore } from '@/stores/enhancedStore';
import { useAuthStore } from '@/stores/authStore';
import { useD2DStore } from '@/stores/d2dStore';
import { filterRecordsForUser, isSuperAdminUser } from '@/lib/companyAccess';
import {
  isFirebaseConfigured,
  reviewAccessRequest,
  subscribeToAccessRequests,
  type AccessRequest,
} from '@/lib/firebase';
import { isCoreEcosystemCompany, type Candidate, type Deal, type Contact, type Activity as ActivityType, type Job, type Call, type D2DAddressPin } from '@/types';
import { formatDistanceToNow } from 'date-fns';
import { nl } from 'date-fns/locale';
import {
  TrendingUp,
  Users,
  Briefcase,
  Euro,
  Phone,
  Target,
  Activity,
  GraduationCap,
  Trophy,
  ArrowUpRight,
  ClipboardList,
  Handshake,
  Headset,
  Clock,
  ShieldCheck,
  Layers,
  MapPin,
  CheckCircle2,
  Bot,
  FileText,
  UserPlus,
  XCircle,
  Mail,
} from 'lucide-react';

const numberFormat = new Intl.NumberFormat('nl-NL');
const euroFormat = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const metricGrid = 'grid min-w-0 grid-cols-2 gap-2 sm:gap-3';
const panelClass = 'min-w-0 gap-4 rounded-2xl border-border/70 py-4 shadow-none sm:py-5';
const panelHeader = 'min-w-0 px-4 sm:px-5';
const panelBody = 'min-w-0 px-4 sm:px-5';
const dashboardDialog = 'max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-y-auto rounded-2xl p-4 duration-0 data-[state=open]:animate-none data-[state=closed]:animate-none sm:p-6 [&_[data-slot=dialog-close]]:right-2 [&_[data-slot=dialog-close]]:top-2 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:size-11 [&_[data-slot=dialog-close]]:place-items-center';
const formControl = 'min-h-11 w-full min-w-0 rounded-xl text-base sm:text-sm';
const dashboardDialogPosition = { transform: 'translate(-50%, -50%)', animation: 'none' };
const nativeSelect = `${formControl} border border-input bg-background px-3 py-2 text-foreground`;
const actionFocus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed bg-muted/25 px-3 py-5 text-center sm:px-4">
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: React.ElementType;
  iconColor?: string;
}

function StatCard({ title, value, description, icon: Icon, iconColor = 'text-primary' }: StatCardProps) {
  return (
    <div className="min-w-0 rounded-2xl border border-border/70 bg-card p-3 sm:p-4">
      <div className="flex items-start gap-1.5 sm:gap-2">
        <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${iconColor}`} />
        <p className="min-w-0 text-xs font-medium leading-snug text-muted-foreground [overflow-wrap:anywhere] sm:text-sm">{title}</p>
      </div>
      <p className="mt-2 text-lg font-semibold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-2xl">
        {typeof value === 'number' ? numberFormat.format(value) : value}
      </p>
      {description && <p className="mt-1 text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">{description}</p>}
    </div>
  );
}

function ActionTile({ title, icon: Icon, onClick, emphasis = false }: {
  title: string;
  icon: React.ElementType;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  emphasis?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-14 min-w-0 items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-semibold leading-tight transition-colors motion-reduce:transition-none sm:min-h-16 sm:p-3 sm:text-sm ${actionFocus} ${
        emphasis ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'border-border/80 bg-card text-card-foreground hover:bg-muted'
      }`}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{title}</span>
      <ArrowUpRight aria-hidden="true" className="hidden size-4 shrink-0 opacity-60 md:block" />
    </button>
  );
}

function PipelineOverview({ deals }: { deals: Deal[] }) {
  const defaultPipeline = useCRMStore((state) => state.pipelines[0]);
  const pipelineDeals = deals.filter((deal) => deal.pipeline_id === defaultPipeline?.id);
  const totalValue = pipelineDeals.reduce((sum, deal) => sum + (Number(deal.value) || 0), 0);

  return (
    <Card className={`lg:col-span-2 ${panelClass}`}>
      <CardHeader className={panelHeader}>
        <CardTitle className="text-base">Verkooppijplijn</CardTitle>
        <CardDescription className="text-xs">{defaultPipeline?.name || 'Geen pipeline ingesteld'}</CardDescription>
      </CardHeader>
      <CardContent className={panelBody}>
        {!pipelineDeals.length ? (
          <EmptyState title="Geen zichtbare deals in deze pipeline">Nieuwe deals verschijnen hier zodra ze aan deze pipeline zijn gekoppeld.</EmptyState>
        ) : (
          <ul className="space-y-4">
            {defaultPipeline?.stages.map((stage) => {
              const stageDeals = pipelineDeals.filter((deal) => deal.stage === stage.id);
              const value = stageDeals.reduce((sum, deal) => sum + (Number(deal.value) || 0), 0);
              const percentage = totalValue > 0 ? Math.min(100, Math.max(0, (value / totalValue) * 100)) : 0;
              return (
                <li key={stage.id} className="space-y-2">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} aria-hidden="true" />
                      <span className="min-w-0 [overflow-wrap:anywhere]">{stage.name}</span>
                      <Badge variant="secondary">{numberFormat.format(stageDeals.length)}</Badge>
                    </div>
                    <span className="font-medium tabular-nums [overflow-wrap:anywhere]">{euroFormat.format(value)}</span>
                  </div>
                  <Progress aria-label={`Aandeel van ${stage.name} in de pipelinewaarde`} value={percentage} className="h-1.5" />
                </li>
              );
            })}
          </ul>
        )}
        <Link className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline ${actionFocus}`} to="/crm/deals">
          Deals bekijken <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </CardContent>
    </Card>
  );
}

type RecentRecord = ActivityType & { date?: string; deal_id?: string };

function RecentActivity({
  activities,
  contacts,
  deals,
  isSuperAdmin = false,
}: {
  activities: ActivityType[];
  contacts: Contact[];
  deals: Deal[];
  isSuperAdmin?: boolean;
}) {
  const [filter, setFilter] = useState<'all' | 'api' | 'contact' | 'deal'>('all');

  // Sorteer op recentste datum (created_at, date of due_date)
  const sortedActivities = useMemo(() => {
    return [...activities as RecentRecord[]].sort((a, b) => {
      const timeA = new Date(a.created_at || a.date || a.due_date || 0).getTime();
      const timeB = new Date(b.created_at || b.date || b.due_date || 0).getTime();
      return timeB - timeA;
    });
  }, [activities]);

  const filteredActivities = useMemo(() => {
    // Voor reguliere gebruikers: verberg cross-company AI agent/API interacties
    const baseList = isSuperAdmin
      ? sortedActivities
      : sortedActivities.filter(
          (a) =>
            !a.performed_by?.toLowerCase().includes('agent') &&
            !a.title?.toLowerCase().includes('api')
        );

    if (filter === 'all') return baseList;
    if (filter === 'api' && isSuperAdmin) {
      return baseList.filter((a) =>
        Boolean(
          a.performed_by?.toLowerCase().includes('agent') ||
          a.performed_by?.toLowerCase().includes('api') ||
          a.title?.toLowerCase().includes('api') ||
          a.title?.toLowerCase().includes('investbotiq') ||
          a.title?.toLowerCase().includes('quantum') ||
          a.title?.toLowerCase().includes('boostplug') ||
          a.company_name
        )
      );
    }
    if (filter === 'contact') {
      return baseList.filter((a) => a.related_to?.type === 'contact' || a.contact_id);
    }
    if (filter === 'deal') {
      return baseList.filter((a) => a.related_to?.type === 'deal' || a.deal_id);
    }
    return baseList;
  }, [sortedActivities, filter, isSuperAdmin]);

  const getRelatedName = (activity: RecentRecord) => {
    if (activity.related_to?.type === 'contact' || activity.contact_id) {
      const cId = activity.related_to?.id || activity.contact_id;
      const contact = contacts.find((c) => c.id === cId);
      if (contact) return `${contact.first_name} ${contact.last_name}`;
    }
    if (activity.related_to?.type === 'deal' || activity.deal_id) {
      const dId = activity.related_to?.id || activity.deal_id;
      const deal = deals.find((d) => d.id === dId);
      if (deal) return deal.name;
    }
    return activity.company_name || activity.performed_by || 'CRMos';
  };

  const getActivityIcon = (activity: RecentRecord) => {
    const isAgent =
      activity.performed_by?.toLowerCase().includes('agent') ||
      activity.title?.toLowerCase().includes('api') ||
      activity.title?.toLowerCase().includes('agent') ||
      activity.performed_by?.toLowerCase().includes('investbotiq') ||
      activity.performed_by?.toLowerCase().includes('quantum');

    if (isAgent) return <Bot className="h-4 w-4 text-purple-400" />;
    switch (activity.type) {
      case 'call': return <Phone className="h-4 w-4 text-blue-400" />;
      case 'email': return <Activity className="h-4 w-4 text-emerald-400" />;
      case 'meeting': return <Clock className="h-4 w-4 text-amber-400" />;
      case 'task': return <Target className="h-4 w-4 text-indigo-400" />;
      case 'note': return <FileText className="h-4 w-4 text-cyan-400" />;
      default: return <Activity className="h-4 w-4 text-primary" />;
    }
  };

  const getTimeAgo = (activity: RecentRecord) => {
    const rawDate = activity.created_at || activity.date || activity.due_date;
    if (!rawDate) return 'Datum onbekend';
    try {
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) return 'Datum onbekend';
      return formatDistanceToNow(d, { addSuffix: true, locale: nl });
    } catch {
      return 'Datum onbekend';
    }
  };

  const filters = [
    { id: 'all', label: 'Alles' },
    ...(isSuperAdmin ? [{ id: 'api', label: 'AI en API' } as const] : []),
    { id: 'contact', label: 'Contacten' },
    { id: 'deal', label: 'Deals' },
  ] as const;

  return (
    <Card className={panelClass}>
      <CardHeader className={panelHeader}>
        <CardTitle className="text-base">{isSuperAdmin ? 'Ecosysteemactiviteiten' : 'Recente activiteiten'}</CardTitle>
        <CardDescription className="text-xs">Taken, gesprekken en contactmomenten in deze selectie.</CardDescription>
        <div className="grid min-w-0 grid-cols-2 gap-1.5 pt-1 xl:flex xl:flex-wrap" role="group" aria-label="Activiteiten filteren">
          {filters.map(({ id, label }) => (
            <button type="button" key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}
              className={`min-h-11 min-w-0 rounded-lg border px-2 text-xs font-medium transition-colors motion-reduce:transition-none ${actionFocus} ${
                filter === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted'
              }`}>
              {label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className={panelBody}>
        {filteredActivities.length === 0 ? (
          <EmptyState title="Geen activiteiten in deze selectie">Kies een ander filter of leg een contactmoment vast met een snelle actie.</EmptyState>
        ) : (
          <ul className="divide-y divide-border/60 rounded-lg xl:max-h-96 xl:overflow-y-auto xl:pr-1">
            {filteredActivities.slice(0, 20).map((activity) => (
              <li key={activity.id} className="flex min-w-0 items-start gap-2.5 py-3 first:pt-1">
                <div aria-hidden="true" className="shrink-0 rounded-lg bg-muted p-1.5">{getActivityIcon(activity)}</div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-snug [overflow-wrap:anywhere]">{activity.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{getTimeAgo(activity)}</p>
                  {activity.description && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                      {activity.description}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]">
                    {[activity.company_name, activity.performed_by, getRelatedName(activity)].filter((label, index, list) => label && list.indexOf(label) === index).join(' · ')}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Link className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline ${actionFocus}`} to="/crm/activities">
          Activiteiten bekijken <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </CardContent>
    </Card>
  );
}

function TopDeals({ deals }: { deals: Deal[] }) {
  const topDeals = [...deals]
    .filter((d) => d.stage !== 'closed-won' && d.stage !== 'closed-lost')
    .sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0))
    .slice(0, 5);

  return (
    <Card className={panelClass}>
      <CardHeader className={panelHeader}>
        <CardTitle className="text-base">Grootste open deals</CardTitle>
      </CardHeader>
      <CardContent className={panelBody}>
        {topDeals.length === 0 && <EmptyState title="Geen open deals">Gebruik Nieuwe deal om een verkoopkans toe te voegen.</EmptyState>}
        <div className="space-y-4">
          {topDeals.map((deal) => (
            <div key={deal.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium">{deal.name || 'Naamloze deal'}</p>
                <p className="text-xs text-muted-foreground">{deal.company_name || 'Geen bedrijf'}</p>
              </div>
              <div className="min-w-0 max-w-full text-right [overflow-wrap:anywhere]">
                <p className="text-sm font-medium tabular-nums">{euroFormat.format(Number(deal.value) || 0)}</p>
                <Badge variant="outline" className="max-w-full whitespace-normal text-xs">{deal.stage || 'lead'}</Badge>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function LeaderboardWidget() {
  const { leaderboard } = useEnhancedStore();
  const topPerformers = leaderboard.slice(0, 5);

  return (
    <Card className={panelClass}>
      <CardHeader className={`flex flex-row items-center justify-between gap-2 ${panelHeader}`}>
        <div className="min-w-0">
          <CardTitle className="text-base">Ranglijst</CardTitle>
          <CardDescription className="mt-1 text-xs">{isFirebaseConfigured() ? 'Beschikbare ranglijstgegevens' : 'Voorbeeldweergave (offline)'}</CardDescription>
        </div>
        <Trophy className="h-5 w-5 text-yellow-500 shrink-0" />
      </CardHeader>
      <CardContent className={panelBody}>
        {topPerformers.length === 0 && <EmptyState title="Geen ranglijstgegevens beschikbaar" />}
        <div className="space-y-3">
          {topPerformers.map((entry, index) => (
            <div key={entry.user_id} className="flex items-center gap-3 min-w-0">
              <div className={`
                flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold
                ${index === 0 ? 'bg-yellow-500 text-white' : 
                  index === 1 ? 'bg-gray-400 text-white' : 
                  index === 2 ? 'bg-amber-600 text-white' : 'bg-muted'}
              `}>
                {entry.rank}
              </div>
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarImage src={entry.avatar} />
                <AvatarFallback>{(entry.user_name || 'U').charAt(0)}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{entry.user_name || 'Onbekend'}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-bold">{(Number(entry.points) || 0).toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">pts</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function RecruitmentStats({
  candidates,
  jobs,
}: {
  candidates: Candidate[];
  jobs: Job[];
}) {
  const newCandidates = candidates.filter((c) => c.status === 'new').length;
  const activeJobs = jobs.filter((j) => j.status === 'published').length;
  const hiredThisMonth = candidates.filter((c) => 
    c.status === 'hired' && 
    new Date(c.updated_at) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  ).length;

  return (
    <div className={`${metricGrid} md:grid-cols-3`}>
      <StatCard
        title="Nieuwe kandidaten"
        value={newCandidates}
        description="Wachten op beoordeling"
        icon={Users}
        iconColor="text-blue-500"
      />
      <StatCard
        title="Open vacatures"
        value={activeJobs}
        description="Gepubliceerd"
        icon={Briefcase}
        iconColor="text-green-500"
      />
      <StatCard
        title="Aangenomen"
        value={hiredThisMonth}
        description="Afgelopen 30 dagen"
        icon={GraduationCap}
        iconColor="text-purple-500"
      />
    </div>
  );
}

function formatDuration(seconds?: number) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return 'Geen duur geregistreerd';
  const rounded = Math.max(0, Math.round(seconds));
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}

function ContactCenterStats({ calls }: { calls: Call[] }) {
  const today = new Date();
  const todaysCalls = calls.filter((call) => new Date(call.started_at).toDateString() === today.toDateString());
  const completed = todaysCalls.filter((call) => call.status === 'completed');
  const durations = completed.flatMap((call) => typeof call.duration === 'number' && Number.isFinite(call.duration) ? [call.duration] : []);
  const avgDuration = durations.length ? durations.reduce((sum, seconds) => sum + seconds, 0) / durations.length : undefined;
  const interested = completed.filter((call) => call.disposition === 'Interested').length;

  return (
    <div className={`${metricGrid} md:grid-cols-4`}>
      <StatCard title="Gesprekken" value={todaysCalls.length} description="Vandaag geregistreerd" icon={Phone} iconColor="text-blue-500" />
      <StatCard title="Afgerond" value={completed.length} description="Vandaag geregistreerd" icon={Target} iconColor="text-green-500" />
      <StatCard title="Gemiddelde duur" value={avgDuration === undefined ? 'Niet beschikbaar' : formatDuration(avgDuration)} description="Van afgeronde gesprekken met duur" icon={Clock} iconColor="text-orange-500" />
      <StatCard title="Interesse" value={completed.length ? `${Math.round((interested / completed.length) * 100)}%` : 'Niet beschikbaar'} description="Van afgeronde gesprekken" icon={TrendingUp} iconColor="text-purple-500" />
    </div>
  );
}

function FieldSalesStats({ pins }: { pins: D2DAddressPin[] }) {
  const totalPins = pins.length;
  const closedDeals = pins.filter((p) => p.current_status === 'deal_closed').length;
  const appointments = pins.filter((p) => p.current_status === 'appointment').length;
  const notHome = pins.filter((p) => p.current_status === 'not_home').length;

  return (
    <div className="space-y-4">
      <div className={`${metricGrid} md:grid-cols-4`}>
        <StatCard
          title="Totaal Panden (BAG)"
          value={totalPins}
          description="In beheer in werkgebieden"
          icon={MapPin}
          iconColor="text-blue-500"
        />
        <StatCard
          title="Gesloten Deals (D2D)"
          value={closedDeals}
          description="Contracten getekend"
          icon={CheckCircle2}
          iconColor="text-emerald-500"
        />
        <StatCard
          title="Afspraak Gemaakt"
          value={appointments}
          description="Vervolgafspraken ingepland"
          icon={Clock}
          iconColor="text-amber-500"
        />
        <StatCard
          title="Niet Thuis"
          value={notHome}
          description="Opnieuw bezoeken"
          icon={Target}
          iconColor="text-purple-500"
        />
      </div>
      <Card className={panelClass}>
        <CardHeader className={panelHeader}>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-base">Recente veldbezoeken</CardTitle>
              <CardDescription className="mt-1 text-xs">Laatst bijgewerkte adressen en bezoekstatussen.</CardDescription>
            </div>
            <Button variant="outline" asChild className="min-h-11 self-start rounded-xl text-xs">
              <Link to="/territories">Gebiedskaart bekijken <ArrowUpRight aria-hidden="true" /></Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className={panelBody}>
          {pins.length === 0 && <EmptyState title="Geen veldbezoeken gevonden">Geregistreerde bezoeken uit deze selectie verschijnen hier.</EmptyState>}
          <div className="space-y-3">
            {[...pins].sort((a, b) => Date.parse(b.last_visit_at || b.updated_at) - Date.parse(a.last_visit_at || a.updated_at)).slice(0, 6).map((pin) => (
              <div key={pin.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-xl border bg-muted/20 p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-xs">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="font-semibold text-sm text-foreground">
                      {pin.business_name || `${pin.street || ''} ${pin.house_number || ''}`.trim() || 'Onbekend adres'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {pin.postal_code} {pin.city} {pin.assigned_agent_name ? `• ${pin.assigned_agent_name}` : ''}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={
                    pin.current_status === 'deal_closed'
                      ? 'default'
                      : pin.current_status === 'appointment'
                      ? 'secondary'
                      : 'outline'
                  }
                  className="capitalize text-[10px]"
                >
                  {(pin.current_status || 'onbekend').replace(/_/g, ' ')}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function Dashboard() {
  const { deals, contacts, activities, pipelines, addActivity, addDeal, syncStatus } = useCRMStore();
  const { candidates, jobs } = useRecruitmentStore();
  const { campaigns, calls } = useContactCenterStore();
  const pins = useD2DStore((state) => state.pins);
  const { user, adminCompanyFilter } = useAuthStore();

  const isCore = isCoreEcosystemCompany(user?.company_name);
  const isSuperAdmin = isSuperAdminUser(user);

  const defaultPipeline = pipelines[0];

  // Multi-Company Accessible Datasets
  const accessibleDeals = useMemo(
    () => filterRecordsForUser(user, deals, adminCompanyFilter),
    [user, deals, adminCompanyFilter]
  );
  const accessibleContacts = useMemo(
    () => filterRecordsForUser(user, contacts, adminCompanyFilter),
    [user, contacts, adminCompanyFilter]
  );
  const accessibleActivities = useMemo(
    () => filterRecordsForUser(user, activities, adminCompanyFilter),
    [user, activities, adminCompanyFilter]
  );
  const accessibleCandidates = useMemo(
    () => filterRecordsForUser(user, candidates, adminCompanyFilter),
    [user, candidates, adminCompanyFilter]
  );
  const accessibleJobs = useMemo(
    () => filterRecordsForUser(user, jobs, adminCompanyFilter),
    [user, jobs, adminCompanyFilter]
  );
  const accessibleCampaigns = useMemo(
    () => filterRecordsForUser(user, campaigns, adminCompanyFilter),
    [user, campaigns, adminCompanyFilter]
  );
  const accessibleCalls = useMemo(
    () => filterRecordsForUser(user, calls, adminCompanyFilter),
    [user, calls, adminCompanyFilter]
  );

  const offline = !isFirebaseConfigured();
  const accessiblePins = useMemo(() => filterRecordsForUser(user, pins, adminCompanyFilter).filter(
    (pin) => offline || !/^pin_(?:ams|rdam|utr)_\d+$/.test(pin.id)
  ), [user, pins, adminCompanyFilter, offline]);

  // Quick Actions modal states
  const [isLogCallOpen, setIsLogCallOpen] = useState(false);
  const [isAddNoteOpen, setIsAddNoteOpen] = useState(false);
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [isNewDealOpen, setIsNewDealOpen] = useState(false);

  const opener = useRef<HTMLButtonElement | null>(null);
  const openAction = (event: React.MouseEvent<HTMLButtonElement>, setter: (open: boolean) => void) => {
    opener.current = event.currentTarget;
    setter(true);
  };
  const restoreActionFocus = (event: Event) => {
    if (!opener.current?.isConnected) return;
    event.preventDefault();
    opener.current.focus();
  };

  // Form states: Log Call
  const [callForm, setCallForm] = useState({
    contactId: '',
    title: '',
    outcome: 'connected',
    duration: '5',
    notes: '',
  });

  // Form states: Add Note
  const [noteForm, setNoteForm] = useState({
    contactId: '',
    title: '',
    content: '',
  });

  // Form states: Create Task
  const [taskForm, setTaskForm] = useState({
    title: '',
    dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    priority: 'normal',
    contactId: '',
    description: '',
  });

  // Form states: New Deal
  const [dealForm, setDealForm] = useState({
    name: '',
    value: '',
    stage: 'lead',
    contactId: '',
    expectedClose: '',
    notes: '',
  });

  const handleSaveLogCall = (e: React.FormEvent) => {
    e.preventDefault();
    const contact = accessibleContacts.find((c) => c.id === callForm.contactId);
    const contactName = contact ? `${contact.first_name} ${contact.last_name}` : 'Algemeen contact';
    const title = callForm.title.trim() || `Gesprek met ${contactName}`;
    const outcomeMap: Record<string, string> = {
      connected: 'Gesproken / Bereikt',
      busy: 'In gesprek',
      left_voicemail: 'Voicemail ingesproken',
      no_answer: 'Niet opgenomen',
      callback_requested: 'Terugbelverzoek ontvangen',
    };
    const outcomeLabel = outcomeMap[callForm.outcome] || callForm.outcome;

    addActivity({
      type: 'call',
      title,
      description: `Resultaat: ${outcomeLabel} | Duur: ${callForm.duration || '0'} min\n${callForm.notes}`.trim(),
      status: 'completed',
      completed_at: new Date().toISOString(),
      assigned_to: user?.id || 'admin',
      related_to: {
        type: 'contact',
        id: callForm.contactId || 'general',
      },
      company_name: user?.company_name || 'CRMos',
      org_id: user?.org_id || 'default_org',
      is_crmos_core: isCore,
    });

    toast.success('Gesprek succesvol geregistreerd in het dossier!');
    setIsLogCallOpen(false);
    setCallForm({ contactId: '', title: '', outcome: 'connected', duration: '5', notes: '' });
  };

  const handleSaveAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteForm.content.trim()) {
      toast.error('Vul a.u.b. een notitiebeschrijving in.');
      return;
    }
    const contact = accessibleContacts.find((c) => c.id === noteForm.contactId);
    const contactName = contact ? `${contact.first_name} ${contact.last_name}` : 'Algemeen';
    const title = noteForm.title.trim() || `Notitie bij ${contactName}`;

    addActivity({
      type: 'note',
      title,
      description: noteForm.content.trim(),
      status: 'completed',
      completed_at: new Date().toISOString(),
      assigned_to: user?.id || 'admin',
      related_to: {
        type: 'contact',
        id: noteForm.contactId || 'general',
      },
      company_name: user?.company_name || 'CRMos',
      org_id: user?.org_id || 'default_org',
      is_crmos_core: isCore,
    });

    toast.success('Notitie succesvol toegevoegd aan het CRM!');
    setIsAddNoteOpen(false);
    setNoteForm({ contactId: '', title: '', content: '' });
  };

  const handleSaveCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title.trim()) {
      toast.error('Vul een taaktitel in.');
      return;
    }

    addActivity({
      type: 'task',
      title: taskForm.title.trim(),
      description: `[Prioriteit: ${taskForm.priority.toUpperCase()}] ${taskForm.description}`.trim(),
      due_date: taskForm.dueDate ? new Date(taskForm.dueDate).toISOString() : new Date(Date.now() + 86400000).toISOString(),
      status: 'pending',
      assigned_to: user?.id || 'admin',
      related_to: {
        type: 'contact',
        id: taskForm.contactId || 'general',
      },
      company_name: user?.company_name || 'CRMos',
      org_id: user?.org_id || 'default_org',
      is_crmos_core: isCore,
    });

    toast.success('Taak succesvol aangemaakt!');
    setIsCreateTaskOpen(false);
    setTaskForm({
      title: '',
      dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      priority: 'normal',
      contactId: '',
      description: '',
    });
  };

  const handleSaveNewDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dealForm.name.trim()) {
      toast.error('Vul een dealnaam in.');
      return;
    }
    const val = parseFloat(dealForm.value) || 0;
    const stageObj = defaultPipeline?.stages.find((s) => s.id === dealForm.stage);
    const contact = accessibleContacts.find((c) => c.id === dealForm.contactId);

    if (!await addDeal({
      name: dealForm.name.trim(),
      value: val,
      currency: 'EUR',
      stage: dealForm.stage || 'lead',
      pipeline_id: defaultPipeline?.id || '1',
      probability: stageObj?.probability ?? 20,
      expected_close_date: dealForm.expectedClose ? new Date(dealForm.expectedClose).toISOString() : undefined,
      source: 'Quick Action',
      assigned_to: user?.id || 'admin',
      assigned_name: user?.name || user?.email || 'Admin',
      company_id: contact?.company_id || '',
      contact_id: dealForm.contactId || '',
      contact_name: contact ? `${contact.first_name} ${contact.last_name}` : '',
      tags: ['Quick Action'],
      activities: [],
      notes: dealForm.notes.trim() || undefined,
      company_name: user?.company_name || 'CRMos',
      org_id: user?.org_id || 'default_org',
      is_crmos_core: isCore,
    })) return;

    toast.success('Nieuwe deal succesvol aangemaakt in de pipeline!');
    setIsNewDealOpen(false);
    setDealForm({
      name: '',
      value: '',
      stage: 'lead',
      contactId: '',
      expectedClose: '',
      notes: '',
    });
  };

  // Access requests state (exclusief voor Jamal / super-admin)
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  useEffect(() => {
    if (!isSuperAdmin) {
      setAccessRequests([]);
      return;
    }
    const unsub = subscribeToAccessRequests((items) => {
      setAccessRequests(items);
    });
    return () => unsub();
  }, [isSuperAdmin]);

  const pendingRequests = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending'),
    [accessRequests]
  );

  const handleReviewRequest = async (req: AccessRequest, decision: 'approved' | 'rejected') => {
    try {
      await reviewAccessRequest(req.id, decision, user?.email || 'info@jamaldrenthe.com');
      toast.success(
        decision === 'approved'
          ? `${req.name} (${req.email}) is goedgekeurd en kan nu zijn/haar account activeren.`
          : `Aanvraag van ${req.name} is afgewezen.`,
        decision === 'approved' ? {
          duration: 20000,
          action: { label: 'Activatielink e-mailen', onClick: () => {
            const url = new URL('/register', window.location.origin);
            url.searchParams.set('mode', 'activate');
            url.searchParams.set('email', req.email);
            window.location.href = `mailto:${encodeURIComponent(req.email)}?subject=CRMos%20activeren&body=${encodeURIComponent('Je aanvraag is goedgekeurd. Activeer je account via ' + url.href)}`;
          } },
        } : undefined
      );
    } catch (err) {
      console.error('Fout bij beoordelen aanvraag:', err);
      toast.error('Kon de aanvraagstatus niet bijwerken.');
    }
  };

  const openDeals = accessibleDeals.filter((deal) => deal.stage !== 'closed-won' && deal.stage !== 'closed-lost');
  const totalPipelineValue = openDeals.reduce((sum, deal) => sum + (Number(deal.value) || 0), 0);
  const wonDeals = accessibleDeals.filter((deal) => deal.stage === 'closed-won');
  const wonRevenue = wonDeals.reduce((sum, deal) => sum + (Number(deal.value) || 0), 0);
  const isSyncing = syncStatus === 'syncing' || (syncStatus === 'idle' && !offline);
  const syncNotice = isSyncing
    ? 'CRM-gegevens worden bijgewerkt. Dit overzicht kan nog onvolledig zijn.'
    : offline || syncStatus === 'offline' ? 'Offline weergave. Je bekijkt alleen lokaal beschikbare gegevens.'
    : syncStatus === 'denied' ? 'Niet alle CRM-gegevens zijn toegankelijk in deze werkruimte.'
    : syncStatus === 'failed' ? 'Niet alle CRM-gegevens konden worden bijgewerkt.'
    : null;
  const noSalesData = isSyncing && accessibleDeals.length === 0;
  const jobsPublished = accessibleJobs.filter((job) => job.status === 'published');
  const activeCampaigns = accessibleCampaigns.filter((campaign) => campaign.status === 'active');
  const callStatusLabels: Record<Call['status'], string> = {
    ringing: 'Gaat over',
    'in-progress': 'In gesprek',
    completed: 'Afgerond',
    missed: 'Gemist',
    voicemail: 'Voicemail',
  };

  return (
    <div className="mx-auto w-full max-w-[90rem] min-w-0 space-y-4 pb-4 sm:space-y-6">
      <section aria-labelledby="dashboard-title" className="min-w-0 rounded-2xl border border-border/70 bg-gradient-to-br from-primary/5 via-card to-card p-4 sm:rounded-3xl sm:p-6">
        <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-muted-foreground">Dashboard</p>
            <h1 id="dashboard-title" className="mt-1 text-[1.65rem] font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-3xl">Werkoverzicht</h1>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
              Welkom terug, {user?.name?.trim().split(/\s+/)[0] || 'gebruiker'}.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-1.5 md:max-w-[45%] md:justify-end">
            <span className="inline-flex min-w-0 max-w-full items-start gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium">
              {isCore ? <Layers aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" /> : <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />}
              <span className="min-w-0 [overflow-wrap:anywhere]">{isCore ? 'Core' : 'Werkruimte'}: {user?.company_name || (isCore ? 'CRMos' : 'Eigen bedrijf')}</span>
            </span>
            {isSuperAdmin && adminCompanyFilter && adminCompanyFilter !== 'all' && (
              <span className="max-w-full rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium [overflow-wrap:anywhere]">
                Filter: {adminCompanyFilter === 'crmos_core' ? 'CRMos Core' : adminCompanyFilter}
              </span>
            )}
          </div>
        </div>

        <section aria-labelledby="dashboard-actions" className="mt-4 sm:mt-5">
          <h2 id="dashboard-actions" className="mb-2 text-sm font-medium">Snelle acties</h2>
          <div className={`${metricGrid} md:grid-cols-4`}>
            <ActionTile title="Gesprek registreren" icon={Phone} emphasis onClick={(event) => openAction(event, setIsLogCallOpen)} />
            <ActionTile title="Notitie toevoegen" icon={FileText} onClick={(event) => openAction(event, setIsAddNoteOpen)} />
            <ActionTile title="Taak inplannen" icon={ClipboardList} onClick={(event) => openAction(event, setIsCreateTaskOpen)} />
            <ActionTile title="Nieuwe deal" icon={Handshake} onClick={(event) => openAction(event, setIsNewDealOpen)} />
          </div>
        </section>
      </section>

      {syncNotice && (
        <div role="status" className="flex min-w-0 items-start gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{syncNotice}</span>
        </div>
      )}

      {/* Admin Access Requests Panel (Exclusief voor Jamal) */}
      {isSuperAdmin && pendingRequests.length > 0 && (
        <Card className={`${panelClass} border-amber-500/30 bg-amber-500/5`}>
          <CardHeader className={panelHeader}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-amber-500/15 p-2 text-amber-600 dark:text-amber-400">
                  <UserPlus className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-sm sm:text-base">
                    Openstaande Toegangsaanvragen ({pendingRequests.length})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Nieuwe gebruikers kunnen pas een account activeren na jouw goedkeuring.
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className={`${panelBody} space-y-2.5`}>
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/80 p-3 min-w-0"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{req.name}</span>
                    <Badge variant="secondary" className="max-w-full whitespace-normal text-xs [overflow-wrap:anywhere]">
                      {req.company_name}{req.plan_id && ` · Pakket ${req.plan_id}`}
                    </Badge>
                  </div>
                  <p className="flex min-w-0 items-start gap-1 text-xs text-muted-foreground">
                    <Mail className="h-3 w-3 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{req.email}</span>
                  </p>
                  {req.motivation && (
                    <p className="text-[11px] text-muted-foreground/90 italic line-clamp-2">
                      “{req.motivation}”
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleReviewRequest(req, 'rejected')}
                    className="min-h-11 rounded-xl text-xs text-destructive border-destructive/30 hover:bg-destructive/10 flex-1 sm:flex-none"
                  >
                    <XCircle className="h-3.5 w-3.5 mr-1" />
                    Afwijzen
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleReviewRequest(req, 'approved')}
                    className="min-h-11 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white flex-1 sm:flex-none"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Goedkeuren
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <section aria-labelledby="dashboard-metrics">
        <h2 id="dashboard-metrics" className="mb-2 text-sm font-semibold">Verkoop in cijfers</h2>
        <div className={`${metricGrid} lg:grid-cols-4`} aria-busy={isSyncing}>
          <StatCard title="Open pipelinewaarde" value={noSalesData ? 'Laden' : euroFormat.format(totalPipelineValue)} icon={Euro} iconColor="text-emerald-600 dark:text-emerald-400" />
          <StatCard title="Gewonnen omzet" value={noSalesData ? 'Laden' : euroFormat.format(wonRevenue)} icon={TrendingUp} iconColor="text-blue-600 dark:text-blue-400" />
          <StatCard title="Open deals" value={noSalesData ? 'Laden' : openDeals.length} icon={Briefcase} iconColor="text-purple-600 dark:text-purple-400" />
          <StatCard title="Zichtbare contacten" value={isSyncing && accessibleContacts.length === 0 ? 'Laden' : accessibleContacts.length} icon={Users} iconColor="text-orange-600 dark:text-orange-400" />
        </div>
      </section>

      <Tabs defaultValue="sales" className="min-w-0 gap-4">
        <TabsList aria-label="Onderdelen van het werkoverzicht" className="grid h-auto w-full min-w-0 grid-cols-2 gap-1.5 rounded-xl border border-border/60 bg-muted/65 p-1.5 md:grid-cols-4">
          {([
            { id: 'sales', name: 'Verkoop', icon: Briefcase },
            { id: 'field-sales', name: 'Buitendienst', icon: MapPin },
            { id: 'recruitment', name: 'Werving', icon: Users },
            { id: 'contact-center', name: 'Contactcenter', icon: Headset },
          ]).map(({ id, name, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="min-h-11 min-w-0 flex-1 justify-start gap-1.5 whitespace-normal rounded-lg px-2 text-left text-xs leading-tight sm:justify-center sm:text-sm">
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="sales" className="min-w-0 space-y-4">
          {isSyncing && !accessibleDeals.length && !accessibleActivities.length ? (
            <EmptyState title="Verkoopoverzicht laden">Deals en activiteiten verschijnen zodra gegevens beschikbaar zijn.</EmptyState>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-3">
              <PipelineOverview deals={accessibleDeals} />
              <RecentActivity activities={accessibleActivities} contacts={accessibleContacts} deals={accessibleDeals} isSuperAdmin={isSuperAdmin} />
            </div>
          )}
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <TopDeals deals={accessibleDeals} />
            <LeaderboardWidget />
          </div>
        </TabsContent>

        <TabsContent value="recruitment" className="min-w-0 space-y-4">
          <RecruitmentStats candidates={accessibleCandidates} jobs={accessibleJobs} />
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <Card className={panelClass}>
              <CardHeader className={panelHeader}>
                <CardTitle className="text-base">Kandidaten per fase</CardTitle>
              </CardHeader>
              <CardContent className={panelBody}>
                {accessibleCandidates.length === 0 ? <EmptyState title="Geen kandidaten in deze selectie" /> : (
                  <ul className="space-y-4">
                    {Object.entries({ new: 'Nieuw', screening: 'Screening', interview: 'Gesprek', offer: 'Aanbod', hired: 'Aangenomen' }).map(([stage, label]) => {
                      const count = accessibleCandidates.filter((candidate) => candidate.status === stage).length;
                      return (
                        <li key={stage} className="space-y-1.5">
                          <div className="flex min-w-0 justify-between gap-2">
                            <span className="text-sm">{label}</span>
                            <Badge variant="secondary">{numberFormat.format(count)}</Badge>
                          </div>
                          <Progress aria-label={`Aandeel kandidaten in fase ${label}`} value={count * 100 / accessibleCandidates.length} className="h-1.5" />
                        </li>
                      );
                    })}
                  </ul>
                )}
                <Link className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline ${actionFocus}`} to="/recruitment/candidates">
                  Kandidaten bekijken <ArrowUpRight aria-hidden="true" className="size-4" />
                </Link>
              </CardContent>
            </Card>
            <Card className={panelClass}>
              <CardHeader className={panelHeader}>
                <CardTitle className="text-base">Open vacatures</CardTitle>
              </CardHeader>
              <CardContent className={panelBody}>
                {!jobsPublished.length ? <EmptyState title="Geen open vacatures in deze selectie" /> : (
                  <ul className="divide-y divide-border/60">
                    {jobsPublished.map((job) => (
                      <li key={job.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3 first:pt-0">
                        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          <p className="text-sm font-medium">{job.title}</p>
                          <p className="text-xs text-muted-foreground">{[job.department, job.location].filter(Boolean).join(' · ')}</p>
                        </div>
                        <Badge variant="secondary">{numberFormat.format(job.candidates_count)} kandidaten</Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <Link className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline ${actionFocus}`} to="/recruitment/jobs">
                  Vacatures bekijken <ArrowUpRight aria-hidden="true" className="size-4" />
                </Link>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="contact-center" className="min-w-0 space-y-4">
          <ContactCenterStats calls={accessibleCalls} />
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <Card className={panelClass}>
              <CardHeader className={panelHeader}>
                <CardTitle className="text-base">Actieve campagnes</CardTitle>
              </CardHeader>
              <CardContent className={panelBody}>
                {!activeCampaigns.length ? <EmptyState title="Geen actieve campagnes in deze selectie" /> : (
                  <ul className="space-y-4">
                    {activeCampaigns.map((campaign) => (
                      <li key={campaign.id} className="space-y-2">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                          <p className="min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">{campaign.name}</p>
                          <Badge>{campaign.type === 'inbound' ? 'Inkomend' : 'Uitgaand'}</Badge>
                        </div>
                        <Progress aria-label={`Voortgang campagne ${campaign.name}`} value={campaign.target_contacts > 0 ? Math.min(100, (campaign.completed_contacts / campaign.target_contacts) * 100) : 0} className="h-1.5" />
                        <div className="flex min-w-0 flex-wrap justify-between gap-1.5 text-xs text-muted-foreground">
                          <span>{numberFormat.format(campaign.completed_contacts)} / {numberFormat.format(campaign.target_contacts)} contacten</span>
                          <span>{campaign.conversion_rate}% conversie</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <Link className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline ${actionFocus}`} to="/contact-center/campaigns">
                  Campagnes bekijken <ArrowUpRight aria-hidden="true" className="size-4" />
                </Link>
              </CardContent>
            </Card>
            <Card className={panelClass}>
              <CardHeader className={panelHeader}>
                <CardTitle className="text-base">Recente gesprekken</CardTitle>
                <CardDescription className="text-xs">Geregistreerde gesprekken. Dit is geen verbindingsstatus.</CardDescription>
              </CardHeader>
              <CardContent className={panelBody}>
                {!accessibleCalls.length ? <EmptyState title="Geen gesprekken in deze selectie" /> : (
                  <ul className="divide-y divide-border/60">
                    {[...accessibleCalls].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)).slice(0, 5).map((call) => (
                      <li key={call.id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 py-3 first:pt-0">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 [overflow-wrap:anywhere]">
                            <p className="text-sm font-medium">{call.contact_name || (call.direction === 'inbound' ? call.from_number : call.to_number) || 'Onbekend contact'}</p>
                            <p className="text-xs text-muted-foreground">{formatDuration(call.duration)}</p>
                          </div>
                        </div>
                        <Badge variant={call.status === 'completed' ? 'default' : 'secondary'}>{callStatusLabels[call.status]}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
                <Link className={`mt-2 inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline ${actionFocus}`} to="/contact-center/workspace">
                  Naar het contactcenter <ArrowUpRight aria-hidden="true" className="size-4" />
                </Link>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="field-sales" className="min-w-0 space-y-4">
          <FieldSalesStats pins={accessiblePins} />
        </TabsContent>
      </Tabs>

      {/* Quick Action Dialog: Log Call */}
      <Dialog open={isLogCallOpen} onOpenChange={setIsLogCallOpen}>
        <DialogContent className={dashboardDialog} style={dashboardDialogPosition} onCloseAutoFocus={restoreActionFocus}>
          <DialogHeader className="pr-10 text-left">
            <DialogTitle className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-blue-500" />
              <span>Telefoongesprek registreren</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Leg direct een gevoerd of gepland klantgesprek vast in het CRM-dossier.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveLogCall} className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="dashboard-call-contact" className="text-sm">Contactpersoon / Relatie</Label>
              <select id="dashboard-call-contact"
                className={nativeSelect}
                value={callForm.contactId}
                onChange={(e) => setCallForm({ ...callForm, contactId: e.target.value })}
              >
                <option value="">Algemeen (Geen specifiek contact)</option>
                {accessibleContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-call-title" className="text-sm">Onderwerp / Titel</Label>
              <Input id="dashboard-call-title"
                placeholder="bijv. Follow-up offerte of kennismakingsgesprek"
                value={callForm.title}
                onChange={(e) => setCallForm({ ...callForm, title: e.target.value })}
                className={formControl}
              />
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dashboard-call-outcome" className="text-sm">Gespreksresultaat</Label>
                <select id="dashboard-call-outcome"
                  className={nativeSelect}
                  value={callForm.outcome}
                  onChange={(e) => setCallForm({ ...callForm, outcome: e.target.value })}
                >
                  <option value="connected">Gesproken / Bereikt</option>
                  <option value="callback_requested">Terugbelverzoek</option>
                  <option value="left_voicemail">Voicemail ingesproken</option>
                  <option value="busy">In gesprek</option>
                  <option value="no_answer">Niet opgenomen</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dashboard-call-duration" className="text-sm">Duur (minuten)</Label>
                <Input id="dashboard-call-duration"
                  type="number"
                  min="1"
                  value={callForm.duration}
                  onChange={(e) => setCallForm({ ...callForm, duration: e.target.value })}
                  className={formControl}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-call-notes" className="text-sm">Gespreksnotities &amp; Afspraken</Label>
              <Textarea id="dashboard-call-notes"
                rows={3}
                placeholder="Wat is er besproken? Welke vervolgacties zijn er afgesproken..."
                value={callForm.notes}
                onChange={(e) => setCallForm({ ...callForm, notes: e.target.value })}
                className={`${formControl} resize-y`}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsLogCallOpen(false)}
                className="min-h-11 rounded-xl sm:px-5"
              >
                Annuleren
              </Button>
              <Button type="submit" size="sm" className="min-h-11 rounded-xl sm:px-5">
                Gesprek Opslaan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Action Dialog: Add Note */}
      <Dialog open={isAddNoteOpen} onOpenChange={setIsAddNoteOpen}>
        <DialogContent className={dashboardDialog} style={dashboardDialogPosition} onCloseAutoFocus={restoreActionFocus}>
          <DialogHeader className="pr-10 text-left">
            <DialogTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-500" />
              <span>Notitie toevoegen</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Plaats een snelle memo, intern overlegpunt of klantdossier-notitie.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAddNote} className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="dashboard-note-contact" className="text-sm">Gekoppeld Contact (Optioneel)</Label>
              <select id="dashboard-note-contact"
                className={nativeSelect}
                value={noteForm.contactId}
                onChange={(e) => setNoteForm({ ...noteForm, contactId: e.target.value })}
              >
                <option value="">Algemeen (Geen specifiek contact)</option>
                {accessibleContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-note-title" className="text-sm">Onderwerp / Titel</Label>
              <Input id="dashboard-note-title"
                placeholder="bijv. Notities kwartaalevaluatie of tariefafspraak"
                value={noteForm.title}
                onChange={(e) => setNoteForm({ ...noteForm, title: e.target.value })}
                className={formControl}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-note-content" className="text-sm">Inhoud van de notitie *</Label>
              <Textarea id="dashboard-note-content"
                rows={4}
                required
                placeholder="Schrijf hier je gedetailleerde aantekeningen..."
                value={noteForm.content}
                onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })}
                className={`${formControl} resize-y`}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddNoteOpen(false)}
                className="min-h-11 rounded-xl sm:px-5"
              >
                Annuleren
              </Button>
              <Button type="submit" size="sm" className="min-h-11 rounded-xl sm:px-5">
                Notitie Opslaan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Action Dialog: Create Task */}
      <Dialog open={isCreateTaskOpen} onOpenChange={setIsCreateTaskOpen}>
        <DialogContent className={dashboardDialog} style={dashboardDialogPosition} onCloseAutoFocus={restoreActionFocus}>
          <DialogHeader className="pr-10 text-left">
            <DialogTitle className="flex items-center gap-2">
              <Target className="h-4 w-4 text-purple-500" />
              <span>Nieuwe taak inplannen</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Wijs een to-do, opvolgtaak of deadline toe binnen jouw CRM-organisatie.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCreateTask} className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="dashboard-task-title" className="text-sm">Taakomschrijving *</Label>
              <Input id="dashboard-task-title"
                required
                placeholder="bijv. Offerte toesturen en telefonisch nabellen"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className={formControl}
              />
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dashboard-task-due" className="text-sm">Vervaldatum</Label>
                <Input id="dashboard-task-due"
                  type="date"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                  className={formControl}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dashboard-task-priority" className="text-sm">Prioriteit</Label>
                <select id="dashboard-task-priority"
                  className={nativeSelect}
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                >
                  <option value="normal">Normaal</option>
                  <option value="high">Hoog</option>
                  <option value="urgent">Dringend / Urgent</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-task-contact" className="text-sm">Gekoppeld Contact (Optioneel)</Label>
              <select id="dashboard-task-contact"
                className={nativeSelect}
                value={taskForm.contactId}
                onChange={(e) => setTaskForm({ ...taskForm, contactId: e.target.value })}
              >
                <option value="">Algemeen (Geen specifiek contact)</option>
                {accessibleContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-task-note" className="text-sm">Toelichting &amp; Notities</Label>
              <Textarea id="dashboard-task-note"
                rows={2}
                placeholder="Eventuele extra details over de taakuitvoering..."
                value={taskForm.description}
                onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                className={`${formControl} resize-y`}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateTaskOpen(false)}
                className="min-h-11 rounded-xl sm:px-5"
              >
                Annuleren
              </Button>
              <Button type="submit" size="sm" className="min-h-11 rounded-xl sm:px-5">
                Taak Inplannen
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Action Dialog: New Deal */}
      <Dialog open={isNewDealOpen} onOpenChange={setIsNewDealOpen}>
        <DialogContent className={dashboardDialog} style={dashboardDialogPosition} onCloseAutoFocus={restoreActionFocus}>
          <DialogHeader className="pr-10 text-left">
            <DialogTitle className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-amber-500" />
              <span>Nieuwe Deal aanmaken</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Voeg een nieuwe verkoopkans toe aan de actieve sales pipeline.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveNewDeal} className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="dashboard-deal-name" className="text-sm">Dealnaam *</Label>
              <Input id="dashboard-deal-name"
                required
                placeholder="bijv. Jaarcontract CRMos Enterprise 2026"
                value={dealForm.name}
                onChange={(e) => setDealForm({ ...dealForm, name: e.target.value })}
                className={formControl}
              />
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dashboard-deal-value" className="text-sm">Waarde (€ EUR) *</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">€</span>
                  <Input id="dashboard-deal-value"
                    type="number"
                    min="0"
                    step="50"
                    required
                    placeholder="5000"
                    value={dealForm.value}
                    onChange={(e) => setDealForm({ ...dealForm, value: e.target.value })}
                    className={`${formControl} pl-7 font-medium`}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dashboard-deal-stage" className="text-sm">Pipeline Fase</Label>
                <select id="dashboard-deal-stage"
                  className={nativeSelect}
                  value={dealForm.stage}
                  onChange={(e) => setDealForm({ ...dealForm, stage: e.target.value })}
                >
                  {defaultPipeline?.stages.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.name} ({stage.probability}%)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-deal-contact" className="text-sm">Gekoppeld Contact / Relatie</Label>
              <select id="dashboard-deal-contact"
                className={nativeSelect}
                value={dealForm.contactId}
                onChange={(e) => setDealForm({ ...dealForm, contactId: e.target.value })}
              >
                <option value="">Geen specifiek contact gekoppeld</option>
                {accessibleContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-deal-close" className="text-sm">Verwachte Sluitdatum</Label>
              <Input id="dashboard-deal-close"
                type="date"
                value={dealForm.expectedClose}
                onChange={(e) => setDealForm({ ...dealForm, expectedClose: e.target.value })}
                className={formControl}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dashboard-deal-note" className="text-sm">Notities &amp; Verwachtingen</Label>
              <Textarea id="dashboard-deal-note"
                rows={2}
                placeholder="Informatie over budget, besluitvormer of vervolgstappen..."
                value={dealForm.notes}
                onChange={(e) => setDealForm({ ...dealForm, notes: e.target.value })}
                className={`${formControl} resize-y`}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsNewDealOpen(false)}
                className="min-h-11 rounded-xl sm:px-5"
              >
                Annuleren
              </Button>
              <Button type="submit" size="sm" className="min-h-11 rounded-xl sm:px-5">
                Deal Aanmaken
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
