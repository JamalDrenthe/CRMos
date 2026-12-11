import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  connectAuthEmulator,
  signInWithPopup, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut, 
  onAuthStateChanged,
  sendPasswordResetEmail,
  type User as FirebaseUser 
} from 'firebase/auth';
import { 
  getFirestore, 
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc, 
  getDoc,
  getDocFromServer,
  setDoc, 
  updateDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  connectFirestoreEmulator,
  type Unsubscribe
} from 'firebase/firestore';
import type { User, Organization } from '@/types';
import {
  CORE_PARTNER_OPTIONS,
  formatCompanyTag,
  isCoreEcosystemCompany,
  SUPER_ADMIN_EMAILS,
} from '@/lib/companyAccess';

// Environment configuration for Firebase
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCsBPKp7i7Cd959bF8hZzTDtV_V_7cI9Xo',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'crmosone-dev.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'crmosone-dev',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'crmosone-dev.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '560657459503',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:560657459503:web:cafda0014c240cdc7099da',
};

export const isFirebaseConfigured = (): boolean => {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.apiKey !== 'YOUR_API_KEY'
  );
};

// Initialize Firebase App singleton
export const app = !getApps().length 
  ? initializeApp(
      isFirebaseConfigured() 
        ? firebaseConfig 
        : {
            apiKey: 'AIzaSyCsBPKp7i7Cd959bF8hZzTDtV_V_7cI9Xo',
            authDomain: 'crmosone-dev.firebaseapp.com',
            projectId: 'crmosone-dev',
            storageBucket: 'crmosone-dev.firebasestorage.app',
            messagingSenderId: '560657459503',
            appId: '1:560657459503:web:cafda0014c240cdc7099da',
          }
    )
  : getApp();

export const auth = getAuth(app);

// Initialize Cloud Firestore with multi-tab IndexedDB offline persistence
function createFirestoreInstance() {
  if (typeof window === 'undefined') {
    return getFirestore(app);
  }
  try {
    return initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    // Fallback if already initialized (HMR or dev server reload)
    return getFirestore(app);
  }
}

export const db = createFirestoreInstance();

if (import.meta.env.DEV && firebaseConfig.projectId === 'demo-crmos' && import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9198', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8186);
}

/**
 * Checks whether the browser is currently online
 */
export const isOnline = (): boolean => {
  if (typeof navigator !== 'undefined') {
    return navigator.onLine;
  }
  return true;
};

/**
 * Subscribes to online/offline connectivity changes
 */
