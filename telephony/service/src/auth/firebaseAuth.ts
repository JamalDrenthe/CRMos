import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { AuthenticatedPrincipal, AuthTokenVerifier } from '../server.js';

const productionFirebaseProject = 'crmosone-dev';

interface VerifiedIdentity {
  uid: string;
  email_verified?: boolean;
  telephony_platform_admin?: unknown;
}

type Entitlement = 'auto_call' | 'recording';
type StoredRecord = Record<string, unknown> | undefined;

interface FirebaseAuthorizationSource {
  verifyIdToken(token: string, checkRevoked: true): Promise<VerifiedIdentity>;
  readAccessRecords(uid: string): Promise<{
    profile: StoredRecord;
    autoCall: StoredRecord;
    recording: StoredRecord;
  }>;
}

const roleMap = new Map<string, AuthenticatedPrincipal['role']>([
  ['admin', 'org_admin'],
  ['manager', 'manager'],
  ['team_leader', 'team_leader'],
  ['agent', 'agent'],
]);

function isDocumentSegment(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 &&
    Buffer.byteLength(value, 'utf8') <= 1400 && value === value.trim() &&
    !value.includes('/') && value !== '.' && value !== '..' && !/^__.*__$/.test(value);
}

function activeAddon(record: StoredRecord, uid: string, service: Entitlement): boolean {
  return record?.uid === uid && record.service === service && record.status === 'active';
}

export function createFirebaseTokenVerifier(source: FirebaseAuthorizationSource): AuthTokenVerifier {
  return async (token) => {
    try {
      // Check signature, project/audience, expiry, user disablement and revocation via Firebase Admin.
      const identity = await source.verifyIdToken(token, true);
      if (identity.email_verified !== true || !isDocumentSegment(identity.uid)) return null;

      // CRMos profiles supply organization and role; browser-selected organizations or
      // generic claims never grant tenant privileges. Only explicit platform authority can drain.
      const { profile, autoCall, recording } = await source.readAccessRecords(identity.uid);
      if (!profile || !isDocumentSegment(profile.org_id)) return null;
      const profileRole = typeof profile.role === 'string' ? roleMap.get(profile.role) : undefined;
      if (!profileRole) return null;
      const role = identity.telephony_platform_admin === true ? 'platform_admin' : profileRole;

      // Match the protected account_addons schema and enforce the recording prerequisite.
      // No automatic entitlement from profile fields, UI settings, or generic admin status.
      const entitlements: Entitlement[] = [];
      if (activeAddon(autoCall, identity.uid, 'auto_call')) {
        entitlements.push('auto_call');
        if (activeAddon(recording, identity.uid, 'recording')) entitlements.push('recording');
      }
      return { uid: identity.uid, organizationId: profile.org_id, role, entitlements };
    } catch {
      // Verification/read failures must never fall back to a decoded token or client claims.
      return null;
    }
  };
}

export function productionFirebaseProjectId(env: NodeJS.ProcessEnv): string {
  if (env.FIREBASE_AUTH_EMULATOR_HOST !== undefined || env.FIRESTORE_EMULATOR_HOST !== undefined) {
    throw new Error('Firebase emulator configuration is not permitted in production.');
  }
  if (env.FIREBASE_PROJECT_ID !== productionFirebaseProject) {
    throw new Error('FIREBASE_PROJECT_ID must identify the existing CRMos Firebase project (crmosone-dev).');
  }
  return productionFirebaseProject;
}

export function createProductionFirebaseTokenVerifier(
  env: NodeJS.ProcessEnv = process.env,
): AuthTokenVerifier {
  const projectId = productionFirebaseProjectId(env);
  const appName = 'crmos-telephony';
  const existing = getApps().find((app) => app.name === appName);
  if (existing && existing.options.projectId !== projectId) {
    throw new Error('Existing CRMos Firebase app uses an unexpected project.');
  }
  const app = existing ?? initializeApp({ projectId, credential: applicationDefault() }, appName);
  const auth = getAuth(app);
  const db = getFirestore(app);

  return createFirebaseTokenVerifier({
    verifyIdToken: (token, checkRevoked) => auth.verifyIdToken(token, checkRevoked),
    async readAccessRecords(uid) {
      const [profile, autoCall, recording] = await db.getAll(
        db.collection('users').doc(uid),
        db.collection('account_addons').doc(uid + '_auto_call'),
        db.collection('account_addons').doc(uid + '_recording'),
      );
      return { profile: profile.data(), autoCall: autoCall.data(), recording: recording.data() };
    },
  });
}
