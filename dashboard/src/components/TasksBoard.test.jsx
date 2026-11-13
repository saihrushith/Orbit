// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  loadTasks: vi.fn(),
  loadAts: vi.fn(),
  openTask: vi.fn(async () => ({ history: [{ at: '2026-11-12T05:00:00.000Z', by: 'Vivek', text: 'called, no answer' }] })),
  saveTask: vi.fn(async () => ({ success: true })),
  assignTask: vi.fn(async () => ({ success: true })),
  logPhoneCopy: vi.fn(async () => ({}))
}));
vi.mock('../lib/atsClient', () => ({ ...mocks, getTasksSummary: vi.fn(), setHoliday: vi.fn(), setTaskSettings: vi.fn() }));

import TasksBoard from './TasksBoard';

const tasks = {
  success: true, person: 'Vivek', people: ['Vivek'], today: '2026-11-13', holidays: [], queued: 40, dripPerDay: 10, live: true,
  tasks: [
    { lead_id: 7, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null },
    { lead_id: 8, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-11', step: 2, closed_reason: null },
    { lead_id: 9, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-16', step: 1, closed_reason: null },
    { lead_id: 10, owner: 'Vivek', pool: 'new', state: 'closed', due_date: null, step: 1, closed_reason: 'positive' }
  ]
};
const ats = { rows: [7, 8, 9, 10].map(id => ({ id, 'Full Name': `Lead ${id}`, PhoneNumber: `+6140000000${id}`, References: 'Marketing Leads', Position: 'Radiographer', 'Latest Comments': id === 8 ? 'Not responding' : '' })) };

let root; let host;
beforeEach(() => {
  mocks.loadTasks.mockResolvedValue(tasks);
  mocks.loadAts.mockResolvedValue(ats);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });

const render = async () => { await act(async () => { root.render(<TasksBoard member={{ name: 'Vivek Singh', role: 'ats' }} />); }); await act(async () => {}); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const byText = (sel, text) => [...host.querySelectorAll(sel)].find(e => e.textContent.includes(text));

describe('TasksBoard', () => {
  it('lists what is due and what is overdue, with the ATS comment', async () => {
    await render();
    expect(host.textContent).toContain('My tasks – Vivek');
    expect(host.textContent).toContain('Lead 7');
    expect(host.textContent).toContain('Lead 8');
    expect(host.textContent).toContain('2d late');
    expect(host.textContent).toContain('Followup 2 of 4');
    expect(host.textContent).not.toContain('Lead 9'); // due Monday: under Upcoming
    expect(byText('[role=tab]', 'New leads').textContent).toMatch(/New leads\s*2/);
    expect(byText('[role=tab]', 'Upcoming').textContent).toMatch(/Upcoming\s*1/);
    expect(byText('[role=tab]', 'Positive').textContent).toMatch(/Positive\s*1/);
    expect(byText('[role=tab]', 'Nurses')).toBeUndefined(); // only Deeksha has the Nurses list
  });

  it('opens a lead (tracker) and saves "Not responding" with a preview of the next followup', async () => {
    await render();
    await click(byText('tr', 'Lead 7').querySelector('button'));
    expect(mocks.openTask).toHaveBeenCalledWith(7);
    expect(host.textContent).toContain('called, no answer');
    await click(byText('label', 'Not responding').querySelector('input'));
    expect(host.textContent).toMatch(/Next followup: Mon,? 16 Nov/);
    await click(byText('button', 'Save comment'));
    expect(mocks.saveTask).toHaveBeenCalledWith(7, 'not_responding', '', undefined, '');
  });

  it('"Other" needs a comment and a date before it can be saved', async () => {
    await render();
    await click(byText('tr', 'Lead 7').querySelector('button'));
    await click(byText('label', 'Other').querySelector('input'));
    expect(byText('button', 'Save comment').disabled).toBe(true);
  });
});
