// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/atsClient', () => ({ linkedin: vi.fn() }));
vi.mock('../../api/_lib/orbitData.js', () => ({ callData: vi.fn(), getDb: () => null }));

import { linkedin } from '../lib/atsClient';
import { istInputs, messageStatus, readLinks } from '../lib/linkedin';
import { canAccessPortal } from '../lib/teamAuth';
import { handleLinkedin } from '../../api/_lib/linkedin.js';
import { apiKey, ticketFor } from '../../../vps-db/linkedin/keys.mjs';
import LinkedInPortal from './LinkedInPortal';

const message = { id: 4, profile_url: 'https://www.linkedin.com/in/asha/', person_name: 'Asha Rao', body: 'Hi', send_at: '2026-12-20T04:30:00Z', state: 'scheduled', test_only: false };
const account = { signed_in: true, paused_reason: null, daily_cap: 15, today: 2 };
let root, box;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const show = async (data) => {
  linkedin.mockImplementation(async (op) => (op === 'list' ? { success: true, ...data } : { success: true, added: 2 }));
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => root.render(<LinkedInPortal member={{ name: 'Sai' }} />));
};
const button = (text) => [...box.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const type = (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});

describe('LinkedIn messages', () => {
  beforeEach(() => linkedin.mockReset());
  afterEach(async () => { if (root) await act(async () => root.unmount()); box?.remove(); root = null; });

  it('schedules every pasted link at the chosen India time', async () => {
    await show({ messages: [message], account });
    expect(box.textContent).toContain('2 of 15 used for today');
    expect(box.textContent).toContain('20 Dec');
    const [links, body] = box.querySelectorAll('textarea');
    await type(links, 'https://www.linkedin.com/in/a1/\nlinkedin.com/in/b2');
    await type(body, 'Hello');
    await type(box.querySelector('input[type=date]'), '2026-12-21');
    await type(box.querySelector('input[type=time]'), '09:15');
    await act(async () => button('Schedule 2 messages').click());
    expect(linkedin).toHaveBeenCalledWith('schedule', { links: ['https://www.linkedin.com/in/a1/', 'linkedin.com/in/b2'], body: 'Hello', sendAt: '2026-12-21T03:45:00.000Z' });
    expect(box.textContent).toContain('2 messages scheduled for 21 Dec');
  });

  it('says why nothing is sent, and offers Resume only where resuming is right', async () => {
    await show({ messages: [], account: { ...account, paused_reason: 'checkpoint' } });
    expect(box.textContent).toContain('asking for a security check');
    expect(button('Resume')).toBeUndefined();
    await act(async () => root.unmount());
    await show({ messages: [], account: { ...account, paused_reason: 'manual' } });
    expect(button('Resume')).toBeTruthy();
    await act(async () => root.unmount());
    await show({ messages: [], account: { ...account, signed_in: false } });
    expect(button('Sign in to LinkedIn')).toBeTruthy();
  });

  it('reads links, times and statuses', () => {
    expect(readLinks('a.com linkedin.com/in/x1, linkedin.com/company/y')).toEqual({ links: ['linkedin.com/in/x1'], wrong: ['a.com', 'linkedin.com/company/y'] });
    expect(istInputs('2026-12-20T20:00:00Z')).toEqual({ date: '2026-12-21', time: '01:30' });
    expect(messageStatus({ state: 'sent', replied_at: 'x' }).label).toBe('Replied');
    expect(messageStatus({ state: 'failed', test_only: true }).label).toBe('Test failed');
  });

  it('is for admins and logins that were given it', () => {
    const who = (role, portals = []) => ({ id: 1, name: 'Vivek', role, status: 'approved', access: { portals } });
    expect(canAccessPortal(who('admin'), 'linkedin')).toBe(true);
    expect(canAccessPortal(who('sales'), 'linkedin')).toBe(false);
    expect(canAccessPortal({ ...who('admin'), recruiterDemo: true }, 'linkedin')).toBe(false);
    expect(canAccessPortal(who('custom', ['linkedin']), 'linkedin')).toBe(true);
    expect(canAccessPortal(who('custom', ['content']), 'linkedin')).toBe(false);
  });
});

describe('the connection to the worker', () => {
  const secret = 's'.repeat(40);
  beforeEach(() => { vi.stubEnv('ORBIT_DIRECT_DB_KEY', secret); vi.stubEnv('ORBIT_DIRECT_DB_URL', 'https://server.example.test/orbit-direct-db'); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('uses the key and the sign-in link the worker expects, and the signed-in person as the actor', async () => {
    const fetched = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, added: 1 }) }));
    vi.stubGlobal('fetch', fetched);
    await handleLinkedin({ action: 'linkedin', op: 'schedule', links: ['x'], actor: 'someone else' }, { id: 7, name: 'Sai' });
    const [url, options] = fetched.mock.calls[0];
    expect(url).toBe('https://server.example.test/orbit-linkedin/api/schedule');
    expect(options.headers['x-orbit-linkedin-key']).toBe(apiKey(secret));
    expect(JSON.parse(options.body)).toEqual({ links: ['x'], actor: '7', actorName: 'Sai' });
    const { url: link } = await handleLinkedin({ op: 'login' }, { id: 7 });
    const ticket = link.split('#')[1];
    const [expires, nonce] = ticket.split('.');
    expect(ticket).toBe(ticketFor(secret, expires, nonce));
    await expect(handleLinkedin({ op: '../login' }, { id: 7 })).rejects.toThrow('Unknown action');
  });

  it('passes on the worker\'s reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ success: false, error: 'Pick another day.' }) })));
    await expect(handleLinkedin({ op: 'schedule' }, { id: 7 })).rejects.toMatchObject({ status: 409, message: 'Pick another day.' });
  });
});
