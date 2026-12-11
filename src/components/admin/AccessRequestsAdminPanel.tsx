import { useEffect, useMemo, useState } from 'react';
import {
  type AccessRequest,
  reviewAccessRequest,
  subscribeToAccessRequests,
  syncAccessRequestToAdminCRM,
} from '@/lib/firebase';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

interface AccessRequestsAdminPanelProps {
  reviewerEmail?: string;
  /** When true (e.g. on Dashboard), hides the card when there are 0 pending requests unless showAllByDefault is true */
  hideWhenNoPending?: boolean;
  showAllByDefault?: boolean;
}

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';

function formatRequestDossierText(req: AccessRequest): string {
  const migrationText = req.needs_migration
    ? `Ja (${req.migration_volume || '-'} — ${req.migration_method || '-'})`
    : 'Nee (schone start)';
  const onboardingText =
    req.onboarding_type && req.onboarding_type !== 'Zelfstandig verkennen' && (req.preferred_day || req.preferred_time)
      ? `${req.onboarding_type} (${[req.preferred_day, req.preferred_time].filter(Boolean).join(', ')})`
      : req.onboarding_type || '-';

  return [
    `CRMos Toegangsaanvraag (${req.reference_code ? `REF: ${req.reference_code}` : req.id})`,
    `Status: ${req.status.toUpperCase()}`,
    `----------------------------------------`,
    `Naam: ${req.name}${req.job_title ? ` (${req.job_title})` : ''}`,
    `Bedrijf: ${req.company_name}${req.industry ? ` | ${req.industry}` : ''}${req.company_size ? ` | ${req.company_size}` : ''}`,
    `KvK / Land: ${req.kvk_number || '-'} | ${req.country || '-'}`,
    `Website: ${req.website || '-'}`,
    `E-mail: ${req.email}${req.phone ? ` | Tel: ${req.phone}` : ''}`,
    `Workspace: ${req.workspace_url || (req.subdomain ? `https://${req.subdomain}.crmos.one` : '-')} (${req.data_region || 'EU'})`,
    `Gebruikers: ${req.seat_count || '-'}${req.plan_id ? ` | Pakket: ${req.plan_id}` : ''}`,
    `Afdelingen: ${req.departments?.length ? req.departments.join(', ') : '-'}`,
    `Modules: ${req.modules?.length ? req.modules.join(', ') : '-'}`,
    `Huidig CRM / Livegang: ${req.current_crm || '-'} | ${req.timeline || '-'}`,
    `Integraties: ${req.integrations?.length ? req.integrations.join(', ') : 'Geen'}`,
    `Beveiliging & Compliance: ${req.security_requirements?.length ? req.security_requirements.join(', ') : '-'}`,
    `Migratie: ${migrationText}`,
    `Onboarding: ${onboardingText}`,
    `Bron: ${req.referral_source || '-'} | Productupdates: ${req.accept_updates ? 'Ja' : 'Nee'}`,
    `Toelichting: ${req.motivation || '-'}`,
  ].join('\n');
}

