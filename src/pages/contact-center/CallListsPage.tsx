import { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Contact360View } from '@/components/360-view/Contact360View';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { useCRMStore } from '@/stores/crmStore';
import { useAuthStore } from '@/stores/authStore';
import { filterRecordsForUser } from '@/lib/companyAccess';
import { smartSearchContacts } from '@/services/crmSearchEngine';
import { cleanPhoneNumber } from '@/lib/phoneNumber';
import { auth } from '@/lib/firebase';
import { sipSoftphone } from '@/services/sipSoftphone';
import {
  dialNextPowerDialerLead,
  fetchTelephonyHealth,
  hangupCall,
  pausePowerDialerSession,
  registerPowerDialerLeads,
  resumePowerDialerSession,
  startPowerDialerSession,
  submitPowerDialerDisposition,
} from '@/services/telephonyClient';
import type { CallList, CallListItemStatus, Contact } from '@/types';
import { toast } from 'sonner';
import {
  ListChecks,
  Plus,
  Search,
  Phone,
  PhoneForwarded,
  Square,
  Trash2,
  UserPlus,
  CheckCircle2,
  Eye,
  Check,
  Users,
  Pause,
  Play,
  Upload,
  Download,
} from 'lucide-react';

const ITEM_STATUS_LABELS: Record<CallListItemStatus, string> = {
  pending: 'Te bellen',
  called: 'Gebeld',
  callback: 'Terugbellen',
  no_answer: 'Geen gehoor',
  completed: 'Afgerond',
};

const ITEM_STATUS_COLORS: Record<CallListItemStatus, string> = {
  pending: 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
  called: 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400',
  callback: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  no_answer: 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
};

