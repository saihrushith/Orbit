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
      { Date: ddmmyyyy, PhoneNumber: '+61400000001', References: 'Marketing Leads', Position: 'Radiographer', Region: 'VIC', Status: 'Sourced', 'Latest Comments': 'interested', 'Qualified Lead': 'Yes', 'New Comments': 'Lead Source: Meta/WhatsApp Ads\nCampaign: AHPRA Registered Radiographer' },
      { Date: ddmmyyyy, References: 'Migration Leads', Position: 'Visitor Visa', Region: 'NSW', 'Latest Comments': 'not responding', 'New Comments': 'Source: Website contact form' }
    ]
  }))
}));
vi.mock('../lib/dbClient', () => {
  const rows = [{ day: today, ad_id: '1', ad_name: 'a', adset_name: 's', campaign_name: 'AHPRA Registered Radiographer', spend: '500', impressions: 1000, reach: 900, clicks: 50, chats: 10, form_leads: 0 }];
  const q = { select: () => q, gte: () => q, order: () => q, range: async () => ({ data: rows, error: null }) };
  // The lead sheets: one WhatsApp ad contact whose person is the first ATS row below.
  const sheet = (data) => ({ select: () => sheet(data), order: () => sheet(data), range: async () => ({ data, error: null }) });
  const leadRows = { raw_data: [{ Phone: '+61400000001', Campaign: 'AHPRA Registered Radiographer', First_Contact: `${today}T10:00:00.000+05:30` }] };
  return { getDb: () => ({ from: (table) => (table in leadRows ? sheet(leadRows[table]) : table === 'meta_ad_insights' ? q : sheet([])) }) };
});
vi.mock('../lib/download', () => ({ downloadCsv: vi.fn(), downloadSections: vi.fn() }));
vi.mock('../lib/emailClient', () => ({
  fetchEmailLeadsForAnalytics: vi.fn(async () => []),
  fetchEmailMessagesForAnalytics: vi.fn(async () => [
    { id: 'm1', direction: 'outbound', folder: 'sent', date: new Date().toISOString(), recipient_email: 'a@b.com', sender_email: 'maria@orbit', subject: 'x' }
  ])
}));

import AtsAnalytics from './AtsAnalytics';
import { downloadCsv, downloadSections } from '../lib/download';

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
    await click('ATS leads');
    expect(host.textContent).toContain('Healthcare (Marketing Leads)');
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
    await click('Reference');
    const box = [...host.querySelectorAll('.aa-opt')].find(l => l.textContent.includes('Migration Leads')).querySelector('input');
    await act(async () => { box.click(); });
    expect(host.textContent).toContain('1 ATS filter on');
  });

  it('compares the Meta leads with only the ATS leads that came from Meta', async () => {
    await act(async () => { root.render(<AtsAnalytics />); });
    await flush();
    await click('Meta ads');
    const tile = [...host.querySelectorAll('.la-card')].find(c => c.querySelector('.la-label')?.textContent === 'ATS leads from Meta');
    expect(tile.querySelector('.la-num').textContent).toBe('1');            // the website lead is not counted
    expect(host.textContent).toContain('Meta leads vs ATS leads, by campaign');
    expect(host.textContent).not.toContain('Why Meta leads and ATS leads differ');
    const row = [...host.querySelectorAll('tr')].find(r => r.textContent.startsWith('AHPRA Registered Radiographer') && r.textContent.includes('₹500'));
    expect(row.cells[4].textContent).toBe('10');                              // Meta leads
    expect(row.cells[7].textContent).toBe('1');                               // ATS leads from Meta
  });

  it('offers a download on the tables and charts', async () => {
    await act(async () => { root.render(<AtsAnalytics />); });
    await flush();
    await click('Meta ads');
    const buttons = [...host.querySelectorAll('button')].filter(b => /^Download/.test(b.textContent.trim()));
    expect(buttons.length).toBeGreaterThan(6);
    await act(async () => { buttons.find(b => b.getAttribute('aria-label')?.includes('meta-vs-ats-by-campaign')).click(); });
    expect(downloadCsv).toHaveBeenCalledWith(expect.stringContaining('meta-vs-ats-by-campaign'), expect.arrayContaining(['Campaign', 'Meta leads', 'ATS leads (from Meta)']), expect.any(Array));
  });

  it('downloads everything of the period in one file', async () => {
    await act(async () => { root.render(<AtsAnalytics />); });
    await flush();
    await act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Download everything').click(); });
    const [name, sections] = downloadSections.mock.calls.at(-1);
    expect(name).toContain('analytics-everything');
    expect(sections.map(s => s.title)).toEqual(expect.arrayContaining(['Meta leads vs ATS leads from Meta, by campaign', 'ATS leads of the period']));
  });

  it('keeps each dashboard to its own ads', async () => {
    await act(async () => { root.render(<AtsAnalytics scope="migration" />); });
    await flush();
    expect(host.textContent).not.toContain('Recruitment');       // healthcare ads belong to Marketing
    expect(host.textContent).not.toContain('₹500');
    expect(host.textContent).toContain('By reference');
    await act(async () => { root.unmount(); root = createRoot(host); root.render(<AtsAnalytics scope="marketing" />); });
    await flush();
    expect(host.textContent).toContain('Recruitment');
    expect(host.textContent).toContain('₹500');
  });
});
