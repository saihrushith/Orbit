// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { today, ddmmyyyy } = vi.hoisted(() => {
  const t = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  return { today: t, ddmmyyyy: t.split('-').reverse().join('/') };
});

vi.mock('../lib/atsClient', () => ({
  getAtsVersion: vi.fn(async () => ({ version: 1 })),
  loadAts: vi.fn(async () => ({
    version: 1,
    rows: [
      { Date: ddmmyyyy, References: 'Marketing Leads', Position: 'Radiographer', Region: 'VIC', Status: 'Sourced', 'Latest Comments': 'interested', 'Qualified Lead': 'Yes' },
      { Date: ddmmyyyy, References: 'Migration Leads', Position: 'Visitor Visa', Region: 'NSW', 'Latest Comments': 'not responding' }
    ]
  }))
}));
vi.mock('../lib/dbClient', () => {
  const rows = [{ day: today, ad_id: '1', ad_name: 'a', adset_name: 's', campaign_name: 'AHPRA Registered Radiographer', spend: '500', impressions: 1000, reach: 900, clicks: 50, chats: 10, form_leads: 0 }];
  const q = { select: () => q, gte: () => q, order: () => q, range: async () => ({ data: rows, error: null }) };
  return { getDb: () => ({ from: () => q }) };
});
vi.mock('../lib/emailClient', () => ({
  fetchEmailLeads: vi.fn(async () => []),
  fetchEmailMessagesForAnalytics: vi.fn(async () => [
    { id: 'm1', direction: 'outbound', folder: 'sent', date: new Date().toISOString(), recipient_email: 'a@b.com', sender_email: 'maria@orbit', subject: 'x' }
  ])
}));

import AtsAnalytics from './AtsAnalytics';

let host;
let root;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 20)); });
const click = (label) => act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label).click(); });

describe('AtsAnalytics', () => {
  it('shows every section with the loaded data', async () => {
    await act(async () => { root.render(<AtsAnalytics />); });
    await flush();
    expect(host.textContent).toContain('Analytics');
    expect(host.textContent).toContain('ATS leads');          // overview tile
    expect(host.textContent).toContain('₹500');                // Meta spend
    expect(host.textContent).toContain('Ad spend since the ad account started');
    expect(host.textContent).toContain('Migration (visas)');
    await click('ATS leads');
    expect(host.textContent).toContain('Recruitment (healthcare, Scania, Toyota)');
    expect(host.textContent).toContain('Interested - call arranged / to arrange');
    await click('Meta ads');
    expect(host.textContent).toContain('AHPRA Registered Radiographer');
    expect(host.textContent).toContain('Radiographer');
    await click('Email marketing');
    expect(host.textContent).toContain('Emails sent');
  });

  it('filters the ATS numbers with the filter panel', async () => {
    await act(async () => { root.render(<AtsAnalytics />); });
    await flush();
    await click('ATS filters');
    await click('Source (References)');
    const box = [...host.querySelectorAll('.aa-opt')].find(l => l.textContent.includes('Migration Leads')).querySelector('input');
    await act(async () => { box.click(); });
    expect(host.textContent).toContain('1 ATS filter on');
  });
});
