// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const insights = [
  { day: '2026-11-04', campaign_name: 'AHC - AD Sets', adset_name: 'OT', ad_name: 'a', spend: 400, impressions: 1000, reach: 800, clicks: 50, chats: 10, form_leads: 0 },
  { day: '2026-11-04', campaign_name: 'AUS - Visitor Visa', adset_name: 'x', ad_name: 'y', spend: 900, impressions: 9000, reach: 8000, clicks: 400, chats: 80, form_leads: 0 }
];
vi.mock('../lib/useReportFeed', () => ({
  useReportRange: () => ({ today: '2026-11-05', from: '2026-11-03', to: '2026-11-05', setFrom: () => {}, setTo: () => {}, valid: true }),
  useReportData: () => ({ data: { insights, ats: [], columns: null, adContacts: {} }, error: '', reload: () => {} })
}));
const totals = { sessions: 80, activeUsers: 60, newUsers: 40, engagedSessions: 40, keyEvents: 4, eventCount: 200, userEngagementDuration: 800, sessionKeyEventRate: 0.05 };
vi.mock('../lib/atsClient', () => ({
  getWebsiteChannels: vi.fn(async () => ({ channels: [{ name: 'Organic Search', ...totals }], totals })),
  getWebsiteTraffic: vi.fn(async () => ({ totals, daily: [], sourceMedium: [], campaigns: [], landingPages: [], countries: [] })),
  loadAts: vi.fn()
}));

import AnalyticsPortal from './AnalyticsPortal';

let root;
let host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

// Lazy tabs and the mocked requests settle a moment after the click: wait until the screen shows what is expected (up to 3 seconds).
const until = async (check) => { for (let i = 0; i < 60; i += 1) { await act(async () => { await new Promise(r => setTimeout(r, 50)); }); if (check()) return; } };
const tab = (name) => [...host.querySelectorAll('[role="tab"]')].find(t => t.textContent === name);
const open = async (name, heading) => { await act(async () => { tab(name).click(); }); await until(() => host.querySelector('h2')?.textContent === heading); };

describe('AnalyticsPortal', () => {
  it('has the five tabs, each showing its own report for the same dates', async () => {
    const back = vi.fn();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root.render(<AnalyticsPortal member={{ name: 'Admin' }} onSwitchPortal={back} onLogout={() => {}} />); });
    await until(() => host.querySelector('h2'));
    expect([...host.querySelectorAll('[role="tab"]')].map(t => t.textContent)).toEqual(['Marketing performance', 'Migration performance', 'Combined', 'Google Analytics', 'Email']);
    expect(host.querySelector('h2').textContent).toBe('Marketing performance');

    await open('Migration performance', 'Migration performance');
    expect(host.querySelector('h2').textContent).toBe('Migration performance');

    await open('Combined', 'Combined performance');
    expect(host.querySelector('h2').textContent).toBe('Combined performance');
    expect(host.textContent).toContain('Marketing and Migration side by side');
    expect(host.textContent).toContain('Meta ads by campaign');

    await open('Google Analytics', 'Google Analytics');
    expect(host.querySelector('h2').textContent).toBe('Google Analytics');
    await until(() => host.textContent.includes('Visitors'));
    expect(host.textContent).toContain('Visitors');

    await act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent.includes('Portals')).click(); });
    expect(back).toHaveBeenCalled();
  });
});
