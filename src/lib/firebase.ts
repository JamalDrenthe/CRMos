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
  plan_id?: string;
  id: string;
  name: string;
  email: string;
  company_name: string;
  role_requested?: string;
  motivation?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
  updated_at?: string;
}

/**
 * Normaliseert een e-mailadres naar een veilig Firestore document-ID voor crm_access_requests.
 */
export function getAccessRequestDocId(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Dient een toegangsaanvraag in voor CRMos (publiek beschikbaar op /register).
 */
export async function submitAccessRequest(params: {
  name: string;
  email: string;
  companyName: string;
  planId?: string;
  roleRequested?: string;
  motivation?: string;
}): Promise<AccessRequest> {
  const normalizedEmail = getAccessRequestDocId(params.email);
  const now = new Date().toISOString();
  const payload: AccessRequest = {
    id: normalizedEmail,
    name: params.name.trim(),
    email: normalizedEmail,
    company_name: params.companyName.trim(),
    ...(params.planId && ['starter', 'pro', 'enterprise'].includes(params.planId) ? { plan_id: params.planId } : {}),
    role_requested: params.roleRequested || 'agent',
    motivation: params.motivation?.trim() || '',
    status: 'pending',
    created_at: now,
    updated_at: now,
  };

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
  callback: (requests: AccessRequest[]) => void
): Unsubscribe {
  if (!isFirebaseConfigured()) return () => {};
  const q = query(collection(db, 'crm_access_requests'), orderBy('created_at', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AccessRequest, 'id'>) }));
      callback(items);
    },
    (err) => console.warn('Real-time access requests subscription fout:', err)
  );
}

/**
 * Keurt een toegangsaanvraag goed of af (alleen voor Super Admin).
 */
export async function reviewAccessRequest(
  requestId: string,
  status: 'approved' | 'rejected',
  reviewedBy: string
): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await updateDoc(doc(db, 'crm_access_requests', requestId), {
    status,
    reviewed_by: reviewedBy,
    reviewed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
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

  // App User object (never pass undefined fields to Firestore setDoc)
  const appUser: User = {
    id: fbUser.uid,
    email: fbUser.email || '',
    name: fullName,
    ...(resolvedAvatar ? { avatar: resolvedAvatar } : {}),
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
      await setDoc(orgRef, {
        ...defaultOrg,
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
    company: effectiveCompanyName,
    company_name: effectiveCompanyName,
    title: userRole,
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
