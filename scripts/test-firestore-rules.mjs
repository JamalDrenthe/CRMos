import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDocs,
  setDoc,
} from 'firebase/firestore';

const projectId = process.env.GCLOUD_PROJECT || 'demo-crmos';
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
const testEnv = await initializeTestEnvironment({
  projectId,
  firestore: { rules },
});

try {
  const unauthenticatedDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDocs(collection(unauthenticatedDb, 'crm_contacts')));
  await assertFails(
    setDoc(doc(unauthenticatedDb, 'crm_contacts', 'anonymous-write'), {
      email: 'attacker@example.com',
      source: 'unauthenticated test',
    })
  );

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', 'agent-1'), {
      role: 'agent',
      is_super_admin: false,
      org_id: 'org-acme',
      company_name: 'Acme',
      allowed_companies: ['Acme'],
    });
  });

  const agentDb = testEnv.authenticatedContext('agent-1').firestore();
  await assertFails(
    setDoc(doc(agentDb, 'users', 'agent-1'), { is_super_admin: true }, { merge: true })
  );
  await assertSucceeds(
    setDoc(doc(agentDb, 'crm_contacts', 'same-org'), {
      email: 'agent@acme.example',
      org_id: 'org-acme',
    })
  );
  await assertFails(
    setDoc(doc(agentDb, 'crm_contacts', 'other-org'), {
      email: 'other@example.com',
      org_id: 'org-other',
    })
  );

  // Toegangsaanvragen (crm_access_requests):
  // 1. Anonieme bezoeker mag een 'pending' aanvraag indienen, maar niet zelf 'approved' zetten of de lijst opvragen
  await assertSucceeds(
    setDoc(doc(unauthenticatedDb, 'crm_access_requests', 'nieuw@bedrijf.nl'), {
      email: 'nieuw@bedrijf.nl',
      name: 'Nieuwe Gebruiker',
      company_name: 'Bedrijf BV',
      status: 'pending',
      created_at: new Date().toISOString(),
    })
  );
  await assertFails(
    setDoc(doc(unauthenticatedDb, 'crm_access_requests', 'hacker@bedrijf.nl'), {
      email: 'hacker@bedrijf.nl',
      name: 'Hacker',
      company_name: 'Bedrijf BV',
      status: 'approved',
      created_at: new Date().toISOString(),
    })
  );
  await assertFails(getDocs(collection(unauthenticatedDb, 'crm_access_requests')));

  // 2. Gebruiker zonder goedgekeurde aanvraag mag GEEN users-profiel aanmaken
  const unapprovedDb = testEnv
    .authenticatedContext('unapproved-uid', { email: 'wachtend@bedrijf.nl', email_verified: true })
    .firestore();
  await assertFails(
    setDoc(doc(unapprovedDb, 'users', 'unapproved-uid'), {
      email: 'wachtend@bedrijf.nl',
      role: 'agent',
      is_super_admin: false,
      org_id: 'org_bedrijf_123',
      company_name: 'Bedrijf BV',
      allowed_companies: ['Bedrijf BV'],
    })
  );

  // 3. Admin (info@jamaldrenthe.com) keurt aanvraag goed; daarna mag de gebruiker wél zijn eigen geïsoleerde profiel aanmaken
  const adminDb = testEnv
    .authenticatedContext('jamal-admin', { email: 'info@jamaldrenthe.com', email_verified: true })
    .firestore();
  await assertSucceeds(getDocs(collection(adminDb, 'crm_access_requests')));
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'crm_access_requests', 'nieuw@bedrijf.nl'),
      { status: 'approved' },
      { merge: true }
    )
  );

  const approvedDb = testEnv
    .authenticatedContext('approved-uid', { email: 'nieuw@bedrijf.nl', email_verified: true })
    .firestore();
  await assertSucceeds(
    setDoc(doc(approvedDb, 'users', 'approved-uid'), {
      email: 'nieuw@bedrijf.nl',
      role: 'agent',
      is_super_admin: false,
      org_id: 'org_bedrijf_456',
      company_name: 'Bedrijf BV',
      allowed_companies: ['Bedrijf BV'],
    })
  );

  console.log('Firestore rules emulator checks passed.');
} finally {
  await testEnv.cleanup();
}
