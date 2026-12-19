import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Contact360View } from '@/components/360-view/Contact360View';
import { useCRMStore } from '@/stores/crmStore';
import { useAuthStore } from '@/stores/authStore';
import { useContactCenterStore } from '@/stores/contactCenterStore';
import { filterRecordsForUser } from '@/lib/companyAccess';
import { smartSearchContacts } from '@/services/crmSearchEngine';
import { getVvcTag } from '@/services/vvcTagService';
import { cleanPhoneNumber } from '@/lib/phoneNumber';
import type { Contact } from '@/types';
import { toast } from 'sonner';
import {
  Search,
  Phone,
  Mail,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  Columns3,
  Download,
  ListChecks,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
  Eye,
  Rows3,
} from 'lucide-react';

type SortField =
  | 'name'
  | 'company'
  | 'title'
  | 'status'
  | 'phone'
  | 'email'
  | 'team'
  | 'score'
  | 'ltv'
  | 'interactions'
  | 'created_at';

type ColumnKey =
  | 'company'
  | 'title'
  | 'status'
  | 'phone'
  | 'email'
  | 'team'
  | 'source'
  | 'tags'
  | 'score'
  | 'ltv'
  | 'interactions'
  | 'created_at';

const ALL_COLUMNS: Array<{ key: ColumnKey; label: string }> = [
  { key: 'company', label: 'Bedrijf' },
  { key: 'title', label: 'Functie' },
  { key: 'status', label: 'Status' },
  { key: 'phone', label: 'Telefoon' },
  { key: 'email', label: 'E-mail' },
  { key: 'team', label: 'Team' },
  { key: 'source', label: 'Bron' },
  { key: 'tags', label: 'Tags / VVC' },
  { key: 'score', label: 'Score' },
  { key: 'ltv', label: 'Waarde (€)' },
  { key: 'interactions', label: 'Activiteiten' },
  { key: 'created_at', label: 'Aangemaakt' },
];

const DEFAULT_VISIBLE_COLUMNS: Record<ColumnKey, boolean> = {
  company: true,
  title: true,
  status: true,
  phone: true,
  email: true,
  team: true,
  source: true,
  tags: true,
  score: true,
  ltv: true,
  interactions: true,
  created_at: false,
};

const DEFAULT_MOBILE_COLUMNS: Record<ColumnKey, boolean> = {
  ...DEFAULT_VISIBLE_COLUMNS,
  title: false,
  email: false,
  source: false,
  tags: false,
  score: false,
  ltv: false,
  interactions: false,
};