export const onConnectivityChange = (callback: (online: boolean) => void): (() => void) => {
  if (typeof window === 'undefined') return () => {};
  const handleOnline = () => callback(true);
  const handleOffline = () => callback(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
};

// Google Auth Provider
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export interface AccessRequest {
  id: string;
  reference_code?: string;
  plan_id?: string;
  name: string;
  job_title?: string;
  email: string;
  phone?: string;
  company_name: string;
  website?: string;
  industry?: string;
  company_size?: string;
  kvk_number?: string;
  country?: string;
  seat_count?: string;
  departments?: string[];
  modules?: string[];
  current_crm?: string;
  timeline?: string;
  subdomain?: string;
  workspace_url?: string;
  data_region?: string;
  integrations?: string[];
  needs_migration?: boolean;
  migration_volume?: string;
  migration_method?: string;
  security_requirements?: string[];
  onboarding_type?: string;
  preferred_day?: string;
  preferred_time?: string;
  role_requested?: string;
  motivation?: string;
  referral_source?: string;
  accept_updates?: boolean;
  language?: 'nl' | 'en';
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
  updated_at?: string;
}

export interface SubmitAccessRequestInput {
  name: string;
  email: string;
  companyName: string;
  referenceCode?: string;
  planId?: string;
  roleRequested?: string;
  motivation?: string;
  jobTitle?: string;
  phone?: string;
  website?: string;
  industry?: string;
  companySize?: string;
  kvkNumber?: string;
  country?: string;
  seatCount?: string;
  departments?: string[];
  modules?: string[];
  currentCrm?: string;
  timeline?: string;
  subdomain?: string;
  workspaceUrl?: string;
  dataRegion?: string;
  integrations?: string[];
  needsMigration?: boolean;
  migrationVolume?: string;
  migrationMethod?: string;
  securityRequirements?: string[];
  onboardingType?: string;
  preferredDay?: string;
  preferredTime?: string;
  referralSource?: string;
  acceptUpdates?: boolean;
  language?: 'nl' | 'en';
}

/**
 * Normaliseert een e-mailadres naar een veilig Firestore document-ID voor crm_access_requests.
 */
export function getAccessRequestDocId(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Genereert een referentiecode voor een nieuwe toegangsaanvraag (bijv. CRMOS-2026-4821).
 */
export function generateAccessRequestReference(now = new Date()): string {
  const year = now.getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `CRMOS-${year}-${suffix}`;
}

/**
 * Dient een (4-staps) toegangsaanvraag in voor CRMos (publiek beschikbaar op /register).
 */
export async function submitAccessRequest(params: SubmitAccessRequestInput): Promise<AccessRequest> {
  const normalizedEmail = getAccessRequestDocId(params.email);
  const now = new Date().toISOString();
  const refCode = params.referenceCode?.trim() || generateAccessRequestReference();

  const trimOrOmit = (val?: string, maxLen = 120): string | undefined => {
    const t = val?.trim();
    return t ? t.slice(0, maxLen) : undefined;
  };
  const listOrOmit = (arr?: string[], maxItems = 12): string[] | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const cleaned = arr.map((v) => v.trim()).filter(Boolean).slice(0, maxItems);
    return cleaned.length > 0 ? cleaned : undefined;
  };

  const rawPayload: Record<string, unknown> = {
    id: normalizedEmail,
    reference_code: trimOrOmit(refCode, 40),
    name: params.name.trim().slice(0, 119),
    email: normalizedEmail,
    company_name: params.companyName.trim().slice(0, 119),
    ...(params.planId && ['starter', 'pro', 'enterprise'].includes(params.planId)
      ? { plan_id: params.planId }
      : {}),
    role_requested: trimOrOmit(params.roleRequested || 'agent', 40),
    motivation: (params.motivation?.trim() || '').slice(0, 1000),
    job_title: trimOrOmit(params.jobTitle, 120),
    phone: trimOrOmit(params.phone, 40),
    website: trimOrOmit(params.website, 255),
    industry: trimOrOmit(params.industry, 120),
    company_size: trimOrOmit(params.companySize, 80),
    kvk_number: trimOrOmit(params.kvkNumber, 60),
    country: trimOrOmit(params.country, 80),
    seat_count: trimOrOmit(params.seatCount, 60),
    departments: listOrOmit(params.departments, 12),
    modules: listOrOmit(params.modules, 12),
    current_crm: trimOrOmit(params.currentCrm, 100),
    timeline: trimOrOmit(params.timeline, 100),
    subdomain: trimOrOmit(params.subdomain, 40),
    workspace_url: trimOrOmit(params.workspaceUrl, 120),
    data_region: trimOrOmit(params.dataRegion, 100),
    integrations: listOrOmit(params.integrations, 16),
    ...(typeof params.needsMigration === 'boolean' ? { needs_migration: params.needsMigration } : {}),
    migration_volume: params.needsMigration ? trimOrOmit(params.migrationVolume, 80) : undefined,
    migration_method: params.needsMigration ? trimOrOmit(params.migrationMethod, 100) : undefined,
    security_requirements: listOrOmit(params.securityRequirements, 10),
    onboarding_type: trimOrOmit(params.onboardingType, 120),
    preferred_day: trimOrOmit(params.preferredDay, 60),
    preferred_time: trimOrOmit(params.preferredTime, 60),
    referral_source: trimOrOmit(params.referralSource, 100),
    ...(typeof params.acceptUpdates === 'boolean' ? { accept_updates: params.acceptUpdates } : {}),
    ...(params.language === 'nl' || params.language === 'en' ? { language: params.language } : {}),
    status: 'pending',
    created_at: now,
    updated_at: now,
  };

  const payload = Object.fromEntries(
    Object.entries(rawPayload).filter(([, value]) => value !== undefined)
  ) as unknown as AccessRequest;

  if (isFirebaseConfigured()) {
    const reqRef = doc(db, 'crm_access_requests', normalizedEmail);
    await setDoc(reqRef, {
      ...payload,
      _firestore_timestamp: serverTimestamp(),
    });
  }

  return payload;
}

/**
 * Controleert de status van een toegangsaanvraag op basis van e-mailadres.
 */
export async function getAccessRequestStatus(email: string): Promise<AccessRequest | null> {
  if (!isFirebaseConfigured()) return null;
  const normalizedEmail = getAccessRequestDocId(email);
  const snap = await getDoc(doc(db, 'crm_access_requests', normalizedEmail));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as Omit<AccessRequest, 'id'>) };
}

