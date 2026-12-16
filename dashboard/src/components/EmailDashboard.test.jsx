// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchEmailBodies: vi.fn(), enrichEmailMessage: vi.fn(row => row), fetchEmailMessages: vi.fn(), fetchEmailLeads: vi.fn(), sendEmailReply: vi.fn(), composeNewEmail: vi.fn(),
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
  it('shows loading progress until Maria’s mailbox is ready', async () => {
    let finish;
    mocks.fetchEmailMessages.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await act(async () => root.render(<EmailDashboard outreach="maria" member={{ name: 'Admin', role: 'admin' }} />));
    expect(document.body.querySelector('[role=progressbar]').getAttribute('aria-label')).toBe('Loading mailbox');
    expect(document.body.querySelector('.orbit-loading__info').textContent).toContain('1%');
    expect(document.body.querySelector('.orbit-loading-layer').parentElement).toBe(document.body);
    expect(document.body.querySelector('.orbit-loading__done')).toBeNull();
    await act(async () => finish(msgs));
    expect(document.body.querySelector('[role=progressbar]')).toBeNull();
    expect(document.body.querySelector('.orbit-loading__done').textContent).toContain('100%');
  });

  it('loads Maria’s message HTML only after a conversation opens', async () => {
    mocks.fetchEmailBodies.mockResolvedValue([{ id: 'a', body_html: '<p>Full original reply</p>' }]);
    await act(async () => root.render(<EmailDashboard outreach="maria" member={{ name: 'Admin', role: 'admin' }} />));
    expect(mocks.fetchEmailMessages).toHaveBeenCalledWith('all', { deferBodies: true });
    expect(mocks.fetchEmailBodies).not.toHaveBeenCalled();
    await click(byText('button', 'Interested in nurses'));
    expect(mocks.fetchEmailBodies).toHaveBeenCalledWith(['a', 'b']);
    expect(host.querySelector('[role=dialog]').textContent).toContain('Full original reply');
  });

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
    expect(host.querySelector('[role="textbox"][aria-label="Reply"]')).toBeTruthy();
  });
  it('attaches files to a new email and sends them with it', async () => {
    mocks.composeNewEmail.mockResolvedValue({ id: 'n', thread_id: 't9', direction: 'outbound', folder: 'sent', recipient_email: 'new@acme.com', subject: 'Hello', date: '2026-11-18T10:00:00+05:30' });
    await render();
    await click(byText('button.st-nav', 'New email'));
    const fill = async (el, value) => act(async () => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); });
    const labelled = (t) => [...host.querySelectorAll('label')].find(l => l.textContent.startsWith(t)).querySelector('input,textarea');
    await fill(labelled('To'), 'new@acme.com'); await fill(labelled('Subject'), 'Hello'); await act(async () => { const body = host.querySelector('[role="textbox"][aria-label="Email"]'); body.textContent = 'Please see the attached'; body.dispatchEvent(new Event('input', { bubbles: true })); });
    const input = host.querySelector('input[type="file"]');
    const pdf = new File(['PDFDATA'], 'offer.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [pdf], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });
    expect(host.textContent).toContain('offer.pdf');
    await click(byText('button', 'Send email'));
    const call = mocks.composeNewEmail.mock.calls[0][0];
    expect(call.attachments).toEqual([{ name: 'offer.pdf', type: 'application/pdf', size: 7, data: Buffer.from('PDFDATA').toString('base64') }]);
  });
  it('refuses a program as an attachment and says why', async () => {
    await render();
    await click(byText('button.st-nav', 'New email'));
    const input = host.querySelector('input[type="file"]');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'setup.exe')], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(host.textContent).toContain('programs and scripts are not allowed');
    expect(host.textContent).not.toContain('setup.exe 1 B');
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
