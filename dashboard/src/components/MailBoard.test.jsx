// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  mailOverview: vi.fn(),
  autoMailContacts: vi.fn(), autoMailTemplates: vi.fn(), autoMailSaveTemplates: vi.fn(), autoMailSettings: vi.fn(async () => ({ perDay: 200 })),
  autoMailStats: vi.fn(), autoMailOn: vi.fn(async () => ({ on: false })), autoMailRetry: vi.fn(async () => ({ retried: 1 }))
}));
vi.mock('../lib/atsClient', () => mocks);
const mail = vi.hoisted(() => ({
  fetchEmailMessages: vi.fn(async () => []), fetchEmailLeads: vi.fn(async () => []), sendEmailReply: vi.fn(), composeNewEmail: vi.fn(),
  updateMessageClassification: vi.fn(), markEmailReadStatus: vi.fn(), deleteEmailMessage: vi.fn(), setMailbox: vi.fn(),
  getAccountConfig: vi.fn(() => ({ displayName: 'Deeksha', email: 'deeksha@x.com' }))
}));
vi.mock('../lib/emailClient', () => mail);
vi.mock('./AtsSheetWorkspace', () => ({ default: () => null }));

import MailBoard from './MailBoard';

const overview = { success: true, today: '2026-11-18', cap: 0, sentToday: 0, account: { id: 1, name: 'Deeksha', from_name: 'Deeksha Divakar', from_email: '' } };
const stats = {
  today: '2026-11-18', from: '2026-11-17', to: '2026-11-18',
  config: { on: true, setUp: true, perDay: 325, from: '09:00', to: '18:00', nextAt: 0, sender: { user: 'migrationassistant12@orbitsi.com', fromName: 'Orbit Migration Advisory' } },
  totals: { sentAll: 1, sentToday: 1, queuedNew: 0, queuedBacklog: 650, failed: 1, skipped: 0, sentInRange: 1, failedInRange: 0 },
  daily: [], byTemplate: [], byPosition: [], byReference: [], recent: [], replies: { people: 0, messages: 0, bounced: 0, automatic: 0, otherInbound: 0, byClass: [], latest: [] }
};
const templates = [
  { id: 'visitor', name: 'Visitor visa', match: 'visitor, subclass 600', subject: 'A quick question about your Australian travel plans', body: 'Hello,\n\nThank you for your interest.' },
  { id: 'pathway', name: 'Fallback', match: '', subject: 'What is your preferred migration pathway?', body: 'Hello,' }
];
const people = { counts: { all: 3, sent: 1, queued: 1, failed: 1, skipped: 0 }, total: 3, rows: [
  { lead_id: 1, name: 'Rosa', email: 'rosa@example.com', position: 'Visitor Visa', reference: 'Migration Leads', status: 'sent', template_id: 'visitor', at: '2026-11-18T10:00:00+05:30', error: null, reply: { cls: 'Hot', folder: 'inbox', at: '2026-11-18T11:00:00+05:30' } },
  { lead_id: 2, name: 'Bo', email: 'bo@example.com', position: 'Nurse', reference: 'Migration Leads', status: 'queued', template_id: null, at: null, error: null, reply: null },
  { lead_id: 3, name: 'Cy', email: 'cy@example.com', position: '189', reference: 'Migration Leads', status: 'failed', template_id: 'gsm', at: '2026-11-18T10:05:00+05:30', error: 'The mail server did not accept the email.', reply: null }
] };

let root; let host;
beforeEach(() => {
  mocks.mailOverview.mockResolvedValue(overview);
  mocks.autoMailStats.mockResolvedValue(stats);
  mocks.autoMailTemplates.mockResolvedValue({ templates });
  mocks.autoMailSaveTemplates.mockImplementation(async (list) => ({ templates: list }));
  mocks.autoMailContacts.mockResolvedValue(people);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });

