import { handleTwilio } from './twilioApi';
/**
 * CRMos Universal API Core Engine (v2.2.0)
 *
 * Draait identiek op:
 * 1. Cloudflare Pages Functions (`functions/api/[[catchall]].ts` -> https://crmos.one/api/v1/*)
 * 2. Lokale Vite Dev Server (`src/server/vvcApiPlugin.ts` -> http://localhost:5173/api/v1/*)
 *
 * Volledig voorzien van:
 * - CORS & HTTP OPTIONS Preflight (204 No Content, Access-Control-Max-Age: 86400)
 * - Geauthenticeerde Google Cloud Firestore verbinding (`crmosone-dev`)
 * - Slimme Tag-Merging, LOWER(TRIM(email)) deduplicatie & Timestamped Notitie-Historie bij `/api/v1/contacts/upsert`
 * - Gestandaardiseerde JSON foutafhandeling (`{ success: false, error: "..." }`) & `/api/v1/health` (`status: "online"`)
 * - Outbound Webhooks (`CRMos -> InvestBotIQ` & alle 13 partnerbedrijven) bij `candidate.placed` / `deal.won`
 */

import {
  hasFullScope,
  recordInKeyScope,
  resolveApiKeyMeta,
  verifyFirebaseIdToken,
} from './apiAuth';
import type { ApiKeyMeta } from './apiAuth';

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, X-CRMOS-API-KEY, X-API-Key, x-api-key, X-VVC-Token, X-Webhook-Signature, Accept, Origin',
  'Access-Control-Max-Age': '86400',
};

const DEFAULT_PROJECT_ID = 'crmosone-dev';
const DEFAULT_FIREBASE_WEB_API_KEY = 'AIzaSyCsBPKp7i7Cd959bF8hZzTDtV_V_7cI9Xo';
const DEFAULT_AGENT_EMAIL = 'api-agent@crmos.one';

// Runtime environment (Cloudflare Pages env / process.env). Werd voorheen
// hardcoded; secrets komen nu UITSLUITEND uit env:
// - CRMOS_FIREBASE_AGENT_EMAIL / CRMOS_FIREBASE_AGENT_PASSWORD (Firestore service-login)
// - VITE_FIREBASE_API_KEY / FIREBASE_WEB_API_KEY (publieke Firebase web key)
// - CRMOS_API_KEYS_JSON (gehashte master/partner API keys)
let runtimeEnv: Record<string, string | undefined> = {};

// Standaard geregistreerde Ecosysteem Webhooks (kunnen via POST /api/v1/webhooks worden uitgebreid)
export interface WebhookSubscription {
  id: string;
  company: string;
  url: string;
  events: string[];
  secret?: string;
  active: boolean;
  created_at: string;
}

export const DEFAULT_ECOSYSTEM_WEBHOOKS: WebhookSubscription[] = [
  {
    id: 'wh_investbotiq_prod',
    company: 'Investbotiq',
    url: 'https://investbotiq.com/api/webhooks/crmos',
    events: ['candidate.placed', 'candidate.status_changed', 'deal.won', 'deal.stage_changed', 'contact.upserted'],
    active: true,
    created_at: '2026-01-15T09:00:00.000Z',
  },
  {
    id: 'wh_investbotiq_nl',
    company: 'Investbotiq NL',
    url: 'https://investbotiq.nl/api/webhooks/crmos',
    events: ['candidate.placed', 'candidate.status_changed', 'deal.won', 'deal.stage_changed', 'contact.upserted'],
    active: true,
    created_at: '2026-01-15T09:00:00.000Z',
  },
  {
    id: 'wh_vvc_works',
    company: 'vvc (verdienende vrienden club)',
    url: 'https://vvc.works/api/webhooks/crmos',
    events: ['candidate.placed', 'deal.won', 'contact.upserted'],
    active: true,
    created_at: '2026-01-15T09:00:00.000Z',
  },
  {
    id: 'wh_spontiva',
    company: 'spontiva',
    url: 'https://spontiva.nl/api/webhooks/crmos',
    events: ['candidate.placed', 'deal.won'],
    active: true,
    created_at: '2026-01-15T09:00:00.000Z',
  },
];

const BUILTIN_WEBHOOK_IDS = new Set(DEFAULT_ECOSYSTEM_WEBHOOKS.map((w) => w.id));

// Alleen deze hostnames mogen als webhook-target geregistreerd worden (SSRF-bescherming).
const ALLOWED_WEBHOOK_HOSTS = new Set([
  ...DEFAULT_ECOSYSTEM_WEBHOOKS.map((w) => new URL(w.url).hostname),
  'crmos.one',
  'quantuminitium.com',
  'immigratiepunt.nl',
  'boostplug.nl',
  'zheavenzy.com',
  'logs.rent',
  'djobba.works',
  'trustingwork.nl',
  'woningvry.nl',
  'xabiworld.com',
]);

/**
 * Valideert een webhook-doel-URL: verplicht https, geen IP-literals of
 * interne/prive hostnames, en de host moet op de partner-allowlist staan.
 */
export function isAllowedWebhookUrl(rawUrl: string): { ok: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    return { ok: false, reason: 'ongeldige URL' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'alleen https:// webhook URLs zijn toegestaan' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal') ||
    /^[\d.]+$/.test(host) ||
    host.includes(':')
  ) {
    return { ok: false, reason: 'interne hostnames en IP-adressen zijn niet toegestaan' };
  }
  if (!ALLOWED_WEBHOOK_HOSTS.has(host)) {
    return { ok: false, reason: `host ${host} staat niet op de webhook-allowlist` };
  }
  return { ok: true };
}

/** Webhook-velden die veilig naar clients teruggegeven mogen worden (nooit `secret`). */
function publicWebhookView(wh: WebhookSubscription): Record<string, any> {
  return {
    id: wh.id,
    company: wh.company,
    url: wh.url,
    events: wh.events,
    active: wh.active,
    created_at: wh.created_at,
  };
}

function generateWebhookId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID === 'function'
      ? (crypto as any).randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `wh_${Date.now().toString(36)}_${rand}`;
}

function generateWebhookSecret(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID === 'function'
      ? (crypto as any).randomUUID().replace(/-/g, '')
      : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return `whsec_${rand}`;
}

let cachedIdToken: string | null = null;
let cachedTokenExpiry = 0;

export async function getFirebaseAgentIdToken(
  firebaseWebApiKey = runtimeEnv.VITE_FIREBASE_API_KEY ||
    runtimeEnv.FIREBASE_WEB_API_KEY ||
    DEFAULT_FIREBASE_WEB_API_KEY,
  agentEmail = runtimeEnv.CRMOS_FIREBASE_AGENT_EMAIL ||
    runtimeEnv.CRMOS_SERVICE_EMAIL ||
    DEFAULT_AGENT_EMAIL,
  agentPassword = runtimeEnv.CRMOS_FIREBASE_AGENT_PASSWORD ||
    runtimeEnv.CRMOS_SERVICE_PASSWORD ||
    ''
): Promise<string | null> {
  if (!agentPassword) return null;
  if (cachedIdToken && Date.now() < cachedTokenExpiry) {
    return cachedIdToken;
  }
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${firebaseWebApiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: agentEmail,
        password: agentPassword,
        returnSecureToken: true,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { idToken?: string; expiresIn?: string };
      if (data.idToken) {
        cachedIdToken = data.idToken;
        const expiresInSec = Number(data.expiresIn) || 3600;
        cachedTokenExpiry = Date.now() + (expiresInSec - 300) * 1000;
        return cachedIdToken;
      }
    }
  } catch {
    // Fallback
  }
  return null;
}

async function firestoreFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const idToken = await getFirebaseAgentIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  return fetch(url, {
    ...init,
    headers,
  });
}

/**
 * Haalt alle documenten uit een Firestore collectie op (volgt automatisch nextPageToken over pagina's van 300)
 */
async function fetchAllCollectionDocs(
  projectId: string,
  collection: string,
  maxPages = 3
): Promise<any[]> {
  const allDocs: any[] = [];
  let pageToken = '';
  for (let i = 0; i < maxPages; i++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collection}?pageSize=300${tokenParam}`;
    const res = await firestoreFetch(url).catch(() => null);
    if (!res || !res.ok) break;
    const data = (await res.json()) as { documents?: any[]; nextPageToken?: string };
    if (Array.isArray(data.documents)) {
      allDocs.push(...data.documents);
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return allDocs;
}

export function parseFirestoreFields(fields: Record<string, any> = {}): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(fields)) {
    if ('stringValue' in val) result[key] = val.stringValue;
    else if ('integerValue' in val) result[key] = Number(val.integerValue);
    else if ('doubleValue' in val) result[key] = Number(val.doubleValue);
    else if ('booleanValue' in val) result[key] = Boolean(val.booleanValue);
    else if ('timestampValue' in val) result[key] = val.timestampValue;
    else if ('arrayValue' in val) {
      result[key] = (val.arrayValue?.values || []).map((v: any) =>
        v.stringValue ?? v.integerValue ?? v.doubleValue ?? v.booleanValue ?? v
      );
    } else if ('mapValue' in val) {
      result[key] = parseFirestoreFields(val.mapValue?.fields || {});
    }
  }
  return result;
}

export function toFirestoreFields(data: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [key, val] of Object.entries(data)) {
    if (val === undefined || val === null) continue;
    if (typeof val === 'string') {
      fields[key] = { stringValue: val };
    } else if (typeof val === 'number') {
      if (Number.isInteger(val)) {
        fields[key] = { integerValue: val.toString() };
      } else {
        fields[key] = { doubleValue: val };
      }
    } else if (typeof val === 'boolean') {
      fields[key] = { booleanValue: val };
    } else if (Array.isArray(val)) {
      fields[key] = {
        arrayValue: {
          values: val.map((v) => {
            if (typeof v === 'string') return { stringValue: v };
            if (typeof v === 'number')
              return Number.isInteger(v) ? { integerValue: v.toString() } : { doubleValue: v };
            if (typeof v === 'boolean') return { booleanValue: v };
            if (typeof v === 'object' && v !== null) return { mapValue: { fields: toFirestoreFields(v) } };
            return { stringValue: String(v) };
          }),
        },
      };
    } else if (typeof val === 'object') {
      fields[key] = { mapValue: { fields: toFirestoreFields(val) } };
    }
  }
  return fields;
}

export function normalizeContactRecord(id: string, raw: Record<string, any>): Record<string, any> {
  const first_name = raw.first_name || raw.firstName || '';
  const last_name = raw.last_name || raw.lastName || '';
  const email = (raw.email || '').trim().toLowerCase();
  const vvc_tag = raw.vvc_tag || raw.code || '';
  const company = raw.company || raw.company_name || raw.companyName || '';
  const tags = Array.isArray(raw.tags) ? raw.tags : [];
  const company_tags = Array.isArray(raw.company_tags) ? raw.company_tags : [];

  return {
    ...raw,
    id,
    first_name,
    last_name,
    firstName: first_name,
    lastName: last_name,
    email,
    vvc_tag,
    code: vvc_tag,
    company,
    tags,
    company_tags,
  };
}

async function saveToFirestoreRest(
  projectId: string,
  collection: string,
  docId: string,
  data: Record<string, any>,
  userToken?: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const fields = toFirestoreFields(data);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collection}/${encodeURIComponent(
      docId
    )}`;
    const write = userToken ? (target: string, init: RequestInit) => fetch(target, { ...init, headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' } }) : firestoreFetch;
    const res = await write(url, {
      method: 'PATCH',
      body: JSON.stringify({ fields }),
    });

    if (res.ok) {
      return { success: true, data };
    }
    const errText = await res.text();
    return { success: false, error: errText };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Firestore REST write failed' };
  }
}

async function deleteFromFirestoreRest(
  projectId: string,
  collection: string,
  docId: string,
  userToken?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collection}/${encodeURIComponent(
      docId
    )}`;
    const res = userToken ? await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${userToken}` } }) : await firestoreFetch(url, { method: 'DELETE' });
    if (res.ok) {
      return { success: true };
    }
    const errText = await res.text();
    return { success: false, error: errText };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Firestore REST delete failed' };
  }
}

