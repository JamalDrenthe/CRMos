import { useState, useEffect, useCallback, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Progress } from '@/components/ui/progress';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { useCRMStore } from '@/stores/crmStore';
import { useEnhancedStore } from '@/stores/enhancedStore';
import { useAuthStore } from '@/stores/authStore';
import { Contact360View } from '@/components/360-view/Contact360View';
import { cleanPhoneNumber } from '@/lib/phoneNumber';
import { smartSearchContacts } from '@/services/crmSearchEngine';
import { sipSoftphone, type SoftphoneSnapshot } from '@/services/sipSoftphone';
import {
  fetchCallSessionStatus,
  fetchTelephonyHealth,
  hangupCall,
  originateCall,
} from '@/services/telephonyClient';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';
import {
  Phone,
  PhoneOff,
  Clock,
  TrendingUp,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Search,
  Tag,
  Plus,
  Users,
  Eye,
  Mic,
  MicOff,
  Pause,
  Play,
  Wifi,
} from 'lucide-react';

const pitchSteps = [
  { id: 1, title: 'Introduction', content: 'Hi [Name], this is [Agent] from CRMos. How are you today?' },
  { id: 2, title: 'Discovery', content: 'I\'m calling because I noticed your company is growing rapidly. Are you currently using a CRM system?' },
  { id: 3, title: 'Value Proposition', content: 'CRMos helps companies like yours increase sales productivity by 40% on average.' },
  { id: 4, title: 'Demo Offer', content: 'I\'d love to show you how it works. Are you available for a quick 15-minute demo this week?' },
  { id: 5, title: 'Close', content: 'Great! I\'ll send you a calendar invite. What\'s the best email to reach you?' },
];