export function CallListsPage() {
  const {
    callLists,
    addCallList,
    updateCallList,
    deleteCallList,
    addContactsToCallList,
    removeContactFromCallList,
    updateCallListItemStatus,
    addCall,
  } = useContactCenterStore();
  const { contacts, addActivity, addContact } = useCRMStore();
  const { user, adminCompanyFilter } = useAuthStore();

  const accessibleLists = useMemo(
    () => filterRecordsForUser(user, callLists, adminCompanyFilter),
    [user, callLists, adminCompanyFilter]
  );

  const accessibleContacts = useMemo(
    () => filterRecordsForUser(user, contacts, adminCompanyFilter),
    [user, contacts, adminCompanyFilter]
  );

  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [listSearch, setListSearch] = useState('');
  const [itemStatusFilter, setItemStatusFilter] = useState<'all' | CallListItemStatus>('all');
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);

  // Create new list dialog
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Add contacts dialog
  const [isAddContactsOpen, setIsAddContactsOpen] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [pickedContactIds, setPickedContactIds] = useState<string[]>([]);
  const [isAddingContacts, setIsAddingContacts] = useState(false);

  // CSV Import dialog
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [isImportingCsv, setIsImportingCsv] = useState(false);

  // Power Dialer session state
  const [telephonyLive, setTelephonyLive] = useState(false);
  const [dialerRunning, setDialerRunning] = useState(false);
  const [dialerPaused, setDialerPaused] = useState(false);
  const [dialerContactId, setDialerContactId] = useState<string | null>(null);
  const [dialerCallId, setDialerCallId] = useState<string | null>(null);
  const [dialerBusy, setDialerBusy] = useState(false);

  useEffect(() => {
    fetchTelephonyHealth().then((h) => {
      setTelephonyLive(Boolean(h?.telephonyEnabled && h?.livePstnEnabled));
    });
  }, []);

  useEffect(() => {
    if (accessibleLists.length > 0 && (!selectedListId || !accessibleLists.some((l) => l.id === selectedListId))) {
      setSelectedListId(accessibleLists[0].id);
    } else if (accessibleLists.length === 0) {
      setSelectedListId(null);
    }
  }, [accessibleLists, selectedListId]);

  const filteredLists = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return accessibleLists;
    return accessibleLists.filter(
      (l) =>
        (l.name || '').toLowerCase().includes(q) ||
        (l.description || '').toLowerCase().includes(q)
    );
  }, [accessibleLists, listSearch]);

  const activeList: CallList | null = useMemo(
    () => accessibleLists.find((l) => l.id === selectedListId) || null,
    [accessibleLists, selectedListId]
  );

  const contactById = useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of accessibleContacts) {
      map.set(c.id, c);
    }
    return map;
  }, [accessibleContacts]);

  const activeListEntries = useMemo(() => {
    if (!activeList) return [];
    const safeItems = Array.isArray(activeList.items) ? activeList.items : [];
    const itemsMap = new Map(safeItems.map((item) => [item.contact_id, item]));
    const ids = Array.isArray(activeList.contact_ids) ? activeList.contact_ids : [];
    const entries = ids.map((cid) => {
      const item = itemsMap.get(cid) || {
        contact_id: cid,
        status: 'pending' as CallListItemStatus,
        added_at: activeList.created_at,
      };
      return {
        contactId: cid,
        contact: contactById.get(cid) || null,
        item,
      };
    });
    if (itemStatusFilter === 'all') return entries;
    return entries.filter((e) => e.item.status === itemStatusFilter);
  }, [activeList, contactById, itemStatusFilter]);

  const activeListProgress = useMemo(() => {
    if (!activeList) return { total: 0, done: 0, pct: 0 };
    const safeIds = Array.isArray(activeList.contact_ids) ? activeList.contact_ids : [];
    const safeItems = Array.isArray(activeList.items) ? activeList.items : [];
    const total = safeIds.length;
    const itemsMap = new Map(safeItems.map((item) => [item.contact_id, item]));
    const done = safeIds.filter((id) => {
      const st = itemsMap.get(id)?.status || 'pending';
      return st !== 'pending';
    }).length;
    return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [activeList]);

  const candidateContactsToAdd = useMemo(() => {
    const existingSet = new Set(activeList?.contact_ids || []);
    const available = accessibleContacts.filter((c) => !existingSet.has(c.id));
    return smartSearchContacts(available, contactSearch).slice(0, 60);
  }, [accessibleContacts, activeList, contactSearch]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim() || isCreating) return;
    setIsCreating(true);
    try {
      const created = await addCallList({
        name: newListName,
        description: newListDesc,
      });
      if (created) {
        setSelectedListId(created.id);
        setNewListName('');
        setNewListDesc('');
        setIsCreateOpen(false);
        toast.success(`Bellijst "${created.name}" aangemaakt`);
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleAddSelectedContacts = async () => {
    if (!activeList || pickedContactIds.length === 0 || isAddingContacts) return;
    setIsAddingContacts(true);
    try {
      const ok = await addContactsToCallList(activeList.id, pickedContactIds);
      if (ok) {
        toast.success(`${pickedContactIds.length} contact(en) toegevoegd aan "${activeList.name}"`);
        setPickedContactIds([]);
        setContactSearch('');
        setIsAddContactsOpen(false);
      }
    } finally {
      setIsAddingContacts(false);
    }
  };

  const parsedCsvSummary = useMemo(() => {
    const lines = csvRawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return { valid: [] as Array<{ firstName: string; lastName: string; phone: string; company?: string; email?: string }>, invalidCount: 0, duplicateCount: 0 };

    const delimiter = lines[0].includes(';') ? ';' : ',';
    const splitRow = (line: string) =>
      line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ''));

    const firstRow = splitRow(lines[0]).map((h) => h.toLowerCase());
    const hasHeader = firstRow.some((h) => ['voornaam', 'naam', 'first_name', 'telefoon', 'phone'].includes(h));
    const dataLines = hasHeader ? lines.slice(1) : lines;

    const existingPhones = new Set(
      accessibleContacts
        .map((c) => cleanPhoneNumber(c.phone || c.mobile))
        .filter(Boolean)
    );
    const seenInCsv = new Set<string>();
    const valid: Array<{ firstName: string; lastName: string; phone: string; company?: string; email?: string }> = [];
    let invalidCount = 0;
    let duplicateCount = 0;

    for (const line of dataLines) {
      const cols = splitRow(line);
      const firstName = cols[0] || '';
      const lastName = cols[1] || '';
      const rawPhone = cols[2] || '';
      const company = cols[3] || '';
      const email = cols[4] || '';
      const normalized = cleanPhoneNumber(rawPhone);
      if (!normalized || !/^\+?[0-9]{8,15}$/.test(normalized.replace(/\s+/g, ''))) {
        invalidCount += 1;
        continue;
      }
      if (existingPhones.has(normalized) || seenInCsv.has(normalized)) {
        duplicateCount += 1;
        continue;
      }
      seenInCsv.add(normalized);
      valid.push({
        firstName: firstName || 'Lead',
        lastName,
        phone: normalized,
        company: company || undefined,
        email: email || undefined,
      });
    }
    return { valid, invalidCount, duplicateCount };
  }, [csvRawText, accessibleContacts]);

  const handleDownloadCsvTemplate = () => {
    const sample = [
      'voornaam;achternaam;telefoon;bedrijf;email',
      'Jan;Jansen;+31612345678;Voorbeeld BV;jan@voorbeeld.nl',
      'Sanne;de Vries;0687654321;CRMos Partner;sanne@partner.nl',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'crmos-bellijst-voorbeeld.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async () => {
    if (!activeList || parsedCsvSummary.valid.length === 0 || isImportingCsv) return;
    setIsImportingCsv(true);
    try {
      const addedIds: string[] = [];
      for (const row of parsedCsvSummary.valid) {
        const created = await addContact({
          first_name: row.firstName,
          last_name: row.lastName,
          phone: row.phone,
          company: row.company,
          email: row.email || '',
          status: 'lead',
          source: 'csv_import',
          org_id: user?.org_id || 'default_org',
          company_name: user?.company_name || 'CRMos',
          tags: ['bellijst-import'],
          custom_fields: {},
        });
        if (created?.id) addedIds.push(created.id);
      }
      if (addedIds.length > 0) {
        await addContactsToCallList(activeList.id, addedIds);
        toast.success(`${addedIds.length} gevalideerde contact(en) geïmporteerd in "${activeList.name}"`);
      }
      setCsvRawText('');
      setIsCsvImportOpen(false);
    } finally {
      setIsImportingCsv(false);
    }
  };

  const handleCallContact = async (contact: Contact) => {
    if (!activeList) return;
    const number = cleanPhoneNumber(contact.phone || contact.mobile);
    if (!number) {
      toast.error('Dit contact heeft geen geldig telefoonnummer.');
      return;
    }
    window.location.href = `tel:${number}`;
    await updateCallListItemStatus(activeList.id, contact.id, 'called');
    await addCall({
      direction: 'outbound',
      from_number: 'Eigen telefoonkiezer',
      org_id: user?.org_id,
      to_number: number,
      contact_id: contact.id,
      contact_name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || contact.email || number,
      status: 'completed',
      duration: 0,
      agent_id: user?.id || 'user1',
      agent_name: user?.name || 'Agent',
      started_at: new Date().toISOString(),
      notes: `Gebeld vanuit bellijst "${activeList.name}"`,
    });
    addActivity({
      type: 'call',
      title: `Bellijst-oproep: ${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
      description: `Gebeld vanuit bellijst "${activeList.name}" (${number})`,
      status: 'completed',
      assigned_to: user?.id || 'admin',
      related_to: { type: 'contact', id: contact.id },
      company_name: user?.company_name || 'CRMos',
      org_id: user?.org_id || 'default_org',
    });
    toast.success(`Telefoonkiezer geopend voor ${contact.first_name || 'contact'}`);
  };

  const togglePickContact = (contactId: string) => {
    setPickedContactIds((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
    );
  };

  const getNextPendingContact = (excludeContactId?: string): Contact | null => {
    if (!activeList) return null;
    const safeItems = Array.isArray(activeList.items) ? activeList.items : [];
    const itemsMap = new Map(safeItems.map((i) => [i.contact_id, i]));
    const ids = Array.isArray(activeList.contact_ids) ? activeList.contact_ids : [];
    for (const cid of ids) {
      if (cid === excludeContactId) continue;
      const st = itemsMap.get(cid)?.status || 'pending';
      if (st === 'pending' || st === 'callback') {
        const c = contactById.get(cid);
        if (c && cleanPhoneNumber(c.phone || c.mobile)) {
          return c;
        }
      }
    }
    return null;
  };

  const dialLeadInPowerDialer = async (targetOverride?: Contact | null) => {
    if (!activeList) return;
    setDialerBusy(true);
    try {
      if (telephonyLive && auth?.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        await sipSoftphone.ensureRegisteredWithBackend(
          idToken,
          user?.org_id || 'default_org',
          user?.name || 'CRMos Agent'
        );
        const next = await dialNextPowerDialerLead(idToken);
        if (!next.ok || !next.contactRefId) {
          if (next.paused) {
            setDialerPaused(true);
            toast.warning(next.reason || 'Power Dialer gepauzeerd door kosten- of verbindingslimiet.');
          } else {
            setDialerRunning(false);
            setDialerContactId(null);
            setDialerCallId(null);
            toast.info(next.reason || 'Alle beschikbare leads in deze bellijst zijn afgehandeld.');
          }
          return;
        }
        setDialerContactId(next.contactRefId);
        setDialerCallId(next.callId || null);
        toast.success(`Power Dialer belt volgende lead (${next.destinationMasked || 'contact'})`);
        return;
      }

      const nextContact = targetOverride ?? getNextPendingContact();
      if (!nextContact) {
        setDialerRunning(false);
        setDialerContactId(null);
        setDialerCallId(null);
        toast.success('Alle beschikbare contacten met telefoonnummer in deze bellijst zijn gebeld.');
        return;
      }
      setDialerContactId(nextContact.id);
      setDialerCallId(null);
      const number = cleanPhoneNumber(nextContact.phone || nextContact.mobile);
      if (number) {
        window.location.href = `tel:${number}`;
      }
    } finally {
      setDialerBusy(false);
    }
  };

  const handleStartPowerDialer = async () => {
    if (!activeList || dialerBusy) return;
    const firstLead = getNextPendingContact();
    if (!firstLead) {
      toast.error('Geen openstaande contacten met een geldig telefoonnummer in deze bellijst.');
      return;
    }

    setDialerBusy(true);
    try {
      if (telephonyLive && auth?.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        const safeItems = Array.isArray(activeList.items) ? activeList.items : [];
        const itemsMap = new Map(safeItems.map((i) => [i.contact_id, i]));
        const eligibleIds = (Array.isArray(activeList.contact_ids) ? activeList.contact_ids : []).filter((id) => {
          const st = itemsMap.get(id)?.status || 'pending';
          return st === 'pending' || st === 'callback';
        });
        const reg = await registerPowerDialerLeads(activeList.id, eligibleIds, idToken);
        if (!reg.ok) {
          toast.error(reg.reason || 'Kon bellijst-leads niet registreren voor Power Dialer.');
          return;
        }
        const started = await startPowerDialerSession(activeList.id, idToken, 10);
        if (!started.ok) {
          toast.error(started.reason || 'Kon Power Dialer-sessie niet starten.');
          return;
        }
      }
      setDialerRunning(true);
      setDialerPaused(false);
      await dialLeadInPowerDialer(firstLead);
    } finally {
      setDialerBusy(false);
    }
  };

  const handleTogglePausePowerDialer = async () => {
    if (!dialerRunning) return;
    if (telephonyLive && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken().catch(() => null);
      if (idToken) {
        if (dialerPaused) {
          await resumePowerDialerSession(idToken);
        } else {
          await pausePowerDialerSession(idToken, 'Agent pauze');
        }
      }
    }
    setDialerPaused((prev) => !prev);
  };

  const handleStopPowerDialer = async () => {
    if (dialerCallId && telephonyLive && auth?.currentUser) {
      const idToken = await auth.currentUser.getIdToken().catch(() => null);
      if (idToken) {
        await hangupCall(dialerCallId, idToken).catch(() => {});
      }
    }
    await sipSoftphone.hangup().catch(() => {});
    setDialerRunning(false);
    setDialerPaused(false);
    setDialerContactId(null);
    setDialerCallId(null);
  };

  const handleCompleteDialerLead = async (status: CallListItemStatus) => {
    if (!activeList || !dialerContactId || dialerBusy) return;
    const currentContact = contactById.get(dialerContactId);
    const currentCallId = dialerCallId;
    const finishedContactId = dialerContactId;

    setDialerBusy(true);
    try {
      await updateCallListItemStatus(activeList.id, finishedContactId, status);

      if (currentContact) {
        const number = cleanPhoneNumber(currentContact.phone || currentContact.mobile);
        await addCall({
          direction: 'outbound',
          from_number: telephonyLive ? 'CRMos Power Dialer' : 'Eigen telefoonkiezer',
          org_id: user?.org_id,
          to_number: number || currentContact.phone || '',
          contact_id: currentContact.id,
          contact_name:
            `${currentContact.first_name || ''} ${currentContact.last_name || ''}`.trim() ||
            currentContact.email ||
            'Contact',
          status: status === 'no_answer' ? 'missed' : 'completed',
          duration: 0,
          disposition: status,
          agent_id: user?.id || 'user1',
          agent_name: user?.name || 'Agent',
          started_at: new Date().toISOString(),
          notes: `Power Dialer uitkomst (${ITEM_STATUS_LABELS[status]}) in "${activeList.name}"`,
        });
        addActivity({
          type: 'call',
          title: `Power Dialer (${ITEM_STATUS_LABELS[status]}): ${currentContact.first_name || ''} ${currentContact.last_name || ''}`.trim(),
          description: `Afgehandeld in bellijst "${activeList.name}"`,
          status: 'completed',
          assigned_to: user?.id || 'admin',
          related_to: { type: 'contact', id: currentContact.id },
          company_name: user?.company_name || 'CRMos',
          org_id: user?.org_id || 'default_org',
        });
      }

      if (currentCallId && telephonyLive && auth?.currentUser) {
        const idToken = await auth.currentUser.getIdToken().catch(() => null);
        if (idToken) {
          const outcome = status === 'no_answer' ? 'no_answer' : 'answered';
          await submitPowerDialerDisposition(currentCallId, outcome, idToken, {
            callbackDelayMinutes: status === 'callback' ? 60 : undefined,
            completeAcw: true,
          }).catch(() => {});
        }
      }

      if (dialerPaused) {
        setDialerContactId(null);
        setDialerCallId(null);
        return;
      }

      const nextLead = getNextPendingContact(finishedContactId);
      await dialLeadInPowerDialer(nextLead);
    } finally {
      setDialerBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <ListChecks className="h-6 w-6 sm:h-7 sm:w-7 text-primary shrink-0" />
            <span className="truncate">Bellijsten</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Stel gerichte bellijsten samen, plaats er contacten in en bel ze direct af.
          </p>
        </div>

        <Button
          onClick={() => setIsCreateOpen(true)}
          className="rounded-xl gap-2 self-start sm:self-auto shrink-0"
        >
          <Plus className="h-4 w-4" />
          Nieuwe bellijst
        </Button>
      </div>

      {/* Main Grid: Lists Sidebar + Active List Detail */}
      <div className="grid gap-4 lg:grid-cols-12 min-w-0">
        {/* Left: Call Lists Overview */}
        <Card className="lg:col-span-4 rounded-2xl border-border/60 shadow-xs min-w-0 overflow-hidden">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Jouw bellijsten ({accessibleLists.length})</CardTitle>
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Zoek bellijst..."
                className="pl-9 h-9 rounded-xl text-xs sm:text-sm"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-2 min-w-0">
            {filteredLists.length === 0 ? (
              <div className="text-center py-8 px-3 space-y-3 border border-dashed rounded-xl">
                <ListChecks className="h-8 w-8 mx-auto text-muted-foreground/50" />
                <div className="space-y-1">
                  <p className="text-sm font-medium">Nog geen bellijsten</p>
                  <p className="text-xs text-muted-foreground">
                    Maak je eerste bellijst aan om contacten gestructureerd na te bellen.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setIsCreateOpen(true)} className="rounded-xl gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  Bellijst aanmaken
                </Button>
              </div>
            ) : (
              filteredLists.map((list) => {
                const total = Array.isArray(list.contact_ids) ? list.contact_ids.length : 0;
                const done = (Array.isArray(list.items) ? list.items : []).filter((i) => i.status !== 'pending').length;
                const isSelected = list.id === activeList?.id;
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => setSelectedListId(list.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all min-w-0 ${
                      isSelected
                        ? 'border-primary bg-primary/5 shadow-xs'
                        : 'border-border/60 bg-card hover:bg-accent/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <p className="font-semibold text-sm truncate">{list.name}</p>
                      <Badge
                        variant={list.status === 'active' ? 'default' : 'secondary'}
                        className="text-[10px] shrink-0"
                      >
                        {list.status === 'active' ? 'Actief' : list.status === 'paused' ? 'Gepauzeerd' : 'Afgerond'}
                      </Badge>
                    </div>
                    {list.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{list.description}</p>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-2">
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {total} contact{total === 1 ? '' : 'en'}
                      </span>
                      <span>
                        {done} / {total} afgehandeld
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Right: Active Call List Details */}
        <Card className="lg:col-span-8 rounded-2xl border-border/60 shadow-xs min-w-0 overflow-hidden">
          {!activeList ? (
            <CardContent className="flex flex-col items-center justify-center py-16 text-center px-4">
              <Phone className="h-10 w-10 text-muted-foreground/40 mb-3" />
              <p className="font-semibold text-base">Selecteer of maak een bellijst</p>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-sm">
                Kies links een bellijst of klik op &ldquo;Nieuwe bellijst&rdquo; om contacten toe te voegen en direct te bellen.
              </p>
            </CardContent>
          ) : (
            <>
              <CardHeader className="border-b border-border/50 pb-4 space-y-3 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 min-w-0">
                  <div className="min-w-0">
                    <CardTitle className="text-lg sm:text-xl truncate">{activeList.name}</CardTitle>
                    {activeList.description && (
                      <CardDescription className="text-xs sm:text-sm mt-0.5">
                        {activeList.description}
                      </CardDescription>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!dialerRunning && (
                      <Button
                        size="sm"
                        onClick={handleStartPowerDialer}
                        disabled={dialerBusy || activeList.status !== 'active'}
                        className="rounded-xl gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <PhoneForwarded className="h-3.5 w-3.5" />
                        Start Power Dialer
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={dialerRunning ? 'default' : 'outline'}
                      onClick={() => {
                        setPickedContactIds([]);
                        setContactSearch('');
                        setIsAddContactsOpen(true);
                      }}
                      className="rounded-xl gap-1.5 text-xs"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Contacten toevoegen
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsCsvImportOpen(true)}
                      className="rounded-xl gap-1.5 text-xs"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      CSV importeren
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        updateCallList(activeList.id, {
                          status: activeList.status === 'active' ? 'paused' : 'active',
                        })
                      }
                      className="rounded-xl gap-1.5 text-xs"
                    >
                      {activeList.status === 'active' ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          Pauzeren
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Hervatten
                        </>
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 rounded-xl text-destructive hover:bg-destructive/10"
                      onClick={async () => {
                        const ok = await deleteCallList(activeList.id);
                        if (ok) toast.success(`Bellijst "${activeList.name}" verwijderd`);
                      }}
                      title="Bellijst verwijderen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {dialerRunning && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge className="bg-emerald-600 text-white text-[10px]">
                            {dialerPaused ? 'Power Dialer Gepauzeerd' : 'Power Dialer Actief'}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {telephonyLive ? 'CRMos WebRTC + ARI' : 'Sequentiële wachtrij'}
                          </span>
                        </div>
                        <p className="text-sm font-semibold mt-1 truncate">
                          {dialerContactId && contactById.get(dialerContactId)
                            ? `${contactById.get(dialerContactId)?.first_name || ''} ${contactById.get(dialerContactId)?.last_name || ''}`.trim() || 'Huidige lead'
                            : 'Klaar voor volgende lead'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleTogglePausePowerDialer}
                          className="h-8 rounded-xl text-xs gap-1"
                        >
                          {dialerPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                          {dialerPaused ? 'Hervat' : 'Pauze'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={handleStopPowerDialer}
                          className="h-8 rounded-xl text-xs gap-1"
                        >
                          <Square className="h-3 w-3" />
                          Stop
                        </Button>
                      </div>
                    </div>

                    {dialerContactId && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
                        <span className="text-[11px] text-muted-foreground mr-1">Uitkomst & doorbellen:</span>
                        <Button
                          type="button"
                          size="sm"
                          disabled={dialerBusy}
                          onClick={() => handleCompleteDialerLead('completed')}
                          className="h-7 rounded-lg text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Bereikt & Afgerond
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={dialerBusy}
                          onClick={() => handleCompleteDialerLead('callback')}
                          className="h-7 rounded-lg text-[11px]"
                        >
                          Terugbellen
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={dialerBusy}
                          onClick={() => handleCompleteDialerLead('no_answer')}
                          className="h-7 rounded-lg text-[11px]"
                        >
                          Geen gehoor
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Progress + Filter Pills */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Voortgang: {activeListProgress.done} van {activeListProgress.total} contacten gebeld/afgehandeld
                    </span>
                    <span className="font-semibold text-foreground">{activeListProgress.pct}%</span>
                  </div>
                  <Progress value={activeListProgress.pct} className="h-2" />

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(['all', 'pending', 'called', 'callback', 'no_answer', 'completed'] as const).map((statusKey) => (
                      <button
                        key={statusKey}
                        type="button"
                        onClick={() => setItemStatusFilter(statusKey)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          itemStatusFilter === statusKey
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted/70 text-muted-foreground hover:bg-muted'
                        }`}
                      >
                        {statusKey === 'all' ? 'Alles' : ITEM_STATUS_LABELS[statusKey]}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-4 space-y-2.5 min-w-0">
                {activeListEntries.length === 0 ? (
                  <div className="text-center py-10 px-4 border border-dashed rounded-xl space-y-2.5">
                    <Users className="h-8 w-8 mx-auto text-muted-foreground/40" />
                    <p className="text-sm font-medium">
                      {(activeList.contact_ids || []).length === 0
                        ? 'Deze bellijst is nog leeg'
                        : 'Geen contacten met deze status'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Voeg contacten toe vanuit je CRM om direct te starten met bellen.
                    </p>
                    {(activeList.contact_ids || []).length === 0 && (
                      <Button
                        size="sm"
                        onClick={() => setIsAddContactsOpen(true)}
                        className="rounded-xl gap-1.5 mt-1"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Contacten toevoegen
                      </Button>
                    )}
                  </div>
                ) : (
                  activeListEntries.map(({ contactId, contact, item }) => {
                    const displayName = contact
                      ? `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || contact.email || 'Onbekend contact'
                      : `Contact (${contactId})`;
                    const phoneNumber = contact ? cleanPhoneNumber(contact.phone || contact.mobile) : '';

                    return (
                      <div
                        key={contactId}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-border/60 bg-card/60 min-w-0"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Avatar className="h-9 w-9 shrink-0">
                            <AvatarImage src={contact?.avatar} />
                            <AvatarFallback className="text-xs font-semibold">
                              {contact?.first_name?.[0] || ''}{contact?.last_name?.[0] || ''}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold text-sm truncate">{displayName}</p>
                              <Badge variant="outline" className={`text-[10px] ${ITEM_STATUS_COLORS[item.status]}`}>
                                {ITEM_STATUS_LABELS[item.status]}
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                              {contact?.company || 'Geen bedrijf'} • {contact?.phone || contact?.mobile || 'Geen telefoonnummer'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {contact && (
                            <Button
                              size="sm"
                              disabled={!phoneNumber}
                              onClick={() => handleCallContact(contact)}
                              className="h-8 rounded-xl text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                              <Phone className="h-3.5 w-3.5" />
                              Bel
                            </Button>
                          )}

                          <select
                            aria-label="Belstatus"
                            value={item.status}
                            onChange={(e) =>
                              updateCallListItemStatus(
                                activeList.id,
                                contactId,
                                e.target.value as CallListItemStatus
                              )
                            }
                            className="h-8 rounded-xl border border-input bg-background px-2 text-xs font-medium"
                          >
                            <option value="pending">Te bellen</option>
                            <option value="called">Gebeld</option>
                            <option value="callback">Terugbellen</option>
                            <option value="no_answer">Geen gehoor</option>
                            <option value="completed">Afgerond</option>
                          </select>

                          {contact && (
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8 rounded-xl"
                              onClick={() => setSelectedContactId(contact.id)}
                              title="Bekijk 360° profiel"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          )}

                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 rounded-xl text-muted-foreground hover:text-destructive"
                            onClick={() => removeContactFromCallList(activeList.id, contactId)}
                            title="Verwijder uit bellijst"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>

      {/* Create Call List Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Nieuwe bellijst aanmaken</DialogTitle>
            <DialogDescription>
              Geef de bellijst een herkenbare naam en voeg daarna contacten toe.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateList} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="call-list-name">Naam van bellijst</Label>
              <Input
                id="call-list-name"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="bijv. Warme Leads Q4 of Terugbellen Maandag"
                required
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="call-list-desc">Omschrijving (optioneel)</Label>
              <Input
                id="call-list-desc"
                value={newListDesc}
                onChange={(e) => setNewListDesc(e.target.value)}
                placeholder="bijv. Zakelijke klanten met openstaande offerte"
                className="rounded-xl"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)} className="rounded-xl">
                Annuleren
              </Button>
              <Button type="submit" disabled={isCreating || !newListName.trim()} className="rounded-xl">
                {isCreating ? 'Opslaan...' : 'Bellijst aanmaken'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Contacts to Call List Dialog */}
      <Dialog open={isAddContactsOpen} onOpenChange={setIsAddContactsOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle>Contacten toevoegen aan {activeList?.name}</DialogTitle>
            <DialogDescription>
              Zoek en vink de contacten aan die je in deze bellijst wilt plaatsen.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Zoek op naam, bedrijf, telefoon of #tag..."
                className="pl-9 rounded-xl"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{pickedContactIds.length} geselecteerd</span>
              <div className="flex gap-2">
                {candidateContactsToAdd.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPickedContactIds(candidateContactsToAdd.map((c) => c.id))}
                    className="text-primary hover:underline font-medium"
                  >
                    Selecteer getoonde ({candidateContactsToAdd.length})
                  </button>
                )}
                {pickedContactIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPickedContactIds([])}
                    className="text-muted-foreground hover:underline"
                  >
                    Wissen
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
              {candidateContactsToAdd.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-8">
                  Geen extra contacten gevonden om toe te voegen.
                </p>
              ) : (
                candidateContactsToAdd.map((c) => {
                  const isPicked = pickedContactIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => togglePickContact(c.id)}
                      className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition-all ${
                        isPicked ? 'border-primary bg-primary/5' : 'border-border/60 hover:bg-accent/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">
                          {`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.email || 'Contact'}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {c.company || 'Geen bedrijf'} • {c.phone || c.mobile || c.email || 'Geen nummer'}
                        </p>
                      </div>
                      <div
                        className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                          isPicked ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/40'
                        }`}
                      >
                        {isPicked && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddContactsOpen(false)} className="rounded-xl">
              Annuleren
            </Button>
            <Button
              type="button"
              disabled={pickedContactIds.length === 0 || isAddingContacts}
              onClick={handleAddSelectedContacts}
              className="rounded-xl gap-1.5"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isAddingContacts
                ? 'Toevoegen...'
                : `Toevoegen (${pickedContactIds.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={isCsvImportOpen} onOpenChange={setIsCsvImportOpen}>
        <DialogContent className="sm:max-w-lg max-w-[95vw] rounded-2xl">
          <DialogHeader>
            <DialogTitle>CSV / Excel-export importeren in {activeList?.name}</DialogTitle>
            <DialogDescription>
              Upload een `.csv`-bestand of plak rijen (`voornaam;achternaam;telefoon;bedrijf;email`). Telefoonnummers worden genormaliseerd en gedupliceerde of ongeldige nummers worden automatisch overgeslagen.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadCsvTemplate}
                className="rounded-xl gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Voorbeeld-CSV downloaden
              </Button>
              <Input
                type="file"
                accept=".csv,text/csv"
                className="max-w-[230px] text-xs"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  setCsvRawText(text);
                }}
              />
            </div>
            <textarea
              value={csvRawText}
              onChange={(e) => setCsvRawText(e.target.value)}
              rows={6}
              placeholder={'voornaam;achternaam;telefoon;bedrijf;email\nJan;Jansen;+31612345678;Voorbeeld BV;jan@voorbeeld.nl'}
              className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs"
            />
            {csvRawText.trim() && (
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline" className="border-emerald-500/40 text-emerald-600">
                  {parsedCsvSummary.valid.length} geldig
                </Badge>
                <Badge variant="outline" className="border-amber-500/40 text-amber-600">
                  {parsedCsvSummary.duplicateCount} duplicaat
                </Badge>
                <Badge variant="outline" className="border-destructive/40 text-destructive">
                  {parsedCsvSummary.invalidCount} ongeldig nummer
                </Badge>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsCsvImportOpen(false)} className="rounded-xl">
              Annuleren
            </Button>
            <Button
              type="button"
              disabled={parsedCsvSummary.valid.length === 0 || isImportingCsv}
              onClick={handleImportCsv}
              className="rounded-xl gap-1.5"
            >
              <Upload className="h-4 w-4" />
              {isImportingCsv ? 'Importeren...' : `Importeer (${parsedCsvSummary.valid.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Contact 360 View */}
      <Contact360View
        contactId={selectedContactId}
        isOpen={!!selectedContactId}
        onClose={() => setSelectedContactId(null)}
      />
    </div>
  );
}