/**
 * Formatteert een timestamp voor de notitie-historie: YYYY-MM-DD HH:mm
 */
function formatNoteTimestamp(date = new Date()): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

/**
 * Voegt een nieuwe notitie met timestamp en bron toe aan de bestaande notitie-historie
 * zonder eerdere notities te overschrijven.
 * Voorbeeld: "[2026-11-09 19:10 via InvestBotIQ]: Sollicitatie op Investor Relations Manager..."
 */
function appendTimestampedNote(
  existingNotes: string | undefined,
  incomingNote: string | undefined,
  sourceLabel: string
): string {
  const prev = (existingNotes || '').trim();
  const next = (incomingNote || '').trim();
  if (!next) return prev;

  // Als de incomingNote zelf al een [YYYY-MM-DD ...] prefix heeft, behoud die, anders voeg toe
  const hasTimestampPrefix = /^\[\d{4}-\d{2}-\d{2}/.test(next);
  const formattedEntry = hasTimestampPrefix
    ? next
    : `[${formatNoteTimestamp()} via ${sourceLabel}]: ${next}`;

  if (!prev) return formattedEntry;
  if (prev.includes(next)) return prev;
  return `${prev}\n${formattedEntry}`;
}

/**
 * Haalt alle actieve webhook-registraties op uit Firestore (`organizations/crmos_webhooks_registry`)
 * gecombineerd met de standaard Ecosysteem Webhooks (InvestBotIQ, VVC, Spontiva).
 */
async function getActiveWebhooks(projectId: string): Promise<WebhookSubscription[]> {
  const map = new Map<string, WebhookSubscription>();
  for (const wh of DEFAULT_ECOSYSTEM_WEBHOOKS) {
    map.set(wh.id, { ...wh });
  }

  // Haal optionele geheimen uit env (bijv. CRMOS_WEBHOOK_SECRETS_JSON: {"wh_investbotiq_prod": "whsec_..."})
  const envSecretsRaw = runtimeEnv.CRMOS_WEBHOOK_SECRETS_JSON || runtimeEnv.WEBHOOK_SECRETS_JSON;
  let envSecrets: Record<string, string> = {};
  if (envSecretsRaw) {
    try {
      envSecrets = JSON.parse(envSecretsRaw);
    } catch {
      envSecrets = {};
    }
  }

  for (const [id, wh] of map.entries()) {
    if (envSecrets[id]) {
      wh.secret = envSecrets[id];
    }
  }

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/organizations/crmos_webhooks_registry`;
    const res = await firestoreFetch(url);
    if (res.ok) {
      const docJson = (await res.json()) as any;
      const flat = parseFirestoreFields(docJson.fields || {});
      if (typeof flat.webhooks_json === 'string') {
        const customList = JSON.parse(flat.webhooks_json) as WebhookSubscription[];
        for (const item of customList) {
          // Opgeslagen entries mogen ingebouwde partner-webhooks nooit overschrijven.
          if (item && item.url && !BUILTIN_WEBHOOK_IDS.has(item.id)) {
            map.set(item.id || item.url, item);
          }
        }
      }
    }
  } catch {
    // Gebruik defaults
  }
  return Array.from(map.values()).filter((w) => w.active !== false);
}

/**
 * Verstuurt Outbound Webhooks naar gekoppelde ecosysteem-bedrijven (zoals InvestBotIQ)
 * wanneer bijv. een kandidaat op `placed`/`hired` wordt gezet of een deal op `won`.
 */
export async function dispatchOutboundWebhooks(
  projectId: string,
  event: string,
  payloadData: Record<string, any>,
  targetCompany?: string
): Promise<{
  event: string;
  dispatched_count: number;
  deliveries: Array<{ id: string; company: string; url: string; status: number | string; ok: boolean }>;
}> {
  const webhooks = await getActiveWebhooks(projectId);
  const matching = webhooks.filter((wh) => {
    const eventMatch = wh.events.includes('*') || wh.events.includes(event);
    if (!eventMatch) return false;
    if (targetCompany) {
      const normTarget = targetCompany.toLowerCase();
      const normWh = wh.company.toLowerCase();
      // Stuur altijd naar InvestBotIQ + het specifieke bedrijf
      return normWh.includes(normTarget) || normTarget.includes(normWh) || normWh.includes('investbotiq');
    }
    return true;
  });

  const timestamp = new Date().toISOString();
  const bodyObj = {
    event,
    timestamp,
    source: 'CRMos Universal Cloud API',
    version: '2.2.0',
    action_required:
      event === 'candidate.placed' || event === 'deal.won'
        ? 'upgrade_account_permissions'
        : 'sync_record',
    data: payloadData,
  };
  const bodyStr = JSON.stringify(bodyObj);

  const deliveries = await Promise.all(
    matching.map(async (wh) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4500);
        const res = await fetch(wh.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CRMOS-Event': event,
            'X-CRMOS-Webhook-Secret': wh.secret || generateWebhookSecret(),
            'User-Agent': 'CRMos-Webhook-Dispatcher/2.2',
          },
          body: bodyStr,
          signal: controller.signal,
        });
        clearTimeout(timeout);
        return {
          id: wh.id,
          company: wh.company,
          url: wh.url,
          status: res.status,
          ok: res.ok,
        };
      } catch (err: any) {
        return {
          id: wh.id,
          company: wh.company,
          url: wh.url,
          status: err?.name === 'AbortError' ? 'timeout' : 'unreachable',
          ok: false,
        };
      }
    })
  );

  // Log de webhook-dispatch ook in crm_activities voor volledige audit trail
  const logId = `wh_log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  await saveToFirestoreRest(projectId, 'crm_activities', logId, {
    id: logId,
    type: 'webhook',
    title: `Outbound Webhook: ${event}`,
    description: `Webhook event "${event}" verstuurd naar ${deliveries.map((d) => d.company).join(', ')}`,
    contact_id: payloadData.contact_id || payloadData.id || '',
    deal_id: payloadData.deal_id || '',
    performed_by: 'CRMos Webhook Engine',
    completed: true,
    date: timestamp,
    org_id: 'default_org',
    created_at: timestamp,
  });

  return {
    event,
    dispatched_count: deliveries.length,
    deliveries,
  };
}

export interface ApiCoreRequest {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  bodyText?: string;
  projectId?: string;
  env?: Record<string, string | undefined>;
}

export interface ApiCoreResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function jsonResponse(status: number, payload: Record<string, any>): ApiCoreResponse {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
    body: JSON.stringify(payload, null, 2),
  };
}

function errorResponse(status: number, errorMessage: string, extra: Record<string, any> = {}): ApiCoreResponse {
  return jsonResponse(status, {
    success: false,
    error: errorMessage,
    message: errorMessage,
    ...extra,
  });
}

function parseJsonBody(rawBody?: string): { ok: true; data: Record<string, any> } | { ok: false; error: string } {
  if (!rawBody || !rawBody.trim()) {
    return { ok: true, data: {} };
  }
  try {
    const parsed = JSON.parse(rawBody);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ok: false, error: 'Validatiefout: JSON body moet een geldig object zijn' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, error: 'Validatiefout: Ongeldige JSON syntax in request body' };
  }
}

// =========================================================================
// WRITE-BEVEILIGING (mass assignment & cross-tenant IDOR)
// - Alleen velden op de allowlist worden uit de request body overgenomen.
// - id, org_id, company/company_name en created_at zijn nooit via de API
//   instelbaar; create-endpoints negeren een meegegeven id en org_id.
// - Bij updates wordt gecontroleerd dat het record bij het bedrijf van de
//   API key hoort (master/admin keys mogen alles).
// =========================================================================

const CONTACT_EDITABLE_FIELDS = [
  'first_name', 'firstName', 'last_name', 'lastName', 'email', 'phone', 'title',
  'status', 'source', 'role', 'role_applied', 'vvc_tag', 'code', 'tags',
  'company_tags', 'notes', 'note', 'message', 'team_id', 'team_name',
  'team_status', 'referred_by_name', 'location', 'deal_model',
  'experience_years', 'skills', 'linkedin', 'website', 'avatar_url',
  'last_contacted_at', 'address', 'city', 'postal_code', 'country',
];

const DEAL_EDITABLE_FIELDS = [
  'name', 'title', 'value', 'currency', 'stage', 'status', 'probability',
  'expected_close_date', 'close_date', 'contact_id', 'contact_email', 'email',
  'notes', 'note', 'description', 'assigned_to', 'owner', 'products',
  'quantity', 'source',
];

const CANDIDATE_EDITABLE_FIELDS = [
  'first_name', 'firstName', 'last_name', 'lastName', 'email', 'phone',
  'status', 'role', 'role_applied', 'job_title', 'deal_model', 'skills',
  'experience_years', 'location', 'source', 'notes', 'note', 'vvc_tag',
  'code', 'tags', 'linkedin', 'cv_url', 'availability', 'salary_expectation',
];

