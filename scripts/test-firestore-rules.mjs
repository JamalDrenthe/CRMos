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
  // Uitgebreide 4-staps B2B toegangsaanvraag mag worden aangemaakt met alle toegestane onboarding-velden
  await assertSucceeds(
    setDoc(doc(unauthenticatedDb, 'crm_access_requests', 'sanne@vanderberg-advies.nl'), {
      id: 'sanne@vanderberg-advies.nl',
      reference_code: 'CRMOS-2026-4821',
      email: 'sanne@vanderberg-advies.nl',
      name: 'Sanne van der Berg',
      job_title: 'Head of Sales Operations',
      phone: '+31 6 48291034',
      company_name: 'Van der Berg Advies BV',
      website: 'https://www.vanderberg-advies.nl',
      industry: 'Zakelijke dienstverlening & Consultancy',
      company_size: '26 - 100 medewerkers',
      kvk_number: '84920194',
      country: 'Nederland',
      seat_count: '21 - 50 gebruikers',
      departments: ['Sales & New Business', 'Accountmanagement'],
      modules: ['Contact- & Relatiebeheer', 'Sales Pipeline & Deals'],
      current_crm: 'HubSpot',
      timeline: 'Binnen 1 maand',
      subdomain: 'vanderberg-advies',
      workspace_url: 'https://vanderberg-advies.crmos.one',
      data_region: 'EU — Amsterdam (NL) [AVG/GDPR]',
      integrations: ['Microsoft 365 / Outlook', 'Exact Online', 'VoIP Telefonie'],
      needs_migration: true,
      migration_volume: '1.000 - 10.000',
      migration_method: 'Begeleide migratie door CRMos',
      security_requirements: ['Verplichte 2FA', 'Verwerkersovereenkomst (DPA)'],
      onboarding_type: '1-op-1 Demo & Onboarding',
      preferred_day: 'Dinsdag',
      preferred_time: 'Ochtend (09:00 - 12:00)',
      role_requested: 'agent',
      motivation: '3 salesteams samenbrengen in één geïsoleerde CRMos omgeving.',
      referral_source: 'LinkedIn',
      accept_updates: true,
      language: 'nl',
      status: 'pending',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      _firestore_timestamp: serverTimestamp(),
    })
  );
  // Vervalste admin-reviewvelden of bestaande aanvraag overschrijven door anonieme bezoeker moet falen
  await assertFails(
    setDoc(doc(unauthenticatedDb, 'crm_access_requests', 'forged@bedrijf.nl'), {
      email: 'forged@bedrijf.nl',
      name: 'Forged',
      company_name: 'Bedrijf BV',
      status: 'pending',
      reviewed_by: 'info@jamaldrenthe.com',
      created_at: new Date().toISOString(),
    })
  );
  await assertFails(
    setDoc(doc(unauthenticatedDb, 'crm_access_requests', 'sanne@vanderberg-advies.nl'), {
      email: 'sanne@vanderberg-advies.nl',
      name: 'Overwrite Poging',
      company_name: 'Andere BV',
      status: 'pending',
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

  // Enterprise Telephony & Call Lists multitenancy & privilege isolation tests
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'crm_call_lists', 'cl_org1'), { org_id: 'org-acme', name: 'Org 1 List' });
    await setDoc(doc(db, 'crm_call_lists', 'cl_org2'), { org_id: 'org_2', name: 'Org 2 List' });
    await setDoc(doc(db, 'telephony_providers', 'prov_1'), { org_id: 'org-acme', providerType: 'twilio_elastic_sip' });
    await setDoc(doc(db, 'telephony_numbers', 'num_org1'), { org_id: 'org-acme', e164: '+31201234567' });
    await setDoc(doc(db, 'telephony_numbers', 'num_org2'), { org_id: 'org_2', e164: '+31209999999' });
    await setDoc(doc(db, 'telephony_budgets', 'bud_org1'), { org_id: 'org-acme', maxDailySpendMicroUsd: 50000000 });
    await setDoc(doc(db, 'telephony_usage', 'use_org1'), { org_id: 'org-acme', costMicroUsd: 20100 });
    await setDoc(doc(db, 'telephony_recordings', 'rec_org1'), { org_id: 'org-acme', callId: 'c1' });
    await setDoc(doc(db, 'telephony_recordings', 'rec_org2'), { org_id: 'org_2', callId: 'c2' });
    await setDoc(doc(db, 'telephony_recording_catalog', 'org-acme', 'private_recording_entries', 'rec_org1'), {
      organizationId: 'org-acme', status: 'uploaded',
    });
    await setDoc(doc(db, 'telephony_audit_logs', 'aud_1'), { org_id: 'org-acme', event: 'budget_exhausted' });
  });

  // crm_call_lists: org_1 can read/write own, cannot read org_2
  await assertSucceeds(getDoc(doc(agentDb, 'crm_call_lists', 'cl_org1')));
  await assertFails(getDoc(doc(agentDb, 'crm_call_lists', 'cl_org2')));
  await assertSucceeds(setDoc(doc(agentDb, 'crm_call_lists', 'cl_new_org1'), { org_id: 'org-acme', name: 'New' }));
  await assertFails(setDoc(doc(agentDb, 'crm_call_lists', 'cl_forged'), { org_id: 'org_2', name: 'Forged' }));

  // telephony_providers: privileged only (agents blocked from reading/writing)
  await assertFails(getDoc(doc(agentDb, 'telephony_providers', 'prov_1')));
  await assertFails(setDoc(doc(agentDb, 'telephony_providers', 'prov_new'), { org_id: 'org-acme' }));
  await assertSucceeds(getDoc(doc(adminDb, 'telephony_providers', 'prov_1')));

  // telephony_numbers, budgets, usage, recordings: own-tenant read only, NO client writes by agents
  await assertSucceeds(getDoc(doc(agentDb, 'telephony_numbers', 'num_org1')));
  await assertFails(getDoc(doc(agentDb, 'telephony_numbers', 'num_org2')));
  await assertFails(updateDoc(doc(agentDb, 'telephony_numbers', 'num_org1'), { e164: '+14155550199' }));

  await assertSucceeds(getDoc(doc(agentDb, 'telephony_budgets', 'bud_org1')));
  await assertFails(updateDoc(doc(agentDb, 'telephony_budgets', 'bud_org1'), { maxDailySpendMicroUsd: 999999999 }));

  await assertSucceeds(getDoc(doc(agentDb, 'telephony_usage', 'use_org1')));
  await assertFails(updateDoc(doc(agentDb, 'telephony_usage', 'use_org1'), { costMicroUsd: 0 }));

  await assertFails(getDoc(doc(agentDb, 'telephony_recordings', 'rec_org1')));
  await assertFails(getDoc(doc(agentDb, 'telephony_recording_catalog', 'org-acme', 'private_recording_entries', 'rec_org1')));
  await assertFails(setDoc(doc(agentDb, 'telephony_recording_catalog', 'org-acme', 'private_recording_entries', 'rec_org1'), { status: 'uploaded' }));
  await assertFails(getDoc(doc(agentDb, 'telephony_recordings', 'rec_org2')));
  await assertFails(deleteDoc(doc(agentDb, 'telephony_recordings', 'rec_org1')));

  // telephony_audit_logs: privileged read/create only, NEVER update or delete even by admin
  await assertFails(getDoc(doc(agentDb, 'telephony_audit_logs', 'aud_1')));
  await assertSucceeds(getDoc(doc(adminDb, 'telephony_audit_logs', 'aud_1')));
  await assertFails(updateDoc(doc(adminDb, 'telephony_audit_logs', 'aud_1'), { event: 'tampered' }));
  await assertFails(deleteDoc(doc(adminDb, 'telephony_audit_logs', 'aud_1')));

  console.log('Firestore rules emulator checks passed.');
} finally {
  await testEnv.cleanup();
}
