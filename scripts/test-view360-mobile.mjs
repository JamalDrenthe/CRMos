import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

// Offline regression; all contacts are synthetic and no calls or writes are made.
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
try {
  const { View360Page } = await server.ssrLoadModule('/src/pages/enhanced/View360Page.tsx');
  const { useCRMStore } = await server.ssrLoadModule('/src/stores/crmStore.ts');
  const { useAuthStore } = await server.ssrLoadModule('/src/stores/authStore.ts');
  const { smartSearchContacts } = await server.ssrLoadModule('/src/services/crmSearchEngine.ts');
  useAuthStore.getInitialState().user = {
    id: 'synthetic-user', name: 'Test User', role: 'admin',
    is_super_admin: true, org_id: 'test-org', email: 'user@example.test',
  };
  const contacts = Array.from({ length: 1_300 }, (_, i) => ({
    id: 'fixture-' + i, first_name: 'Synthetic', last_name: 'Contact ' + String(i).padStart(4, '0'),
    email: 'contact-' + i + '@example.test', org_id: 'test-org', status: 'lead',
    company: 'Test Company', title: i === 1299 ? 'UniqueFixtureMarker' : 'Developer',
  }));
  useCRMStore.getInitialState().contacts = contacts;

  const start = performance.now();
  const markup = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(View360Page)));
  const elapsed = Math.round(performance.now() - start);
  assert.match(markup, /1300 \/ 1300 contacten/);
  assert.equal((markup.match(/aria-label="Selecteer Synthetic Contact/g) ?? []).length, 20);
  assert.match(markup, /Schuifbare contacttabel/, 'Spreadsheet is the mobile default');
  assert.match(markup, /Toon kaarten/, 'A card view remains available as an explicit choice');
  assert.ok(!markup.includes('Contactkaarten'), 'The inactive cards must not mount alongside the table');
  assert.match(markup, /sticky left-10/, 'The name column stays pinned while scrolling');
  assert.match(markup, /overscroll-x-contain/, 'Horizontal scrolling is contained within the spreadsheet');
  assert.match(markup, /Synthetic Contact 0000/);
  assert.match(markup, /Synthetic Contact 0019/);
  assert.doesNotMatch(markup, /Synthetic Contact 0020/);
  assert.deepEqual(smartSearchContacts(contacts, 'Synthetic UniqueFixtureMarker').map(({ id }) => id), ['fixture-1299']);
  console.log(`Rendered 20 of 1300 contacts in the compact route fixture (${elapsed} ms server-render; not a device benchmark).`);
} finally {
  await server.close();
}
