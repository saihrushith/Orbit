// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/teamAuth', () => ({ callAccounts: vi.fn(), deleteTeamMember: vi.fn(), refreshTeamUsers: vi.fn(async () => []) }));
vi.mock('../lib/atsClient', () => ({ loadAts: vi.fn() }));

import { callAccounts } from '../lib/teamAuth';
import { loadAts } from '../lib/atsClient';
import AccountAccessPanel from './AccountAccessPanel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let host, root;
const box = (text) => [...host.querySelectorAll('label')].find(l => l.textContent.startsWith(text)).querySelector('input');
const click = async (el) => { await act(async () => { el.click(); }); await act(async () => {}); };
const type = async (el, value) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('AccountAccessPanel', () => {
  beforeEach(() => {
    callAccounts.mockImplementation(async ({ action }) => (action === 'listAccounts' ? { accounts: [] } : {}));
    loadAts.mockResolvedValue({ rows: [{ References: 'Marketing Leads', Position: 'Spray Painter' }, { References: 'Skilled Migration', Position: 'Chef' }] });
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  it('creates a login limited to the picked Reference and Position of the granted ATS dashboard', async () => {
    await act(async () => { root.render(<AccountAccessPanel />); });
    await type(box('Name'), 'Priya');
    await type(box('Email'), 'priya@orbit.test');
    await type(box('Password'), 'test-password-1');
    expect(host.textContent).not.toContain('References:');
    await click(box('ATS • Marketing'));
    expect(host.textContent).toContain('Spray Painter');
    expect(host.textContent).not.toContain('Chef'); // a Migration lead
    await click(box('Marketing Leads'));
    await click(box('Spray Painter'));
    expect(box('Analytics').disabled).toBe(true);
    await act(async () => { host.querySelector('form').requestSubmit(); });
    expect(callAccounts).toHaveBeenCalledWith({ action: 'createAccount', name: 'Priya', email: 'priya@orbit.test', password: 'test-password-1', fullAdmin: false,
      access: { portals: ['ats-marketing'], references: ['marketing leads'], positions: ['spray painter'], addRows: false } });
    expect(host.textContent).toContain('Priya can now sign in');
  });
});
