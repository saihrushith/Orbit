// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import OutreachCustomEngine from './OutreachCustomEngine';
import { applyGaps, filterContacts, istSendAt, nextFollowups, sentDays } from '../lib/outreachCustom';
import { outreachCustom } from '../lib/emailClient';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const saved = vi.hoisted(() => new Map());
vi.mock('../lib/emailClient', () => ({ outreachCustom: vi.fn() }));
vi.mock('../lib/dbClient', () => ({
  getDb: () => ({ from: () => ({
    select: () => ({ eq: (_, key) => ({ maybeSingle: async () => ({ data: saved.has(key) ? { value: saved.get(key) } : null }) }) }),
    upsert: async ([row]) => { saved.set(row.key, row.value); return {}; }
  }) })
}));

const contact = (row, step) => ({ table: 'sl_hospitality', row, list: 'hospitality', recipient: `${row}@example.test`, step, due: '2026-12-15', name: '', company: '', lastSent: null });

it('queues only the picked follow-ups after a confirmation', async () => {
  vi.mocked(outreachCustom).mockImplementation(async (_, action) => ({
    customCandidates: { candidates: [contact(2, 1), contact(3, 0)], lists: [{ key: 'hospitality', label: 'Hospitality' }], excluded: { stopped: 4 }, cadenceSeconds: 240 },
    customJobs: { jobs: [] },
    customQueue: { queued: 1, rejected: {} }
  })[action]);
  window.confirm = vi.fn(() => true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<OutreachCustomEngine mailbox="sales" />));
  expect(host.textContent).toContain('4 replied, bounced or closed');
  await act(async () => host.querySelector('input[aria-label="Pick 2@example.test"]').click());
  await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent.startsWith('Send 1')).click());
  const [, , request] = vi.mocked(outreachCustom).mock.calls.find(call => call[1] === 'customQueue');
  expect(request.items).toEqual([{ table: 'sl_hospitality', row: 2, recipient: '2@example.test', step: 1 }]);
  expect(request.sendAt).toBeNull();
  expect(host.textContent).toContain('1 email in the queue.');
  await act(async () => root.unmount());
  host.remove();
});

it('reads a chosen date as India time and puts edited gaps into the drafts', () => {
  expect(istSendAt('2026-12-18', '10:00')).toBe('2026-12-18T04:30:00.000Z');
  const drafts = { lists: { hospitality: { steps: [{ subject: 'a' }, { subject: 'b' }] } } };
  expect(applyGaps(drafts, { 'hospitality:1': 5 }).lists.hospitality.steps[1]).toEqual({ subject: 'b', gap: 5 });
  expect(() => applyGaps(drafts, { 'hospitality:1': 0 })).toThrow('1 to 90');
});

it('filters by the day the last email went out and names the next follow-up date', () => {
  const sentAt = [null, '2026-12-11T05:00:00.000Z', '2026-12-11T19:00:00.000Z'];
  const people = sentAt.map((lastSent, i) => ({ ...contact(i + 2, lastSent ? 1 : 0), lastSent }));
  expect(sentDays(people)).toEqual([['2026-12-12', 1], ['2026-12-11', 1]]);
  expect(filterContacts(people, { sent: '2026-12-11' }).map(item => item.row)).toEqual([3]);
  const lists = [{ key: 'hospitality', label: 'Hospitality', total: 4, ready: 4, gaps: [0, 2, 3, 3] }];
  const week = { weekdays: [1, 2, 3, 4, 5], holidays: [] };
  expect(nextFollowups([people[1]], lists, '2026-12-14', week)[0].text).toContain('Follow-up 2 goes automatically on Thu');
  expect(nextFollowups([people[1]], lists, '2026-12-14', week)[0].text).toContain('17 Dec');
  expect(nextFollowups([people[1]], lists, '2026-12-14', { ...week, holidays: ['2026-12-15'] })[0].text).toContain('18 Dec');
});
