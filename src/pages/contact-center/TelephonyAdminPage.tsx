import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/stores/authStore';
import { isSuperAdminUser } from '@/lib/companyAccess';
import {
  fetchTelephonyHealth,
  getSipWebSocketUrl,
  getTelephonyApiBaseUrl,
  runControlledTestCallCheck,
  type TelephonyHealthResponse,
} from '@/services/telephonyClient';
import { toast } from 'sonner';
import {
  Phone,
  Server,
  ShieldCheck,
  Euro,
  Activity,
  Mic,
  Settings,
  AlertTriangle,
  CheckCircle2,
  Play,
  Lock,
} from 'lucide-react';

type TelephonySection =
  | 'telephony-settings'
  | 'providers'
  | 'phone-numbers'
  | 'usage'
  | 'costs'
  | 'recordings';

const SECTION_TABS: Array<{ id: TelephonySection; path: string; label: string; icon: React.ElementType }> = [
  { id: 'telephony-settings', path: '/contact-center/telephony-settings', label: 'Instellingen', icon: Settings },
  { id: 'providers', path: '/contact-center/providers', label: 'SIP Providers', icon: Server },
  { id: 'phone-numbers', path: '/contact-center/phone-numbers', label: 'Nummers & Caller ID', icon: Phone },
  { id: 'usage', path: '/contact-center/usage', label: 'Verbruik', icon: Activity },
  { id: 'costs', path: '/contact-center/costs', label: 'Kosten & Budget', icon: Euro },
  { id: 'recordings', path: '/contact-center/recordings', label: 'Opnames', icon: Mic },
];

const REFERENCE_COST_ROWS = [
  { hours: 10, mobile: '$12,06', landline: '$8,34' },
  { hours: 20, mobile: '$24,12', landline: '$16,68' },
  { hours: 40, mobile: '$48,24', landline: '$33,36' },
  { hours: 60, mobile: '$72,36', landline: '$50,04' },
  { hours: 80, mobile: '$96,48', landline: '$66,72' },
  { hours: 100, mobile: '$120,60', landline: '$83,40' },
  { hours: 160, mobile: '$192,96', landline: '$133,44' },
];