function pickEditableFields(
  body: Record<string, any>,
  allowed: string[]
): Record<string, any> {
  const picked: Record<string, any> = {};
  for (const field of allowed) {
    if (body[field] !== undefined) picked[field] = body[field];
  }
  return picked;
}

function recordCompanyOf(record: Record<string, any>): string {
  return String(record?.company_name || record?.company || '').trim();
}

/**
 * Controleert of de API key records van dit bedrijf mag wijzigen.
 * Zonder geldige key of met een master/admin key geldt geen tenant-beperking
 * (verplichte API-authenticatie wordt door een aparte fix afgedwongen).
 */
function keyCanWriteRecord(keyMeta: any, record: Record<string, any>): boolean {
  if (!keyMeta) return false;
  if (keyMeta.via === 'firebase_auth') return recordInKeyScope(record, keyMeta);
  if (keyMeta.tag === 'ALL' || keyMeta.role === 'super_admin' || keyMeta.role === 'admin') {
    return true;
  }
  const recordCompany = recordCompanyOf(record).toLowerCase();
  if (!recordCompany) return true;
  const keyCompany = String(keyMeta.company || '').toLowerCase();
  const keyTag = String(keyMeta.tag || '').toLowerCase();
  return (
    recordCompany === keyCompany ||
    recordCompany === keyTag ||
    recordCompany.includes(keyTag) ||
    recordCompany.includes(keyCompany) ||
    keyCompany.includes(recordCompany)
  );
}

function tenantForbiddenResponse(
  keyMeta: any,
  record: Record<string, any>
): ApiCoreResponse | null {
  if (!keyCanWriteRecord(keyMeta, record)) {
    return errorResponse(
      403,
      `Geen toegang: deze API key mag geen records van "${recordCompanyOf(record)}" wijzigen`
    );
  }
  return null;
}

/**
 * Universele Request Handler voor alle `/api/v1/*` en `/api/vvc/*` routes
 */