/**
 * Real-time lijst van toegangsaanvragen (alleen voor Super Admin).
 */
export function subscribeToAccessRequests(
  callback: (requests: AccessRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured()) return () => {};
  const q = query(collection(db, 'crm_access_requests'), orderBy('created_at', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AccessRequest, 'id'>) }));
      callback(items);
    },
    (err) => {
      console.warn('Real-time access requests subscription fout:', err);
      onError?.(err);
    }
  );
}

/**
 * Synchroniseert een toegangsaanvraag naar het Admin CRM (crm_companies & crm_contacts onder default_org).
 */
export async function syncAccessRequestToAdminCRM(req: AccessRequest): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const now = new Date().toISOString();
  const safeSlug = req.email.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
  const companySlug = (req.subdomain || req.company_name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);

  const companyId = `comp_req_${companySlug || safeSlug}`;
  const contactId = `contact_req_${safeSlug}`;
  const companyTag = formatCompanyTag(req.company_name || 'CRMos Klant');
  const nameParts = req.name.trim().split(/\s+/);
  const firstName = nameParts[0] || req.name;
  const lastName = nameParts.slice(1).join(' ') || '';
  const domainFromEmail = req.email.split('@')[1] || '';

  await Promise.all([
    setDoc(
      doc(db, 'crm_companies', companyId),
      {
        id: companyId,
        name: req.company_name,
        company_name: req.company_name,
        company_tag: companyTag,
        company_tags: [companyTag, '#crmos-aanvraag'].filter(Boolean),
        domain: domainFromEmail,
        ...(req.website ? { website: req.website } : {}),
        industry: req.industry || 'B2B Klant',
        size: req.company_size || req.seat_count || '1-25',
        ...(req.phone ? { phone: req.phone } : {}),
        ...(req.country ? { address: { street: '', postal_code: '', city: '', country: req.country } } : {}),
        org_id: 'default_org',
        is_crmos_core: false,
        allowed_companies: ['CRMos', req.company_name],
        custom_fields: {
          reference_code: req.reference_code || '',
          kvk_number: req.kvk_number || '',
          workspace_url: req.workspace_url || '',
          data_region: req.data_region || '',
          seat_count: req.seat_count || '',
          departments: (req.departments || []).join(', '),
          modules: (req.modules || []).join(', '),
          integrations: (req.integrations || []).join(', '),
          current_crm: req.current_crm || '',
          timeline: req.timeline || '',
          security_requirements: (req.security_requirements || []).join(', '),
          onboarding_type: req.onboarding_type || '',
        },
        created_at: req.created_at || now,
        updated_at: now,
        _firestore_timestamp: serverTimestamp(),
      },
      { merge: true }
    ),
    setDoc(
      doc(db, 'crm_contacts', contactId),
      {
        id: contactId,
        first_name: firstName,
        last_name: lastName,
        email: req.email,
        ...(req.phone ? { phone: req.phone } : {}),
        company: req.company_name,
        company_id: companyId,
        company_name: req.company_name,
        title: req.job_title || 'Beheerder',
        status: req.status === 'approved' ? 'customer' : 'lead',
        source: 'CRMos Toegangsaanvraag',
        score: req.status === 'approved' ? 95 : 80,
        company_tags: [companyTag, '#crmos-aanvraag'].filter(Boolean),
        tags: Array.from(
          new Set(
            [
              'Toegangsaanvraag',
              req.status === 'approved' ? 'Goedgekeurd' : 'In beoordeling',
              companyTag,
              req.seat_count,
              req.onboarding_type,
            ].filter((t): t is string => Boolean(t))
          )
        ),
        notes: [
          req.reference_code ? `Ref: ${req.reference_code}` : '',
          req.workspace_url ? `Workspace: ${req.workspace_url} (${req.data_region || 'EU'})` : '',
          req.modules?.length ? `Modules: ${req.modules.join(', ')}` : '',
          req.integrations?.length ? `Integraties: ${req.integrations.join(', ')}` : '',
          req.onboarding_type
            ? `Onboarding: ${req.onboarding_type}${req.preferred_day ? ` (${req.preferred_day} ${req.preferred_time || ''})` : ''}`
            : '',
          req.motivation ? `Toelichting: ${req.motivation}` : '',
        ]
          .filter(Boolean)
          .join(' | '),
        org_id: 'default_org',
        allowed_companies: ['CRMos', req.company_name],
        custom_fields: {
          access_request_id: req.id,
          reference_code: req.reference_code || '',
          workspace_url: req.workspace_url || '',
          onboarding_type: req.onboarding_type || '',
        },
        created_at: req.created_at || now,
        updated_at: now,
        _firestore_timestamp: serverTimestamp(),
      },
      { merge: true }
    ),
  ]);
}

