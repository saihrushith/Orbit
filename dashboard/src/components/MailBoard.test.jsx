// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  mailOverview: vi.fn(),
  mailContacts: vi.fn(),
  mailAddContacts: vi.fn(async () => ({ success: true, added: 2, alreadyThere: 0, invalid: [] })),
  mailSetContact: vi.fn(async (id, c) => ({ contact: { id, ...c } })),
  mailTemplates: vi.fn(),
  mailSaveTemplate: vi.fn(async (step, subject, body, active) => ({ template: { step, subject, body, active } })),
  mailInbox: vi.fn(async () => ({ messages: [] })),
  mailSettings: vi.fn(async () => ({ success: true }))
}));
vi.mock('../lib/atsClient', () => mocks);

import { MailAutomation as MailBoard } from './MailBoard';

const overview = {
  success: true, today: '2026-11-13', cap: 20, sentToday: 5, sendingDays: 0, ready: [], replies30: 3, replyClasses: { hot: 1 },
  account: { id: 1, name: 'Deeksha', daily_cap: 100, ramp_start: 20, ramp_step: 10, send_time: '05:30', gaps: '3,3,4,7', paused: true, connected_at: null, from_name: 'Deeksha Divakar' },
  counts: { queued: 120, active: 30, replied: 4, bounced: 2, unsubscribed: 1, completed: 0, invalid: 0 },
  daily: [{ day: '2026-11-12', sent: 18, replies: 1, bounces: 0 }], hot: [{ at: '2026-11-13T10:00:00+05:30', subject: 'Re: Visas', contact: { name: 'Asha Rao', company: 'Acme', email: 'a@acme.com' } }]
};
const templates = [0, 1, 2, 3, 4].map(step => ({ step, label: `Email ${step}`, subject: step === 0 ? 'Hello {{first_name}}' : '', body: step === 0 ? 'Hi {{first_name}} from {{company}}' : '', active: false }));

let root; let host;
beforeEach(() => {
  mocks.mailOverview.mockResolvedValue(overview);
  mocks.mailTemplates.mockResolvedValue({ templates });
  mocks.mailContacts.mockResolvedValue({ total: 1, rows: [{ id: 7, email: 'asha@acme.com', name: 'Asha Rao', company: 'Acme', role: 'Director', status: 'active', step: 1, last_sent_at: '2026-11-12T05:30:00+05:30', next_due: '2026-11-17', reply_class: null, notes: '' }] });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });

const render = async () => { await act(async () => { root.render(<MailBoard initialView="overview" member={{ name: 'Deeksha Divakar', role: 'ats' }} />); }); await act(async () => {}); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await act(async () => {}); };
const byText = (sel, t) => [...host.querySelectorAll(sel)].find(e => e.textContent.includes(t));

describe('MailBoard', () => {
  it('shows today against the daily limit and says what is missing before sending can start', async () => {
    await render();
    expect(host.textContent).toContain('Email overview');
    expect(host.textContent).toContain('Write the main email in Drafts');
    expect(host.textContent).toContain('120'); // waiting
    expect(host.textContent).toContain('Asha Rao'); // the interested reply
  });

  it('drafts: a preview with a sample contact, and unknown merge fields are refused', async () => {
    await render();
    await click(byText('button.st-nav', 'Drafts'));
    expect(host.textContent).toContain('Hello Asha');
    expect(host.textContent).toContain('Hi Asha from Acme Pty');
    const body = host.querySelector('textarea[aria-label="Email"]');
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(body, 'Hi {{frist_name}}'); body.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(host.textContent).toContain('Unknown merge field');
    expect(byText('button', 'Save').disabled).toBe(true);
  });

  it('contacts: lists them and adds pasted ones', async () => {
    await render();
    await click(byText('button.st-nav', 'Contacts'));
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
    expect(host.textContent).toContain('asha@acme.com');
    expect(host.textContent).toContain('1 of 5');
    await click(byText('button', 'Add contacts'));
    const box = host.querySelector('#mail-paste');
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(box, 'b@corp.com, Bob\nc@corp.com'); box.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(byText('button', 'Add 2 contacts')).toBeDefined();
    await click(byText('button', 'Add 2 contacts'));
    expect(mocks.mailAddContacts).toHaveBeenCalledWith('b@corp.com, Bob\nc@corp.com');
  });
});