export async function handleCrmosApiRequest(req: ApiCoreRequest): Promise<ApiCoreResponse> {
  const method = (req.method || 'GET').toUpperCase();

  // 1. CORS Preflight: Direct 204 No Content teruggeven
  if (method === 'OPTIONS') {
    return {
      status: 204,
      headers: {
        ...CORS_HEADERS,
      },
      body: '',
    };
  }

  try {
    const parsedUrl = new URL(req.url, 'https://crmos.one');
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';
    const projectId = req.projectId || DEFAULT_PROJECT_ID;
    runtimeEnv = req.env || {};

    // Normalize headers lowercase
    const normHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers || {})) {
      if (v !== undefined) normHeaders[k.toLowerCase()] = v;
    }

    if (pathname.startsWith('/api/twilio/')) {
      const token = /^Bearer (.+)$/i.exec(normHeaders.authorization || '')?.[1] || '';
      return await handleTwilio(pathname.slice('/api/twilio/'.length), method, token, req.bodyText || '', projectId, runtimeEnv);
    }

    const rawKeyHeader =
      normHeaders['x-crmos-api-key'] ||
      normHeaders['x-api-key'] ||
      normHeaders['x-vvc-token'] ||
      normHeaders['authorization'] ||
      parsedUrl.searchParams.get('api_key') ||
      '';
    const apiKey = rawKeyHeader.replace(/^Bearer\s+/i, '').trim();

    // Authenticatie: geldige API key (gehasht, uit env-secret of crm_api_keys)
    // of een geldig Firebase ID-token van een ingelogde CRMos app-gebruiker.
    let keyMeta: ApiKeyMeta | null = await resolveApiKeyMeta(
      apiKey,
      projectId,
      runtimeEnv,
      firestoreFetch,
      parseFirestoreFields
    );
    if (!keyMeta && apiKey) {
      keyMeta = await verifyFirebaseIdToken(
        apiKey,
        runtimeEnv,
        projectId,
        firestoreFetch,
        parseFirestoreFields
      );
    }
    const sourceCompanyLabel = keyMeta
      ? hasFullScope(keyMeta)
        ? 'CRMos Master Agent'
        : keyMeta.company
      : 'Externe Website / Agent';

    // Bedrijf dat de API key afdwingt op nieuwe records (partner-keys kunnen
    // geen records voor een ander bedrijf aanmaken). Master/admin is vrij.
    const enforcedCompany =
      keyMeta && !hasFullScope(keyMeta) ? keyMeta.company : null;

    // =========================================================================
    // 1. DEDICATED HEALTH ENDPOINT (GET /api/v1/health)
    // Geeft zowel op top-level `"status": "online"` terug (voor IQ Bot) als in `data`
    // =========================================================================
    if (pathname === '/api/v1/health' || pathname === '/api/health') {
      const nowIso = new Date().toISOString();
      const fbToken = await getFirebaseAgentIdToken();
      return jsonResponse(200, {
        status: 'online',
        service: 'crmos-api',
        release: runtimeEnv.CF_PAGES_COMMIT_SHA || 'local',
        version: '2.2.0',
        timestamp: nowIso,
        time: nowIso,
        success: true,
        firebase_connected: Boolean(fbToken),
        firebase_project: projectId,
        authenticated_as: keyMeta ? keyMeta.name : 'Public / Ecosystem Guest',
        company_scope: keyMeta ? keyMeta.company : 'ALL',
        capabilities: [
          'read',
          'write',
          'upsert_dedup_merge',
          'timestamped_notes',
          'cors_preflight',
          'outbound_webhooks',
        ],
        data: {
          status: 'online',
          operational: true,
          version: '2.2.0',
          firebase_connected: Boolean(fbToken),
          platform: 'CRMos Multi-Tenant Cloud',
          ecosystem: 'VVC, InvestBotIQ & 13 Partnerbedrijven',
          authenticated_as: keyMeta ? keyMeta.name : 'Public / Ecosystem Guest',
          company_scope: keyMeta ? keyMeta.company : 'ALL',
          timestamp: nowIso,
        },
      });
    }

    // =========================================================================
    // AUTHENTICATIE VEREIST voor alle overige endpoints (401 zonder geldige key/token)
    // =========================================================================
    if (!keyMeta) {
      return errorResponse(
        401,
        'Unauthorized: een geldige API key (X-CRMOS-API-KEY) of Firebase Bearer token is vereist'
      );
    }
    const isFullScope = hasFullScope(keyMeta);
    const userToken = !isFullScope && keyMeta.via === 'firebase_auth' ? apiKey : undefined;

    // =========================================================================
    // 3. UNIVERSELE SPOTLIGHT SEARCH (GET /api/v1/search?q=...)
    // =========================================================================
    if (pathname === '/api/v1/search') {
      const query = (
        parsedUrl.searchParams.get('q') ||
        parsedUrl.searchParams.get('query') ||
        parsedUrl.searchParams.get('email') ||
        ''
      )
        .toLowerCase()
        .trim();

      if (!query) {
        return errorResponse(400, 'Validatiefout: zoekterm parameter ?q=... is verplicht');
      }

      const dealsUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_deals?pageSize=100`;
      const candUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_candidates?pageSize=100`;
      const compUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_companies?pageSize=100`;

      const [rawContactDocs, dealsRes, candRes, compRes] = await Promise.all([
        fetchAllCollectionDocs(projectId, 'crm_contacts', 4),
        firestoreFetch(dealsUrl).catch(() => null),
        firestoreFetch(candUrl).catch(() => null),
        firestoreFetch(compUrl).catch(() => null),
      ]);

      const dealsData = (dealsRes && dealsRes.ok ? await dealsRes.json() : { documents: [] }) as {
        documents?: any[];
      };
      const candData = (candRes && candRes.ok ? await candRes.json() : { documents: [] }) as {
        documents?: any[];
      };
      const compData = (compRes && compRes.ok ? await compRes.json() : { documents: [] }) as {
        documents?: any[];
      };

      const allContacts = rawContactDocs.map((d: any) =>
        normalizeContactRecord(d.name.split('/').pop(), parseFirestoreFields(d.fields || {}))
      );
      const allDeals = (dealsData.documents || []).map((d: any) => ({
        id: d.name.split('/').pop(),
        ...parseFirestoreFields(d.fields || {}),
      }));
      const allCandidates = (candData.documents || []).map((d: any) => ({
        id: d.name.split('/').pop(),
        ...parseFirestoreFields(d.fields || {}),
      }));
      const allCompanies = (compData.documents || []).map((d: any) => ({
        id: d.name.split('/').pop(),
        ...parseFirestoreFields(d.fields || {}),
      }));

      const scopeFilteredContacts = isFullScope
        ? allContacts
        : allContacts.filter((c: any) => recordInKeyScope(c, keyMeta));
      const scopeFilteredDeals = isFullScope
        ? allDeals
        : allDeals.filter((d: any) => recordInKeyScope(d, keyMeta));
      const scopeFilteredCandidates = isFullScope
        ? allCandidates
        : allCandidates.filter((c: any) => recordInKeyScope(c, keyMeta));

      const matchingContacts = scopeFilteredContacts.filter((c: any) => {
        const fullName = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase();
        const email = (c.email || '').toLowerCase();
        const phone = (c.phone || '').toLowerCase();
        const company = (c.company || '').toLowerCase();
        const vvcTag = (c.vvc_tag || '').toLowerCase();
        const teamName = (c.team_name || '').toLowerCase();
        const refBy = (c.referred_by_name || '').toLowerCase();
        const tags = (Array.isArray(c.tags) ? c.tags.join(' ') : '').toLowerCase();
        const companyTags = (Array.isArray(c.company_tags) ? c.company_tags.join(' ') : '').toLowerCase();
        return (
          fullName.includes(query) ||
          email.includes(query) ||
          phone.includes(query) ||
          company.includes(query) ||
          vvcTag.includes(query) ||
          teamName.includes(query) ||
          refBy.includes(query) ||
          tags.includes(query) ||
          companyTags.includes(query)
        );
      });

      const matchingDeals = scopeFilteredDeals.filter((d: any) => {
        const name = (d.name || d.title || '').toLowerCase();
        const comp = (d.company_name || d.company || '').toLowerCase();
        return name.includes(query) || comp.includes(query);
      });

      const matchingCandidates = scopeFilteredCandidates.filter((c: any) => {
        const fullName = `${c.first_name || c.firstName || ''} ${c.last_name || c.lastName || ''}`.toLowerCase();
        const email = (c.email || '').toLowerCase();
        const role = (c.role || c.role_applied || '').toLowerCase();
        const skills = (Array.isArray(c.skills) ? c.skills.join(' ') : '').toLowerCase();
        const vvcTag = (c.vvc_tag || '').toLowerCase();
        return (
          fullName.includes(query) ||
          email.includes(query) ||
          role.includes(query) ||
          skills.includes(query) ||
          vvcTag.includes(query)
        );
      });

      const matchingCompanies = allCompanies.filter((co: any) => {
        if (!isFullScope && !recordInKeyScope(co, keyMeta)) return false;
        const name = (co.name || '').toLowerCase();
        const industry = (co.industry || '').toLowerCase();
        return name.includes(query) || industry.includes(query);
      });

      return jsonResponse(200, {
        success: true,
        query,
        total_matches:
          matchingContacts.length +
          matchingDeals.length +
          matchingCandidates.length +
          matchingCompanies.length,
        results: {
          contacts: matchingContacts,
          deals: matchingDeals,
          candidates: matchingCandidates,
          companies: matchingCompanies,
        },
        data: matchingContacts,
      });
    }

    // =========================================================================
    // 4. VVC LOOKUP & SYNC (GET /api/v1/vvc/lookup?tag=...)
    // =========================================================================
    if (
      pathname === '/api/v1/vvc/lookup' ||
      pathname === '/api/vvc/lookup' ||
      pathname.startsWith('/api/vvc/')
    ) {
      let tag =
        parsedUrl.searchParams.get('tag') ||
        parsedUrl.searchParams.get('vvc_tag') ||
        parsedUrl.searchParams.get('code') ||
        parsedUrl.searchParams.get('email') ||
        '';

      if (!tag && pathname.startsWith('/api/vvc/')) {
        const seg = pathname.replace('/api/vvc/', '').trim();
        if (seg && seg !== 'lookup') tag = decodeURIComponent(seg);
      }

      if (!tag) {
        return errorResponse(400, 'Validatiefout: geef een geldige VVC tag of e-mail op via ?tag=VVC-XXX');
      }

      const cleanTag = tag.trim();
      const lowerTag = cleanTag.toLowerCase();

      // 1. Directe lookup op document ID
      try {
        const directUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_contacts/${encodeURIComponent(cleanTag)}`;
        const directRes = await firestoreFetch(directUrl);
        if (directRes.ok) {
          const docJson = (await directRes.json()) as { fields?: Record<string, any> };
          const flatData = normalizeContactRecord(cleanTag, parseFirestoreFields(docJson.fields || {}));
          if (!isFullScope && !recordInKeyScope(flatData, keyMeta)) {
            return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
          }
          return jsonResponse(200, {
            success: true,
            vvc_tag: flatData.vvc_tag || cleanTag,
            collection: 'crm_contacts',
            data: flatData,
          });
        }
      } catch {
        // Fallback naar scan
      }

      // 2. Scan crm_contacts op vvc_tag, code, email of id
      const rawContactDocs = await fetchAllCollectionDocs(projectId, 'crm_contacts', 4);
      if (rawContactDocs.length > 0) {
        const allContacts = rawContactDocs
          .map((d: any) =>
            normalizeContactRecord(d.name.split('/').pop(), parseFirestoreFields(d.fields || {}))
          )
          .filter((c: any) => isFullScope || recordInKeyScope(c, keyMeta));
        const found = allContacts.find(
          (c: any) =>
            (c.vvc_tag || '').toLowerCase() === lowerTag ||
            (c.code || '').toLowerCase() === lowerTag ||
            (c.id || '').toLowerCase() === lowerTag ||
            (c.email || '').toLowerCase() === lowerTag ||
            (Array.isArray(c.tags) && c.tags.some((t: string) => t.toLowerCase() === lowerTag))
        );
        if (found) {
          return jsonResponse(200, {
            success: true,
            vvc_tag: found.vvc_tag || cleanTag,
            collection: 'crm_contacts',
            data: found,
          });
        }
      }

      return errorResponse(404, `Geen contact/aanmelding gevonden in CRMos voor tag "${cleanTag}"`, {
        vvc_tag: cleanTag,
      });
    }

    // =========================================================================
    // 5. SLIMME CONTACTS UPSERT (POST /api/v1/contacts/upsert)
    // - Match op LOWER(TRIM(email)) (en fallback op vvc_tag)
    // - Tags array-union (bestaande tags + nieuwe tags samenvoegen zonder overschrijven!)
    // - Notities met timestamp toevoegen aan notitie-historie:
    //   "[YYYY-MM-DD HH:mm via InvestBotIQ]: ..."
    // =========================================================================
    if (pathname === '/api/v1/contacts/upsert') {
      if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH') {
        return errorResponse(405, 'Validatiefout: gebruik POST voor /api/v1/contacts/upsert');
      }

      const parsedBody = parseJsonBody(req.bodyText);
      if (!parsedBody.ok) {
        return errorResponse(400, parsedBody.error);
      }
      const payload = parsedBody.data;

      // LOWER(TRIM(email))
      const email = String(payload.email || '').trim().toLowerCase();
      const vvcTag = String(payload.vvc_tag || payload.code || '').trim();

      if (!email && !vvcTag) {
        return errorResponse(400, 'Validatiefout: email is verplicht');
      }

      // Haal bestaande contacten op om op LOWER(TRIM(email)) te matchen
      const rawContactDocs = await fetchAllCollectionDocs(projectId, 'crm_contacts', 4);
      const existingDocs: any[] = rawContactDocs.map((d: any) =>
        normalizeContactRecord(d.name.split('/').pop(), parseFirestoreFields(d.fields || {}))
      );

      const inScopeDocs = isFullScope
        ? existingDocs
        : existingDocs.filter((c: any) => recordInKeyScope(c, keyMeta));
      const match: any = inScopeDocs.find((c: any) => {
        const existingEmail = String(c.email || '').trim().toLowerCase();
        const existingTag = String(c.vvc_tag || c.code || '').trim().toLowerCase();
        if (email && existingEmail && existingEmail === email) return true;
        if (!email && vvcTag && existingTag && existingTag === vvcTag.toLowerCase()) return true;
        return false;
      });

      // Bepaal bron-label voor de notitie-historie (bijv. "InvestBotIQ")
      const noteSource =
        payload.source ||
        payload.company ||
        (keyMeta && keyMeta.company !== 'ALL' ? keyMeta.company : 'InvestBotIQ');

      // Bepaal company_tags en tags (ARRAY-UNION zonder oude tags te wissen!)
      const autoCompanyTag =
        keyMeta && keyMeta.tag && keyMeta.tag !== 'ALL'
          ? `#${String(keyMeta.tag).toLowerCase().replace(/^#/, '')}`
          : null;

      const incomingTagsRaw: string[] = Array.isArray(payload.tags)
        ? payload.tags.map((t: any) => String(t).trim()).filter(Boolean)
        : [];
      const incomingCompanyTagsRaw: string[] = Array.isArray(payload.company_tags)
        ? payload.company_tags.map((t: any) => String(t).trim()).filter(Boolean)
        : [];

      // Haal ook #-tags uit payload.tags zodat company_tags altijd compleet is
      const hashTagsFromTags = incomingTagsRaw.filter((t) => t.startsWith('#'));

      const existingCompanyTags: string[] = Array.isArray(match?.company_tags) ? match.company_tags : [];
      const mergedCompanyTags = Array.from(
        new Set([
          ...existingCompanyTags,
          ...incomingCompanyTagsRaw,
          ...hashTagsFromTags,
          ...(autoCompanyTag ? [autoCompanyTag] : []),
        ])
      ).filter(Boolean);

      const existingTags: string[] = Array.isArray(match?.tags) ? match.tags : [];
      const mergedTags = Array.from(
        new Set([
          ...existingTags,
          ...incomingTagsRaw,
          ...mergedCompanyTags,
        ])
      ).filter(Boolean);

      // Notitie-historie opbouwen met timestamp
      const incomingNoteText =
        payload.notes ||
        payload.note ||
        payload.message ||
        (payload.role_applied ? `Sollicitatie op ${payload.role_applied}` : '');

      const mergedNotes = appendTimestampedNote(match?.notes, incomingNoteText, noteSource);

      const existingNotesHistory: string[] = Array.isArray(match?.notes_history)
        ? match.notes_history
        : match?.notes
        ? [String(match.notes)]
        : [];
      const latestFormattedNote = incomingNoteText
        ? `[${formatNoteTimestamp()} via ${noteSource}]: ${incomingNoteText.trim()}`
        : null;
      const mergedNotesHistory = latestFormattedNote
        ? Array.from(new Set([...existingNotesHistory, latestFormattedNote]))
        : existingNotesHistory;

      if (match) {
        // Tenant-check: een partner-key mag alleen records van het eigen bedrijf wijzigen
        const forbidden = tenantForbiddenResponse(keyMeta, match);
        if (forbidden) return forbidden;

        // UPDATE BESTAAND CONTACT (behoud bestaande velden indien niet meegegeven, merge tags & notes!)
        const firstName = payload.first_name || payload.firstName || match.first_name || '';
        const lastName = payload.last_name || payload.lastName || match.last_name || '';
        const effectiveTag =
          vvcTag || match.vvc_tag || `VVC-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

        const updatedContact = {
          ...match,
          ...pickEditableFields(payload, CONTACT_EDITABLE_FIELDS),
          id: match.id,
          email: email || match.email,
          first_name: firstName,
          last_name: lastName,
          firstName,
          lastName,
          phone: payload.phone || match.phone || '',
          company: match.company || enforcedCompany || sourceCompanyLabel,
          title: payload.title || payload.role_applied || match.title || 'Contact',
          vvc_tag: effectiveTag,
          code: effectiveTag,
          company_tags: mergedCompanyTags,
          tags: mergedTags,
          notes: mergedNotes,
          notes_history: mergedNotesHistory,
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_contacts', match.id, updatedContact, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij bijwerken in CRMos Cloud: ${writeRes.error}`);
        }

        // Automatisch activiteit loggen in crm_activities voor live Firestore feed op het dashboard!
        const updateActId = `act_upsert_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await saveToFirestoreRest(projectId, 'crm_activities', updateActId, {
          id: updateActId,
          org_id: updatedContact.org_id || 'default_org',
          company_name: sourceCompanyLabel,
          type: 'note',
          title: `API Contact Bijgewerkt: ${firstName} ${lastName}`,
          description: incomingNoteText ? `[${sourceCompanyLabel}]: ${incomingNoteText}` : `Contactdossier verrijkt via ${sourceCompanyLabel} API`,
          status: 'completed',
          due_date: new Date().toISOString(),
          completed_at: new Date().toISOString(),
          assigned_to: `${sourceCompanyLabel} Agent`,
          performed_by: `${sourceCompanyLabel} Agent`,
          related_to: {
            type: 'contact',
            id: match.id,
          },
          contact_id: match.id,
          source: noteSource,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).catch((err) => console.warn('Activity logging warning:', err));

        return jsonResponse(200, {
          success: true,
          action: 'updated',
          deduplicated_on: 'email',
          message: `Bestaand contact (${email || match.id}) succesvol samengevoegd (tags & notitie-historie verrijkt)`,
          data: updatedContact,
        });
      } else {
        // CREATE NIEUW CONTACT (id wordt server-side gegenereerd, nooit uit de body)
        const newId = `contact_agt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const effectiveVvcTag =
          vvcTag || `VVC-AGT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const firstName = payload.first_name || payload.firstName || 'Nieuw';
        const lastName = payload.last_name || payload.lastName || 'Contact';
        const finalTags = Array.from(new Set([...mergedTags, effectiveVvcTag])).filter(Boolean);

        const newContact = {
          id: newId,
          first_name: firstName,
          last_name: lastName,
          firstName,
          lastName,
          email,
          phone: payload.phone || '',
          company:
            enforcedCompany || payload.company || 'Onbekend',
          title: payload.title || payload.role_applied || 'Contact',
          status: payload.status || 'lead',
          source: payload.source || noteSource,
          vvc_tag: effectiveVvcTag,
          code: effectiveVvcTag,
          team_id: payload.team_id || 'team_passive_network',
          team_name: payload.team_name || 'Passief Referral Netwerk',
          team_status: payload.team_status || 'passive',
          referred_by_name: payload.referred_by_name || noteSource,
          company_tags: mergedCompanyTags,
          tags: finalTags,
          notes: mergedNotes,
          notes_history: mergedNotesHistory,
          org_id: keyMeta.orgId || 'default_org',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_contacts', newId, newContact, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij aanmaken in CRMos Cloud: ${writeRes.error}`);
        }

        // Automatisch activiteit loggen in crm_activities voor live Firestore feed op het dashboard!
        const createActId = `act_create_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await saveToFirestoreRest(projectId, 'crm_activities', createActId, {
          id: createActId,
          org_id: newContact.org_id || 'default_org',
          company_name: sourceCompanyLabel,
          type: 'note',
          title: `API Nieuw Contact: ${firstName} ${lastName}`,
          description: incomingNoteText ? `[${sourceCompanyLabel}]: ${incomingNoteText}` : `Nieuw contact geregistreerd via ${sourceCompanyLabel} API`,
          status: 'completed',
          due_date: new Date().toISOString(),
          completed_at: new Date().toISOString(),
          assigned_to: `${sourceCompanyLabel} Agent`,
          performed_by: `${sourceCompanyLabel} Agent`,
          related_to: {
            type: 'contact',
            id: newId,
          },
          contact_id: newId,
          source: noteSource,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).catch((err) => console.warn('Activity logging warning:', err));

        return jsonResponse(201, {
          success: true,
          action: 'created',
          message: `Nieuw contact (${email || newId}) succesvol aangemaakt in CRMos`,
          data: newContact,
        });
      }
    }

    // =========================================================================
    // 6. CONTACTS CRUD (GET / POST / PUT / PATCH /api/v1/contacts)
    // =========================================================================
    if (pathname === '/api/v1/contacts' || pathname.startsWith('/api/v1/contacts/')) {
      const contactIdFromPath = pathname.replace('/api/v1/contacts', '').replace(/^\//, '').trim();

      if (method === 'GET') {
        if (contactIdFromPath) {
          const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_contacts/${encodeURIComponent(contactIdFromPath)}`;
          const fbRes = await firestoreFetch(singleUrl);
          if (fbRes.ok) {
            const docJson = (await fbRes.json()) as any;
            const flat = normalizeContactRecord(
              contactIdFromPath,
              parseFirestoreFields(docJson.fields || {})
            );
            if (!isFullScope && !recordInKeyScope(flat, keyMeta)) {
              return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
            }
            return jsonResponse(200, { success: true, data: flat });
          }
          return errorResponse(404, `Contact "${contactIdFromPath}" niet gevonden`);
        }

        const tag = parsedUrl.searchParams.get('tag');
        const companyTag = parsedUrl.searchParams.get('company_tag');
        const emailFilter = (parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
        const teamId = parsedUrl.searchParams.get('team_id');
        const search = (
          parsedUrl.searchParams.get('q') ||
          parsedUrl.searchParams.get('search') ||
          ''
        )
          .toLowerCase()
          .trim();
        const pageSize = Math.min(Number(parsedUrl.searchParams.get('limit')) || 500, 1000);

        const rawContactDocs = await fetchAllCollectionDocs(projectId, 'crm_contacts', 4);
        const contacts = rawContactDocs.map((d: any) =>
          normalizeContactRecord(d.name.split('/').pop(), parseFirestoreFields(d.fields || {}))
        );

        let filtered = contacts;

        if (emailFilter) {
          filtered = filtered.filter((c: any) => (c.email || '').toLowerCase() === emailFilter);
        }

        if (search) {
          filtered = filtered.filter((c: any) => {
            const name = `${c.first_name || ''} ${c.last_name || ''}`.toLowerCase();
            const email = (c.email || '').toLowerCase();
            const comp = (c.company || '').toLowerCase();
            const vTag = (c.vvc_tag || '').toLowerCase();
            const team = (c.team_name || '').toLowerCase();
            const tags = (Array.isArray(c.tags) ? c.tags.join(' ') : '').toLowerCase();
            return (
              name.includes(search) ||
              email.includes(search) ||
              comp.includes(search) ||
              vTag.includes(search) ||
              team.includes(search) ||
              tags.includes(search)
            );
          });
        }

        if (tag) {
          const lowerTag = tag.toLowerCase();
          filtered = filtered.filter(
            (c: any) =>
              (c.vvc_tag || '').toLowerCase() === lowerTag ||
              (c.code || '').toLowerCase() === lowerTag ||
              c.tags?.some((t: string) => t.toLowerCase() === lowerTag)
          );
        }

        if (companyTag) {
          const lowerCompTag = companyTag.toLowerCase();
          filtered = filtered.filter(
            (c: any) =>
              c.company_tags?.some((ct: string) => ct.toLowerCase() === lowerCompTag) ||
              c.tags?.some((t: string) => t.toLowerCase() === lowerCompTag) ||
              (c.company || '').toLowerCase().includes(lowerCompTag.replace(/^#/, ''))
          );
        }

        if (teamId) {
          filtered = filtered.filter((c: any) => c.team_id === teamId);
        }

        if (!isFullScope) {
          filtered = filtered.filter((c: any) => recordInKeyScope(c, keyMeta));
        }

        const sliced = filtered.slice(0, pageSize);

        return jsonResponse(200, {
          success: true,
          count: sliced.length,
          total_available: filtered.length,
          data: sliced,
        });
      }

      if (method === 'POST') {
        // Gebruik dezelfde slimme deduplicatie & tag-merging logica wanneer er een email is meegegeven!
        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const payload = parsedBody.data;

        if (!payload.email && !payload.first_name && !payload.firstName) {
          return errorResponse(400, 'Validatiefout: email of first_name is verplicht');
        }

        // Als email aanwezig is, routeer via slimme upsert zodat er nooit duplicaten ontstaan
        if (payload.email) {
          return handleCrmosApiRequest({
            ...req,
            url: new URL('/api/v1/contacts/upsert', parsedUrl.origin).toString(),
          });
        }

        const newId = `contact_agt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const effectiveVvcTag =
          payload.vvc_tag ||
          payload.code ||
          `VVC-AGT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const noteSource =
          payload.source || (keyMeta && keyMeta.company !== 'ALL' ? keyMeta.company : 'InvestBotIQ');
        const autoCompanyTag =
          keyMeta && keyMeta.tag && keyMeta.tag !== 'ALL' ? `#${keyMeta.tag.toLowerCase()}` : null;
        const inputCompanyTags = Array.isArray(payload.company_tags) ? payload.company_tags : [];
        const company_tags = Array.from(new Set([...inputCompanyTags, autoCompanyTag])).filter(Boolean);
        const inputTags = Array.isArray(payload.tags) ? payload.tags : [];
        const tags = Array.from(new Set([effectiveVvcTag, ...inputTags, ...company_tags])).filter(Boolean);

        const firstName = payload.first_name || payload.firstName || '';
        const lastName = payload.last_name || payload.lastName || '';
        const formattedNotes = appendTimestampedNote('', payload.notes, noteSource);

        const newContact = {
          id: newId,
          first_name: firstName,
          last_name: lastName,
          firstName,
          lastName,
          email: String(payload.email || '').trim().toLowerCase(),
          phone: payload.phone || '',
          company: enforcedCompany || payload.company || sourceCompanyLabel,
          title: payload.title || 'Contact',
          status: payload.status || 'lead',
          source: noteSource,
          vvc_tag: effectiveVvcTag,
          code: effectiveVvcTag,
          team_id: payload.team_id || 'team_passive_network',
          team_name: payload.team_name || 'Passief Referral Netwerk',
          team_status: payload.team_status || 'passive',
          referred_by_name: payload.referred_by_name || noteSource,
          company_tags,
          tags,
          notes: formattedNotes,
          org_id: keyMeta.orgId || 'default_org',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_contacts', newId, newContact, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij opslaan contact: ${writeRes.error}`);
        }

        return jsonResponse(201, {
          success: true,
          action: 'created',
          message: 'Contact succesvol opgeslagen in CRMos',
          data: newContact,
        });
      }

      if (method === 'PUT' || method === 'PATCH') {
        const targetId = contactIdFromPath || parsedUrl.searchParams.get('id');
        if (!targetId) {
          return errorResponse(
            400,
            'Validatiefout: geef een contact ID op via /api/v1/contacts/{id} of ?id=...'
          );
        }

        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const updates = parsedBody.data;

        const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_contacts/${encodeURIComponent(targetId)}`;
        const fbRes = await firestoreFetch(singleUrl);
        if (!fbRes.ok) {
          return errorResponse(404, `Contact "${targetId}" niet gevonden`);
        }
        const existingData: Record<string, any> = parseFirestoreFields(
          ((await fbRes.json()) as any).fields || {}
        );

        // Tenant-check: een partner-key mag alleen records van het eigen bedrijf wijzigen
        const forbidden = tenantForbiddenResponse(
          keyMeta,
          normalizeContactRecord(targetId, existingData)
        );
        if (forbidden) return forbidden;

        if (fbRes.ok && !isFullScope && !recordInKeyScope(existingData, keyMeta)) {
          return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
        }

        // Merge tags & notities bij PATCH i.p.v. blind overschrijven
        const existingTags = Array.isArray(existingData.tags) ? existingData.tags : [];
        const incomingTags = Array.isArray(updates.tags) ? updates.tags : [];
        const mergedTags = Array.from(new Set([...existingTags, ...incomingTags]));

        const existingCompanyTags = Array.isArray(existingData.company_tags) ? existingData.company_tags : [];
        const incomingCompanyTags = Array.isArray(updates.company_tags) ? updates.company_tags : [];
        const mergedCompanyTags = Array.from(new Set([...existingCompanyTags, ...incomingCompanyTags]));

        const noteSource =
          updates.source || (keyMeta && keyMeta.company !== 'ALL' ? keyMeta.company : 'InvestBotIQ');
        const mergedNotes = updates.notes
          ? appendTimestampedNote(existingData.notes, updates.notes, noteSource)
          : existingData.notes || '';

        const merged = normalizeContactRecord(targetId, {
          ...existingData,
          ...pickEditableFields(updates, CONTACT_EDITABLE_FIELDS),
          id: targetId,
          tags: mergedTags,
          company_tags: mergedCompanyTags,
          notes: mergedNotes,
          updated_at: new Date().toISOString(),
        });

        const writeRes = await saveToFirestoreRest(projectId, 'crm_contacts', targetId, merged, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij bijwerken contact: ${writeRes.error}`);
        }

        return jsonResponse(200, {
          success: true,
          action: 'updated',
          message: `Contact ${targetId} succesvol bijgewerkt`,
          data: merged,
        });
      }

      if (method === 'DELETE') {
        const targetId = contactIdFromPath || parsedUrl.searchParams.get('id');
        if (!targetId) {
          return errorResponse(
            400,
            'Validatiefout: geef een contact ID op via /api/v1/contacts/{id} of ?id=...'
          );
        }

        const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_contacts/${encodeURIComponent(targetId)}`;
        const fbRes = await firestoreFetch(singleUrl);
        if (!fbRes.ok) {
          return errorResponse(404, `Contact "${targetId}" niet gevonden`);
        }
        const existingData: Record<string, any> = parseFirestoreFields(
          ((await fbRes.json()) as any).fields || {}
        );
        const normalizedExisting = normalizeContactRecord(targetId, existingData);
        const forbidden = tenantForbiddenResponse(keyMeta, normalizedExisting);
        if (forbidden) return forbidden;
        if (!isFullScope && !recordInKeyScope(normalizedExisting, keyMeta)) {
          return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
        }

        const delRes = await deleteFromFirestoreRest(projectId, 'crm_contacts', targetId, userToken);
        if (!delRes.success) {
          return errorResponse(500, `Fout bij verwijderen contact: ${delRes.error}`);
        }

        return jsonResponse(200, {
          success: true,
          action: 'deleted',
          id: targetId,
          message: `Contact ${targetId} succesvol verwijderd`,
        });
      }
    }

    // =========================================================================
    // 7. DEALS CRUD + AUTOMATISCHE WEBHOOK BIJ DEAL WON (/api/v1/deals)
    // =========================================================================
    if (pathname === '/api/v1/deals' || pathname.startsWith('/api/v1/deals/')) {
      const dealIdFromPath = pathname.replace('/api/v1/deals', '').replace(/^\//, '').trim();

      if (method === 'GET') {
        const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_deals?pageSize=100`;
        const fbRes = await firestoreFetch(firestoreUrl);
        const data = (fbRes.ok ? await fbRes.json() : { documents: [] }) as { documents?: any[] };
        const deals = (data.documents || []).map((d: any) => ({
          id: d.name.split('/').pop(),
          ...parseFirestoreFields(d.fields || {}),
        }));

        const compFilter = parsedUrl.searchParams.get('company');
        let filtered = compFilter
          ? deals.filter((d: any) =>
              (d.company_name || d.company || '').toLowerCase().includes(compFilter.toLowerCase())
            )
          : deals;
        if (!isFullScope) {
          filtered = filtered.filter((d: any) => recordInKeyScope(d, keyMeta));
        }

        return jsonResponse(200, { success: true, count: filtered.length, data: filtered });
      }

      if (method === 'POST') {
        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const payload = parsedBody.data;

        if (!payload.name && !payload.title) {
          return errorResponse(400, 'Validatiefout: deal name of title is verplicht');
        }

        const dealId = `deal_agt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const stage = String(payload.stage || 'lead').toLowerCase();

        const newDeal = {
          id: dealId,
          name: payload.name || payload.title,
          title: payload.title || payload.name,
          value: Number(payload.value) || 0,
          stage,
          company_name: isFullScope
            ? payload.company_name || payload.company || sourceCompanyLabel
            : keyMeta.company,
          contact_id: payload.contact_id || '',
          contact_email: (payload.contact_email || payload.email || '').trim().toLowerCase(),
          probability: Number(payload.probability) || (stage.includes('won') ? 100 : 25),
          expected_close_date:
            payload.expected_close_date || new Date(Date.now() + 30 * 86400000).toISOString(),
          notes: appendTimestampedNote('', payload.notes, sourceCompanyLabel),
          org_id: keyMeta.orgId || 'default_org',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_deals', dealId, newDeal, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij aanmaken deal: ${writeRes.error}`);
        }

        // Automatisch activiteit loggen in crm_activities voor live Firestore dashboard feed
        const dealActId = `act_deal_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await saveToFirestoreRest(projectId, 'crm_activities', dealActId, {
          id: dealActId,
          org_id: newDeal.org_id || 'default_org',
          company_name: sourceCompanyLabel,
          type: 'task',
          title: `API Deal Geregistreerd: ${newDeal.name} (€${newDeal.value.toLocaleString()})`,
          description: `Nieuwe deal in stage "${stage}" via ${sourceCompanyLabel} API`,
          status: 'completed',
          due_date: new Date().toISOString(),
          completed_at: new Date().toISOString(),
          assigned_to: `${sourceCompanyLabel} Agent`,
          performed_by: `${sourceCompanyLabel} Agent`,
          related_to: {
            type: 'deal',
            id: dealId,
          },
          contact_id: newDeal.contact_id || '',
          deal_id: dealId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).catch((err) => console.warn('Activity logging warning:', err));

        // Als de deal direct als 'won' of 'closed-won' binnenkomt, stuur Outbound Webhook!
        let webhookResult = null;
        if (stage === 'won' || stage === 'closed-won' || stage === 'closed_won') {
          webhookResult = await dispatchOutboundWebhooks(
            projectId,
            'deal.won',
            newDeal,
            newDeal.company_name
          );
        }

        return jsonResponse(201, {
          success: true,
          message: 'Deal succesvol geregistreerd in CRMos',
          data: newDeal,
          webhook_dispatched: webhookResult,
        });
      }

      if (method === 'PUT' || method === 'PATCH') {
        const targetId = dealIdFromPath || parsedUrl.searchParams.get('id');
        if (!targetId) {
          return errorResponse(400, 'Validatiefout: geef een deal ID op via /api/v1/deals/{id} of ?id=...');
        }

        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const updates = parsedBody.data;

        const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_deals/${encodeURIComponent(targetId)}`;
        const fbRes = await firestoreFetch(singleUrl);
        if (!fbRes.ok) {
          return errorResponse(404, `Deal "${targetId}" niet gevonden`);
        }
        const existing: Record<string, any> = parseFirestoreFields(
          ((await fbRes.json()) as any).fields || {}
        );

        // Tenant-check: een partner-key mag alleen deals van het eigen bedrijf wijzigen
        const forbidden = tenantForbiddenResponse(keyMeta, existing);
        if (forbidden) return forbidden;

        if (fbRes.ok && !isFullScope && !recordInKeyScope(existing, keyMeta)) {
          return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
        }

        const merged: Record<string, any> = {
          ...existing,
          ...pickEditableFields(updates, DEAL_EDITABLE_FIELDS),
          id: targetId,
          updated_at: new Date().toISOString(),
        };
        const writeRes = await saveToFirestoreRest(projectId, 'crm_deals', targetId, merged, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij bijwerken deal: ${writeRes.error}`);
        }

        // Controleer of de deal van stage is veranderd (bijv. proposal -> won) en stuur Outbound Webhook!
        const newStage = String(merged.stage || '').toLowerCase();
        const isWon = newStage === 'won' || newStage === 'closed-won' || newStage === 'closed_won';
        const webhookEvent = isWon ? 'deal.won' : 'deal.stage_changed';
        const webhookResult = await dispatchOutboundWebhooks(
          projectId,
          webhookEvent,
          merged,
          merged.company_name || merged.company
        );

        return jsonResponse(200, {
          success: true,
          message: `Deal ${targetId} bijgewerkt`,
          data: merged,
          webhook_dispatched: webhookResult,
        });
      }

      if (method === 'DELETE') {
        const targetId = dealIdFromPath || parsedUrl.searchParams.get('id');
        if (!targetId) {
          return errorResponse(400, 'Validatiefout: geef een deal ID op via /api/v1/deals/{id} of ?id=...');
        }

        const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_deals/${encodeURIComponent(targetId)}`;
        const fbRes = await firestoreFetch(singleUrl);
        if (!fbRes.ok) {
          return errorResponse(404, `Deal "${targetId}" niet gevonden`);
        }
        const existing: Record<string, any> = parseFirestoreFields(
          ((await fbRes.json()) as any).fields || {}
        );
        const forbidden = tenantForbiddenResponse(keyMeta, existing);
        if (forbidden) return forbidden;
        if (!isFullScope && !recordInKeyScope(existing, keyMeta)) {
          return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
        }

        const delRes = await deleteFromFirestoreRest(projectId, 'crm_deals', targetId, userToken);
        if (!delRes.success) {
          return errorResponse(500, `Fout bij verwijderen deal: ${delRes.error}`);
        }

        return jsonResponse(200, {
          success: true,
          action: 'deleted',
          id: targetId,
          message: `Deal ${targetId} succesvol verwijderd`,
        });
      }
    }

    // =========================================================================
    // 8. ACTIVITIES / INTERACTION LOGS (/api/v1/activities)
    // =========================================================================
    if (pathname === '/api/v1/activities') {
      if (method === 'GET') {
        const contactId = parsedUrl.searchParams.get('contact_id');
        const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_activities?pageSize=100`;
        const fbRes = await firestoreFetch(firestoreUrl);
        const data = (fbRes.ok ? await fbRes.json() : { documents: [] }) as { documents?: any[] };
        let activities = (data.documents || []).map((d: any) => ({
          id: d.name.split('/').pop(),
          ...parseFirestoreFields(d.fields || {}),
        }));

        if (contactId) {
          activities = activities.filter((a: any) => a.contact_id === contactId);
        }
        if (!isFullScope) {
          activities = activities.filter((a: any) => recordInKeyScope(a, keyMeta));
        }

        return jsonResponse(200, { success: true, count: activities.length, data: activities });
      }

      if (method === 'POST') {
        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const payload = parsedBody.data;

        const actId = `act_agt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const assignedName = payload.assigned_to || payload.performed_by || `${sourceCompanyLabel} Agent`;
        const newActivity = {
          id: actId,
          contact_id: payload.contact_id || '',
          deal_id: payload.deal_id || '',
          type: payload.type || 'note',
          title: payload.title || `API Activiteit: ${sourceCompanyLabel}`,
          description: payload.description || payload.notes || '',
          company_name: enforcedCompany || payload.company_name || sourceCompanyLabel,
          performed_by: payload.performed_by || `${sourceCompanyLabel} Agent`,
          assigned_to: assignedName,
          status: payload.status || (payload.completed === false ? 'pending' : 'completed'),
          completed: payload.completed ?? true,
          due_date: payload.due_date || payload.date || new Date().toISOString(),
          completed_at: payload.completed_at || new Date().toISOString(),
          date: payload.date || new Date().toISOString(),
          related_to: {
            type: payload.deal_id ? 'deal' : 'contact',
            id: payload.contact_id || payload.deal_id || 'api_event',
          },
          org_id: keyMeta.orgId || 'default_org',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_activities', actId, newActivity, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij opslaan activiteit: ${writeRes.error}`);
        }

        return jsonResponse(201, {
          success: true,
          message: 'Activiteit/Gespreksnotitie succesvol gelogd in CRMos',
          data: newActivity,
        });
      }
    }

    // =========================================================================
    // 9. CANDIDATES + AUTOMATISCHE CONTACT UPSERT & WEBHOOK BIJ HIRED/PLACED
    //    (/api/v1/candidates)
    // =========================================================================
    if (pathname === '/api/v1/candidates' || pathname.startsWith('/api/v1/candidates/')) {
      const candidateIdFromPath = pathname.replace('/api/v1/candidates', '').replace(/^\//, '').trim();

      if (method === 'GET') {
        const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_candidates?pageSize=100`;
        const fbRes = await firestoreFetch(firestoreUrl);
        const data = (fbRes.ok ? await fbRes.json() : { documents: [] }) as { documents?: any[] };
        let candidates = (data.documents || []).map((d: any) => ({
          id: d.name.split('/').pop(),
          ...parseFirestoreFields(d.fields || {}),
        }));
        if (!isFullScope) {
          candidates = candidates.filter((c: any) => recordInKeyScope(c, keyMeta));
        }

        return jsonResponse(200, { success: true, count: candidates.length, data: candidates });
      }

      if (method === 'POST') {
        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const candidate = parsedBody.data;

        const email = String(candidate.email || '').trim().toLowerCase();
        if (!email) {
          return errorResponse(400, 'Validatiefout: email is verplicht voor kandidaat-registratie');
        }

        const candId = `cand_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const effectiveVvcTag =
          candidate.vvc_tag || `VVC-CAND-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
        const roleApplied =
          candidate.role || candidate.role_applied || candidate.job_title || 'No Cure No Pay Partner';
        const noteSource =
          candidate.source ||
          candidate.company ||
          (keyMeta && keyMeta.company !== 'ALL' ? keyMeta.company : 'InvestBotIQ');

        const formattedNotes = appendTimestampedNote(
          '',
          candidate.notes || `Sollicitatie op ${roleApplied}`,
          noteSource
        );

        const newCand = {
          id: candId,
          first_name: candidate.first_name || candidate.firstName || '',
          last_name: candidate.last_name || candidate.lastName || '',
          email,
          phone: candidate.phone || '',
          status: candidate.status || 'new',
          role: roleApplied,
          role_applied: roleApplied,
          deal_model: candidate.deal_model || 'no_cure_no_pay',
          skills: Array.isArray(candidate.skills) ? candidate.skills : [],
          experience_years: Number(candidate.experience_years) || 3,
          location: candidate.location || '100% Remote',
          source: noteSource,
          company: isFullScope ? candidate.company || sourceCompanyLabel : keyMeta.company,
          vvc_tag: effectiveVvcTag,
          notes: formattedNotes,
          org_id: keyMeta.orgId || 'default_org',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_candidates', candId, newCand, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij opslaan kandidaat: ${writeRes.error}`);
        }

        // Voer tegelijk een slimme Contact Upsert uit zodat tags (["#careers", "Sollicitant"])
        // en de timestamped notitie ook op het centrale CRM-contact worden samengevoegd!
        const candidateTags = Array.isArray(candidate.tags)
          ? candidate.tags
          : ['#careers', 'Sollicitant', `#${noteSource.toLowerCase().replace(/\s+/g, '_')}`];
        await handleCrmosApiRequest({
          method: 'POST',
          url: 'https://crmos.one/api/v1/contacts/upsert',
          headers: req.headers,
          bodyText: JSON.stringify({
            first_name: newCand.first_name,
            last_name: newCand.last_name,
            email: newCand.email,
            phone: newCand.phone,
            company: newCand.company,
            title: roleApplied,
            vvc_tag: effectiveVvcTag,
            tags: candidateTags,
            notes: candidate.notes || `Sollicitatie op ${roleApplied}`,
            source: noteSource,
          }),
          projectId,
        });

        let webhookResult = null;
        const st = String(newCand.status).toLowerCase();
        if (st === 'placed' || st === 'hired' || st === 'accepted') {
          webhookResult = await dispatchOutboundWebhooks(
            projectId,
            'candidate.placed',
            newCand,
            newCand.company
          );
        }

        return jsonResponse(201, {
          success: true,
          message:
            'Sollicitatie/Kandidaat succesvol geregistreerd in CRMos & gekoppeld aan CRM-contact',
          data: newCand,
          webhook_dispatched: webhookResult,
        });
      }

      if (method === 'PUT' || method === 'PATCH') {
        const targetId = candidateIdFromPath || parsedUrl.searchParams.get('id');
        if (!targetId) {
          return errorResponse(
            400,
            'Validatiefout: geef een kandidaat ID op via /api/v1/candidates/{id} of ?id=...'
          );
        }

        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const updates = parsedBody.data;

        const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_candidates/${encodeURIComponent(targetId)}`;
        const fbRes = await firestoreFetch(singleUrl);
        if (!fbRes.ok) {
          return errorResponse(404, `Kandidaat "${targetId}" niet gevonden`);
        }
        const existing: Record<string, any> = parseFirestoreFields(
          ((await fbRes.json()) as any).fields || {}
        );

        // Tenant-check: een partner-key mag alleen kandidaten van het eigen bedrijf wijzigen
        const forbidden = tenantForbiddenResponse(keyMeta, existing);
        if (forbidden) return forbidden;

        if (fbRes.ok && !isFullScope && !recordInKeyScope(existing, keyMeta)) {
          return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
        }

        const noteSource =
          updates.source || (keyMeta && keyMeta.company !== 'ALL' ? keyMeta.company : 'CRMos Teamleider');
        const mergedNotes = updates.notes
          ? appendTimestampedNote(existing.notes, updates.notes, noteSource)
          : existing.notes || '';

        const merged: Record<string, any> = {
          ...existing,
          ...pickEditableFields(updates, CANDIDATE_EDITABLE_FIELDS),
          id: targetId,
          notes: mergedNotes,
          updated_at: new Date().toISOString(),
        };

        const writeRes = await saveToFirestoreRest(projectId, 'crm_candidates', targetId, merged, userToken);
        if (!writeRes.success) {
          return errorResponse(500, `Fout bij bijwerken kandidaat: ${writeRes.error}`);
        }

        // Outbound Webhook versturen zodra kandidaat op placed / hired / accepted wordt gezet!
        const newStatus = String(merged.status || '').toLowerCase();
        const isPlaced = newStatus === 'placed' || newStatus === 'hired' || newStatus === 'accepted';
        const webhookEvent = isPlaced ? 'candidate.placed' : 'candidate.status_changed';
        const webhookResult = await dispatchOutboundWebhooks(
          projectId,
          webhookEvent,
          merged,
          merged.company || merged.source
        );

        return jsonResponse(200, {
          success: true,
          message: `Kandidaat ${targetId} bijgewerkt${isPlaced ? ' & Outbound Webhook naar ecosysteem verstuurd' : ''}`,
          data: merged,
          webhook_dispatched: webhookResult,
        });
      }

      if (method === 'DELETE') {
        const targetId = candidateIdFromPath || parsedUrl.searchParams.get('id');
        if (!targetId) {
          return errorResponse(
            400,
            'Validatiefout: geef een kandidaat ID op via /api/v1/candidates/{id} of ?id=...'
          );
        }

        const singleUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_candidates/${encodeURIComponent(targetId)}`;
        const fbRes = await firestoreFetch(singleUrl);
        if (!fbRes.ok) {
          return errorResponse(404, `Kandidaat "${targetId}" niet gevonden`);
        }
        const existing: Record<string, any> = parseFirestoreFields(
          ((await fbRes.json()) as any).fields || {}
        );
        const forbidden = tenantForbiddenResponse(keyMeta, existing);
        if (forbidden) return forbidden;
        if (!isFullScope && !recordInKeyScope(existing, keyMeta)) {
          return errorResponse(403, 'Forbidden: dit record valt buiten de scope van deze API key');
        }

        const delRes = await deleteFromFirestoreRest(projectId, 'crm_candidates', targetId, userToken);
        if (!delRes.success) {
          return errorResponse(500, `Fout bij verwijderen kandidaat: ${delRes.error}`);
        }

        return jsonResponse(200, {
          success: true,
          action: 'deleted',
          id: targetId,
          message: `Kandidaat ${targetId} succesvol verwijderd`,
        });
      }
    }

    // =========================================================================
    // 10. OUTBOUND WEBHOOKS BEHEER & DISPATCH (/api/v1/webhooks)
    // =========================================================================
    if (pathname === '/api/v1/webhooks' || pathname.startsWith('/api/v1/webhooks/')) {
      // Webhook-beheer is admin-only: secrets en event-hijack risico.
      if (!keyMeta || (keyMeta.role !== 'admin' && keyMeta.role !== 'super_admin')) {
        return errorResponse(401, 'Niet geautoriseerd: admin API key vereist voor /api/v1/webhooks');
      }

      const subPath = pathname.replace('/api/v1/webhooks', '').replace(/^\//, '').trim();

      // GET /api/v1/webhooks -> toon alle geregistreerde webhooks (alleen interne gebruikers)
      if (method === 'GET') {
        if (keyMeta.role !== 'super_admin' && keyMeta.role !== 'admin' && keyMeta.role !== 'user') {
          return errorResponse(403, 'Forbidden: webhooks inzien vereist een admin of interne gebruiker');
        }
        const hooks = await getActiveWebhooks(projectId);
        return jsonResponse(200, {
          success: true,
          count: hooks.length,
          supported_events: [
            'candidate.placed',
            'candidate.status_changed',
            'deal.won',
            'deal.stage_changed',
            'contact.upserted',
          ],
          data: hooks.map(publicWebhookView),
        });
      }

      // POST /api/v1/webhooks/dispatch of /api/v1/webhooks/test -> Trigger direct een Outbound Webhook!
      if (method === 'POST' && (subPath === 'dispatch' || subPath === 'test')) {
        if (keyMeta.role !== 'super_admin' && keyMeta.role !== 'admin' && keyMeta.role !== 'user') {
          return errorResponse(403, 'Forbidden: webhooks dispatchen vereist een admin of interne gebruiker');
        }
        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const body = parsedBody.data;

        const event = body.event || 'candidate.placed';
        const payloadData = body.data || {
          id: 'cand_demo_investbotiq_01',
          first_name: 'Alex',
          last_name: 'van Dijk',
          email: 'alex.vandijk@investbotiq.com',
          role_applied: 'Investor Relations Manager',
          status: 'placed',
          company: 'Investbotiq',
          upgrade_portal_access: true,
        };

        const dispatchRes = await dispatchOutboundWebhooks(
          projectId,
          event,
          payloadData,
          body.company
        );

        return jsonResponse(200, {
          success: true,
          message: `Outbound webhook "${event}" succesvol uitgevoerd naar ${dispatchRes.dispatched_count} endpoint(s)`,
          ...dispatchRes,
        });
      }

      // POST /api/v1/webhooks -> Registreer een nieuwe webhook URL (bijv. vanuit InvestBotIQ)
      if (method === 'POST') {
        if (keyMeta.role !== 'super_admin' && keyMeta.role !== 'admin' && keyMeta.role !== 'user') {
          return errorResponse(403, 'Forbidden: webhooks registreren vereist een admin of interne gebruiker');
        }
        const parsedBody = parseJsonBody(req.bodyText);
        if (!parsedBody.ok) return errorResponse(400, parsedBody.error);
        const body = parsedBody.data;

        const urlCheck = isAllowedWebhookUrl(body.url || '');
        if (!urlCheck.ok) {
          return errorResponse(400, `Validatiefout: ${urlCheck.reason}`);
        }

        const currentHooks = await getActiveWebhooks(projectId);
        // ID en secret worden server-side gegenereerd; client-input wordt genegeerd
        // zodat ingebouwde partner-webhooks niet overschreven kunnen worden.
        const newHook: WebhookSubscription = {
          id: generateWebhookId(),
          company: isFullScope ? body.company || sourceCompanyLabel : keyMeta.company,
          url: String(body.url).trim(),
          events: Array.isArray(body.events) && body.events.length > 0
            ? body.events
            : ['candidate.placed', 'deal.won', 'contact.upserted'],
          secret: generateWebhookSecret(),
          active: true,
          created_at: new Date().toISOString(),
        };

        const updatedHooks = [
          ...currentHooks.filter(
            (h) => !BUILTIN_WEBHOOK_IDS.has(h.id) && h.url !== newHook.url
          ),
          newHook,
        ];

        await saveToFirestoreRest(projectId, 'organizations', 'crmos_webhooks_registry', {
          id: 'crmos_webhooks_registry',
          name: 'CRMos Outbound Webhooks Registry',
          webhooks_json: JSON.stringify(updatedHooks),
          updated_at: new Date().toISOString(),
        });

        return jsonResponse(201, {
          success: true,
          message: `Webhook endpoint ${newHook.url} succesvol geregistreerd voor events: ${newHook.events.join(', ')}`,
          data: publicWebhookView(newHook),
        });
      }
    }

    // =========================================================================
    // 11. TEAMS (GET /api/v1/teams)
    // =========================================================================
    if (pathname === '/api/v1/teams') {
      if (keyMeta.orgId && keyMeta.orgId !== 'default_org') return jsonResponse(200, { success: true, count: 0, data: [] });
      const regUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/organizations/crmos_ecosystem_registry`;
      const fbRes = await firestoreFetch(regUrl);
      let teams: any[] = [];
      if (fbRes.ok) {
        const docJson = (await fbRes.json()) as any;
        const flat = parseFirestoreFields(docJson.fields || {});
        if (typeof flat.teams_json === 'string') {
          try {
            teams = JSON.parse(flat.teams_json);
          } catch {
            teams = [];
          }
        }
      }

      return jsonResponse(200, { success: true, count: teams.length, data: teams });
    }

    // =========================================================================
    // 12. 13 ECOSYSTEM COMPANIES (GET /api/v1/companies)
    // =========================================================================
    if (pathname === '/api/v1/companies') {
      const compUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_companies?pageSize=100`;
      const fbRes = await firestoreFetch(compUrl);
      const firestoreCompanies = fbRes.ok
        ? (((await fbRes.json()) as any).documents || []).map((d: any) => ({
            id: d.name.split('/').pop(),
            ...parseFirestoreFields(d.fields || {}),
          }))
        : [];

      if (!isFullScope) {
        const scoped = firestoreCompanies.filter((record: Record<string, unknown>) => recordInKeyScope(record, keyMeta));
        return jsonResponse(200, { success: true, count: scoped.length, data: scoped, firestore_companies: scoped, firestore_companies_count: scoped.length });
      }
      return jsonResponse(200, {
        success: true,
        count: 13,
        firestore_companies_count: firestoreCompanies.length,
        data: [
          { id: 'vvc', name: 'vvc (verdienende vrienden club)', tag: 'VVC' },
          { id: 'quantum-initium', name: 'quantum initium', tag: 'QUANTUM_INITIUM' },
          { id: 'immigratiepunt', name: 'immigratiepunt', tag: 'IMMIGRATIEPUNT' },
          { id: 'spontiva', name: 'spontiva', tag: 'SPONTIVA' },
          { id: 'investbotiq', name: 'Investbotiq', tag: 'INVESTBOTIQ' },
          { id: 'boostplug', name: 'boostplug', tag: 'BOOSTPLUG' },
          { id: 'crmos', name: 'crmos', tag: 'CRMOS' },
          { id: 'zheavenzy', name: 'zheavenzy', tag: 'ZHEAVENZY' },
          { id: 'logs-rent', name: 'logs.rent', tag: 'LOGS_RENT' },
          { id: 'djobba-works', name: 'djobba.works', tag: 'DJOBBA_WORKS' },
          { id: 'trusting-work', name: 'trusting work', tag: 'TRUSTING_WORK' },
          { id: 'woningvry', name: 'woningvry', tag: 'WONINGVRY' },
          { id: 'xabi-world', name: 'xabi world', tag: 'XABI_WORLD' },
        ],
        firestore_companies: firestoreCompanies,
      });
    }

    // =========================================================================
    // 13. HUBSPOT SERVER-SIDE PROXY (GET /api/v1/hubspot/<path>?org_id=...)
    // Verifieert de Firebase-sessie van de aanroeper en haalt het HubSpot
    // access-token server-side op uit `crm_integrations/{org}_hubspot`, zodat
    // de token nooit via de browser of een externe CORS-proxy loopt.
    // =========================================================================
    if (pathname === '/api/v1/hubspot' || pathname.startsWith('/api/v1/hubspot/')) {
      if (keyMeta.via !== 'firebase_auth' || !isFullScope) return errorResponse(403, 'Alleen beheerders kunnen HubSpot beheren.');
      if (method !== 'GET') {
        return errorResponse(405, 'Alleen GET requests worden ondersteund op de HubSpot proxy');
      }

      // 1. Sessie-verificatie: Firebase ID token moet geldig zijn
      const idToken = apiKey; // Authorization: Bearer <token> is al genormaliseerd
      if (!idToken) {
        return errorResponse(401, 'Authenticatie vereist: Firebase ID token ontbreekt');
      }
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${DEFAULT_FIREBASE_WEB_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      ).catch(() => null);
      const lookupData = lookupRes && lookupRes.ok ? ((await lookupRes.json()) as any) : null;
      if (!lookupData || !Array.isArray(lookupData.users) || lookupData.users.length === 0) {
        return errorResponse(401, 'Authenticatie mislukt: ongeldige of verlopen Firebase-sessie');
      }

      // 2. HubSpot-token server-side ophalen uit de integratie-config van de org
      const orgId = (parsedUrl.searchParams.get('org_id') || 'default_org').trim();
      const intUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/crm_integrations/${encodeURIComponent(
        `${orgId}_hubspot`
      )}`;
      const intRes = await firestoreFetch(intUrl);
      if (!intRes.ok) {
        return errorResponse(
          404,
          'Geen HubSpot-configuratie gevonden voor deze organisatie. Sla de integratie eerst op in Instellingen.'
        );
      }
      const intDoc = (await intRes.json()) as any;
      const intFlat = parseFirestoreFields(intDoc.fields || {});
      const hsToken = String(intFlat.accessToken || intFlat.access_token || '').trim();
      if (!hsToken) {
        return errorResponse(404, 'HubSpot access token ontbreekt in de opgeslagen configuratie');
      }

      // 3. Proxy naar api.hubapi.com (token blijft server-side)
      const hsPath = pathname.replace(/^\/api\/v1\/hubspot/, '') || '/';
      const upstreamParams = new URLSearchParams(parsedUrl.searchParams);
      upstreamParams.delete('org_id');
      const qs = upstreamParams.toString();
      const upstreamUrl = `https://api.hubapi.com${hsPath}${qs ? `?${qs}` : ''}`;

      const upstream = await fetch(upstreamUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${hsToken}`,
          'Content-Type': 'application/json',
        },
      });
      const upstreamText = await upstream.text();
      return {
        status: upstream.status,
        headers: {
          'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
          ...CORS_HEADERS,
        },
        body: upstreamText,
      };
    }

    return errorResponse(404, `Endpoint ${pathname} niet gevonden in CRMos API v1`);
  } catch (err: unknown) {
    const msg = (err as Error)?.message || 'Interne Server API Fout';
    return errorResponse(500, msg);
  }
}