/**
 * Keurt een toegangsaanvraag goed of af (alleen voor Super Admin) en synchroniseert bij goedkeuring met het Admin CRM.
 */
export async function reviewAccessRequest(
  requestId: string,
  status: 'approved' | 'rejected',
  reviewedBy: string,
  requestData?: AccessRequest
): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const now = new Date().toISOString();
  await updateDoc(doc(db, 'crm_access_requests', requestId), {
    status,
    reviewed_by: reviewedBy,
    reviewed_at: now,
    updated_at: now,
  });

  if (status === 'approved' && requestData) {
    try {
      await syncAccessRequestToAdminCRM({ ...requestData, status: 'approved' });
    } catch (err) {
      console.warn('Kon goedgekeurde aanvraag niet naar Admin CRM kopiëren:', err);
    }
  }
}

/**
 * Sign in using Google Popup (exclusief voor Jamal / platformbeheerder)
 */
export async function signInWithGoogle(): Promise<{ user: User; org: Organization }> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase is nog niet geconfigureerd. Voeg je Firebase configuratiesleutels toe aan het .env bestand.'
    );
  }

  const result = await signInWithPopup(auth, googleProvider);
  const fbUser = result.user;
  const emailLower = fbUser.email?.trim().toLowerCase() || '';

  if (!SUPER_ADMIN_EMAILS.has(emailLower)) {
    await signOut(auth);
    throw new Error(
      'De Gmail/Google-integratie is uitsluitend voor de beheerder (Jamal). Log in met je zakelijke e-mailadres en wachtwoord of dien een toegangsaanvraag in.'
    );
  }

  return await syncFirebaseUserWithFirestore(fbUser);
}

/**
 * Register with Email and Password (alleen nadat een aanvraag is goedgekeurd door Jamal)
 */
export async function registerWithEmailPassword(
  email: string,
  password: string
): Promise<void> {
  const normalizedEmail = getAccessRequestDocId(email);
  try {
    await getDocFromServer(doc(db, 'crm_activation_checks', normalizedEmail));
  } catch (error) {
    if ((error as { code?: string }).code === 'permission-denied') {
      throw new Error('Activeren is mogelijk zodra je aanvraag is goedgekeurd.');
    }
    throw error;
  }
  const { user } = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  try {
    await sendEmailVerification(user);
  } finally {
    await signOut(auth);
  }
}

/**
 * Sign in using Email and Password
 */
export async function loginWithEmailPassword(
  email: string,
  password: string
): Promise<{ user: User; org: Organization }> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase is nog niet geconfigureerd. Voeg je Firebase configuratiesleutels toe aan het .env bestand.'
    );
  }

  const credential = await signInWithEmailAndPassword(auth, email, password);
  try {
    return await syncFirebaseUserWithFirestore(credential.user);
  } catch (error) {
    try {
      if (error instanceof VerificationRequired) await sendEmailVerification(credential.user);
    } finally {
      await signOut(auth);
    }
    throw error;
  }
}

/**
 * Sign out current user
 */
