// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchEmailMessages: vi.fn(), fetchEmailLeads: vi.fn(), sendEmailReply: vi.fn(), composeNewEmail: vi.fn(),
  updateMessageClassification: vi.fn(), markEmailReadStatus: vi.fn(), deleteEmailMessage: vi.fn(), setMailbox: vi.fn(), getAccountConfig: vi.fn(() => ({ displayName: 'Maria', email: 'maria@x.com' }))
}));
vi.mock('../lib/emailClient', () => mocks);
vi.mock('./AtsSheetWorkspace', () => ({ default: () => null }));
vi.mock('../lib/tasksXlsx', () => ({ downloadTasksWorkbook: vi.fn() }));

import EmailDashboard from './EmailDashboard';

const msgs = [
  { id: 'a', thread_id: 't1', direction: 'inbound', folder: 'inbox', sender_email: 'asha@acme.com', sender_name: 'Asha Rao', recipient_email: 'maria@x.com', subject: 'Interested in nurses', body_text: 'Yes please call me', lead_class: 'Hot', is_read: false, date: '2026-11-12T05:30:00+05:30' },
  { id: 'b', thread_id: 't1', direction: 'outbound', folder: 'sent', sender_email: 'maria@x.com', recipient_email: 'asha@acme.com', recipient_name: 'Asha Rao', subject: 'Nurses for Acme', body_text: 'Hello Asha', date: '2026-11-10T05:30:00+05:30' }
];
let root; let host;
beforeEach(() => {
  mocks.fetchEmailMessages.mockResolvedValue(msgs);
  mocks.fetchEmailLeads.mockResolvedValue([{ id: 'l1', email: 'asha@acme.com', contact_name: 'Asha Rao', company: 'Acme', role: 'Director', status: 'Responded', main_sent_date: '2026-11-10T05:30:00+05:30', responded_date: '2026-11-12T05:30:00+05:30', lead_class: 'Hot' }]);
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });
const render = async () => { await act(async () => { root.render(<EmailDashboard member={{ name: 'Admin', role: 'admin' }} />); }); await act(async () => {}); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await act(async () => {}); };
const byText = (sel, t) => [...host.querySelectorAll(sel)].find(e => e.textContent.includes(t));

describe('EmailDashboard', () => {
  it('overview shows the sends and the latest replies', async () => {
    await render();
    expect(host.textContent).toContain('Sent');
    expect(host.textContent).toContain('Interested in nurses');
  });
  it('inbox opens a mail with its conversation and a reply box', async () => {
    await render();
    await click(byText('button.st-nav', 'Inbox'));
    await click(byText('button.mm-mail', 'Interested in nurses'));
    expect(host.textContent).toContain('Yes please call me');
    expect(host.textContent).toContain('Earlier in this conversation');
    await click(byText('button', 'Reply'));
    expect(host.querySelector('textarea[aria-label="Reply"]')).toBeTruthy();
  });
  it('analytics: funnel, month by month and day by day, with a date filter', async () => {
    await render();
    await click(byText('button.st-nav', 'Analytics'));
    expect(host.textContent).toContain('Sequence funnel');
    expect(host.textContent).toContain('Month by month');
    expect(host.textContent).toContain('Day by day');
    expect(host.textContent).toContain('November 2026');
    const from = host.querySelector('input[type="date"]');
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(from, '2026-11-12'); from.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(host.textContent).toContain('Showing');
    expect(host.textContent).not.toContain('Tue, 10 Nov 2026');
  });
  it('contacts show where each person stands', async () => {
    await render();
    await click(byText('button.st-nav', 'Contacts'));
    expect(host.textContent).toContain('Asha Rao');
    expect(host.textContent).toContain('Replied');
  });
});
