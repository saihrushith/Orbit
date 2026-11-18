// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const stats = {
  today: '2026-11-18', from: '2026-11-12', to: '2026-11-18',
  config: { on: true, setUp: true, perDay: 325, from: '09:00', to: '18:00', nextAt: 0 },
  totals: { sentAll: 40, sentToday: 12, queuedNew: 1, queuedBacklog: 1250, failed: 2, skipped: 3, sentInRange: 40, failedInRange: 2 },
  daily: [{ day: '2026-11-18', sent: 12, failed: 1 }],
  byTemplate: [{ name: 'visitor', count: 30 }], byPosition: [{ name: 'Visitor Visa', count: 30 }], byReference: [{ name: 'Migration Leads', count: 40 }],
  recent: [{ lead_id: 7, name: 'Rosa', email: 'rosa@example.com', status: 'sent', at: '2026-11-18T10:00:00+05:30', template_id: 'visitor', position: 'Visitor Visa', reference: 'Migration Leads', subject: 'S', error: null }],
  replies: { people: 4, messages: 5, bounced: 2, automatic: 1, otherInbound: 3, byClass: [{ name: 'Hot', count: 3 }, { name: 'Warm', count: 2 }],
    latest: [{ id: 1, at: '2026-11-18T12:00:00+05:30', lead_id: 7, name: 'Rosa', from: 'rosa@example.com', subject: 'Re: One question', folder: 'inbox', cls: 'Hot', snippet: 'Yes please call me' }] }
};
const mocks = vi.hoisted(() => ({ autoMailStats: vi.fn(), autoMailOn: vi.fn(async () => ({ on: false })), autoMailRetry: vi.fn(async () => ({ retried: 2 })) }));
vi.mock('../lib/atsClient', () => mocks);

import AutoEmails from './AutoEmails';

let root;
let host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); });
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });
const mount = async (props) => {
  mocks.autoMailStats.mockResolvedValue(stats);
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<AutoEmails {...props} />); });
  await flush();
};

describe('AutoEmails', () => {
  it('shows what was sent and what came back', async () => {
    await mount({});
    const text = host.textContent;
    expect(text).toContain('Sending');
    expect(text).toContain('People who replied');
    expect(text).toContain('10% of the 40 sent');
    expect(text).toContain('Latest replies');
    expect(text).toContain('Yes please call me');
    expect(text).toContain('Reply'); // the kind of the latest message
    expect(text).toContain('By reply type');
    expect(text).not.toContain('Pause sending'); // no switch unless the screen is given the control
  });

  it('lets Deeksha or an admin pause it and try the failed ones again', async () => {
    await mount({ canControl: true });
    const button = (label) => [...host.querySelectorAll('button')].find(b => b.textContent.includes(label));
    await act(async () => { button('Pause sending').click(); });
    expect(mocks.autoMailOn).toHaveBeenCalledWith(false);
    await act(async () => { button('Try the failed ones again').click(); });
    expect(mocks.autoMailRetry).toHaveBeenCalled();
  });
});
