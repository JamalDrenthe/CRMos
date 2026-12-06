import type { ApiCoreResponse } from './crmosApiCore';
import { verifyFirebaseIdToken } from './apiAuth';
import { CORS_HEADERS, getFirebaseAgentIdToken, parseFirestoreFields, toFirestoreFields, isAllowedWebhookUrl } from './crmosApiCore';

const e164 = /^\+[1-9]\d{6,14}$/;
const options = ['enabled', 'accountSid', 'phoneNumber', 'twimlAppSid', 'mcpServerUrl', 'recordingEnabled', 'aiVoiceAgentEnabled', 'webhookUrl'] as const;

function reply(status: number, data: Record<string, unknown>): ApiCoreResponse {
  return { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(data) };
}

function nationalPhone(raw: unknown) {
  return typeof raw === 'string' ? raw.replace(/[\s()-]/g, '').replace(/^00/, '+').replace(/^0/, '+31') : '';
}

export async function handleTwilio(path: string, method: string, token: string, body: string, project: string, env: Record<string, string | undefined>) {
  if (!token || method !== 'POST') return reply(token ? 405 : 401, { message: 'Log in om telefonie te gebruiken.' });
  if (body.length > 12000) return reply(413, { message: 'Verzoek te groot.' });
  let input;
  try { input = JSON.parse(body); } catch { return reply(400, { message: 'Ongeldige aanvraag.' }); }
  if (!input || typeof input !== 'object') return reply(400, { message: 'Ongeldige aanvraag.' });
  const principal = await verifyFirebaseIdToken(token, env, project, url => fetch(url, { headers: { Authorization: `Bearer ${token}` } }), parseFirestoreFields);
  if (!principal) return reply(401, { message: 'Meld je opnieuw aan.' });
  const admin = principal.role === 'super_admin';
  if (!admin && (path !== 'call' || !input.contactId)) return reply(403, { message: 'Onvoldoende rechten voor deze handeling.' });
  const documents = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const userHeaders = { Authorization: `Bearer ${token}` };
  let org = input.orgId;
  let to = nationalPhone(input.to);
  if (path === 'call' && input.contactId) {
    if (typeof input.contactId !== 'string' || /[/]/.test(input.contactId)) return reply(400, { message: 'Ongeldig contact.' });
    const contact = await fetch(`${documents}/crm_contacts/${encodeURIComponent(input.contactId)}`, { headers: userHeaders });
    if (!contact.ok) return reply(403, { message: 'Contact niet beschikbaar.' });
    const record = parseFirestoreFields((await contact.json() as { fields?: Record<string, unknown> }).fields || {});
    org = record.org_id;
    to = nationalPhone(record.phone || record.mobile);
  }
  if (typeof org !== 'string' || !/^[\w-]{1,160}$/.test(org)) return reply(400, { message: 'Kies een organisatie.' });
  const configUrl = `${documents}/organizations/${encodeURIComponent(org)}/integrations/twilio`;
  const credential = admin ? token : await getFirebaseAgentIdToken(env.VITE_FIREBASE_API_KEY, env.CRMOS_FIREBASE_AGENT_EMAIL || env.CRMOS_SERVICE_EMAIL, env.CRMOS_FIREBASE_AGENT_PASSWORD || env.CRMOS_SERVICE_PASSWORD);
  if (!credential) return reply(503, { message: 'Telefonie is tijdelijk niet beschikbaar.' });
  const headers = { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' };
  const existing = await fetch(configUrl, { headers });
  if (!existing.ok && existing.status !== 404) return reply(503, { message: 'Telefonie-instellingen konden niet worden gelezen.' });
  const stored = existing.ok ? parseFirestoreFields((await existing.json() as { fields?: Record<string, unknown> }).fields || {}) : {};
  if (path === 'settings') {
    return reply(200, { ...Object.fromEntries(options.filter(key => key in stored).map(key => [key, stored[key]])), hasToken: Boolean(stored.authToken) });
  }
  if (path === 'save') {
    const data = input.config;
    if (!data || typeof data !== 'object') return reply(400, { message: 'Instellingen ontbreken.' });
    const fields = Object.fromEntries([...options, 'authToken', 'apiKey', 'apiSecret'].filter(key => key in data && (!['authToken', 'apiKey', 'apiSecret'].includes(key) || data[key])).map(key => [key, data[key]]));
    if (data.accountSid !== stored.accountSid && !data.authToken && data.enabled) return reply(400, { message: 'Voer het token van het gekozen account in.' });
    const mask = new URLSearchParams(Object.keys(fields).map((key): [string, string] => ['updateMask.fieldPaths', key]));
    const saved = await fetch(`${configUrl}?${mask}`, { method: 'PATCH', headers, body: JSON.stringify({ fields: toFirestoreFields(fields) }) });
    return reply(saved.ok ? 200 : 503, { success: saved.ok, message: saved.ok ? 'Instellingen opgeslagen.' : 'Opslaan mislukt.' });
  }
  if (path !== 'call' && path !== 'verify') return reply(404, { message: 'Onbekende telefonieactie.' });
  const sid = path === 'verify' ? input.accountSid || stored.accountSid : stored.accountSid;
  const secret = path === 'verify' ? input.authToken || (sid === stored.accountSid && stored.authToken) : stored.authToken;
  if (!/^AC[\da-f]{32}$/i.test(sid || '') || !secret) return reply(409, { message: 'Configureer eerst het Twilio-account bij Integraties.' });
  const account = `https://api.twilio.com/2010-04-01/Accounts/${sid}`;
  const auth = { Authorization: 'Basic ' + btoa(sid + ':' + secret) };
  if (path === 'verify') {
    const verified = await fetch(account + '.json', { headers: auth });
    if (!verified.ok) return reply(422, { valid: false, message: 'Twilio kon het account niet verifiëren.' });
    const data = await verified.json() as { friendly_name?: string; status?: string; type?: string };
    const numbers = await fetch(account + '/IncomingPhoneNumbers.json?PageSize=20', { headers: auth });
    const list = numbers.ok ? (await numbers.json() as { incoming_phone_numbers?: { phone_number: string; friendly_name: string }[] }).incoming_phone_numbers || [] : [];
    return reply(200, { valid: true, friendlyName: data.friendly_name, status: data.status, type: data.type, phoneNumbers: list.map((n: {phone_number: string; friendly_name: string}) => ({phoneNumber: n.phone_number, friendlyName: n.friendly_name})), message: 'Twilio-account geverifieerd.' });
  }
  if (!stored.enabled || !e164.test(to) || !e164.test(stored.phoneNumber || '') || (stored.webhookUrl !== 'https://demo.twilio.com/welcome/voice/' && !isAllowedWebhookUrl(stored.webhookUrl || '').ok)) {
    return reply(422, { message: 'Controleer het telefoonnummer, de afzender en de ingestelde Twilio Voice-webhook.' });
  }
  const parameters = new URLSearchParams({ To: to, From: stored.phoneNumber, Url: stored.webhookUrl, Record: String(stored.recordingEnabled === true) });
  const placed = await fetch(account + '/Calls.json', { method: 'POST', headers: auth, body: parameters });
  const result = await placed.json() as { sid?: string };
  if (!placed.ok || !result.sid) return reply(422, { success: false, message: 'Twilio heeft de oproep geweigerd.' });
  return reply(200, { success: true, callSid: result.sid, message: 'Twilio heeft de belopdracht ontvangen. Registreer na afloop de uitkomst.' });
}
