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
  getDoc,
  deleteDoc,
  updateDoc,
  setDoc,
  serverTimestamp,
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

  for (const name of ['crm_contacts', 'crm_deals', 'crm_quotes', 'crm_candidates', 'crm_campaigns', 'vvc_sync_codes']) {
    const own = doc(agentDb, name, 'lifecycle');
    const foreign = doc(agentDb, name, 'foreign');
    await testEnv.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), name, 'foreign'), { org_id: 'org-other' }));
    await assertSucceeds(setDoc(own, { org_id: 'org-acme' }));
    await assertSucceeds(updateDoc(own, { title: 'Bijgewerkt' }));
    assert.equal((await assertSucceeds(getDoc(own))).data().title, 'Bijgewerkt');
    await assertFails(updateDoc(own, { org_id: 'org-other' }));
    await assertFails(deleteDoc(foreign));
    await assertFails(getDoc(doc(unauthenticatedDb, name, 'lifecycle')));
    await assertSucceeds(deleteDoc(own));
    await testEnv.withSecurityRulesDisabled(async ctx => {
      assert.equal((await getDoc(doc(ctx.firestore(), name, 'lifecycle'))).exists(), false);
      assert.equal((await getDoc(doc(ctx.firestore(), name, 'foreign'))).exists(), true);
    });
  }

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
      org_id: 'org_unapproved-uid',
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
  const profile = {
    email: 'nieuw@bedrijf.nl', role: 'agent', is_super_admin: false,
    org_id: 'org_approved-uid', company_name: 'Bedrijf BV', allowed_companies: ['Bedrijf BV'],
  };
  const profileRef = doc(approvedDb, 'users', 'approved-uid');
  const unverifiedDb = testEnv.authenticatedContext('approved-uid', {
    email: profile.email, email_verified: false,
  }).firestore();
  await assertFails(setDoc(doc(unverifiedDb, 'users', 'approved-uid'), profile));
  await assertFails(setDoc(profileRef, { ...profile, org_id: 'org-acme' }));
  await assertFails(setDoc(profileRef, { ...profile, company_name: 'Acme', allowed_companies: ['Acme'] }));
  await assertFails(getDoc(doc(unauthenticatedDb, 'crm_access_requests', profile.email)));
  await assertSucceeds(getDoc(doc(unauthenticatedDb, 'crm_activation_checks', profile.email)));
  await assertFails(getDoc(doc(unauthenticatedDb, 'crm_activation_checks', 'pending@example.com')));
  const googleDb = testEnv.authenticatedContext('approved-uid', {
    email: profile.email, email_verified: true, firebase: { sign_in_provider: 'google.com' },
  }).firestore();
  await assertFails(setDoc(doc(googleDb, 'users', 'approved-uid'), profile));
  await assertSucceeds(setDoc(profileRef, profile));
  await assertSucceeds(setDoc(doc(approvedDb, 'organizations', profile.org_id), { name: profile.company_name }));
  await assertFails(setDoc(doc(approvedDb, 'organizations', 'org-acme'), { name: 'Acme' }));
  await assertFails(getDoc(doc(approvedDb, 'organizations', profile.org_id, 'integrations', 'provider')));

  const member = testEnv.authenticatedContext('agent-1', { email: 'member@example.test' }).firestore();
  const addon = (db, service) => doc(db, 'account_addons', 'agent-1_' + service);
  const request = service => ({ uid: 'agent-1', email: 'member@example.test', service, status: 'pending', updated_at: serverTimestamp() });
  const approve = { status: 'active', updated_at: serverTimestamp() };
  await assertFails(setDoc(addon(member, 'recording'), request('recording')));
  await assertSucceeds(setDoc(addon(member, 'auto_call'), request('auto_call')));
  await assertFails(updateDoc(addon(member, 'auto_call'), approve));
  await assertFails(setDoc(addon(member, 'recording'), request('recording')));
  await assertSucceeds(updateDoc(addon(adminDb, 'auto_call'), approve));
  await assertSucceeds(setDoc(addon(member, 'recording'), request('recording')));
  await assertSucceeds(updateDoc(addon(adminDb, 'recording'), approve));
  for (const service of ['sms','video','voicemail']) {
    await assertSucceeds(setDoc(addon(member, service), request(service)));
    await assertFails(getDoc(addon(unverifiedDb, service)));
    await assertSucceeds(updateDoc(addon(adminDb, service), {status:'rejected', updated_at:serverTimestamp()}));
    await assertSucceeds(setDoc(addon(member, service), request(service)));
  }
  console.log('Firestore rules emulator checks passed.');
} finally {
  await testEnv.cleanup();
}