const render = async () => { await act(async () => { root.render(<MailBoard member={{ name: 'Deeksha Divakar', accessProfile: 'Deeksha', role: 'ats' }} />); }); await act(async () => {}); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await act(async () => {}); };
const byText = (sel, t) => [...host.querySelectorAll(sel)].find(e => e.textContent.includes(t));
// The pages load their data a moment after they open: wait until the screen shows what is expected (up to 3 seconds).
const until = async (check) => { for (let i = 0; i < 60 && !check(); i += 1) await act(async () => { await new Promise(r => setTimeout(r, 50)); }); };
const type = async (el, value) => act(async () => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });

describe('MailBoard (Deeksha)', () => {
  it('has the pages of the automatic first emails and none of the old follow-up ones', async () => {
    await render();
    expect(mail.setMailbox).toHaveBeenCalledWith('dk_', expect.objectContaining({ displayName: expect.any(String) }));
    const nav = [...host.querySelectorAll('button.st-nav')].map(b => b.textContent);
    for (const page of ['Overview', 'Analytics', 'Inbox', 'New email', 'First emails', 'People emailed', 'Drafts', 'Settings']) expect(nav.some(n => n.includes(page))).toBe(true);
    for (const gone of ['Contacts', 'Sheet', 'Add contacts']) expect(nav.some(n => n === gone || n.startsWith(`${gone}`) && !n.includes('emailed'))).toBe(false);
  });

  it('analytics has no follow-up steps or columns', async () => {
    await render();
    await click(byText('button.st-nav', 'Analytics'));
    expect(host.textContent).toContain('Emails sent');
    expect(host.textContent).not.toContain('Sequence funnel');
    expect(host.textContent).not.toContain('Follow-up 1');
  });

  it('people emailed: every lead with what happened and who wrote back, filtered by status', async () => {
    await render();
    await click(byText('button.st-nav', 'People emailed'));
    await until(() => host.textContent.includes('Rosa'));
    expect(host.textContent).toContain('Rosa');
    expect(host.textContent).toContain('Replied · Hot');
    expect(host.textContent).toContain('Failed: The mail server did not accept the email.');
    await click(byText('button.st-chip', 'Failed'));
    await until(() => mocks.autoMailContacts.mock.calls.at(-1)?.[0] === 'failed');
    expect(mocks.autoMailContacts).toHaveBeenLastCalledWith('failed', '', 300);
  });

  it('drafts: the sales team\'s drafts by Position can be edited, saved and added to', async () => {
    await render();
    await click(byText('button.st-nav', 'Drafts'));
    await until(() => host.querySelector('[role="tab"]'));
    expect(host.querySelector('input[value="visitor, subclass 600"]')).toBeTruthy();
    expect(host.textContent).toContain('Thank you for your interest.');
    await type(host.querySelector('input[value="A quick question about your Australian travel plans"]'), 'New subject');
    await click(byText('button', 'Save drafts'));
    expect(mocks.autoMailSaveTemplates).toHaveBeenCalledWith([expect.objectContaining({ id: 'visitor', subject: 'New subject' }), expect.objectContaining({ id: 'pathway' })]);
    await click(byText('button', 'Add a draft'));
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(3);
  });

  it('settings: the switch, the backlog pace and the failed ones', async () => {
    await render();
    await click(byText('button.st-nav', 'Settings'));
    await until(() => host.textContent.includes('migrationassistant12'));
    expect(host.textContent).toContain('migrationassistant12@orbitsi.com');
    expect(host.textContent).toContain('650 waiting');
    await type(host.querySelector('input[type="number"]'), '200');
    await click(byText('button', 'Save'));
    expect(mocks.autoMailSettings).toHaveBeenCalledWith({ perDay: 200, from: '09:00', to: '18:00' });
    await click(byText('button', 'Try the failed ones again'));
    expect(mocks.autoMailRetry).toHaveBeenCalled();
    await click(host.querySelector('input[type="checkbox"]'));
    expect(mocks.autoMailOn).toHaveBeenCalledWith(false);
  });
});