export async function logoutFirebase(): Promise<void> {
  if (isFirebaseConfigured()) {
    await signOut(auth);
  }
}

/**
 * Synchronize Firebase User profile into Firestore users and organizations collections
 */
class VerificationRequired extends Error {}

const inFlightUserSyncs = new Map<string, Promise<{ user: User; org: Organization }>>();

export async function syncFirebaseUserWithFirestore(
  fbUser: FirebaseUser
): Promise<{ user: User; org: Organization }> {
  const existingSync = inFlightUserSyncs.get(fbUser.uid);
  if (existingSync) {
    return existingSync;
  }

  const syncPromise = performSyncFirebaseUserWithFirestore(fbUser).finally(() => {
    inFlightUserSyncs.delete(fbUser.uid);
  });
  inFlightUserSyncs.set(fbUser.uid, syncPromise);
  return syncPromise;
}

async function performSyncFirebaseUserWithFirestore(
  fbUser: FirebaseUser
): Promise<{ user: User; org: Organization }> {
  const userRef = doc(db, 'users', fbUser.uid);
  const tokenResult = await fbUser.getIdTokenResult();
  const trustedClaims = tokenResult.claims;

  // Profile fields are client-readable, not an authority. Elevated access comes
  // only from Firebase custom claims or the explicitly trusted owner accounts.
  const emailLower = fbUser.email?.trim().toLowerCase() || '';
  const isSuperAdmin =
    (fbUser.emailVerified && SUPER_ADMIN_EMAILS.has(emailLower)) ||
    trustedClaims.is_super_admin === true ||
    trustedClaims.admin === true;

  if (SUPER_ADMIN_EMAILS.has(emailLower) && !isSuperAdmin) {
    throw new VerificationRequired('Bevestig je e-mailadres via de verificatiemail en log opnieuw in.');
  }

  const userSnap = await getDocFromServer(userRef);
  const userDocExists = userSnap.exists();
  const existingUserData: Record<string, unknown> = userSnap.data() || {};

  let approval: AccessRequest | null = null;
  if (!userDocExists && !isSuperAdmin) {
    if (!fbUser.emailVerified) throw new VerificationRequired('Bevestig je e-mailadres via de verificatiemail en log opnieuw in.');
    approval = await getAccessRequestStatus(emailLower);
    if (approval?.status !== 'approved') throw new Error('Je aanvraag is nog niet goedgekeurd.');
  }
  // Determine effective company name (preserve existing for non-admin returning users)
  const existingCompanyName =
    typeof existingUserData.company_name === 'string' && existingUserData.company_name.trim()
      ? existingUserData.company_name.trim()
      : '';
  const effectiveCompanyName =
    (userDocExists && !isSuperAdmin ? existingCompanyName : '') ||
    approval?.company_name ||
    existingCompanyName ||
    'CRMos Bedrijf';

  const isCoreEcosystem = isCoreEcosystemCompany(effectiveCompanyName);

  // Determine organization ID:
  // Only verified super admins or accounts already assigned to default_org
  // by an admin may access the core pool ('default_org').
  // Self-registered users always get an isolated organization ID.
  const existingOrgId =
    typeof existingUserData.org_id === 'string' && existingUserData.org_id.trim()
      ? existingUserData.org_id.trim()
      : undefined;
  const orgId = existingOrgId || (isSuperAdmin ? 'default_org' : `org_${fbUser.uid}`);

  const orgRef = doc(db, 'organizations', orgId);

  // Default Organization
  const defaultOrg: Organization = {
    id: orgId,
    name: effectiveCompanyName,
    org_type: isCoreEcosystem ? 'partner' : 'client',
    is_crmos_core: isCoreEcosystem,
    settings: {
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Amsterdam',
      currency: 'EUR',
      date_format: 'DD/MM/YYYY',
      branding: {
        primary_color: '#3b82f6',
      },
      features: {
        recruitment: true,
        crm: true,
        sales: true,
        contact_center: true,
        gamification: true,
        workflows: true,
      },
    },
    created_at: new Date().toISOString(),
  };

  let org = defaultOrg;

  const claimedRole = trustedClaims.role;
  const existingRole = existingUserData.role as User['role'] | undefined;
  const userRole: User['role'] = isSuperAdmin
    ? 'admin'
    : claimedRole === 'manager' || claimedRole === 'recruiter'
      ? claimedRole
      : userDocExists && (existingRole === 'manager' || existingRole === 'recruiter' || existingRole === 'agent')
        ? existingRole
        : 'agent';
  const userVvcTag =
    (existingUserData.vvc_tag as string) ||
    `vvc-usr-${fbUser.uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)}`;

  const fullName =
    approval?.name ||
    fbUser.displayName ||
    (existingUserData.name as string) ||
    fbUser.email?.split('@')[0] ||
    (isSuperAdmin ? 'Jamal Drenthe' : 'CRMos Gebruiker');
  const nameParts = fullName.trim().split(/\s+/);
  const firstName = nameParts[0] || fullName;
  const lastName = nameParts.slice(1).join(' ') || '';

  const defaultCompanyTag = formatCompanyTag(effectiveCompanyName || org.name || 'CRMos');
  const existingCompanyTags = Array.isArray(existingUserData.company_tags)
    ? (existingUserData.company_tags as string[])
    : [];
  const effectiveCompanyTags = Array.from(
    new Set([defaultCompanyTag, ...existingCompanyTags].filter(Boolean))
  );

  const existingAllowedCompanies = Array.isArray(existingUserData.allowed_companies)
    ? (existingUserData.allowed_companies as string[])
    : [];
  const effectiveAllowedCompanies = isSuperAdmin
    ? [...CORE_PARTNER_OPTIONS]
    : userDocExists && existingAllowedCompanies.length > 0
      ? existingAllowedCompanies
      : [effectiveCompanyName];

  const resolvedAvatar =
    fbUser.photoURL ||
    (typeof existingUserData.avatar === 'string' && existingUserData.avatar ? existingUserData.avatar : undefined);

  const resolvedPhone =
    approval?.phone ||
    (typeof existingUserData.phone === 'string' && existingUserData.phone ? existingUserData.phone : undefined);

  // App User object (never pass undefined fields to Firestore setDoc)
  const appUser: User = {
    id: fbUser.uid,
    email: fbUser.email || '',
    name: fullName,
    ...(resolvedAvatar ? { avatar: resolvedAvatar } : {}),
    ...(resolvedPhone ? { phone: resolvedPhone } : {}),
    role: userRole,
    org_id: org.id,
    company_name: effectiveCompanyName,
    company_tags: effectiveCompanyTags,
    is_super_admin: isSuperAdmin,
    vvc_tag: userVvcTag,
    allowed_companies: effectiveAllowedCompanies,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Amsterdam',
    created_at: (existingUserData.created_at as string) || new Date().toISOString(),
  };

  const backgroundTasks: Promise<unknown>[] = [];

  // 1. Schrijf gebruikersprofiel (users/{uid}) - respecteer firestore.rules voor create vs update.
  // Bij een bestaand profiel waarvan org_id en rol al kloppen, mag de timestamp-update in de achtergrond.
  const needsBlockingUserWrite =
    !userDocExists ||
    existingUserData.org_id !== appUser.org_id ||
    (isSuperAdmin && existingUserData.is_super_admin !== true);

  const writeUserProfile = () => {
    if (userDocExists && !isSuperAdmin) {
      return setDoc(
        userRef,
        {
          email: appUser.email,
          name: appUser.name,
          ...(resolvedAvatar ? { avatar: resolvedAvatar } : {}),
          ...(resolvedPhone ? { phone: resolvedPhone } : {}),
          company_tags: effectiveCompanyTags,
          vvc_tag: userVvcTag,
          timezone: appUser.timezone,
          last_login_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );
    }
    return setDoc(
      userRef,
      {
        ...appUser,
        last_login_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      },
      { merge: true }
    );
  };

  if (needsBlockingUserWrite) {
    await writeUserProfile();
  } else {
    backgroundTasks.push(
      writeUserProfile().catch((err) => {
        console.warn('Kon gebruikersprofiel niet op achtergrond bijwerken:', err);
      })
    );
  }

  try {
    const orgSnap = await getDoc(orgRef);
    if (!orgSnap.exists()) {
      const onboardingMeta = approval
        ? Object.fromEntries(
            Object.entries({
              reference_code: approval.reference_code,
              subdomain: approval.subdomain,
              workspace_url: approval.workspace_url,
              data_region: approval.data_region,
              industry: approval.industry,
              company_size: approval.company_size,
              kvk_number: approval.kvk_number,
              country: approval.country,
              website: approval.website,
              seat_count: approval.seat_count,
              departments: approval.departments,
              requested_modules: approval.modules,
              requested_integrations: approval.integrations,
              security_requirements: approval.security_requirements,
              onboarding_type: approval.onboarding_type,
            }).filter(([, v]) => v !== undefined)
          )
        : undefined;
      await setDoc(orgRef, {
        ...defaultOrg,
        ...(onboardingMeta && Object.keys(onboardingMeta).length > 0 ? { onboarding_profile: onboardingMeta } : {}),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      org = { ...defaultOrg, ...(orgSnap.data() as Organization), id: orgId };
    }
  } catch (error) {
    console.warn('Kon organisatie niet ophalen uit Firestore, standaardwaarde gebruikt:', error);
  }

  const crmContactId = `contact_usr_${fbUser.uid}`;

  // 2. Sla de aanmelding ook op als Contact in het CRM (niet-blokkerend bij login)
  const crmContactRef = doc(db, 'crm_contacts', crmContactId);
  const crmContactPayload = {
    id: crmContactId,
    first_name: firstName,
    last_name: lastName,
    email: appUser.email,
    ...(resolvedPhone ? { phone: resolvedPhone } : {}),
    company: effectiveCompanyName,
    company_name: effectiveCompanyName,
    title: approval?.job_title || userRole,
    status: isCoreEcosystem ? 'partner' : 'customer',
    source: 'CRMos Account Aanmelding',
    score: 90,
    vvc_tag: userVvcTag,
    company_tags: effectiveCompanyTags,
    tags: Array.from(new Set([userVvcTag, ...effectiveCompanyTags, 'Aanmelding', 'CRMos Profiel'])),
    org_id: org.id,
    allowed_companies: appUser.allowed_companies,
    custom_fields: {
      user_id: fbUser.uid,
      registration_type: 'account',
      vvc_tag: userVvcTag,
      ...(approval?.reference_code ? { reference_code: approval.reference_code } : {}),
      ...(approval?.workspace_url ? { workspace_url: approval.workspace_url } : {}),
    },
    created_at: appUser.created_at,
    updated_at: new Date().toISOString(),
    _firestore_timestamp: serverTimestamp(),
  };
  backgroundTasks.push(
    setDoc(crmContactRef, crmContactPayload, { merge: true }).catch((error) => {
      console.warn('Kon CRM profielcontact niet bijwerken in Firestore:', error);
    })
  );

  // 3. Synchroniseer account-aanmelding naar vvc_sync_codes & crm_vvc_registry (niet-blokkerend bij login)
  const vvcPayload = {
    vvc_tag: userVvcTag,
    registration_type: 'account',
    entity_id: crmContactId,
    user_id: fbUser.uid,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    email: appUser.email,
    company: effectiveCompanyName,
    role: userRole,
    status: isCoreEcosystem ? 'partner' : 'customer',
    source: 'CRMos Account Aanmelding',
    org_id: org.id,
    created_at: appUser.created_at,
    updated_at: new Date().toISOString(),
    _firestore_timestamp: serverTimestamp(),
  };
  backgroundTasks.push(
    setDoc(doc(db, 'vvc_sync_codes', userVvcTag), {
      vvc_tag: userVvcTag,
      org_id: org.id,
      entity_id: crmContactId,
      registration_type: 'account',
    }).catch((error) => {
      console.warn('Kon VVC sync code niet bijwerken in Firestore:', error);
    }),
    setDoc(doc(db, 'crm_vvc_registry', userVvcTag), vvcPayload, { merge: true }).catch((error) => {
      console.warn('Kon VVC registratie niet bijwerken in Firestore:', error);
    })
  );

  if (backgroundTasks.length > 0) {
    void Promise.allSettled(backgroundTasks);
  }

  return { user: appUser, org };
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await sendPasswordResetEmail(auth, email);
}

export { onAuthStateChanged };