export function AgentWorkspace() {
  const { activeCall, setActiveCall, endCall, todayStats } = useContactCenterStore();
  const { contacts, addActivity, addTagToContact } = useCRMStore();
  const { addPoints } = useEnhancedStore();
  const { user, organization } = useAuthStore();
  
  const searchInput = useRef<HTMLInputElement>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [callDuration, setCallDuration] = useState(0);
  const [callRating, setCallRating] = useState(0);
  const [showDisposition, setShowDisposition] = useState(false);
  const [notes, setNotes] = useState('');
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [newTagText, setNewTagText] = useState('');
  const [softphone, setSoftphone] = useState<SoftphoneSnapshot>(() => sipSoftphone.getSnapshot());
  const [telephonyLive, setTelephonyLive] = useState(false);
  const [backendCallId, setBackendCallId] = useState<string | null>(null);
  const [serverCallStatus, setServerCallStatus] = useState<string | null>(null);

  useEffect(() => {
    const unsub = sipSoftphone.subscribe(setSoftphone);
    fetchTelephonyHealth().then((health) => {
      setTelephonyLive(Boolean(health?.telephonyEnabled && health?.livePstnEnabled));
    });
    return unsub;
  }, []);

  // Poll authoritative ARI/server call state while a backend call is active
  useEffect(() => {
    if (!backendCallId || !auth?.currentUser) return;
    let cancelled = false;
    const poll = async () => {
      const token = await auth?.currentUser?.getIdToken().catch(() => null);
      if (!token || cancelled) return;
      const status = await fetchCallSessionStatus(backendCallId, token);
      if (!status || cancelled) return;
      setServerCallStatus(status.status);
      if (['completed', 'busy', 'no_answer', 'rejected', 'failed'].includes(status.status)) {
        setBackendCallId(null);
        setShowDisposition(true);
      }
    };
    const timer = setInterval(poll, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [backendCallId]);

  // Simulate active call timer
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (activeCall) {
      interval = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [activeCall]);

  const handleConnectHeadset = useCallback(async () => {
    if (!auth?.currentUser) {
      toast.error('Log eerst in om je WebRTC-headset te koppelen.');
      return;
    }
    const idToken = await auth.currentUser.getIdToken();
    const ok = await sipSoftphone.ensureRegisteredWithBackend(
      idToken,
      organization?.id || user?.org_id || 'default_org',
      user?.name || 'CRMos Agent'
    );
    if (ok) {
      toast.success('WebRTC SIP-headset verbonden met Asterisk WSS');
    } else {
      toast.error(sipSoftphone.getSnapshot().lastError || 'WebRTC WSS registratie nog niet beschikbaar.');
    }
  }, [organization?.id, user?.name, user?.org_id]);

  const handleStartCall = useCallback(async (target?: typeof contacts[0]) => {
    if (!target) { searchInput.current?.focus(); return; }
    const chosenContact = target;
    const number = cleanPhoneNumber(target.phone || target.mobile);
    if (!number) { toast.error('Vul eerst een geldig telefoonnummer in voor dit contact.'); return; }

    const activeUserId = user?.id || 'user1';
    const activeUserName = user?.name || 'Agent';

    if (telephonyLive && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      await sipSoftphone.ensureRegisteredWithBackend(
        idToken,
        organization?.id || user?.org_id || 'default_org',
        activeUserName
      );
      const res = await originateCall(
        {
          organizationId: organization?.id || user?.org_id || 'default_org',
          contactRefId: chosenContact.id,
          dialerMode: 'manual_call',
        },
        idToken
      );
      if (!res.ok) {
        toast.error(res.reason || 'Kon gesprek niet starten via CRMos Telephony.');
        return;
      }
      setBackendCallId(res.callId || null);
      setServerCallStatus(res.status || 'dialing');
      toast.success(`CRMos WebRTC-oproep gestart naar ${res.destinationMasked || chosenContact.first_name}`);
    } else {
      window.location.href = `tel:${number}`;
      setBackendCallId(null);
      toast.info(`Telefoonkiezer geopend voor ${chosenContact.first_name} ${chosenContact.last_name} (Druk op W om af te ronden)`);
    }

    setActiveCall({
      id: 'call-' + Date.now(),
      direction: 'outbound',
      from_number: telephonyLive ? 'CRMos WebRTC' : 'Eigen telefoonkiezer',
      org_id: user?.org_id,
      to_number: number,
      contact_id: chosenContact.id,
      contact_name: `${chosenContact.first_name} ${chosenContact.last_name}`,
      status: 'in-progress',
      agent_id: activeUserId,
      agent_name: activeUserName,
      started_at: new Date().toISOString(),
    });
    setCallDuration(0);
    setCurrentStep(0);
    setShowDisposition(false);
    setNotes('');
  }, [organization?.id, setActiveCall, telephonyLive, user]);

  const handleEndCall = useCallback(async () => {
    if (backendCallId && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken().catch(() => null);
      if (idToken) {
        await hangupCall(backendCallId, idToken).catch(() => {});
      }
      setBackendCallId(null);
    }
    await sipSoftphone.hangup().catch(() => {});
    setShowDisposition(true);
  }, [backendCallId]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input, textarea, select, button')))) return;
      if (e.key === 'c' || e.key === 'C') {
        if (!activeCall) { e.preventDefault(); handleStartCall(); }
      }
      if (e.key === 'w' || e.key === 'W') {
        if (activeCall) handleEndCall();
      }
      if (e.key >= '1' && e.key <= '5' && showDisposition) {
        setCallRating(parseInt(e.key));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCall, handleEndCall, handleStartCall, showDisposition]);

  const handleDisposition = async (disposition: string) => {
    if (activeCall) {
      const activeUserId = user?.id || 'user1';
      if (!await endCall(activeCall.id, notes, disposition, callRating)) return;

      // Auto-log direct in CRM activities
      addActivity({
        type: 'call',
        title: `Outbound Call (${disposition}): ${activeCall.contact_name}`,
        description: notes || `Gespreksduur: ${Math.floor(callDuration / 60)}m ${callDuration % 60}s. Beoordeling: ${callRating || '-'}/5.`,
        related_to: {
          type: 'contact',
          id: activeCall.contact_id || 'general',
        },
        status: 'completed',
        due_date: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        assigned_to: activeUserId,
        org_id: organization?.id || 'default_org',
        company_name: user?.company_name || 'CRMos',
      });

      if (disposition === 'Interested' || disposition === 'Afspraak') {
        addPoints(activeUserId, 50);
        toast.success('+50 punten toegekend voor succesvolle lead!');
      } else {
        addPoints(activeUserId, 10);
      }
    }
    setActiveCall(null);
    setShowDisposition(false);
    setCallDuration(0);
    setCallRating(0);
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const currentContact = activeCall?.contact_id 
    ? contacts.find((c) => c.id === activeCall.contact_id)
    : null;

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-4 sm:gap-6">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Belwerkplek</h1>
          <p className="text-sm text-muted-foreground sm:text-base">Kies een contact, open je telefoonkiezer en registreer de uitkomst.</p>
        </div>
        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <Badge variant="outline" className="whitespace-nowrap px-3 py-1">
            <span className="mr-2">Hotkeys:</span>
            <kbd className="rounded bg-muted px-1 text-xs">C</kbd>=Zoek
            <kbd className="ml-1 rounded bg-muted px-1 text-xs">W</kbd>=Afronden
          </Badge>
        </div>
      </div>

      {/* Stats */}
      <div className="order-2 grid min-w-0 grid-cols-2 gap-2.5 md:order-none md:grid-cols-4 md:gap-4">
        <Card>
          <CardContent className="min-w-0 p-3 sm:p-4">
            <p className="text-xs text-muted-foreground sm:text-sm">Gebeld</p>
            <p className="text-2xl font-bold">{todayStats.callsMade}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="min-w-0 p-3 sm:p-4">
            <p className="text-xs text-muted-foreground sm:text-sm">Afgerond</p>
            <p className="text-2xl font-bold text-green-500">{todayStats.callsCompleted}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="min-w-0 p-3 sm:p-4">
            <p className="text-xs text-muted-foreground sm:text-sm">Gem. duur</p>
            <p className="text-2xl font-bold">{Math.floor(todayStats.avgDuration / 60)}:{String(todayStats.avgDuration % 60).padStart(2, '0')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="min-w-0 p-3 sm:p-4">
            <p className="text-xs text-muted-foreground sm:text-sm">Conversie</p>
            <p className="text-2xl font-bold text-purple-500">{todayStats.conversionRate}%</p>
          </CardContent>
        </Card>
      </div>

      <div className="order-1 grid min-w-0 gap-4 md:order-none lg:grid-cols-3 lg:gap-6">
        {/* Call Controls */}
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Gespreksregistratie</CardTitle>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className={
                    softphone.connectionState === 'registered'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 text-[11px]'
                      : 'text-[11px]'
                  }
                >
                  <Wifi className="mr-1 h-3 w-3" />
                  {softphone.connectionState === 'registered'
                    ? 'WSS Verbonden'
                    : telephonyLive
                    ? 'CRMos Telephony Gereed'
                    : 'Standby (Lokaal)'}
                </Badge>
                {serverCallStatus && activeCall && (
                  <Badge variant="secondary" className="text-[11px] capitalize">
                    Status: {serverCallStatus.replace('_', ' ')}
                  </Badge>
                )}
                {telephonyLive && softphone.connectionState !== 'registered' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    onClick={handleConnectHeadset}
                    className="min-h-10 sm:min-h-8 rounded-full px-3 text-xs sm:text-[11px]"
                  >
                    <Wifi aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                    Verbind Headset
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const ok = await sipSoftphone.ensureAudioReady();
                    if (ok) toast.success('Microfoon & WebRTC-audio gereed');
                  }}
                  className="min-h-10 sm:min-h-8 rounded-full px-3 text-xs sm:text-[11px]"
                >
                  <Mic aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                  {softphone.micPermission === 'granted' ? 'Audio OK' : 'Test Audio'}
                </Button>
                {softphone.callState === 'connected' && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant={softphone.isMuted ? 'destructive' : 'outline'}
                      onClick={() => sipSoftphone.setMuted(!softphone.isMuted)}
                      className="min-h-10 sm:min-h-8 rounded-full px-3 text-xs sm:text-[11px]"
                    >
                      {softphone.isMuted ? <MicOff aria-hidden="true" className="mr-1 h-3.5 w-3.5" /> : <Mic aria-hidden="true" className="mr-1 h-3.5 w-3.5" />}
                      {softphone.isMuted ? 'Dempen uit' : 'Demp'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={softphone.isOnHold ? 'secondary' : 'outline'}
                      onClick={() => sipSoftphone.setHold(!softphone.isOnHold)}
                      className="min-h-10 sm:min-h-8 rounded-full px-3 text-xs sm:text-[11px]"
                    >
                      {softphone.isOnHold ? <Play aria-hidden="true" className="mr-1 h-3.5 w-3.5" /> : <Pause aria-hidden="true" className="mr-1 h-3.5 w-3.5" />}
                      {softphone.isOnHold ? 'Hervat' : 'Wacht'}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="min-w-0 px-4 pb-4 sm:px-6 sm:pb-6">
            {!activeCall ? (
              <div className="min-w-0 space-y-4 sm:space-y-6 sm:py-4">
                <div className="flex flex-col items-center justify-center border-b border-border/60 pb-4 text-center sm:py-6">
                  <div className="mb-2 rounded-full bg-primary/10 p-3 sm:mb-4 sm:p-5">
                    <Phone className="h-6 w-6 text-primary sm:h-10 sm:w-10" />
                  </div>
                  <p className="mb-1 text-lg font-bold">Bellen via Outbound Werkplek</p>
                  <p className="mb-3 max-w-full text-xs text-muted-foreground sm:mb-4">
                    {contacts.length > 0 
                      ? `Kies een contact om de telefoonkiezer te openen (${contacts.length} contacten in teams)`
                      : 'Geen contacten gevonden. Voeg contacten toe via het CRM menu.'}
                  </p>
                  <Button size="lg" onClick={() => handleStartCall()} disabled={contacts.length === 0} className="rounded-full px-6">
                    <Phone className="mr-2 h-5 w-5" />
                    Kies een contact
                  </Button>
                </div>

                {/* Smart Contact Search right inside Agent Workspace */}
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      ref={searchInput}
                      value={contactSearchQuery}
                      onChange={(e) => setContactSearchQuery(e.target.value)}
                      aria-label="Zoek contact op naam, nummer, tag of team"
                      placeholder="Naam, nummer, tag of team…"
                      className="h-11 min-w-0 rounded-xl pl-9 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0 space-y-2 sm:max-h-[340px] sm:overflow-y-auto sm:pr-1">
                    {smartSearchContacts(contacts, contactSearchQuery)
                      .slice(0, 8)
                      .map((c) => {
                        const cTags = Array.from(
                          new Set([...(c.vvc_tag ? [c.vvc_tag] : []), ...(c.company_tags || []), ...(c.tags || [])])
                        );
                        return (
                          <div
                            key={c.id}
                            className="p-3 rounded-xl border border-border/60 bg-card hover:border-primary/40 flex min-w-0 flex-col gap-2 transition-all sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="min-w-0 break-words text-sm font-bold text-foreground">
                                  {c.first_name} {c.last_name}
                                </span>
                                <Badge variant="outline" className="max-w-full break-all text-[10px]">
                                  {c.team_name || 'Team Jamal Drenthe'} ({(c.team_status || 'active') === 'active' ? 'Actief' : 'Passief'})
                                </Badge>
                              </div>
                              <p className="break-words text-xs text-muted-foreground sm:truncate">
                                {c.phone || 'Geen telefoon'} • {c.email || 'Geen e-mail'} • Via {c.referred_by_name || 'Jamal Drenthe'}
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {cTags.slice(0, 4).map((t) => (
                                  <Badge key={t} variant="secondary" className="max-w-full break-all px-1.5 py-0 text-[10px]">
                                    {t}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setSelectedContactId(c.id)}
                                className="min-h-11 whitespace-normal rounded-xl text-xs gap-1 sm:min-h-8"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Profiel &amp; Tags</span>
                              </Button>
                              <Button
                                size="sm"
                                disabled={!cleanPhoneNumber(c.phone || c.mobile)} onClick={() => handleStartCall(c)}
                                className="min-h-11 rounded-xl bg-emerald-600 text-xs text-white hover:bg-emerald-700 sm:min-h-8"
                              >
                                <Phone className="h-3.5 w-3.5" />
                                <span>Bel</span>
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            ) : showDisposition ? (
              <div className="space-y-6">
                <div className="text-center">
                  <p className="text-lg font-medium">Gesprek Afgerond</p>
                  <p className="text-3xl font-bold">{formatDuration(callDuration)}</p>
                </div>
                
                <div>
                  <p className="mb-2 text-sm font-medium">Beoordeel dit gesprek (1-5):</p>
                  <div className="flex justify-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setCallRating(star)}
                        aria-label={`Beoordeling ${star} van 5`}
                        aria-pressed={callRating === star}
                        className={`h-11 min-w-0 flex-1 rounded-xl font-semibold sm:flex-none sm:w-11 ${callRating === star ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
                      >
                        {star}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-medium">Gespreksnotitie:</p>
                  <Input
                    aria-label="Gespreksnotitie"
                    placeholder="Voer korte opmerking of afspraakdetails in..."
                    value={notes}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNotes(e.target.value)}
                    className="mb-4 min-h-11 text-base sm:text-sm"
                  />
                  <p className="mb-2 text-sm font-medium">Selecteer Dispositie (Opslaan in CRM):</p>
                  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button variant="outline" onClick={() => handleDisposition('Afspraak Gemaakt')} className="min-h-11 justify-start whitespace-normal text-left border-emerald-500/40 hover:bg-emerald-500/10 text-emerald-600 font-semibold">
                      <CheckCircle2 className="mr-2 h-4 w-4 text-emerald-500" />
                      Afspraak Gemaakt
                    </Button>
                    <Button variant="outline" onClick={() => handleDisposition('Interested')} className="min-h-11 justify-start whitespace-normal text-left">
                      <CheckCircle2 className="mr-2 h-4 w-4 text-green-500" />
                      Geïnteresseerd (Warm)
                    </Button>
                    <Button variant="outline" onClick={() => handleDisposition('Callback')} className="min-h-11 justify-start whitespace-normal text-left">
                      <Clock className="mr-2 h-4 w-4 text-blue-500" />
                      Terugbellen
                    </Button>
                    <Button variant="outline" onClick={() => handleDisposition('Not Interested')} className="min-h-11 justify-start whitespace-normal text-left">
                      <XCircle className="mr-2 h-4 w-4 text-red-500" />
                      Geen Interesse
                    </Button>
                    <Button variant="outline" onClick={() => handleDisposition('No Answer')} className="min-h-11 justify-start whitespace-normal text-left">
                      <PhoneOff className="mr-2 h-4 w-4 text-gray-500" />
                      Geen Gehoor / Voicemail
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Contact Info with Full Details, Team, Active/Passive & Inline Tagging */}
                <div className="rounded-2xl bg-muted/50 border border-border/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-start gap-3 sm:items-center sm:gap-4">
                    <Avatar className="h-12 w-12 shrink-0 sm:h-16 sm:w-16">
                      <AvatarImage src={currentContact?.avatar} />
                      <AvatarFallback>
                        {currentContact?.first_name?.[0]}{currentContact?.last_name?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="min-w-0 break-words text-lg font-bold sm:text-xl">{activeCall.contact_name}</p>
                        {currentContact && (
                          <Badge variant="outline" className="text-xs">
                            <Users className="h-3 w-3 mr-1" />
                            {currentContact.team_name || 'Team Jamal Drenthe'} (
                            {(currentContact.team_status || 'active') === 'active' ? 'Actief Team' : 'Passief Team'})
                          </Badge>
                        )}
                      </div>
                      <p className="break-all text-sm text-muted-foreground">
                        {activeCall.to_number} {currentContact?.email ? `• ${currentContact.email}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {currentContact?.company || 'VVC'} • Aangeleverd door:{' '}
                        <strong className="text-foreground">
                          {currentContact?.referred_by_name || 'Jamal Drenthe'}
                        </strong>
                      </p>
                    </div>
                    <div className="w-full space-y-1 sm:w-auto sm:text-right">
                      <p className="text-3xl font-mono font-bold">{formatDuration(callDuration)}</p>
                      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                        <Badge variant="secondary">Handmatige registratie</Badge>
                        {currentContact && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedContactId(currentContact.id)}
                            className="h-7 text-xs rounded-lg gap-1"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Volledig Profiel</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  {currentContact && (
                    <div className="pt-2 border-t border-border/50 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-primary" />
                        {Array.from(
                          new Set([
                            ...(currentContact.vvc_tag ? [currentContact.vvc_tag] : []),
                            ...(currentContact.company_tags || []),
                            ...(currentContact.tags || []),
                          ])
                        ).map((tag) => (
                          <Badge key={tag} variant="outline" className="text-[10px] bg-background">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        <Input
                          aria-label="Nieuwe tag toevoegen tijdens gesprek"
                          value={newTagText}
                          onChange={(e) => setNewTagText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newTagText.trim()) {
                              e.preventDefault();
                              addTagToContact(currentContact.id, newTagText.trim());
                              toast.success(`Tag "${newTagText.trim()}" toegevoegd`);
                              setNewTagText('');
                            }
                          }}
                          placeholder="Voeg direct een tag toe tijdens het gesprek..."
                          className="min-h-10 sm:min-h-8 text-base sm:text-xs rounded-xl bg-background min-w-0"
                        />
                        <Button
                          size="sm"
                          onClick={() => {
                            if (!newTagText.trim()) return;
                            addTagToContact(currentContact.id, newTagText.trim());
                            toast.success(`Tag "${newTagText.trim()}" toegevoegd`);
                            setNewTagText('');
                          }}
                          className="min-h-10 sm:min-h-8 shrink-0 text-xs rounded-xl gap-1"
                        >
                          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                          <span>Tag</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Pitch Flow */}
                <div className="rounded-lg border p-4">
                  <div className="mb-4 flex items-center justify-between">
                    <p className="font-medium">Pitch Flow</p>
                    <Badge variant="secondary">Step {currentStep + 1} of {pitchSteps.length}</Badge>
                  </div>
                  <Progress value={((currentStep + 1) / pitchSteps.length) * 100} className="mb-4" />
                  <div className="rounded-lg bg-muted p-4">
                    <p className="mb-2 text-sm font-medium text-muted-foreground">
                      {pitchSteps[currentStep].title}
                    </p>
                    <p className="text-lg">{pitchSteps[currentStep].content}</p>
                  </div>
                  <div className="mt-4 flex justify-between">
                    <Button
                      variant="outline"
                      onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
                      disabled={currentStep === 0}
                    >
                      Previous
                    </Button>
                    <Button
                      onClick={() => setCurrentStep(Math.min(pitchSteps.length - 1, currentStep + 1))}
                      disabled={currentStep === pitchSteps.length - 1}
                    >
                      Next
                      <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Call Controls */}
                <div className="flex justify-center gap-4">
                  <Button
                    variant="destructive"
                    size="lg"
                    aria-label="Gesprek beëindigen"
                    onClick={handleEndCall}
                    className="min-h-12 gap-2 rounded-full px-6"
                  >
                    <PhoneOff aria-hidden="true" className="h-5 w-5" />
                    <span>Gesprek beëindigen</span>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Side Panel */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          {/* Today's Progress */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Today's Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-sm">
                    <span>Daily Goal</span>
                    <span>{todayStats.callsMade} / 50</span>
                  </div>
                  <Progress value={(todayStats.callsMade / 50) * 100} className="mt-2" />
                </div>
                <div>
                  <div className="flex justify-between text-sm">
                    <span>Conversion Rate</span>
                    <span>{todayStats.conversionRate}%</span>
                  </div>
                  <Progress value={todayStats.conversionRate * 2} className="mt-2" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Quick Notes */}
          {activeCall && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Call Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <textarea
                  aria-label="Gespreksnotities"
                  className="min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
                  placeholder="Add notes about this call..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </CardContent>
            </Card>
          )}

          {/* Leaderboard */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <TrendingUp className="h-4 w-4" />
                Team Leaderboard
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {useEnhancedStore.getState().leaderboard.slice(0, 3).map((entry, index) => (
                  <div key={entry.user_id} className="flex items-center gap-3">
                    <div className={`
                      flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold
                      ${index === 0 ? 'bg-yellow-500 text-white' : 
                        index === 1 ? 'bg-gray-400 text-white' : 
                        'bg-amber-600 text-white'}
                    `}>
                      {entry.rank}
                    </div>
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={entry.avatar} />
                      <AvatarFallback>{entry.user_name?.[0] || '?'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{entry.user_name}</p>
                    </div>
                    <span className="text-sm font-bold">{entry.calls_made}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Volledig Contactprofiel & Tags Slide-Over */}
      <Contact360View
        contactId={selectedContactId}
        isOpen={!!selectedContactId}
        onClose={() => setSelectedContactId(null)}
      />
    </div>
  );
}