export function AccessRequestsAdminPanel({
  reviewerEmail = 'info@jamaldrenthe.com',
  hideWhenNoPending = false,
  showAllByDefault = false,
}: AccessRequestsAdminPanelProps) {
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<StatusFilter>(showAllByDefault ? 'all' : 'pending');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToAccessRequests(
      (items) => {
        setRequests(items);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const counts = useMemo(() => {
    return {
      pending: requests.filter((r) => r.status === 'pending').length,
      approved: requests.filter((r) => r.status === 'approved').length,
      rejected: requests.filter((r) => r.status === 'rejected').length,
      all: requests.length,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        (r.reference_code || '').toLowerCase().includes(q) ||
        (r.subdomain || '').toLowerCase().includes(q) ||
        (r.industry || '').toLowerCase().includes(q)
      );
    });
  }, [requests, filter, search]);

  if (hideWhenNoPending && counts.pending === 0) {
    return null;
  }

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const buildActivationUrl = (email: string) => {
    const url = new URL('/register', window.location.origin);
    url.searchParams.set('mode', 'activate');
    url.searchParams.set('email', email);
    return url.href;
  };

  const openActivationEmail = (req: AccessRequest) => {
    const activationHref = buildActivationUrl(req.email);
    const workspaceHint = req.workspace_url ? `\nJouw aangevraagde omgeving: ${req.workspace_url}` : '';
    const body = [
      `Beste ${req.name},`,
      '',
      `Goed nieuws: jouw toegangsaanvraag voor ${req.company_name}${req.reference_code ? ` (${req.reference_code})` : ''} is goedgekeurd!${workspaceHint}`,
      '',
      `Activeer direct jouw geïsoleerde CRMos-bedrijfsomgeving via onderstaande link:`,
      activationHref,
      '',
      'Met vriendelijke groet,',
      'CRMos Onboarding Team',
    ].join('\n');
    window.location.href = `mailto:${encodeURIComponent(req.email)}?subject=${encodeURIComponent(
      `CRMos toegang goedgekeurd — ${req.company_name}`
    )}&body=${encodeURIComponent(body)}`;
  };

  const handleCopyDossier = async (req: AccessRequest) => {
    const text = formatRequestDossierText(req);
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Volledig aanvraagdossier gekopieerd naar klembord.');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast.success('Volledig aanvraagdossier gekopieerd naar klembord.');
    }
  };

  const handleSyncToCrm = async (req: AccessRequest) => {
    setBusyId(req.id);
    try {
      await syncAccessRequestToAdminCRM(req);
      toast.success(`${req.company_name} en ${req.name} zijn gesynchroniseerd naar jouw CRM (Contacten & Bedrijven).`);
    } catch (err) {
      console.error('Fout bij CRM-synchronisatie:', err);
      toast.error('Synchronisatie naar CRM mislukt.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (req: AccessRequest, decision: 'approved' | 'rejected') => {
    setBusyId(req.id);
    try {
      await reviewAccessRequest(req.id, decision, reviewerEmail, req);
      toast.success(
        decision === 'approved'
          ? `${req.name} (${req.company_name}) is goedgekeurd en toegevoegd aan je CRM!`
          : `Aanvraag van ${req.name} (${req.company_name}) is afgewezen.`,
        decision === 'approved'
          ? {
              duration: 20000,
              action: {
                label: 'Activatielink e-mailen',
                onClick: () => openActivationEmail(req),
              },
            }
          : undefined
      );
    } catch (err) {
      console.error('Fout bij beoordelen aanvraag:', err);
      toast.error('Kon de aanvraagstatus niet bijwerken.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="min-w-0 rounded-2xl border border-amber-500/30 bg-amber-500/5 shadow-xs sm:rounded-3xl">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amber-500/15 p-2.5 text-amber-600 dark:text-amber-400 shrink-0">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base sm:text-lg">
                  B2B Toegangsaanvragen &amp; Workspace Intake
                </CardTitle>
                <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px]">
                  Firestore Live Sync
                </Badge>
              </div>
              <CardDescription className="text-xs sm:text-sm mt-0.5">
                Real-time synchronisatie vanaf <code className="text-xs">/register</code>. Bij goedkeuring kan de aanvrager direct activeren én wordt het dossier in jouw Admin CRM gezet.
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'pending', label: 'In beoordeling', count: counts.pending },
                { id: 'approved', label: 'Goedgekeurd', count: counts.approved },
                { id: 'rejected', label: 'Afgewezen', count: counts.rejected },
                { id: 'all', label: 'Alle', count: counts.all },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                  filter === tab.id
                    ? 'bg-foreground text-background shadow-xs'
                    : 'bg-background/70 text-muted-foreground hover:text-foreground border border-border/60'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    filter === tab.id ? 'bg-background/20 text-background' : 'bg-muted text-foreground'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        {requests.length > 2 && (
          <div className="relative mt-3 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Zoek op naam, bedrijf, e-mail, subdomein of referentie..."
              className="h-9 pl-9 rounded-full text-xs bg-background/80"
            />
          </div>
        )}
      </CardHeader>

      <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-3">
        {loading ? (
          <div className="rounded-2xl border border-border/60 bg-background/70 p-6 text-center text-xs text-muted-foreground">
            Toegangsaanvragen real-time synchroniseren met Firestore...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="rounded-2xl border border-border/60 bg-background/70 p-6 text-center text-xs text-muted-foreground">
            Geen toegangsaanvragen gevonden in deze weergave.
          </div>
        ) : (
          filteredRequests.map((req) => {
            const isExpanded = Boolean(expandedIds[req.id]);
            const isBusy = busyId === req.id;
            const workspaceDisplay =
              req.workspace_url || (req.subdomain ? `https://${req.subdomain}.crmos.one` : undefined);

            return (
              <div
                key={req.id}
                className="rounded-2xl border border-border/70 bg-background/90 p-4 shadow-xs transition-all space-y-3"
              >
                {/* Top row: Applicant & Actions */}
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-semibold text-foreground [overflow-wrap:anywhere]">
                        {req.name}
                      </span>
                      {req.job_title && (
                        <span className="text-xs text-muted-foreground">• {req.job_title}</span>
                      )}
                      <Badge variant="secondary" className="text-xs font-medium">
                        <Building2 className="h-3 w-3 mr-1" />
                        {req.company_name}
                      </Badge>
                      {req.reference_code && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {req.reference_code}
                        </Badge>
                      )}
                      {req.plan_id && (
                        <Badge variant="outline" className="capitalize text-[11px] border-primary/30 text-primary">
                          Pakket: {req.plan_id}
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={
                          req.status === 'approved'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px]'
                            : req.status === 'rejected'
                              ? 'border-destructive/30 bg-destructive/10 text-destructive text-[11px]'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px]'
                        }
                      >
                        {req.status === 'approved'
                          ? 'Goedgekeurd'
                          : req.status === 'rejected'
                            ? 'Afgewezen'
                            : 'Wacht op goedkeuring'}
                      </Badge>
                    </div>

                    {/* Quick facts bar */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 [overflow-wrap:anywhere]">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-primary" />
                        {req.email}
                      </span>
                      {req.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-primary" />
                          {req.phone}
                        </span>
                      )}
                      {req.seat_count && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 shrink-0 text-primary" />
                          {req.seat_count}
                        </span>
                      )}
                      {workspaceDisplay && (
                        <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
                          <Globe className="h-3.5 w-3.5 shrink-0" />
                          {workspaceDisplay}
                        </span>
                      )}
                      {req.created_at && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          {new Date(req.created_at).toLocaleString('nl-NL', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>

                    {/* Chips preview for modules / onboarding */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {req.industry && (
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground">
                          {req.industry}
                        </span>
                      )}
                      {req.company_size && (
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground">
                          {req.company_size}
                        </span>
                      )}
                      {req.onboarding_type && (
                        <span className="rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 px-2.5 py-0.5 text-[11px] font-medium">
                          Start: {req.onboarding_type}
                          {req.preferred_day && req.onboarding_type !== 'Zelfstandig verkennen'
                            ? ` (${req.preferred_day}${req.preferred_time ? `, ${req.preferred_time}` : ''})`
                            : ''}
                        </span>
                      )}
                      {req.timeline && (
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground">
                          Livegang: {req.timeline}
                        </span>
                      )}
                    </div>

                    {req.motivation && !isExpanded && (
                      <p className="text-xs text-muted-foreground italic line-clamp-2 pt-0.5">
                        “{req.motivation}”
                      </p>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => toggleExpand(req.id)}
                      className="h-9 rounded-xl text-xs gap-1"
                    >
                      {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      <span>{isExpanded ? 'Inklappen' : 'Volledig dossier'}</span>
                    </Button>

                    {req.status === 'approved' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openActivationEmail(req)}
                        className="h-9 rounded-xl text-xs gap-1.5"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Activatielink</span>
                      </Button>
                    )}

                    {req.status !== 'rejected' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => handleDecision(req, 'rejected')}
                        className="h-9 rounded-xl text-xs text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        <XCircle className="h-3.5 w-3.5 mr-1" />
                        Afwijzen
                      </Button>
                    )}

                    {req.status !== 'approved' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleDecision(req, 'approved')}
                        className="h-9 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                        Goedkeuren
                      </Button>
                    )}
                  </div>
                </div>

                {/* Expanded 4-Step Full Dossier */}
                {isExpanded && (
                  <div className="border-t border-border/60 pt-3 mt-2 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="rounded-xl bg-muted/40 p-3 space-y-1">
                        <div className="font-semibold text-foreground flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-primary" />
                          <span>1. Organisatie &amp; Contact</span>
                        </div>
                        <p className="text-muted-foreground">Naam: <strong className="text-foreground">{req.name}</strong> ({req.job_title || '-'})</p>
                        <p className="text-muted-foreground">Bedrijf: <strong className="text-foreground">{req.company_name}</strong></p>
                        <p className="text-muted-foreground">Branche: {req.industry || '-'} • {req.company_size || '-'}</p>
                        <p className="text-muted-foreground">KvK/BTW: {req.kvk_number || '-'} • Land: {req.country || 'Nederland'}</p>
                        {req.website && (
                          <p className="text-muted-foreground flex items-center gap-1 truncate">
                            Website:{' '}
                            <a
                              href={req.website.startsWith('http') ? req.website : `https://${req.website}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary underline inline-flex items-center gap-0.5 truncate"
                            >
                              {req.website}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl bg-muted/40 p-3 space-y-1">
                        <div className="font-semibold text-foreground flex items-center gap-1.5">
                          <Layers className="h-3.5 w-3.5 text-primary" />
                          <span>2. Team &amp; Modules</span>
                        </div>
                        <p className="text-muted-foreground">Gebruikers: <strong className="text-foreground">{req.seat_count || '-'}</strong></p>
                        <p className="text-muted-foreground">Afdelingen: {req.departments?.length ? req.departments.join(', ') : '-'}</p>
                        <p className="text-muted-foreground">Modules: {req.modules?.length ? req.modules.join(', ') : '-'}</p>
                        <p className="text-muted-foreground">Huidig CRM: {req.current_crm || '-'}</p>
                        <p className="text-muted-foreground">Gewenste livegang: {req.timeline || '-'}</p>
                      </div>

                      <div className="rounded-xl bg-muted/40 p-3 space-y-1">
                        <div className="font-semibold text-foreground flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                          <span>3. Workspace, Integraties &amp; Security</span>
                        </div>
                        <p className="text-muted-foreground">Workspace: <strong className="text-foreground">{workspaceDisplay || '-'}</strong></p>
                        <p className="text-muted-foreground">Datacentrum: {req.data_region || '-'}</p>
                        <p className="text-muted-foreground">Integraties: {req.integrations?.length ? req.integrations.join(', ') : 'Geen'}</p>
                        <p className="text-muted-foreground">
                          Datamigratie:{' '}
                          {req.needs_migration
                            ? `Ja (${req.migration_volume || '-'} • ${req.migration_method || '-'})`
                            : 'Nee (schone start)'}
                        </p>
                        <p className="text-muted-foreground">
                          Compliance: {req.security_requirements?.length ? req.security_requirements.join(', ') : '-'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-muted/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <p className="text-muted-foreground">
                          <strong className="text-foreground">4. Onboarding &amp; Toelichting:</strong>{' '}
                          {req.onboarding_type || 'Zelfstandig starten'}
                          {req.preferred_day && req.onboarding_type !== 'Zelfstandig verkennen'
                            ? ` (${req.preferred_day}, ${req.preferred_time || '-'})`
                            : ''}{' '}
                          • Bron: {req.referral_source || '-'} • Productupdates: {req.accept_updates ? 'Ja' : 'Nee'}
                        </p>
                        {req.motivation && (
                          <p className="text-foreground whitespace-pre-wrap break-words">“{req.motivation}”</p>
                        )}
                        {req.reviewed_by && (
                          <p className="text-[11px] text-muted-foreground">
                            Beoordeeld door {req.reviewed_by}
                            {req.reviewed_at ? ` op ${new Date(req.reviewed_at).toLocaleString('nl-NL')}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleCopyDossier(req)}
                          className="h-8 rounded-xl text-xs gap-1.5"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Kopieer overzicht</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleSyncToCrm(req)}
                          className="h-8 rounded-xl text-xs gap-1.5"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Sync naar CRM</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