function getContactFullName(c: Contact): string {
  const full = `${c.first_name || ''} ${c.last_name || ''}`.trim();
  return full || c.email || 'Onbekend';
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const EMPTY_METRICS = { score: 0, ltv: 0, interactions: 0 };
const collator = new Intl.Collator('nl');
const desktopMedia = '(min-width: 768px)';

type IndexedContact = ReturnType<typeof indexContact>;

function indexContact(contact: Contact) {
  const vvcTag = getVvcTag(contact);
  const company = contact.company || contact.company_name || '';
  const phone = contact.phone || contact.mobile || '';
  const fullName = getContactFullName(contact);
  return {
    contact, fullName, company, phone, vvcTag,
    cleanPhone: cleanPhoneNumber(phone),
    queryFields: {
      company: company.toLowerCase(),
      title: (contact.title || '').toLowerCase(),
      email: (contact.email || '').toLowerCase(),
      source: (contact.source || '').toLowerCase(),
      tags: [vvcTag, ...(contact.company_tags || []), ...(contact.tags || [])].filter(Boolean).join(' ').toLowerCase(),
    },
    createdAt: new Date(contact.created_at || 0).getTime(),
  };
}

function subscribeDesktop(notify: () => void) {
  const media = window.matchMedia(desktopMedia);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

function getDesktopSnapshot() {
  return typeof window !== 'undefined' && window.matchMedia(desktopMedia).matches;
}

function getDesktopServerSnapshot() {
  return false;
}

type RowActions = {
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
};

const ContactCard = memo(function ContactCard({ row, selected, onToggle, onOpen }: RowActions & {
  row: IndexedContact;
  selected: boolean;
}) {
  const { contact, fullName, cleanPhone, company } = row;
  return (
    <li className={`min-w-0 p-3 ${selected ? 'bg-primary/5' : ''}`}>
      <div className="flex min-w-0 items-start gap-2">
        <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            aria-label={`Selecteer ${fullName}`}
            checked={selected}
            onChange={() => onToggle(contact.id)}
            className="h-5 w-5 accent-primary"
          />
        </label>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpen(contact.id)}
            className="min-h-11 max-w-full break-words text-left font-semibold hover:text-primary hover:underline"
          >
            {fullName}
          </button>
          {(company || contact.title) && (
            <p className="break-words text-sm text-muted-foreground">
              {[company, contact.title].filter(Boolean).join(' · ')}
            </p>
          )}
          <div className="mt-1 flex min-w-0 flex-wrap gap-1.5">
            {contact.status && <Badge variant="outline" className="max-w-full break-all">{contact.status}</Badge>}
            {contact.team_name && <Badge variant="secondary" className="max-w-full break-all">{contact.team_name}</Badge>}
          </div>
        </div>
      </div>
      <div className="ml-12 mt-1 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onOpen(contact.id)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted"
        >
          <Eye className="h-4 w-4" aria-hidden="true" /> Profiel
        </button>
        {cleanPhone && (
          <a
            href={`tel:${cleanPhone}`}
            aria-label={`Bel ${fullName} via je telefoonkiezer`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-600 hover:bg-muted"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
        {contact.email && (
          <a
            href={`mailto:${contact.email}`}
            aria-label={`Mail ${fullName}`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-blue-600 hover:bg-muted"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
      </div>
    </li>
  );
});

const ContactSpreadsheetRow = memo(function ContactSpreadsheetRow({
  row, metrics, isSelected, visibleCols, cellPad, onToggle, onOpen,
}: RowActions & {
  row: IndexedContact;
  metrics: typeof EMPTY_METRICS;
  isSelected: boolean;
  visibleCols: Record<ColumnKey, boolean>;
  cellPad: string;
}) {
  const { contact, fullName, cleanPhone, vvcTag } = row;
  const rowBg = isSelected ? 'bg-primary/5' : 'bg-card even:bg-muted/20 hover:bg-accent/50';
  return (
    <tr className={`divide-x divide-border/50 transition-colors ${rowBg}`}>
      <td className={`sticky left-0 z-10 text-center ${rowBg} px-2.5 py-1.5`}>
        <input
          type="checkbox"
          aria-label={`Selecteer ${fullName}`}
          checked={isSelected}
          onChange={() => onToggle(contact.id)}
          className="h-5 w-5 rounded border-border accent-primary cursor-pointer md:h-3.5 md:w-3.5"
        />
      </td>
      <td className={`sticky left-10 z-10 ${rowBg} ${cellPad} font-medium`}>
        <button
          type="button"
          onClick={() => onOpen(contact.id)}
          className="group flex min-h-9 max-w-[145px] items-center gap-2 text-left md:min-h-0 md:max-w-[220px]"
        >
          <Avatar className="h-6 w-6 shrink-0">
            <AvatarImage src={contact.avatar} />
            <AvatarFallback className="text-[10px] font-semibold">
              {contact.first_name?.[0] || ''}{contact.last_name?.[0] || ''}
            </AvatarFallback>
          </Avatar>
          <span className="truncate text-foreground group-hover:text-primary group-hover:underline font-semibold">
            {fullName}
          </span>
        </button>
      </td>
      {visibleCols.company && (
        <td className={`${cellPad} max-w-[180px] truncate text-foreground`}>
          {contact.company || contact.company_name || '-'}
        </td>
      )}
      {visibleCols.title && (
        <td className={`${cellPad} max-w-[150px] truncate text-muted-foreground`}>
          {contact.title || '-'}
        </td>
      )}
      {visibleCols.status && (
        <td className={cellPad}>
          <Badge variant="outline" className="text-[10px] capitalize font-medium">
            {contact.status || 'lead'}
          </Badge>
        </td>
      )}
      {visibleCols.phone && (
        <td className={`${cellPad} font-mono text-[11px] whitespace-nowrap`}>
          {cleanPhone ? (
            <a
              href={`tel:${cleanPhone}`}
              className="text-foreground hover:text-primary hover:underline"
            >
              {contact.phone || contact.mobile}
            </a>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </td>
      )}
      {visibleCols.email && (
        <td className={`${cellPad} max-w-[210px] truncate`}>
          {contact.email ? (
            <a
              href={`mailto:${contact.email}`}
              className="text-muted-foreground hover:text-primary hover:underline"
            >
              {contact.email}
            </a>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </td>
      )}
      {visibleCols.team && (
        <td className={`${cellPad} max-w-[150px] truncate text-muted-foreground`}>
          {contact.team_name || '-'}
        </td>
      )}
      {visibleCols.source && (
        <td className={`${cellPad} max-w-[140px] truncate text-muted-foreground`}>
          {contact.source || '-'}
        </td>
      )}
      {visibleCols.tags && (
        <td className={`${cellPad} max-w-[200px]`}>
          <div className="flex items-center gap-1 overflow-hidden">
            {vvcTag && (
              <Badge
                variant="outline"
                className="text-[10px] font-mono px-1.5 py-0 border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 shrink-0"
              >
                {vvcTag}
              </Badge>
            )}
            {(contact.tags || []).slice(0, 2).map((tag) => (
              <Badge key={tag} variant="secondary" className="text-[10px] px-1.5 py-0 truncate max-w-[90px]">
                {tag}
              </Badge>
            ))}
          </div>
        </td>
      )}
      {visibleCols.score && (
        <td className={`${cellPad} text-right font-mono font-semibold`}>
          {metrics.score}
        </td>
      )}
      {visibleCols.ltv && (
        <td className={`${cellPad} text-right font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap`}>
          €{metrics.ltv.toLocaleString('nl-NL')}
        </td>
      )}
      {visibleCols.interactions && (
        <td className={`${cellPad} text-right font-mono text-muted-foreground`}>
          {metrics.interactions}
        </td>
      )}
      {visibleCols.created_at && (
        <td className={`${cellPad} whitespace-nowrap text-muted-foreground font-mono text-[11px]`}>
          {contact.created_at
            ? new Date(contact.created_at).toLocaleDateString('nl-NL')
            : '-'}
        </td>
      )}
      <td className={`${cellPad} text-right whitespace-nowrap`}>
        <div className="inline-flex items-center gap-1">
          {cleanPhone && (
            <a
              href={`tel:${cleanPhone}`}
              title="Bellen"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-emerald-500/10 text-emerald-600"
            >
              <Phone className="h-3.5 w-3.5" />
            </a>
          )}
          {contact.email && (
            <a
              href={`mailto:${contact.email}`}
              title="E-mailen"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-blue-500/10 text-blue-600"
            >
              <Mail className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => onOpen(contact.id)}
            title="Open 360° profiel"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
});

export function View360Page() {
  const contacts = useCRMStore((state) => state.contacts);
  const deals = useCRMStore((state) => state.deals);
  const activities = useCRMStore((state) => state.activities);
  const syncStatus = useCRMStore((state) => state.syncStatus);
  const isFirestoreSynced = useCRMStore((state) => state.isFirestoreSynced);
  const user = useAuthStore((state) => state.user);
  const adminCompanyFilter = useAuthStore((state) => state.adminCompanyFilter);
  const callLists = useContactCenterStore((state) => state.callLists);
  const addCallList = useContactCenterStore((state) => state.addCallList);
  const addContactsToCallList = useContactCenterStore((state) => state.addContactsToCallList);
  const desktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, getDesktopServerSnapshot);

  const accessibleContacts = useMemo(
    () => filterRecordsForUser(user, contacts, adminCompanyFilter),
    [user, contacts, adminCompanyFilter]
  );

  const accessibleCallLists = useMemo(
    () => filterRecordsForUser(user, callLists, adminCompanyFilter),
    [user, callLists, adminCompanyFilter]
  );

  // Derive expensive formatting and filter keys once, not when selecting a row.
  const rowData = useMemo(() => new Map(accessibleContacts.map((contact) => [contact.id, indexContact(contact)])), [accessibleContacts]);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [settledQuery, setSettledQuery] = useState('');
  useEffect(() => {
    const timeout = window.setTimeout(() => setSettledQuery(searchQuery.trim()), 150);
    return () => window.clearTimeout(timeout);
  }, [searchQuery]);
  const deferredQuery = useDeferredValue(searchQuery.trim() ? settledQuery : '');
  const isSearchPending = searchQuery.trim() !== deferredQuery;
  const [desktopFiltersVisible, setDesktopFiltersVisible] = useState(true);
  const [mobileFiltersVisible, setMobileFiltersVisible] = useState(false);
  const showFilterRow = desktop ? desktopFiltersVisible : mobileFiltersVisible;
  const setShowFilterRow = desktop ? setDesktopFiltersVisible : setMobileFiltersVisible;
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [phoneFilter, setPhoneFilter] = useState<'all' | 'has_phone' | 'no_phone'>('all');
  const [colCompanyFilter, setColCompanyFilter] = useState('');
  const [colTitleFilter, setColTitleFilter] = useState('');
  const [colEmailFilter, setColEmailFilter] = useState('');
  const [colSourceFilter, setColSourceFilter] = useState('');
  const [colTagFilter, setColTagFilter] = useState('');

  // Sorting, columns, density, pagination
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [desktopColumns, setDesktopColumns] = useState(DEFAULT_VISIBLE_COLUMNS);
  const [mobileColumns, setMobileColumns] = useState(DEFAULT_MOBILE_COLUMNS);
  const visibleCols = desktop ? desktopColumns : mobileColumns;
  const setVisibleCols = desktop ? setDesktopColumns : setMobileColumns;
  const [denseMode, setDenseMode] = useState(true);
  const [showMobileTable, setShowMobileTable] = useState(true);
  const [desktopPageSize, setDesktopPageSize] = useState(50);
  const [mobilePageSize, setMobilePageSize] = useState(20);
  const pageSize = desktop ? desktopPageSize : mobilePageSize;
  const showSpreadsheet = desktop || showMobileTable;
  const [currentPage, setCurrentPage] = useState(1);
  const resultsRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  // Selection & modals
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [isCallListDialogOpen, setIsCallListDialogOpen] = useState(false);
  const [targetCallListId, setTargetCallListId] = useState('');
  const [newCallListName, setNewCallListName] = useState('');
  const [isSavingCallList, setIsSavingCallList] = useState(false);

  // Contact metrics index (O(N))
  const contactMetricsMap = useMemo(() => {
    const metrics = new Map<string, { score: number; ltv: number; interactions: number }>();
    const actCounts = new Map<string, { total: number; emails: number; calls: number }>();

    for (let i = 0; i < activities.length; i++) {
      const a = activities[i];
      const linkedIds = new Set(
        [a.related_to?.type === 'contact' ? a.related_to.id : undefined, a.contact_id].filter(
          (id): id is string => Boolean(id)
        )
      );
      for (const cid of linkedIds) {
        const cur = actCounts.get(cid) || { total: 0, emails: 0, calls: 0 };
        cur.total += 1;
        if (a.type === 'email') cur.emails += 1;
        if (a.type === 'call') cur.calls += 1;
        actCounts.set(cid, cur);
      }
    }

    const dealValues = new Map<string, number>();
    for (let i = 0; i < deals.length; i++) {
      const d = deals[i];
      if (d.contact_id && (d.stage === 'closed-won' || d.stage === 'won')) {
        dealValues.set(d.contact_id, (dealValues.get(d.contact_id) || 0) + (d.value || 0));
      }
    }

    for (let i = 0; i < accessibleContacts.length; i++) {
      const c = accessibleContacts[i];
      const act = actCounts.get(c.id) || { total: 0, emails: 0, calls: 0 };
      const ltv = dealValues.get(c.id) || 0;
      const score = c.score || Math.min(100, 30 + act.total * 5 + act.emails * 2 + act.calls * 3);
      metrics.set(c.id, { score, ltv, interactions: act.total });
    }

    return metrics;
  }, [accessibleContacts, deals, activities]);

  // Unique statuses & teams for dropdown filters
  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of accessibleContacts) {
      if (c.status) set.add(c.status);
    }
    return Array.from(set).sort();
  }, [accessibleContacts]);

  const teamOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of accessibleContacts) {
      if (c.team_name) set.add(c.team_name);
    }
    return Array.from(set).sort();
  }, [accessibleContacts]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      statusFilter !== 'all' ||
      teamFilter !== 'all' ||
      phoneFilter !== 'all' ||
      colCompanyFilter.trim() ||
      colTitleFilter.trim() ||
      colEmailFilter.trim() ||
      colSourceFilter.trim() ||
      colTagFilter.trim()
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setTeamFilter('all');
    setPhoneFilter('all');
    setColCompanyFilter('');
    setColTitleFilter('');
    setColEmailFilter('');
    setColSourceFilter('');
    setColTagFilter('');
    setCurrentPage(1);
  };

  // Filtered + Sorted contacts
  const filteredAndSortedContacts = useMemo(() => {
    const base = deferredQuery.trim()
      ? smartSearchContacts(accessibleContacts, deferredQuery)
      : accessibleContacts;

    const compQ = colCompanyFilter.trim().toLowerCase();
    const titleQ = colTitleFilter.trim().toLowerCase();
    const emailQ = colEmailFilter.trim().toLowerCase();
    const sourceQ = colSourceFilter.trim().toLowerCase();
    const tagQ = colTagFilter.trim().toLowerCase();

    const filtered = base.filter((c) => {
      if (statusFilter !== 'all' && (c.status || '') !== statusFilter) return false;
      if (teamFilter !== 'all' && (c.team_name || '') !== teamFilter) return false;
      const { cleanPhone, queryFields } = rowData.get(c.id)!;
      if (phoneFilter === 'has_phone' && !cleanPhone) return false;
      if (phoneFilter === 'no_phone' && cleanPhone) return false;
      if (compQ && !queryFields.company.includes(compQ)) return false;
      if (titleQ && !queryFields.title.includes(titleQ)) return false;
      if (emailQ && !queryFields.email.includes(emailQ)) return false;
      if (sourceQ && !queryFields.source.includes(sourceQ)) return false;
      if (tagQ && !queryFields.tags.includes(tagQ)) return false;
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      const aRow = rowData.get(a.id)!;
      const bRow = rowData.get(b.id)!;
      let cmp = 0;

      switch (sortField) {
        case 'name':
          cmp = collator.compare(aRow.fullName, bRow.fullName);
          break;
        case 'company':
          cmp = collator.compare(aRow.company, bRow.company);
          break;
        case 'title':
          cmp = collator.compare(a.title || '', b.title || '');
          break;
        case 'status':
          cmp = collator.compare(a.status || '', b.status || '');
          break;
        case 'phone':
          cmp = collator.compare(aRow.phone, bRow.phone);
          break;
        case 'email':
          cmp = collator.compare(a.email || '', b.email || '');
          break;
        case 'team':
          cmp = collator.compare(a.team_name || '', b.team_name || '');
          break;
        case 'score':
          cmp = (contactMetricsMap.get(a.id) ?? EMPTY_METRICS).score - (contactMetricsMap.get(b.id) ?? EMPTY_METRICS).score;
          break;
        case 'ltv':
          cmp = (contactMetricsMap.get(a.id) ?? EMPTY_METRICS).ltv - (contactMetricsMap.get(b.id) ?? EMPTY_METRICS).ltv;
          break;
        case 'interactions':
          cmp = (contactMetricsMap.get(a.id) ?? EMPTY_METRICS).interactions - (contactMetricsMap.get(b.id) ?? EMPTY_METRICS).interactions;
          break;
        case 'created_at':
          cmp = aRow.createdAt - bRow.createdAt;
          break;
      }

      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    accessibleContacts,
    deferredQuery,
    statusFilter,
    teamFilter,
    phoneFilter,
    colCompanyFilter,
    colTitleFilter,
    colEmailFilter,
    colSourceFilter,
    colTagFilter,
    sortField,
    sortDir,
    contactMetricsMap,
    rowData,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedContacts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const pageContacts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSortedContacts.slice(start, start + pageSize);
  }, [filteredAndSortedContacts, safePage, pageSize]);

  const goToPage = (page: number) => {
    setCurrentPage(page);
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
    if (!desktop) resultsRef.current?.scrollIntoView({ block: 'start' });
  };

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    pageContacts.length > 0 && pageContacts.every((c) => selectedSet.has(c.id));
  const allFilteredSelected = selectedSet.size >= filteredAndSortedContacts.length
    && filteredAndSortedContacts.every((contact) => selectedSet.has(contact.id));

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 opacity-40 shrink-0" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-primary shrink-0" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary shrink-0" />
    );
  };

  const toggleRowSelection = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const toggleSelectAllPage = () => {
    if (isSearchPending) return;
    if (allVisibleSelected) {
      const pageIds = new Set(pageContacts.map((c) => c.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageContacts.map((c) => c.id)])));
    }
  };

  const selectFilteredContacts = () => {
    if (isSearchPending) return;
    // Explicit bulk action uses the entire result, not just the rendered page.
    setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredAndSortedContacts.map((contact) => contact.id)])));
  };

  const handleExportCsv = () => {
    if (isSearchPending) return;
    const exportList =
      selectedIds.length > 0
        ? filteredAndSortedContacts.filter((c) => selectedSet.has(c.id))
        : filteredAndSortedContacts;

    if (exportList.length === 0) {
      toast.info('Geen contacten om te exporteren.');
      return;
    }

    const headers = [
      'Naam',
      'Bedrijf',
      'Functie',
      'Status',
      'Telefoon',
      'E-mail',
      'Team',
      'Bron',
      'Tags',
      'Score',
      'Waarde (EUR)',
      'Activiteiten',
    ];

    const rows = exportList.map((c) => {
      const m = contactMetricsMap.get(c.id) || { score: 0, ltv: 0, interactions: 0 };
      const tags = Array.from(
        new Set([getVvcTag(c), ...(c.company_tags || []), ...(c.tags || [])].filter(Boolean))
      ).join(', ');
      return [
        getContactFullName(c),
        c.company || c.company_name || '',
        c.title || '',
        c.status || '',
        c.phone || c.mobile || '',
        c.email || '',
        c.team_name || '',
        c.source || '',
        tags,
        m.score,
        m.ltv,
        m.interactions,
      ]
        .map(escapeCsvCell)
        .join(';');
    });

    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crmos-360-contacten-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${exportList.length} contact(en) geëxporteerd naar Excel/CSV`);
  };

  const handleBulkAddToCallList = async () => {
    if (selectedIds.length === 0 || isSavingCallList) return;
    setIsSavingCallList(true);
    try {
      if (newCallListName.trim()) {
        const created = await addCallList({
          name: newCallListName,
          contactIds: selectedIds,
        });
        if (created) {
          toast.success(`${selectedIds.length} contact(en) geplaatst in nieuwe bellijst "${created.name}"`);
          setIsCallListDialogOpen(false);
          setNewCallListName('');
          setSelectedIds([]);
        }
      } else if (targetCallListId) {
        const ok = await addContactsToCallList(targetCallListId, selectedIds);
        const list = accessibleCallLists.find((l) => l.id === targetCallListId);
        if (ok) {
          toast.success(`${selectedIds.length} contact(en) toegevoegd aan "${list?.name || 'Bellijst'}"`);
          setIsCallListDialogOpen(false);
          setSelectedIds([]);
        }
      }
    } finally {
      setIsSavingCallList(false);
    }
  };

  const cellPad = denseMode ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2.5 text-xs sm:text-sm';
  const isInitialLoading = !isFirestoreSynced && accessibleContacts.length === 0 && syncStatus === 'syncing';

  return (
    <div className="space-y-3 sm:space-y-4 min-w-0 max-w-full">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">360° Overzicht</h1>
            <Badge variant="secondary" className="text-xs font-mono">
              {filteredAndSortedContacts.length} / {accessibleContacts.length} contacten
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Zoek, sorteer en selecteer contacten. Open de tabel voor alle kolomfilters.
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:shrink-0">
          <Button
            size="sm"
            variant={showMobileTable ? 'secondary' : 'outline'}
            onClick={() => setShowMobileTable((visible) => !visible)}
            aria-pressed={showMobileTable}
            className="min-h-11 rounded-xl text-sm md:hidden"
          >
            {showMobileTable ? 'Toon kaarten' : 'Toon tabel'}
          </Button>

          <Button
            size="sm"
            variant={showFilterRow ? 'secondary' : 'outline'}
            onClick={() => setShowFilterRow((v) => !v)}
            aria-pressed={showFilterRow}
            className={`min-h-11 rounded-xl text-xs gap-1.5 md:min-h-8 ${showMobileTable ? '' : 'hidden md:inline-flex'}`}
          >
            <Filter className="h-3.5 w-3.5" />
            Filters
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setDenseMode((v) => !v)}
            aria-pressed={denseMode}
            className={`min-h-11 rounded-xl text-xs gap-1.5 md:min-h-8 ${showMobileTable ? '' : 'hidden md:inline-flex'}`}
            title="Wissel tussen compacte Excel-rijen en ruime rijen"
          >
            <Rows3 className="h-3.5 w-3.5" />
            {denseMode ? 'Compact' : 'Ruim'}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" className={`min-h-11 rounded-xl text-xs gap-1.5 md:min-h-8 ${showMobileTable ? '' : 'hidden md:inline-flex'}`}>
                <Columns3 className="h-3.5 w-3.5" />
                Kolommen
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl">
              <DropdownMenuLabel className="text-xs">Zichtbare kolommen</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {ALL_COLUMNS.map((col) => (
                <DropdownMenuCheckboxItem
                  key={col.key}
                  checked={visibleCols[col.key]}
                  onCheckedChange={(checked) =>
                    setVisibleCols((prev) => ({ ...prev, [col.key]: Boolean(checked) }))
                  }
                  className="text-xs"
                >
                  {col.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={isSearchPending}
            className="min-h-11 rounded-xl text-xs gap-1.5 md:min-h-8"
          >
            <Download className="h-3.5 w-3.5" />
            Excel / CSV
          </Button>
        </div>
      </div>

      {/* Toolbar: Search + Quick Dropdown Filters + Bulk Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 p-2.5 rounded-2xl border border-border/70 bg-card shadow-xs min-w-0">
        <div className="grid min-w-0 flex-1 grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <div className="relative col-span-2 min-w-0 sm:min-w-[180px] sm:max-w-sm sm:flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Zoek in alle contacten"
              placeholder="Zoek een contact…"
              className="h-11 rounded-xl pl-8 text-base sm:text-sm md:h-8 md:text-xs"
            />
          </div>

          <select
            aria-label="Filter op status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-2.5 text-sm font-medium sm:w-auto md:h-8 md:text-xs"
          >
            <option value="all">Alle statussen</option>
            {statusOptions.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter op team"
            value={teamFilter}
            onChange={(e) => {
              setTeamFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-2.5 text-sm font-medium sm:w-auto md:h-8 md:text-xs"
          >
            <option value="all">Alle teams</option>
            {teamOptions.map((tm) => (
              <option key={tm} value={tm}>
                {tm}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter op telefoonnummer"
            value={phoneFilter}
            onChange={(e) => {
              setPhoneFilter(e.target.value as 'all' | 'has_phone' | 'no_phone');
              setCurrentPage(1);
            }}
            className="h-11 w-full min-w-0 rounded-xl border border-input bg-background px-2.5 text-sm font-medium sm:w-auto md:h-8 md:text-xs"
          >
            <option value="all">Alle nummers</option>
            <option value="has_phone">Met telefoon</option>
            <option value="no_phone">Zonder telefoon</option>
          </select>

          {hasActiveFilters && (
            <Button
              size="sm"
              variant="ghost"
              onClick={resetAllFilters}
              className="min-h-11 rounded-xl text-xs text-muted-foreground hover:text-foreground gap-1 px-2 md:min-h-8"
            >
              <X className="h-3.5 w-3.5" />
              Wis filters
            </Button>
          )}
        </div>

        {filteredAndSortedContacts.length > pageContacts.length && allVisibleSelected && !allFilteredSelected && !isSearchPending && (
          <Button size="sm" variant="outline" className="min-h-11 md:min-h-8" onClick={selectFilteredContacts}>
            Selecteer alle {filteredAndSortedContacts.length} resultaten
          </Button>
        )}

        {/* Bulk Action Bar when contacts are selected */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-border/50 shrink-0">
            <Badge variant="default" className="text-xs">
              {selectedIds.length} geselecteerd
            </Badge>
            <Button
              size="sm"
              onClick={() => {
                setTargetCallListId(accessibleCallLists[0]?.id || '');
                setNewCallListName('');
                setIsCallListDialogOpen(true);
              }}
              className="min-h-11 rounded-xl text-xs gap-1.5 md:min-h-8"
            >
              <ListChecks className="h-3.5 w-3.5" />
              In bellijst plaatsen
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedIds([])}
              className="min-h-11 rounded-xl text-xs px-2 md:min-h-8"
            >
              Deselecteren
            </Button>
          </div>
        )}
      </div>

      {/* Excel-style Spreadsheet Table */}
      <div ref={resultsRef} className="min-w-0 scroll-mt-20 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs" aria-busy={isSearchPending}>
        {isSearchPending && <p role="status" className="px-3 py-2 text-sm text-muted-foreground">Zoeken…</p>}
        {!showSpreadsheet && (
          <section aria-label="Contactkaarten">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={isSearchPending || pageContacts.length === 0}
                  onChange={toggleSelectAllPage}
                  className="h-5 w-5 shrink-0 accent-primary"
                />
                Selecteer pagina
              </label>
              <Button size="sm" variant="ghost" className="min-h-11" onClick={() => toggleSort('name')} aria-label="Sorteer op naam">
                Naam {renderSortIcon('name')}
              </Button>
            </div>
            {isInitialLoading || pageContacts.length === 0 ? (
              <p role="status" className="px-3 py-8 text-center text-sm text-muted-foreground">
                {isInitialLoading ? 'Contacten laden…' : 'Geen contacten gevonden met de huidige filters.'}
              </p>
            ) : (
              <ul className="divide-y divide-border/70">
                {pageContacts.map((contact) => (
                  <ContactCard
                    key={contact.id}
                    row={rowData.get(contact.id)!}
                    selected={selectedSet.has(contact.id)}
                    onToggle={toggleRowSelection}
                    onOpen={setSelectedContactId}
                  />
                ))}
              </ul>
            )}
          </section>
        )}

        {showSpreadsheet && (
        <div
          role="region"
          aria-label="Schuifbare contacttabel"
          ref={tableScrollRef}
          tabIndex={0}
          className="max-h-[60dvh] min-w-0 max-w-full overflow-auto overscroll-x-contain md:max-h-[68vh]"
        >
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-sm border-b border-border">
              <tr className="divide-x divide-border/70">
                <th className="sticky left-0 z-30 min-w-10 w-10 bg-muted/95 px-2.5 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label="Selecteer alle zichtbare contacten"
                    disabled={isSearchPending || pageContacts.length === 0}
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllPage}
                    className="h-5 w-5 rounded border-border accent-primary cursor-pointer md:h-3.5 md:w-3.5"
                  />
                </th>
                <th className="sticky left-10 z-30 bg-muted/95 min-w-[145px] md:min-w-[200px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="flex items-center gap-1.5 hover:text-foreground"
                  >
                    <span>Naam</span>
                    {renderSortIcon('name')}
                  </button>
                </th>
                {visibleCols.company && (
                  <th className="min-w-[155px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('company')}
                      className="flex items-center gap-1.5 hover:text-foreground"
                    >
                      <span>Bedrijf</span>
                      {renderSortIcon('company')}
                    </button>
                  </th>
                )}
                {visibleCols.title && (
                  <th className="min-w-[130px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('title')}
                      className="flex items-center gap-1.5 hover:text-foreground"
                    >
                      <span>Functie</span>
                      {renderSortIcon('title')}
                    </button>
                  </th>
                )}
                {visibleCols.status && (
                  <th className="min-w-[105px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="flex items-center gap-1.5 hover:text-foreground"
                    >
                      <span>Status</span>
                      {renderSortIcon('status')}
                    </button>
                  </th>
                )}
                {visibleCols.phone && (
                  <th className="min-w-[140px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('phone')}
                      className="flex items-center gap-1.5 hover:text-foreground"
                    >
                      <span>Telefoon</span>
                      {renderSortIcon('phone')}
                    </button>
                  </th>
                )}
                {visibleCols.email && (
                  <th className="min-w-[190px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('email')}
                      className="flex items-center gap-1.5 hover:text-foreground"
                    >
                      <span>E-mail</span>
                      {renderSortIcon('email')}
                    </button>
                  </th>
                )}
                {visibleCols.team && (
                  <th className="min-w-[135px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('team')}
                      className="flex items-center gap-1.5 hover:text-foreground"
                    >
                      <span>Team</span>
                      {renderSortIcon('team')}
                    </button>
                  </th>
                )}
                {visibleCols.source && (
                  <th className="min-w-[125px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Bron
                  </th>
                )}
                {visibleCols.tags && (
                  <th className="min-w-[165px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Tags / VVC
                  </th>
                )}
                {visibleCols.score && (
                  <th className="min-w-[75px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('score')}
                      className="inline-flex items-center gap-1 hover:text-foreground"
                    >
                      <span>Score</span>
                      {renderSortIcon('score')}
                    </button>
                  </th>
                )}
                {visibleCols.ltv && (
                  <th className="min-w-[95px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('ltv')}
                      className="inline-flex items-center gap-1 hover:text-foreground"
                    >
                      <span>Waarde</span>
                      {renderSortIcon('ltv')}
                    </button>
                  </th>
                )}
                {visibleCols.interactions && (
                  <th className="min-w-[90px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('interactions')}
                      className="inline-flex items-center gap-1 hover:text-foreground"
                    >
                      <span>Act.</span>
                      {renderSortIcon('interactions')}
                    </button>
                  </th>
                )}
                {visibleCols.created_at && (
                  <th className="min-w-[110px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => toggleSort('created_at')}
                      className="flex items-center gap-1 hover:text-foreground"
                    >
                      <span>Aangemaakt</span>
                      {renderSortIcon('created_at')}
                    </button>
                  </th>
                )}
                <th className="w-[84px] px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground text-right">
                  Acties
                </th>
              </tr>

              {/* Excel Column Filter Row */}
              {showFilterRow && (
                <tr className="divide-x divide-border/70 bg-background/95 border-t border-border/70">
                  <th className="sticky left-0 z-30 bg-background/95 p-1.5" />
                  <th className="sticky left-10 z-30 bg-background/95 p-1.5">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder="Filter naam..."
                      className="w-full h-7 rounded-md border border-input bg-background px-2 text-[11px] font-normal focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </th>
                  {visibleCols.company && (
                    <th className="p-1.5">
                      <input
                        type="text"
                        value={colCompanyFilter}
                        onChange={(e) => {
                          setColCompanyFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Filter bedrijf..."
                        className="w-full h-7 rounded-md border border-input bg-background px-2 text-[11px] font-normal focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </th>
                  )}
                  {visibleCols.title && (
                    <th className="p-1.5">
                      <input
                        type="text"
                        value={colTitleFilter}
                        onChange={(e) => {
                          setColTitleFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Filter functie..."
                        className="w-full h-7 rounded-md border border-input bg-background px-2 text-[11px] font-normal focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </th>
                  )}
                  {visibleCols.status && (
                    <th className="p-1.5">
                      <select
                        aria-label="Filter kolom op status"
                        value={statusFilter}
                        onChange={(e) => {
                          setStatusFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="w-full h-7 rounded-md border border-input bg-background px-1.5 text-[11px] font-normal"
                      >
                        <option value="all">Alle</option>
                        {statusOptions.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </th>
                  )}
                  {visibleCols.phone && (
                    <th className="p-1.5">
                      <select
                        aria-label="Filter kolom op telefoonnummer"
                        value={phoneFilter}
                        onChange={(e) => {
                          setPhoneFilter(e.target.value as 'all' | 'has_phone' | 'no_phone');
                          setCurrentPage(1);
                        }}
                        className="w-full h-7 rounded-md border border-input bg-background px-1.5 text-[11px] font-normal"
                      >
                        <option value="all">Alle</option>
                        <option value="has_phone">Met nr</option>
                        <option value="no_phone">Zonder</option>
                      </select>
                    </th>
                  )}
                  {visibleCols.email && (
                    <th className="p-1.5">
                      <input
                        type="text"
                        aria-label="Filter kolom op e-mail"
                        value={colEmailFilter}
                        onChange={(e) => {
                          setColEmailFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Filter e-mail..."
                        className="w-full h-7 rounded-md border border-input bg-background px-2 text-[11px] font-normal focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </th>
                  )}
                  {visibleCols.team && (
                    <th className="p-1.5">
                      <select
                        aria-label="Filter kolom op team"
                        value={teamFilter}
                        onChange={(e) => {
                          setTeamFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="w-full h-7 rounded-md border border-input bg-background px-1.5 text-[11px] font-normal"
                      >
                        <option value="all">Alle</option>
                        {teamOptions.map((tm) => (
                          <option key={tm} value={tm}>
                            {tm}
                          </option>
                        ))}
                      </select>
                    </th>
                  )}
                  {visibleCols.source && (
                    <th className="p-1.5">
                      <input
                        type="text"
                        value={colSourceFilter}
                        onChange={(e) => {
                          setColSourceFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Filter bron..."
                        className="w-full h-7 rounded-md border border-input bg-background px-2 text-[11px] font-normal focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </th>
                  )}
                  {visibleCols.tags && (
                    <th className="p-1.5">
                      <input
                        type="text"
                        value={colTagFilter}
                        onChange={(e) => {
                          setColTagFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Filter #tag / vvc..."
                        className="w-full h-7 rounded-md border border-input bg-background px-2 text-[11px] font-normal focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </th>
                  )}
                  {visibleCols.score && <th className="p-1.5" />}
                  {visibleCols.ltv && <th className="p-1.5" />}
                  {visibleCols.interactions && <th className="p-1.5" />}
                  {visibleCols.created_at && <th className="p-1.5" />}
                  <th className="p-1.5" />
                </tr>
              )}
            </thead>

            <tbody className="divide-y divide-border/70">
              {isInitialLoading ? (
                <tr>
                  <td colSpan={15} className="py-12 text-center text-xs text-muted-foreground">
                    Contacten laden...
                  </td>
                </tr>
              ) : pageContacts.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-12 text-center text-xs text-muted-foreground">
                    Geen contacten gevonden met de huidige filters.
                  </td>
                </tr>
              ) : (
                pageContacts.map((contact) => (
                  <ContactSpreadsheetRow
                    key={contact.id}
                    row={rowData.get(contact.id)!}
                    metrics={contactMetricsMap.get(contact.id) ?? EMPTY_METRICS}
                    isSelected={selectedSet.has(contact.id)}
                    visibleCols={visibleCols}
                    cellPad={cellPad}
                    onToggle={toggleRowSelection}
                    onOpen={setSelectedContactId}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
        )}

        {/* Footer Pagination Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 border-t border-border/70 bg-muted/30 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span>
              Rij {filteredAndSortedContacts.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredAndSortedContacts.length)} van{' '}
              <strong className="text-foreground">{filteredAndSortedContacts.length}</strong>
            </span>
            <select
              aria-label="Rijen per pagina"
              value={pageSize}
              onChange={(e) => {
                (desktop ? setDesktopPageSize : setMobilePageSize)(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="h-10 rounded-lg border border-input bg-background px-2 text-sm md:h-7 md:text-xs"
            >
              {desktop ? (
                <>
                  <option value={25}>25 / pag</option>
                  <option value={50}>50 / pag</option>
                  <option value={100}>100 / pag</option>
                  <option value={250}>250 / pag</option>
                </>
              ) : (
                <>
                  <option value={20}>20 / pag</option>
                  <option value={40}>40 / pag</option>
                </>
              )}
            </select>
          </div>

          <div className="flex items-center gap-1 self-end sm:self-auto">
            <Button
              aria-label="Eerste pagina"
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-lg md:h-7 md:w-7"
              disabled={safePage <= 1}
              onClick={() => goToPage(1)}
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              aria-label="Vorige pagina"
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-lg md:h-7 md:w-7"
              disabled={safePage <= 1}
              onClick={() => goToPage(safePage - 1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="px-2 font-medium">
              {safePage} / {totalPages}
            </span>
            <Button
              aria-label="Volgende pagina"
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-lg md:h-7 md:w-7"
              disabled={safePage >= totalPages}
              onClick={() => goToPage(safePage + 1)}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <Button
              aria-label="Laatste pagina"
              variant="outline"
              size="icon"
              className="h-11 w-11 rounded-lg md:h-7 md:w-7"
              disabled={safePage >= totalPages}
              onClick={() => goToPage(totalPages)}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Bulk Add to Call List Dialog */}
      <Dialog open={isCallListDialogOpen} onOpenChange={setIsCallListDialogOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-primary" />
              <span>{selectedIds.length} contact(en) in bellijst plaatsen</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {accessibleCallLists.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="bulk-call-list">Kies bestaande bellijst</Label>
                <select
                  id="bulk-call-list"
                  value={targetCallListId}
                  onChange={(e) => setTargetCallListId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="">-- Kies een bellijst --</option>
                  {accessibleCallLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name} ({list.contact_ids?.length || 0} contacten)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="bulk-new-call-list">Of maak een nieuwe bellijst aan</Label>
              <Input
                id="bulk-new-call-list"
                value={newCallListName}
                onChange={(e) => setNewCallListName(e.target.value)}
                placeholder="bijv. Selectie 360° Overzicht"
                className="rounded-xl"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCallListDialogOpen(false)}
                className="rounded-xl"
              >
                Annuleren
              </Button>
              <Button
                type="button"
                disabled={isSavingCallList || (!newCallListName.trim() && !targetCallListId)}
                onClick={handleBulkAddToCallList}
                className="rounded-xl"
              >
                {isSavingCallList ? 'Opslaan...' : 'Toevoegen'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Contact 360 Slide-Over */}
      <Contact360View
        contactId={selectedContactId}
        isOpen={!!selectedContactId}
        onClose={() => setSelectedContactId(null)}
      />
    </div>
  );
}
