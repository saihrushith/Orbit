// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import CampaignToday from './CampaignToday';
import { byStep, finishText, fromAutoMail, fromWorker } from '../lib/campaignToday';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, box;
afterEach(async () => { if (root) await act(async () => root.unmount()); box?.remove(); root = null; });
const render = async (element) => {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => root.render(element));
};
const line = (list, step, n) => ({ list, step, toSend: n + 1, sent: 1, pending: n, failed: 0, sentAll: 10 * n, toCome: n, replied: 1, bounced: 0 });
const worker = { today: '2026-12-21', paused: false, sendsToday: true, startHour: 9, endHour: 18, lists: [{ key: 'healthcare', label: 'Healthcare' }, { key: 'uni', label: 'Universities' }],
  rows: [line('healthcare', 0, 4), line('healthcare', 1, 2), line('uni', 0, 3)], finish: { at: '2026-12-21T11:00:00.000Z', left: 0 } };

describe('today and overall', () => {
  it('adds the sectors up per step, or shows one sector', () => {
    const data = fromWorker(worker);
    const all = byStep(data);
    expect(all.lines.map(l => [l.step, l.toSend, l.sent, l.pending])).toEqual([[0, 9, 2, 7], [1, 3, 1, 2]]);
    expect(all.total).toMatchObject({ toSend: 12, sent: 3, pending: 9, sentAll: 90 });
    expect(byStep(data, 'uni').lines.map(l => l.pending)).toEqual([3]);
    expect(data.hours).toBe('9:00 am to 6:00 pm');
  });

  it('says when today finishes, or what is left when the hours end', () => {
    expect(finishText({ at: '2026-12-21T11:00:00.000Z', left: 0 })).toBe("At the current speed, today's emails finish around 4:30 pm (India time).");
    expect(finishText({ at: '2026-12-21T12:30:00.000Z', left: 20, reason: 'hours_end' })).toBe('Sending stops at 6:00 pm with about 20 still waiting. They go on the next sending day.');
    expect(finishText({ done: true })).toBe('Everything planned for today has gone.');
    expect(finishText({ done: true }, 'Sending is paused.')).toBe('Sending is paused.');
  });

  it("keeps Deeksha's still-to-come as one total", () => {
    const data = fromAutoMail({ today: '2026-12-21', on: true, from: '09:00', to: '18:00', stillToCome: 900, finish: { done: true },
      rows: [{ position: 'Nurse', toSend: 5, sent: 3, pending: 2, failed: 0, sentAll: 40, replied: 2, bounced: 1 }] });
    expect(byStep(data).total).toMatchObject({ toSend: 5, toCome: 900 });
    expect(byStep(data).lines[0].toCome).toBe(null);
  });

  it('shows both tables and a sector picker', async () => {
    await render(<CampaignToday load={async () => fromWorker(worker)} />);
    const [today, overall] = box.querySelectorAll('table');
    expect(today.textContent).toContain('First email9270');
    expect(today.textContent).toContain('Follow-up 13120');
    expect(today.textContent).toContain('Total12390');
    expect(overall.textContent).toContain('Sent so far');
    expect(box.textContent).toContain('finish around 4:30 pm');
    expect(box.textContent).not.toContain('contact pool');
    const pick = box.querySelector('select');
    await act(async () => { pick.value = 'uni'; pick.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(box.querySelector('table').textContent).toContain('First email4130');
  });

  it('says the first email still to come includes the Healthcare contact pool', async () => {
    await render(<CampaignToday load={async () => fromWorker({ ...worker, pool: 9000 })} />);
    expect(box.textContent).toContain('including 9,000 Healthcare contacts still in the contact pool');
    const pick = box.querySelector('select');
    await act(async () => { pick.value = 'uni'; pick.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(box.textContent).not.toContain('contact pool');
  });

  it('shows the reason when the numbers cannot load', async () => {
    await render(<CampaignToday load={async () => { throw new Error("Today's numbers need the latest mail worker on the server."); }} />);
    expect(box.textContent).toContain('need the latest mail worker');
  });
});
