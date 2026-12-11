import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { productionFirebaseProjectId } from '../auth/firebaseAuth.js';
import type { ResolvedContactRecord, ServerContactResolver } from '../server.js';

function isDocumentSegment(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    Buffer.byteLength(value, 'utf8') <= 1400 &&
    value === value.trim() &&
    !value.includes('/') &&
    value !== '.' &&
    value !== '..' &&
    !/^__.*__$/.test(value)
  );
}

/**
 * Normalizes a stored CRM phone number into E.164 format.
 * Supports Dutch local numbers (06... / 020...) -> +31... and international +... / 00...
 */
export function normalizePhoneToE164(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\s().-]+/g, '').trim();
  if (!cleaned) return null;

  let candidate = cleaned;
  if (candidate.startsWith('00')) {
    candidate = `+${candidate.slice(2)}`;
  } else if (candidate.startsWith('0') && !candidate.startsWith('00')) {
    // Dutch domestic format (e.g. 0612345678 -> +31612345678)
    candidate = `+31${candidate.slice(1)}`;
  } else if (!candidate.startsWith('+')) {
    candidate = `+${candidate}`;
  }

  return /^\+[1-9]\d{6,14}$/.test(candidate) ? candidate : null;
}

/**
 * Resolves and validates a CRM contact document from Firestore for server-side
 * outbound call authorization. Enforces strict tenant isolation and compliance.
 */
export function resolveContactDocument(
  organizationId: string,
  contactRefId: string,
  data: Record<string, unknown> | undefined
): ResolvedContactRecord | null {
  if (!isDocumentSegment(organizationId) || !isDocumentSegment(contactRefId) || !data) {
    return null;
  }

  const recordOrgId = typeof data.org_id === 'string' ? data.org_id.trim() : '';
  if (!recordOrgId || recordOrgId !== organizationId) {
    return null;
  }

  const phoneE164 =
    normalizePhoneToE164(data.phone_e164) ||
    normalizePhoneToE164(data.phone) ||
    normalizePhoneToE164(data.mobile);

  if (!phoneE164) {
    return null;
  }

  const suppressed =
    data.do_not_call === true ||
    data.opt_out === true ||
    data.dnc === true ||
    data.telephony_blocked === true ||
    data.call_consent === false ||
    data.compliance_approved === false;

  return {
    contactRefId,
    organizationId: recordOrgId,
    phoneE164,
    complianceApproved: !suppressed,
  };
}

export function createProductionContactResolver(
  env: NodeJS.ProcessEnv = process.env
): ServerContactResolver {
  const projectId = productionFirebaseProjectId(env);
  const appName = 'crmos-telephony';
  const existing = getApps().find((app) => app.name === appName);
  if (existing && existing.options.projectId !== projectId) {
    throw new Error('Existing CRMos Firebase app uses an unexpected project.');
  }
  const app = existing ?? initializeApp({ projectId, credential: applicationDefault() }, appName);
  const db = getFirestore(app);

  return async (organizationId, contactRefId) => {
    if (!isDocumentSegment(organizationId) || !isDocumentSegment(contactRefId)) {
      return null;
    }
    const snap = await db.collection('contacts').doc(contactRefId).get();
    if (!snap.exists) return null;
    return resolveContactDocument(
      organizationId,
      contactRefId,
      snap.data() as Record<string, unknown> | undefined
    );
  };
}
