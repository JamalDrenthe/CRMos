import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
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
  setDoc, 
  updateDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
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
    role_requested: params.roleRequested || 'agent',
    motivation: params.motivation?.trim() || '',
    status: 'pending',
    created_at: now,
    updated_at: now,
  };

  if (isFirebaseConfigured()) {
    const reqRef = doc(db, 'crm_access_requests', normalizedEmail);
    const existing = await getDoc(reqRef).catch(() => null);
    if (existing?.exists()) {
      const data = existing.data() as Partial<AccessRequest>;
      if (data.status === 'approved') {
        throw new Error('Dit e-mailadres is al goedgekeurd. Ga naar het tabblad "Account activeren" om je wachtwoord in te stellen.');
      }
      if (data.status === 'pending') {
        throw new Error('Er staat al een toegangsaanvraag in behandeling voor dit e-mailadres. Je ontvangt bericht zodra Jamal deze heeft beoordeeld.');
      }
    }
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
  name: string,
  email: string,
  password: string,
  companyName?: string,
  role?: User['role']
): Promise<{ user: User; org: Organization }> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase is nog niet geconfigureerd. Voeg je Firebase configuratiesleutels toe aan het .env bestand.'
    );
  }

  const normalizedEmail = getAccessRequestDocId(email);
  const requestSnap = await getDoc(doc(db, 'crm_access_requests', normalizedEmail));
  if (!requestSnap.exists()) {
    throw new Error(
      'Er is geen goedgekeurde aanvraag gevonden voor dit e-mailadres. Dien eerst een toegangsaanvraag in.'
    );
  }

  const requestData = requestSnap.data() as Partial<AccessRequest>;
  if (requestData.status !== 'approved') {
    throw new Error(
      requestData.status === 'rejected'
        ? 'Je toegangsaanvraag is helaas afgewezen.'
        : 'Je toegangsaanvraag staat nog in behandeling bij Jamal. Zodra je bent goedgekeurd kun je je account activeren.'
    );
  }

  const approvedCompany = companyName?.trim() || requestData.company_name || 'CRMos Bedrijf';
  const approvedName = name?.trim() || requestData.name || '';

  const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  if (approvedName) {
    await updateProfile(credential.user, { displayName: approvedName });
  }

  return await syncFirebaseUserWithFirestore(credential.user, approvedCompany, role, approvedName);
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
  return await syncFirebaseUserWithFirestore(credential.user);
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
export async function syncFirebaseUserWithFirestore(
  fbUser: FirebaseUser,
  companyName?: string,
  requestedRole?: User['role'],
  explicitName?: string
): Promise<{ user: User; org: Organization }> {
  void requestedRole;
  const userRef = doc(db, 'users', fbUser.uid);
  let existingUserData: Record<string, unknown> = {};
  let userDocExists = false;
  const tokenResult = await fbUser.getIdTokenResult();
  const trustedClaims = tokenResult.claims;

  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      userDocExists = true;
      existingUserData = userSnap.data() || {};
    }
  } catch (error) {
    console.warn('Kon bestaand gebruikersprofiel niet controleren in Firestore:', error);
  }

  // Profile fields are client-readable, not an authority. Elevated access comes
  // only from Firebase custom claims or the explicitly trusted owner accounts.
  const emailLower = fbUser.email?.trim().toLowerCase() || '';
  const isSuperAdmin =
    (fbUser.emailVerified && SUPER_ADMIN_EMAILS.has(emailLower)) ||
    trustedClaims.is_super_admin === true ||
    trustedClaims.admin === true;

  // Determine effective company name (preserve existing for non-admin returning users)
  const existingCompanyName =
    typeof existingUserData.company_name === 'string' && existingUserData.company_name.trim()
      ? existingUserData.company_name.trim()
      : '';
  const effectiveCompanyName =
    (userDocExists && !isSuperAdmin ? existingCompanyName : '') ||
    companyName?.trim() ||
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
  const orgId =
    isSuperAdmin || existingOrgId === 'default_org'
      ? existingOrgId || 'default_org'
      : existingOrgId ||
        `org_${effectiveCompanyName.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 16)}_${fbUser.uid.substring(0, 6)}`;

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
    explicitName?.trim() ||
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

  // 1. Schrijf gebruikersprofiel (users/{uid}) - respecteer firestore.rules voor create vs update
  try {
    if (userDocExists && !isSuperAdmin) {
      // Bij update van een bestaand niet-admin profiel mogen privilege-velden
      // (role, is_super_admin, org_id, allowed_companies, company_name) niet worden gewijzigd.
      await setDoc(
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
    } else {
      await setDoc(
        userRef,
        {
          ...appUser,
          last_login_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    console.warn('Kon gebruikersdocument niet bijwerken in Firestore:', error);
  }

  const crmContactId = `contact_usr_${fbUser.uid}`;

  // 2. Sla de aanmelding ook direct op als Contact in het CRM (crm_contacts) met unieke VVC tag en bedrijfstag
  try {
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
    await setDoc(crmContactRef, crmContactPayload, { merge: true });
  } catch (error) {
    console.warn('Kon CRM profielcontact niet bijwerken in Firestore:', error);
  }

  // 3. Synchroniseer account-aanmelding direct naar vvc_sync_codes & crm_vvc_registry
  try {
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

    await setDoc(doc(db, 'vvc_sync_codes', userVvcTag), vvcPayload, { merge: true });
    await setDoc(doc(db, 'crm_vvc_registry', userVvcTag), vvcPayload, { merge: true });
  } catch (error) {
    console.warn('Kon VVC registratie niet bijwerken in Firestore:', error);
  }

  return { user: appUser, org };
}

export async function sendPasswordReset(email: string): Promise<void> {
  if (!isFirebaseConfigured()) return;
  await sendPasswordResetEmail(auth, email);
}

export { onAuthStateChanged };
