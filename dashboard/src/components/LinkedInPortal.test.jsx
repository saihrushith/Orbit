// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/atsClient', () => ({ linkedin: vi.fn() }));
vi.mock('../../api/_lib/orbitData.js', () => ({ callData: vi.fn(), getDb: () => null }));
vi.mock('../lib/teamAuth', async (original) => ({ ...await original(), getCachedMember: vi.fn() }));

import { linkedin } from '../lib/atsClient';
import { istInputs, messageStatus, readLinks, readLeadCsv } from '../lib/linkedin';
import { canAccessPortal, getCachedMember } from '../lib/teamAuth';
import { handleLinkedin } from '../../api/_lib/linkedin.js';
import { apiKey } from '../../../vps-db/linkedin/keys.mjs';
import LinkedInAlerts from './LinkedInAlerts';
import LinkedInPortal from './LinkedInPortal';

const ago = '2026-12-20T07:59:00Z';
const message = { id: 4, profile_url: 'https://www.linkedin.com/in/asha/', body: 'Hi Asha', send_at: ago, state: 'scheduled', actor_name: 'Sai' };
const who = (role, portals = []) => ({ id: 1, name: 'Vivek', role, status: 'approved', access: { portals } });
let root, box;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const render = async (element) => {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => root.render(element));
};
const button = (text) => [...box.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const type = (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-20T08:00:00Z'));
  linkedin.mockReset();
});
afterEach(async () => { if (root) await act(async () => root.unmount()); box?.remove(); root = null; vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('LinkedIn messages', () => {
  const answer = (messages) => linkedin.mockImplementation(async (op) => (op === 'list' ? { messages } : { added: 2 }));

  it('schedules every pasted link at the chosen India time', async () => {
    answer([]);
    await render(<LinkedInPortal member={{ name: 'Sai' }} />);
    const [links, body] = box.querySelectorAll('textarea');
    await type(links, 'https://www.linkedin.com/in/a1/\nlinkedin.com/in/b2');
    await type(body, 'Hello');
    await type(box.querySelector('input[type=date]'), '2026-12-21');
    expect(button('Schedule 2 messages').disabled).toBe(true); // no time yet
    await type(box.querySelector('input[type=time]'), '09:15');
    await act(async () => button('Schedule 2 messages').click());
    expect(linkedin).toHaveBeenCalledWith('schedule', { links: ['https://www.linkedin.com/in/a1/', 'linkedin.com/in/b2'], body: 'Hello', sendAt: '2026-12-21T03:45:00.000Z' });
    expect(box.textContent).toContain('2 messages scheduled for 21 Dec');
  });

  it('copies the message, opens the profile, and is sent only when the person says so', async () => {
    answer([message]);
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await render(<LinkedInPortal member={{ name: 'Sai' }} />);
    expect(box.textContent).toContain('Ready to send');
    await act(async () => button('Copy and open profile').click());
    expect(writeText).toHaveBeenCalledWith('Hi Asha');
    expect(open).toHaveBeenCalledWith(message.profile_url, '_blank', 'noopener');
    expect(linkedin).not.toHaveBeenCalledWith('sent', expect.anything());
    await act(async () => button('I sent it').click());
    expect(linkedin).toHaveBeenCalledWith('sent', { id: 4 });
    open.mockRestore();
  });

  it('uses a saved set, and stops its follow-ups when they reply', async () => {
    const plan = { id: 3, name: 'Nurses', steps: [{ body: 'First text', days: 0 }, { body: 'Second text', days: 2 }] };
    const followup = { ...message, id: 9, body: 'Second text', step: 1, followups: 1, thread: 4 };
    const first = { ...message, state: 'sent', step: 0, followups: 1, thread: 4 };
    linkedin.mockImplementation(async (op) => (op === 'list' ? { messages: [followup, first], plans: [plan] } : op === 'sent' ? { next: '2026-12-21T03:45:00.000Z' } : { added: 1 }));
    await render(<LinkedInPortal member={{ name: 'Sai' }} />);
    expect(box.textContent).toContain('Follow-up 1, 2 days laterSecond text');
    await type(box.querySelector('textarea'), 'linkedin.com/in/b2');
    await type(box.querySelector('input[type=date]'), '2026-12-21');
    await type(box.querySelector('input[type=time]'), '09:15');
    await act(async () => button('Schedule message').click());
    expect(linkedin).toHaveBeenCalledWith('schedule', { links: ['linkedin.com/in/b2'], planId: 3, sendAt: '2026-12-21T03:45:00.000Z' });
    await act(async () => button('I sent it').click());
    expect(box.textContent).toContain('Next follow-up: 21 Dec');
    await act(async () => button('They replied').click());
    await act(async () => button('Record reply and stop follow-ups').click());
    expect(linkedin).toHaveBeenCalledWith('replied', { id: 9, note: '' });
  });

  it('saves a first message with follow-ups', async () => {
    answer([]);
    await render(<LinkedInPortal member={{ name: 'Sai' }} />);
    await act(async () => button('New saved messages').click());
    const dialog = box.querySelector('[role=dialog]');
    await type(dialog.querySelector('input:not([type=number])'), 'Nurses');
    const [one, two] = dialog.querySelectorAll('textarea');
    await type(one, 'Hello');
    expect(button('Save').disabled).toBe(true); // the follow-up is still empty
    await type(two, 'Any news?');
    await type(dialog.querySelector('input[type=number]'), '3');
    await act(async () => button('Save').click());
    expect(linkedin).toHaveBeenCalledWith('savePlan', { id: undefined, name: 'Nurses', steps: [{ body: 'Hello', days: 0 }, { body: 'Any news?', days: 3 }] });
    expect(box.querySelector('[role=dialog]')).toBe(null);
  });

  it('reads links, times and statuses', () => {
    expect(readLinks('a.com linkedin.com/in/x1, linkedin.com/company/y')).toEqual({ links: ['linkedin.com/in/x1'], wrong: ['a.com', 'linkedin.com/company/y'] });
    expect(istInputs('2026-12-20T20:00:00Z')).toEqual({ date: '2026-12-21', time: '01:30' });
    expect(messageStatus(message).label).toBe('Ready to send');
    expect(messageStatus({ ...message, send_at: '2999-01-01T00:00:00Z' }).label).toBe('Scheduled');
    expect(messageStatus({ state: 'sent', replied_at: 'x' }).label).toBe('Replied');
  });

  it('reads quoted CSV fields and reports missing profile rows', () => {
    const source='Full Name,LinkedIn Profile URL,Company,Role,Custom Variable 1\n"Asha Sharma",linkedin.com/in/asha,"Orbit, AU",Owner,Hello\nNo Profile,,Example,,';
    expect(readLeadCsv(source)).toEqual({invalid:[3],leads:[{full_name:'Asha Sharma',profile_url:'linkedin.com/in/asha',company:'Orbit, AU',role:'Owner',custom_variable_1:'Hello'}]});
  });

  it('opens LinkedIn review for admins and keeps Orbit Outreach separate', () => {
    expect(canAccessPortal(who('admin'), 'linkedin')).toBe(true);
    expect(canAccessPortal(who('admin'), 'outreach')).toBe(false);
    expect(canAccessPortal(who('custom', ['linkedin']), 'outreach')).toBe(false);
    expect(canAccessPortal(who('custom', ['outreach']), 'outreach')).toBe(false);
    expect(canAccessPortal(who('sales'), 'linkedin')).toBe(false);
    expect(canAccessPortal({ ...who('admin'), recruiterDemo: true }, 'linkedin')).toBe(false);
    expect(canAccessPortal(who('custom', ['linkedin']), 'linkedin')).toBe(false);
    expect(canAccessPortal(who('custom', ['content']), 'linkedin')).toBe(false);
  });
});

describe('the alert on every page', () => {
  it('notifies admins of due LinkedIn review tasks', async () => {
    getCachedMember.mockReturnValue(who('admin'));
    linkedin.mockResolvedValue({ due: [{ id: 4, send_at: ago }] });
    const shown = vi.fn();
    vi.stubGlobal('Notification', Object.assign(function Notification(title) { shown(title); }, { permission: 'granted' }));
    await render(<LinkedInAlerts />);
    expect(linkedin).toHaveBeenCalledWith('due');
    expect(shown).toHaveBeenCalled();
    expect(box.textContent).toContain('1 LinkedIn message is ready to send');
  });

  it('asks nothing for people without the page', async () => {
    for (const member of [null, who('sales')]) {
      getCachedMember.mockReturnValue(member);
      await render(<LinkedInAlerts />);
      expect(linkedin).not.toHaveBeenCalled();
      await act(async () => root.unmount());
      root = null;
    }
  });
});

describe('the connection to the server', () => {
  const secret = 's'.repeat(40);
  beforeEach(() => { vi.stubEnv('ORBIT_DIRECT_DB_KEY', secret); vi.stubEnv('ORBIT_DIRECT_DB_URL', 'https://server.example.test/orbit-direct-db'); });

  it('uses the key the server expects, and the signed-in person as the actor', async () => {
    const fetched = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, added: 1 }) }));
    vi.stubGlobal('fetch', fetched);
    await handleLinkedin({ action: 'linkedin', op: 'schedule', links: ['x'], actor: 'someone else' }, { id: 7, name: 'Sai' });
    const [url, options] = fetched.mock.calls[0];
    expect(url).toBe('https://server.example.test/orbit-linkedin/api/schedule');
    expect(options.headers['x-orbit-linkedin-key']).toBe(apiKey(secret));
    expect(JSON.parse(options.body)).toEqual({ links: ['x'], actor: '7', actorName: 'Sai' });
    for (const op of ['login', '../login', 'settings', 'send', 'outbound']) await expect(handleLinkedin({ op }, { id: 7 })).rejects.toThrow('Unknown action');
  });

  it('passes on the server\'s reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ success: false, error: 'This message has changed.' }) })));
    await expect(handleLinkedin({ op: 'edit' }, { id: 7 })).rejects.toMatchObject({ status: 409, message: 'This message has changed.' });
  });
});