export function TelephonyAdminPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, organization } = useAuthStore();
  const isAdmin = isSuperAdminUser(user) || user?.role === 'admin';

  const currentSection: TelephonySection =
    SECTION_TABS.find((t) => location.pathname.endsWith(t.id))?.id || 'telephony-settings';

  const [health, setHealth] = useState<TelephonyHealthResponse | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  // Controlled admin test call state
  const [testDestination, setTestDestination] = useState('+31612345678');
  const [testCallerId, setTestCallerId] = useState('+31201234567');
  const [testCompliance, setTestCompliance] = useState(true);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [isTestingCall, setIsTestingCall] = useState(false);

  const checkBackend = async () => {
    setIsCheckingHealth(true);
    try {
      const res = await fetchTelephonyHealth();
      setHealth(res);
    } finally {
      setIsCheckingHealth(false);
    }
  };

  useEffect(() => {
    void checkBackend();
  }, []);

  const handleRunTestCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      toast.error('Alleen bevoegde beheerders mogen een gecontroleerde test uitvoeren.');
      return;
    }
    setIsTestingCall(true);
    setTestResult(null);
    try {
      const res = await runControlledTestCallCheck({
        organizationId: organization?.id || user?.org_id || 'default_org',
        agentId: user?.id || 'admin',
        contactRefId: 'admin_test_contact',
        resolvedDestinationE164: testDestination,
        callerId: testCallerId,
        complianceApproved: testCompliance,
      });
      setTestResult(res.allowed ? `Toegestaan: ${res.reason}` : `Geblokkeerd: ${res.reason}`);
      if (res.allowed) toast.success('Pre-call autorisatie geslaagd');
      else toast.warning(res.reason);
    } finally {
      setIsTestingCall(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Enterprise Telefonie</h1>
            <Badge variant="outline" className="text-xs border-primary/30 text-primary">
              V1.1 · Twilio Elastic SIP
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Asterisk PJSIP/ARI + WebRTC (SIP.js) + Twilio Elastic SIP Trunking · Zonder Twilio Programmable Voice-kosten.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge
            variant="outline"
            className={
              health?.status === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
            }
          >
            {health?.status === 'ok' ? 'Backend Online' : 'Wacht op GCE Deployment'}
          </Badge>
          <Button size="sm" variant="outline" onClick={checkBackend} disabled={isCheckingHealth} className="rounded-xl text-xs h-8">
            {isCheckingHealth ? 'Controleren...' : 'Ververs status'}
          </Button>
        </div>
      </div>

      {/* Section Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl border bg-muted/30">
        {SECTION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = currentSection === tab.id;
          return (
            <Button
              key={tab.id}
              size="sm"
              variant={active ? 'default' : 'ghost'}
              onClick={() => navigate(tab.path)}
              className="rounded-xl text-xs gap-1.5 h-8"
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </Button>
          );
        })}
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-border/60 min-w-0">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Primaire SIP Provider</p>
            <p className="text-base sm:text-lg font-bold mt-1 truncate">Twilio Elastic SIP</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">SIP TLS + SRTP (EU)</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/60 min-w-0">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">WebRTC &amp; Opnames</p>
            <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">$0,00 / min</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Eigen Asterisk MixMonitor</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/60 min-w-0">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">NL Mobiel (EER)</p>
            <p className="text-base sm:text-lg font-bold mt-1">$0,0201 / min</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Vast: $0,0139 / min</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/60 min-w-0">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">EER Tariefbescherming</p>
            <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
              <ShieldCheck className="h-4 w-4 shrink-0" /> Actief
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Blokkeert $0,2723 non-EER</p>
          </CardContent>
        </Card>
      </div>

      {/* Section Content */}
      {currentSection === 'telephony-settings' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="rounded-2xl border-border/60 min-w-0">
            <CardHeader>
              <CardTitle className="text-base">Infrastructuur Endpoints</CardTitle>
              <CardDescription className="text-xs">
                Gescheiden Google Compute Engine (europe-west4-a) telefonielaag.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/40 gap-2">
                <span className="text-muted-foreground">Telephony API</span>
                <span className="font-mono font-semibold truncate">{getTelephonyApiBaseUrl()}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/40 gap-2">
                <span className="text-muted-foreground">WebRTC SIP WSS</span>
                <span className="font-mono font-semibold truncate">{getSipWebSocketUrl()}</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/40 gap-2">
                <span className="text-muted-foreground">Asterisk ARI / AMI</span>
                <Badge variant="secondary" className="text-[10px]">
                  <Lock className="h-3 w-3 mr-1" /> Intern (127.0.0.1)
                </Badge>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-muted/40 gap-2">
                <span className="text-muted-foreground">Live PSTN Feature Flag</span>
                <Badge variant={health?.livePstnEnabled ? 'default' : 'outline'} className="text-[10px]">
                  {health?.livePstnEnabled ? 'LIVE_PSTN_ENABLED=true' : 'LIVE_PSTN_ENABLED=false'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/60 min-w-0">
            <CardHeader>
              <CardTitle className="text-base">Gecontroleerd Testgesprek (Pre-Call Check)</CardTitle>
              <CardDescription className="text-xs">
                Valideer EER Caller ID, bestemmingsrestricties en budgetreservering vóór productie.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRunTestCheck} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="test-dest" className="text-xs">Testnummer (E.164)</Label>
                    <Input
                      id="test-dest"
                      value={testDestination}
                      onChange={(e) => setTestDestination(e.target.value)}
                      className="h-9 rounded-xl font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="test-cid" className="text-xs">Caller ID (EER E.164)</Label>
                    <Input
                      id="test-cid"
                      value={testCallerId}
                      onChange={(e) => setTestCallerId(e.target.value)}
                      className="h-9 rounded-xl font-mono text-xs"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={testCompliance}
                    onChange={(e) => setTestCompliance(e.target.checked)}
                    className="rounded border-border accent-primary"
                  />
                  <span>Beltoestemming / compliance bevestigd voor testnummer</span>
                </label>
                <Button type="submit" size="sm" disabled={isTestingCall || !isAdmin} className="rounded-xl gap-1.5 text-xs">
                  <Play className="h-3.5 w-3.5" />
                  {isTestingCall ? 'Valideren...' : 'Voer pre-call test uit'}
                </Button>
                {testResult && (
                  <p className="text-xs p-2.5 rounded-xl bg-muted/50 border font-medium">{testResult}</p>
                )}
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {currentSection === 'providers' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="rounded-2xl border-border/60">
            <CardHeader>
              <CardTitle className="text-base">Model A: CRMos Managed Telephony</CardTitle>
              <CardDescription className="text-xs">
                Centrale Twilio Elastic SIP Trunk (EU Frankfurt/Dublin) beheerd door CRMos.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl border">
                <div>
                  <p className="font-semibold">TwilioElasticSipProvider</p>
                  <p className="text-muted-foreground">Termination URI · IP ACL + TLS/SRTP · Geen SIP REGISTER</p>
                </div>
                <Badge variant="default" className="text-[10px]">Primair</Badge>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Twilio Programmable Voice, Flex, Studio, TaskRouter en Twilio Call Recording zijn bewust uitgeschakeld.
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/60">
            <CardHeader>
              <CardTitle className="text-base">Model B: Bring Your Own SIP Trunk</CardTitle>
              <CardDescription className="text-xs">
                Organisaties kunnen hun eigen SIP-provider aansluiten via de generieke provider-adapter.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {['GenericSipProvider (RFC 3261)', 'TelnyxSipProvider (Voorbereid)', 'RedworksSipProvider (Voorbereid)', 'CMComSipProvider (Voorbereid)', 'DidwwSipProvider (Voorbereid)'].map((adapter) => (
                <div key={adapter} className="flex items-center justify-between p-2 rounded-xl bg-muted/40">
                  <span className="font-medium">{adapter}</span>
                  <Badge variant="outline" className="text-[10px]">Adapter gereed</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {currentSection === 'phone-numbers' && (
        <Card className="rounded-2xl border-border/60">
          <CardHeader>
            <CardTitle className="text-base">Geautoriseerde Nummers &amp; EER Caller ID Validatie</CardTitle>
            <CardDescription className="text-xs">
              Uitgaande gesprekken worden standaard geblokkeerd wanneer het Caller ID geen geldige EER-herkomst heeft.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="p-3 rounded-xl border bg-emerald-500/5 border-emerald-500/30 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-foreground">EER Tariefbescherming Actief</p>
                <p className="text-muted-foreground mt-0.5">
                  Nederlands mobiel vanuit EER: <strong>$0,0201/min</strong> vs. buiten EER: <strong>$0,2723/min</strong>.
                  Referentie NL mobiele nummerhuur: $7,70/maand.
                </p>
              </div>
            </div>
            <p className="text-muted-foreground">
              Koppel zakelijke E.164 nummers en Origination URI&apos;s via Google Secret Manager en de Twilio Console handleiding (<code className="font-mono">docs/telephony/TWILIO_CONSOLE_GUIDE.md</code>).
            </p>
          </CardContent>
        </Card>
      )}

      {currentSection === 'usage' && (
        <Card className="rounded-2xl border-border/60">
          <CardHeader>
            <CardTitle className="text-base">Twilio Usage Reconciliation &amp; Belminuten</CardTitle>
            <CardDescription className="text-xs">
              Correleert interne Asterisk CDR/ARI events strikt op <code className="font-mono">sip_call_id</code> en <code className="font-mono">twilio_call_sid</code> zonder fictieve koppelingen.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {['estimated', 'pending', 'confirmed', 'reconciled', 'disputed', 'unavailable'].map((st) => (
                <Badge key={st} variant="secondary" className="font-mono text-[10px]">
                  {st}
                </Badge>
              ))}
            </div>
            <p className="text-muted-foreground">
              Nog geen live PSTN-gesprekken geregistreerd op deze omgeving. Zodra de GCE-telefonieservice en Twilio Elastic SIP Trunk actief zijn, verschijnen dagelijkse en maandelijkse reconciliaties hier realtime.
            </p>
          </CardContent>
        </Card>
      )}

      {currentSection === 'costs' && (
        <Card className="rounded-2xl border-border/60 overflow-hidden">
          <CardHeader>
            <CardTitle className="text-base">Kostenmodel &amp; Budgetbescherming (Referentie USD)</CardTitle>
            <CardDescription className="text-xs">
              Verwachte maandelijkse externe belkosten per agent op basis van EER-tarief ($0,0201 mobiel / $0,0139 vast), excl. nummerhuur en hosting.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-4 font-semibold">Beluren / maand</th>
                  <th className="py-2 pr-4 font-semibold">NL Mobiel (EER)</th>
                  <th className="py-2 font-semibold">NL Vast (EER)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {REFERENCE_COST_ROWS.map((row) => (
                  <tr key={row.hours}>
                    <td className="py-2 pr-4 font-mono">{row.hours} uur</td>
                    <td className="py-2 pr-4 font-mono font-semibold">{row.mobile}</td>
                    <td className="py-2 font-mono">{row.landline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {currentSection === 'recordings' && (
        <Card className="rounded-2xl border-border/60">
          <CardHeader>
            <CardTitle className="text-base">Gespreksopnames (Private Firebase Storage)</CardTitle>
            <CardDescription className="text-xs">
              Lokale Asterisk MixMonitor/ARI opname → FFmpeg → SHA-256 verificatie → Private Firebase Storage (geen publieke links, $0 Twilio opnamekosten).
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground space-y-2">
            <p>
              Opnames zijn strikt geïsoleerd per organisatie en alleen afspeelbaar met tijdelijk geautoriseerde toegang voor bevoegde gebruikers.
            </p>
            <p>
              Nog geen gespreksopnames beschikbaar totdat <code className="font-mono">RECORDING_ENABLED=true</code> en de GCE Recording Worker actief zijn.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
