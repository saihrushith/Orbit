// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  loadTasks: vi.fn(),
  loadHeldLeads: vi.fn(),
  releaseHeldLead: vi.fn(async () => ({ success: true })),
  openTask: vi.fn(async () => ({ history: [{ at: '2026-11-12T10:30:00+05:30', by: 'Vivek', text: 'called, no answer' }], lead: { Email: 'rosa@example.com', Region: 'VIC', Status: 'Sourced', 'Qualified Lead': 'Yes', Date: '12/11/2026' } })),
  saveTask: vi.fn(async () => ({ success: true })),
  getLeaves: vi.fn(async () => ({ success: true, leaves: [{ id: 'abc12345', person: 'Harry', from: new Date(Date.now() + 19_800_000 - 3 * 86_400_000).toISOString().slice(0, 10), to: new Date(Date.now() + 19_800_000 + 3 * 86_400_000).toISOString().slice(0, 10), by: 'Harry' }] })),
  addLeave: vi.fn(async (person, from, to) => ({ success: true, leaves: [{ id: 'new11111', person, from, to, by: person }] })),
  removeLeave: vi.fn(async () => ({ success: true, leaves: [] })),
  reopenTask: vi.fn(async () => ({ success: true, task: {} })),
  assignManyTasks: vi.fn(async (ids) => ({ success: true, moved: ids.length, skipped: 0 })),
  assignTask: vi.fn(async () => ({ success: true })),
  logPhoneCopy: vi.fn(async () => ({})),
  getPersonLeads: vi.fn(async () => ({ rows: [] })),
  getLeadComments: vi.fn(async () => ({ history: [] })),
  getMarketingLeads: vi.fn(async () => ({ rows: [] })),
  getMarketingLead: vi.fn(),
  saveMarketingReview: vi.fn(async () => ({ success: true })),
  updateMarketingLeadStatus: vi.fn(async (_id, status) => ({ status })),
  numberTask: vi.fn(async (id, step) => ({ success: true, phone: `+6140000000${id}` })),
  getTracking: vi.fn(async () => ({ rows: [] })),
  getEmailInfo: vi.fn(async () => ({ success: true, to: 'rosa@example.com', template: { id: 'health', name: 'Healthcare professionals', subject: 'S' }, sent: null, sameAddress: null })),
  sendLeadEmail: vi.fn(async () => ({ success: true, sent: { at: '2026-11-14T10:00:00+05:30', person: 'Vivek', to: 'rosa@example.com' } })),
  getLeadRows: vi.fn(async () => ({ rows: [] })),
  editLeadCell: vi.fn(async () => ({ success: true })),
  getSentEmails: vi.fn(async () => ({ rows: [] })),
  getEmailSettings: vi.fn(async () => ({ smtp: { host: 'mail.orbitsi.com', port: 465, user: 'a@orbitsi.com', fromName: 'Orbit', hasPassword: false }, templates: [{ id: 'pathway', name: 'Pathway', match: '', subject: 'S', body: 'Hello,' }] })),
  saveEmailSettings: vi.fn(async () => ({ smtp: { host: 'mail.orbitsi.com', port: 465, user: 'a@orbitsi.com', fromName: 'Orbit', hasPassword: true }, templates: [] })),
  getTasksSummary: vi.fn(async () => {
    const one = (person) => ({ person, total: 0, queued: 0, today: 0, overdue: 0, upcoming: 0, positive: 0, dead: 0, finished: 0, aging: { d1: 0, d3: 0, d7: 0 }, leadsWorked: 0, hours: Array(24).fill(0), saves: 0, opened: 0, openedNoSave: 0, outcomes: { dead: 0, not_responding: 0, positive: 0, other: 0 }, avgSecondsToSave: null, medianSecondsToSave: null, avgFirstTouchHours: null });
    return { summary: { daily: [{ day: '2026-11-13', Vivek: 0, Deeksha: 0, Harry: 0 }], Vivek: one('Vivek'), Deeksha: one('Deeksha'), Harry: one('Harry'), All: one('All') } };
  })
}));
vi.mock('../lib/atsClient', () => ({ ...mocks, setHoliday: vi.fn(), setTaskSettings: vi.fn() }));

import TasksBoard, { resetTasksCache } from './TasksBoard';
import { addDays } from '../lib/leadAnalytics';
import { salesDayOf } from '../lib/taskRules';

const tasks = {
  success: true, person: 'Vivek', people: ['Vivek'], today: '2026-11-13', holidays: [], queued: 40, dripPerDay: 10, live: true, nursesVisible: true, doneToday: 3, activity: [0, 1, 2, 3, 4, 5, 3].map((saves, i) => ({ day: `2026-11-${String(7 + i).padStart(2, '0')}`, saves })),
  tasks: [
    { lead_id: 7, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null, created_at: '2026-11-13T09:30:00+05:30' },
    { lead_id: 8, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-11', step: 2, closed_reason: null, created_at: '2026-11-05T09:30:00+05:30' },
    { lead_id: 9, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-16', step: 1, closed_reason: null },
    { lead_id: 10, owner: 'Vivek', pool: 'new', state: 'closed', due_date: null, step: 1, closed_reason: 'positive', updated_at: '2026-11-13T09:30:00+05:30' }
  ]
};
const ats = { rows: [7, 8, 9, 10].map(id => ({ id, 'Full Name': `Lead ${id}`, PhoneNumber: `+6140000000${id}`, References: 'Marketing Leads', Position: 'Radiographer', 'Latest Comments': id === 8 ? 'Not responding' : '' })) };

tasks.leads = Object.fromEntries(ats.rows.map(r => [r.id, r]));

let root; let host;
beforeEach(() => {
  resetTasksCache();
  mocks.loadTasks.mockResolvedValue(tasks);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks(); });

const render = async () => { await act(async () => { root.render(<TasksBoard member={{ name: 'Vivek Singh', role: 'ats' }} />); }); await act(async () => {}); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const byText = (sel, text) => [...host.querySelectorAll(sel)].find(e => e.textContent.includes(text));

describe('TasksBoard', () => {
  const tab = (label) => byText('[role=tab]', label);
  const change = async (el, value) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  };
  const call = (leadId, day, detail) => ({ lead_id: leadId, at: `${day}T10:00:00+05:30`, kind: 'saved', person: 'Vivek', detail: JSON.stringify(detail) });

  it('defaults to callable leads in Due Leads and lets the user choose a different sort', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-11-13T10:00:00Z'));
      mocks.loadTasks.mockResolvedValueOnce({
        ...tasks,
        today: '2026-11-13',
        tasks: tasks.tasks.map(task => task.lead_id === 7 ? { ...task, created_at: '2026-11-12T09:30:00+05:30', due_date: '2026-11-12' } : task),
        locations: {
          7: { zones: [{ tz: 'Europe/London' }] },
          8: { zones: [{ tz: 'America/Los_Angeles' }] }
        }
      });
      await render();
      await click(tab('Due Leads'));
      const order = () => [...host.querySelectorAll('.st-listwrap .c-lead b')].map(cell => cell.textContent);
      const select = [...host.querySelectorAll('.st-queue-filters select')].find(node => node.options[0].value === 'calling');
      expect(select.value).toBe('calling');
      expect(order().slice(0, 2)).toEqual(['Lead 7', 'Lead 8']);
      await change(select, 'oldest');
      expect(order().slice(0, 2)).toEqual(['Lead 8', 'Lead 7']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restricts Marketing to admins and lets them open the original chat and mark a lead reviewed', async () => {
    await render();
    expect(byText('button.st-nav', 'Marketing')).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(host);
    const descriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.open = true; } });
    try {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-01T20:00:00Z'));
      mocks.getMarketingLeads.mockResolvedValueOnce({ rows: [{
        id: 20, name: 'Review lead 20', owner: 'Harry', reason: 'Dead lead', at: '2026-12-01T04:00:00Z',
        location: { country: 'Bangladesh', zones: [{ tz: 'Asia/Dhaka', place: 'Dhaka' }] }
      }] });
      mocks.getMarketingLeads.mockResolvedValueOnce({ rows: [{
        id: 20, name: 'Review lead 20', owner: 'Harry', bucket: 'reviewed',
        review: { by: 'Admin', comment: 'Confirmed the lead cannot be reached.', at: '2026-12-01T05:00:00Z' }
      }] });
      mocks.getMarketingLead.mockImplementation(async view => view === 'profile'
        ? { lead: { id: 20, PhoneNumber: '+880 0000 000000' }, task: { owner: 'Harry', step: 0, due_date: '2026-12-02' }, status: 'Lead' }
        : { rows: [{ id: 1, sender_type: 'candidate', body: 'I would like to know my options', created_at: '2026-12-01T01:00:00Z' }], hasMore: false });
      await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
      await click(byText('button.st-nav', 'Marketing'));
      expect([...host.querySelectorAll('.marketing-list th')].slice(-3).map(heading => heading.textContent)).toEqual(['Latest comment', 'Country', 'Local date & time']);
      expect(byText('.marketing-list td', 'Bangladesh')).toBeDefined();
      expect(host.querySelector('.marketing-local-clock time').textContent).toMatch(/2 Dec.*2:00 am/i);
      await click(byText('button', 'Review lead 20'));
      expect(host.querySelector('dialog.marketing-lead-dialog .bubble-incoming').textContent).toContain('I would like to know my options');
      expect(host.querySelector('dialog #chat-send-btn')).toBeNull();
      const leadStatus = host.querySelector('.marketing-status-field select');
      await change(leadStatus, 'Not Qualified');
      expect(mocks.updateMarketingLeadStatus).toHaveBeenCalledWith(20, 'Not Qualified', 'Lead');
      expect(leadStatus.value).toBe('Not Qualified');
      expect(host.querySelector('dialog').textContent).toContain('Lead Status saved to ATS.');
      await click(byText('dialog button', 'Details'));
      const fields = [...host.querySelectorAll('dialog .als-detail-fields:first-of-type dt')].map(field => field.textContent);
      expect(fields.slice(-3)).toEqual(['Sales follow-up due', 'Country', 'Current local time']);
      expect(byText('dialog dd', 'Bangladesh')).toBeDefined();
      expect(byText('dialog dd', 'Dhaka')).toBeDefined();
      await change(host.querySelector('dialog textarea'), 'Confirmed the lead cannot be reached.');
      await click(byText('dialog button', 'Save review'));
      expect(mocks.saveMarketingReview).toHaveBeenCalledWith(20, { operation: 'verify', note: 'Confirmed the lead cannot be reached.' });
      expect(host.querySelector('dialog')).toBeNull();
      expect(byText('.marketing-tabs button[aria-pressed="true"]', 'Reviewed')).toBeDefined();
      expect(byText('td', 'Confirmed the lead cannot be reached.')).toBeDefined();
    } finally {
      vi.useRealTimers();
      if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', descriptor);
      else delete HTMLDialogElement.prototype.showModal;
    }
  });

  it('filters Marketing by the update, review, or due date for the selected queue', async () => {
    const today = salesDayOf();
    const yesterday = addDays(today, -1);
    const tomorrow = addDays(today, 1);
    const at = day => `${day}T00:00:00+05:30`;
    mocks.getMarketingLeads.mockResolvedValueOnce({ rows: [
      { id: 20, name: 'Updated today', at: at(today), reason: 'Dead lead', source: 'Migration' },
      { id: 21, name: 'Updated yesterday', at: at(yesterday), reason: 'Closed', source: 'Marketing' },
      { id: 22, name: 'Reviewed yesterday', at: at(today), bucket: 'reviewed', review: { at: at(yesterday), by: 'Admin' } },
      { id: 23, name: 'Due tomorrow', at: at(today), due: tomorrow, bucket: 'followups', followupOwner: 'Marketing', review: { at: at(today) } }
    ] });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await click(byText('button.st-nav', 'Marketing'));
    const preset = host.querySelector('select[aria-describedby="marketing-date-help"]');
    expect([...preset.options].map(option => option.textContent)).toEqual(['All dates', 'Today', 'Yesterday', 'Last week', 'Last month', 'Pick a date', 'Custom range']);
    await change(preset, 'today');
    expect(byText('tr', 'Updated today')).toBeDefined();
    expect(byText('tr', 'Updated yesterday')).toBeUndefined();
    await click(byText('.marketing-tabs button', 'Reviewed'));
    expect(byText('tr', 'Reviewed yesterday')).toBeUndefined();
    await change(preset, 'yesterday');
    expect(byText('tr', 'Reviewed yesterday')).toBeDefined();
    await click(byText('.marketing-tabs button', 'Follow-ups'));
    await change(preset, 'date');
    await change(host.querySelector('.marketing-filters input[type="date"]'), tomorrow);
    expect(byText('tr', 'Due tomorrow')).toBeDefined();
    await change(preset, 'custom');
    const [start, end] = host.querySelectorAll('.marketing-filters input[type="date"]');
    await change(start, yesterday);
    await change(end, today);
    expect(byText('tr', 'Due tomorrow')).toBeUndefined();
    await click(byText('button', 'Clear filters'));
    expect(byText('tr', 'Due tomorrow')).toBeDefined();
  });

  it('only shows Held Leads to admins and assigns to the selected person on click', async () => {
    await render();
    expect(byText('button.st-nav', 'Hold Leads')).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(host);
    mocks.loadHeldLeads.mockResolvedValue({ rows: [{ id: 21, name: 'Evening lead', reference: 'Migration Leads', at: '2026-11-30T18:05:00+05:30', suggested: 'Deeksha' }] });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await click(byText('button.st-nav', 'Hold Leads'));
    expect(byText('tr', 'Evening lead')).toBeDefined();
    const recipient = host.querySelector('select[aria-label="Assign Evening lead to"]');
    expect(recipient.value).toBe('Deeksha');
    await change(recipient, 'Harry');
    expect(mocks.releaseHeldLead).not.toHaveBeenCalled();
    await click(byText('tbody button', 'Assign'));
    expect(mocks.releaseHeldLead).toHaveBeenCalledWith(21, 'Harry');
    expect(host.textContent).toContain('Lead assigned to Harry');
    expect(byText('tr', 'Evening lead')).toBeUndefined();
  });

  it('shows a failed load without empty counts and restores the queue on refresh', async () => {
    mocks.loadTasks.mockRejectedValueOnce(new Error('Could not reach the database. Please try again.'));
    await render();
    expect(host.querySelector('[role=alert]').textContent).toContain('Could not reach the database');
    expect(tab('New Leads Received').textContent).toMatch(/–$/);
    expect(host.textContent).not.toContain('No leads for these dates');
    await click(byText('button', 'Refresh'));
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(byText('tr', 'Lead 7')).toBeDefined();
  });

  it('shows only received and scheduled leads for the selected IST dates', async () => {
    await render();
    expect(host.textContent).toContain('My tasks – Vivek');
    expect(host.textContent).toContain('Lead 7');
    expect(tab('New Leads Received').textContent).toMatch(/1$/);
    expect(tab('Follow Up Calls').textContent).toMatch(/0$/);
    expect(tab('Nurses')).toBeUndefined();
    await click(tab('Follow Up Calls'));
    expect(host.textContent).toContain('No leads for these dates');
    await change(host.querySelector('select'), 'date');
    await change(host.querySelector('.st-queue-filters input'), '2026-11-11');
    expect(byText('tr', 'Lead 8')).toBeDefined();
    expect(host.textContent).toContain('Not responding');
    expect(host.textContent).toContain('Followup 2 of 4');
    expect(byText('tr', 'Lead 9')).toBeUndefined();
    await change(host.querySelector('.st-queue-filters input'), '2026-11-16');
    expect(byText('tr', 'Lead 9')).toBeDefined();
    expect(byText('tr', 'Lead 8')).toBeUndefined();
  });

  it('stacks uncalled leads from prior days in Due Leads, with its own default and date filter', async () => {
    const untouched = (id, day) => ({
      lead_id: id, owner: 'Vivek', pool: 'new', state: 'active', step: 0,
      created_at: `${day}T11:00:00+05:30`, due_date: day
    });
    const add = [untouched(21, '2026-11-12'), untouched(22, '2026-11-09'), untouched(23, '2026-11-12')];
    mocks.loadTasks.mockResolvedValue({
      ...tasks,
      tasks: [...tasks.tasks, ...add],
      leads: { ...tasks.leads, 21: { 'Full Name': 'Due today' }, 22: { 'Full Name': 'Due earlier' }, 23: { 'Full Name': 'Already called' } },
      queueEvents: [call(23, '2026-11-12', { phase: 'first', outcome: 'other' })]
    });
    await render();
    expect(tab('Due Leads').textContent).toMatch(/2$/);
    await click(tab('Due Leads'));
    const filter = host.querySelector('.st-queue-filters select');
    expect(filter.value).toBe('all');
    expect([...host.querySelectorAll('tbody tr')].map(r => r.querySelector('.c-lead b').textContent)).toEqual(['Due earlier', 'Due today']);
    await change(filter, 'today');
    expect(byText('tr', 'Due earlier')).toBeUndefined();
    expect(byText('tr', 'Due today')).toBeDefined();
    await click(tab('New Leads Received'));
    expect(filter.value).toBe('today');
    expect(byText('tr', 'Lead 7')).toBeDefined();
    await click(tab('Due Leads'));
    expect(host.querySelector('.st-queue-filters select').value).toBe('today');
  });

  it('stacks Customers Showing Interest across dates by default with its own filter', async () => {
    mocks.loadTasks.mockResolvedValue({
      ...tasks,
      queueEvents: [
        call(7, '2026-11-12', { phase: 'first', outcome: 'positive' }),
        call(8, '2026-11-13', { phase: 'first', outcome: 'positive' })
      ]
    });
    await render();
    await click(tab('Customers Showing Interest'));
    const filter = () => host.querySelector('.st-queue-filters select');
    expect(filter().value).toBe('all');
    expect(byText('tr', 'Lead 7')).toBeDefined();
    expect(byText('tr', 'Lead 8')).toBeDefined();
    await change(filter(), 'yesterday');
    expect(byText('tr', 'Lead 7')).toBeDefined();
    expect(byText('tr', 'Lead 8')).toBeUndefined();
    await click(tab('New Leads Received'));
    expect(filter().value).toBe('today');
    await click(tab('Customers Showing Interest'));
    expect(filter().value).toBe('yesterday');
  });

  it('reflects comments in the completed tabs and keeps the original received and due rows', async () => {
    const events = [
      call(7, '2026-11-13', { phase: 'first', outcome: 'other', comment: 'Spoke about their options' }),
      call(8, '2026-11-13', { phase: 'followup', dueDay: '2026-11-13', outcome: 'meeting', comment: 'Meeting scheduled with Shreya' }),
      call(8, '2026-11-13', { phase: 'followup', dueDay: '2026-11-13', outcome: 'other', comment: 'Confirmed by phone' })
    ];
    mocks.loadTasks.mockResolvedValue({ ...tasks, queueEvents: events });
    await render();
    expect(byText('tr', 'Lead 7')).toBeDefined();
    await click(tab('First Call Made'));
    expect(byText('tr', 'Lead 7').textContent).toContain('Spoke about their options');
    await click(tab('Follow Up Calls'));
    expect(byText('tr', 'Lead 8')).toBeDefined();
    await click(tab('Follow Up Calls Made'));
    expect(byText('tr', 'Lead 8').textContent).toContain('2 calls in range');
    const analytics = host.querySelector('[aria-label="Follow Up Calls Made analytics"]');
    expect(byText('dl div', 'Comments saved').textContent).toContain('2');
    expect(analytics.textContent).toContain('Leads called1');
    await click(tab('Meeting with Shreya'));
    expect(byText('tr', 'Lead 8')).toBeDefined();
  });

  it('keeps all three arrivals in the received total when the third is marked Dead', async () => {
    const moreArrivals = [11, 12].map(lead_id => ({ ...tasks.tasks[0], lead_id }));
    mocks.loadTasks.mockResolvedValue({
      ...tasks,
      tasks: [...tasks.tasks.map(t => t.lead_id === 7 ? { ...t, state: 'closed', closed_reason: 'dead' } : t), ...moreArrivals],
      leads: { ...tasks.leads, 11: { 'Full Name': 'Lead 11' }, 12: { 'Full Name': 'Lead 12' } },
      queueEvents: [
        call(7, '2026-11-13', { phase: 'first', outcome: 'dead', comment: 'Wrong number' }),
        call(10, '2026-11-13', { phase: 'first', outcome: 'positive', comment: 'Wants help' })
      ]
    });
    await render();
    expect(tab('New Leads Received').textContent).toMatch(/3$/);
    expect(host.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(byText('dl div', 'Leads received').textContent).toContain('3');
    expect(byText('tr', 'Lead 7')).toBeDefined();
    expect(tab('First Call Made').textContent).toMatch(/2$/);
    await click(tab('Dead Leads'));
    expect(byText('tr', 'Lead 7')).toBeDefined();
    await click(tab('Customers Showing Interest'));
    expect(byText('tr', 'Lead 10')).toBeDefined();
  });

  it('opens a lead (tracker) and saves "Followup - Not Responding" with a preview of the next followup', async () => {
    await render();
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    expect(mocks.openTask).toHaveBeenCalledWith(7);
    expect(host.textContent).toContain('called, no answer');
    const typeIn = async (el, value) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
    await click(byText('label', 'Followup - Not Responding').querySelector('input'));
    expect(host.textContent).toMatch(/Next followup: Mon,? 16 Nov/);
    const box = host.querySelector('.st-other textarea');
    expect(box.value).toBe('Followup - Not Responding - ');                               // like a dead lead, the box opens with the start of the comment
    expect(byText('button', 'Save comment').disabled).toBe(true);              // and a note is asked for
    await typeIn(box, 'Followup - Not Responding - phone switched off');
    await click(byText('button', 'Save comment'));
    expect(mocks.saveTask).toHaveBeenCalledWith(7, 'not_responding', 'phone switched off', undefined, '');
  });

  it('"Other" needs its text but not a followup date', async () => {
    const typeIn = async (el, value) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
    await render();
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    await click(byText('label', 'Other').querySelector('input'));
    expect(byText('button', 'Save comment').disabled).toBe(true);
    await typeIn(host.querySelector('.st-other textarea'), 'will call back on Friday');
    expect(byText('button', 'Save comment').disabled).toBe(false);
    await click(byText('button', 'Save comment'));
    expect(mocks.saveTask).toHaveBeenCalledWith(7, 'other', 'will call back on Friday', undefined, '');
  });

  it('opens the next lead after saving', async () => {
    const more = { lead_id: 11, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 1, closed_reason: null, created_at: '2026-11-05T10:30:00+05:30' };
    mocks.loadTasks.mockResolvedValue({ ...tasks, tasks: [...tasks.tasks, more], leads: { ...tasks.leads, 11: { id: 11, 'Full Name': 'Lead 11', PhoneNumber: '+61400000011', References: 'Marketing Leads', Position: 'Radiographer', 'Latest Comments': '' } } });
    await render();
    await click(tab('Follow Up Calls'));
    await change(host.querySelector('select'), 'custom');
    const [start, end] = host.querySelectorAll('.st-queue-filters input');
    await change(start, '2026-11-11');
    await change(end, '2026-11-13');
    await click(byText('tr', 'Lead 8').querySelector('button.primary'));
    const typeIn = async (el, value) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); }); };
    await click(byText('label', 'Dead lead').querySelector('input'));
    const box = host.querySelector('.st-other textarea');
    expect(box.value).toBe('Dead lead - ');                                    // the box opens with the start of the comment
    expect(byText('button', 'Save comment').disabled).toBe(true);              // the reason is asked for
    await typeIn(box, 'Dead lead - wrong number');
    await click(byText('button', 'Save comment'));
    expect(mocks.saveTask).toHaveBeenCalledWith(8, 'dead', 'wrong number', undefined, 'Not responding');
    expect(mocks.openTask).toHaveBeenCalledWith(11);
  });

  it("lets an admin work any person's lead", async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, person: 'Harry', tasks: tasks.tasks.map(t => ({ ...t, owner: 'Harry' })) });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await act(async () => {});
    expect(host.textContent).toContain('Team overview');
    await click(byText('button.st-nav', 'Harry'));
    await act(async () => {});
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    expect(host.textContent).toContain('working on Harry');
    await click(byText('label', 'Positive').querySelector('input'));
    expect(host.querySelector('.st-other textarea').value).toBe('Positive - ');
    expect(byText('button', 'Save comment').disabled).toBe(true);              // Positive asks for a note too
    await act(async () => { const el = host.querySelector('.st-other textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, 'Positive - wants a call tomorrow'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(byText('button', 'Save comment').disabled).toBe(false);
  });

  it("a Positive lead stays with Deeksha and can be scheduled, while Dead closes it", async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, person: 'Deeksha', people: ['Deeksha'], tasks: tasks.tasks.map(t => ({ ...t, owner: 'Deeksha' })) });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Deeksha Divakar', role: 'ats' }} />); });
    await act(async () => {});
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    await click(byText('label', 'Positive').querySelector('input'));
    expect(host.textContent).toContain('The lead stays in Deeksha’s Customers Showing Interest tab. Follow-up: today.');
    expect(host.querySelector('.st-other input[type="date"]')).toBeTruthy();
    await click(byText('label', 'Dead lead').querySelector('input'));
    expect(host.querySelector('.st-other input[type="date"]')).toBeFalsy();
    await click(byText('label', 'Followup - Not Responding').querySelector('input'));
    expect(host.querySelector('.st-other input[type="date"]')).toBeTruthy();
    await click(byText('label', 'Converted').querySelector('input'));
    expect(host.querySelector('.st-other input[type="date"]')).toBeFalsy();   // a customer has no followup
    expect(byText('button', 'Save comment').disabled).toBe(false);            // and the note is optional
  });

  it('hides the Nurses list when the admin switches it off, and keeps it out of the day numbers', async () => {
    const nurse = { lead_id: 30, owner: 'Deeksha', pool: 'nurses', state: 'active', due_date: null, step: 0, closed_reason: null };
    const leads = { ...tasks.leads, 30: { id: 30, 'Full Name': 'Nurse Nora', PhoneNumber: '+61400000030', References: 'Sales team', Position: 'Nurse', 'Latest Comments': '' } };
    mocks.loadTasks.mockResolvedValue({ ...tasks, leads, person: 'Deeksha', tasks: [...tasks.tasks.map(t => ({ ...t, owner: 'Deeksha' })), nurse] });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Deeksha Divakar', role: 'ats' }} />); });
    await act(async () => {});
    expect(byText('[role=tab]', 'Nurses')).toBeDefined();
    expect(tab('Nurses')).toBeDefined();
    mocks.loadTasks.mockResolvedValue({ ...tasks, person: 'Deeksha', nursesVisible: false, tasks: [...tasks.tasks.map(t => ({ ...t, owner: 'Deeksha' })), nurse] });
    await click(byText('button', 'Refresh'));
    expect(byText('[role=tab]', 'Nurses')).toBeUndefined();
  });

  it('gives each person their own numbers', async () => {
    mocks.getTasksSummary.mockResolvedValueOnce({ summary: { daily: [{ day: '2026-11-13', Vivek: 4 }], Vivek: { person: 'Vivek', saves: 12, leadsWorked: 9, overdue: 3, today: 5, upcoming: 2, queued: 40, positive: 1, dead: 2, finished: 0, openedNoSave: 1, aging: { d1: 2, d3: 1, d7: 0 }, outcomes: { dead: 2, not_responding: 7, positive: 3, other: 0 }, hours: Array.from({ length: 24 }, (_, h) => (h === 11 ? 6 : 0)), avgSecondsToSave: 90, medianSecondsToSave: 80, avgFirstTouchHours: 1.5 } } });
    await render();
    await click(byText('button', 'Reports'));
    await act(async () => {});
    expect(mocks.getTasksSummary).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'Vivek');
    expect(host.textContent).toContain('My reports – Vivek');
    expect(host.textContent).toContain('Leads worked');
    expect(host.textContent).toContain('25%'); // 3 positive out of 12
    expect(host.textContent).not.toContain('busiest'); // a sales person sees how many, never how fast or when
    expect(host.textContent).not.toContain('Average time to save');
    expect(host.textContent).not.toContain('When comments get saved');
    expect(mocks.getPersonLeads).not.toHaveBeenCalled();
    await click(byText('button', 'Tasks'));
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    expect(host.querySelector('a[href^="https://wa.me/"]')).toBeNull(); // no WhatsApp or Call buttons in the lead panel
    expect(host.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it('hides the phone number from a sales person until Preview number, and tracks the preview and the copy', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
    await render();
    expect(host.textContent).not.toContain('+61400000007'); // not in the list either
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    const drawer = () => host.querySelector('[role=dialog]');
    expect(drawer().textContent).not.toContain('+61400000007');
    expect(drawer().querySelector('button[aria-label="Preview number"]')).not.toBeNull();
    expect(mocks.numberTask).not.toHaveBeenCalled();
    expect(drawer().querySelector('button[aria-label="Copy phone number"]')).not.toBeNull(); // copy works without a preview too
    await click(drawer().querySelector('button[aria-label="Preview number"]'));
    await act(async () => {});
    expect(mocks.numberTask).toHaveBeenCalledWith(7, 'preview');
    expect(drawer().textContent).toContain('+61400000007');
    await click(drawer().querySelector('button[aria-label="Copy phone number"]'));
    expect(mocks.numberTask).toHaveBeenCalledWith(7, 'copy');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('+61400000007');
  });

  it('the Tracking tab is only for the admin and lists every visit with the exact times', async () => {
    await render();
    expect(byText('button.st-nav', 'Tracking')).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(host);
    mocks.getTracking.mockResolvedValueOnce({ rows: [{ person: 'Vivek', lead_id: 7, name: 'Lead 7', phone: '+61400000007', reference: 'Marketing Leads', comment: '', opened: '2026-11-13T10:00:05+05:30', previewed: '2026-11-13T10:00:20+05:30', copied: '2026-11-13T10:00:25+05:30', saved: '2026-11-13T10:05:05+05:30', choice: 'positive' }] });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await act(async () => {});
    await click(byText('button.st-nav', 'Tracking'));
    await act(async () => {});
    expect(mocks.getTracking).toHaveBeenCalledWith(expect.any(String), expect.any(String), undefined);
    expect(host.textContent).toContain('10:00:05 am');
    expect(host.textContent).toContain('10:00:20 am');
    expect(host.textContent).toContain('5m 0s');
    expect(host.textContent).toContain('Positive');
  });

  it('the admin Overview shows the analytics of everyone, and a click on a person opens that person', async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, person: 'Harry', tasks: [] });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await act(async () => {});
    expect(mocks.getTasksSummary).toHaveBeenCalledWith(expect.any(String), expect.any(String), undefined);
    expect(mocks.getPersonLeads).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'All');
    const headings = [...host.querySelectorAll('h3')].map(heading => heading.textContent);
    const newLeads = headings.findIndex(heading => heading.startsWith('New leads that came'));
    expect(newLeads).toBeGreaterThanOrEqual(0);
    expect(headings[newLeads + 1]).toBe('Activity in the period');
    expect(host.textContent).toContain('Comments by weekday');
    expect(host.textContent).toContain('When comments get saved');
    expect(host.textContent).not.toContain('How fast a comment is saved');
    expect(host.textContent).not.toContain('How fast the new leads were reached');
    await click(byText('tr', 'Deeksha'));
    await act(async () => {});
    expect(mocks.getTasksSummary).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), 'Deeksha');
    expect(host.textContent).toContain("Deeksha's reports");
  });

  it('a person page (admin) lists the new leads with when they came, the first and latest comment, and shows every comment on click', async () => {
    mocks.getLeadComments.mockResolvedValueOnce({ history: [{ at: '2026-11-13T15:00:00+05:30', by: 'Vivek', text: 'Not responding' }, { at: '2026-11-13T10:15:00+05:30', by: 'Vivek', text: 'called, no answer' }] });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await act(async () => {});
    mocks.getPersonLeads.mockResolvedValueOnce({ rows: [{ lead_id: 7, name: 'Lead 7', phone: '+61400000007', reference: 'Marketing Leads', position: 'Radiographer', comment: 'Not responding', came: '2026-11-13T09:30:00+05:30', first: '2026-11-13T10:15:00+05:30', last: '2026-11-13T15:00:00+05:30', comments: 2, state: 'active', due_date: '2030-11-18', step: 1, closed_reason: null }] });
    await click(byText('button.st-nav', 'Vivek'));
    await click(byText('button', 'Reports'));
    await act(async () => {});
    expect(mocks.getPersonLeads).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'Vivek');
    expect(host.textContent).toContain('New leads that came');
    expect(host.textContent).toContain('45m 0s'); // first touch: 9:30 to 10:15
    expect(host.textContent).toContain('Followup Mon');
    await click(byText('tr', 'Lead 7'));
    await act(async () => {});
    expect(mocks.getLeadComments).toHaveBeenCalledWith(7);
    expect(host.textContent).toContain('called, no answer');
  });

  it('shows every field of the ATS row when a lead is opened', async () => {
    await render();
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    expect(host.textContent).toContain('ATS row');
    expect(host.textContent).toContain('rosa@example.com');
    expect(host.textContent).toContain('VIC');
    expect(host.textContent).toContain('Sourced');
  });

  it('hides idle older leads and offers the Shreya meeting option on an open lead', async () => {
    const older = { lead_id: 40, owner: 'Vivek', pool: 'existing', state: 'active', due_date: '2026-11-13', step: 0 };
    mocks.loadTasks.mockResolvedValue({ ...tasks, tasks: [...tasks.tasks, older], leads: { ...tasks.leads, 40: { 'Full Name': 'Older Olive' } } });
    await render();
    expect(tab('Existing leads')).toBeUndefined();
    expect(byText('tr', 'Older Olive')).toBeUndefined();
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    await click(byText('label', 'Meeting scheduled with Shreya').querySelector('input'));
    expect(host.querySelector('.st-other input[type="date"]')).toBeNull();
    expect(byText('button', 'Save comment').disabled).toBe(false);
    await click(byText('button', 'Save comment'));
    expect(mocks.saveTask).toHaveBeenCalledWith(7, 'meeting', '', undefined, '');
  });

  it('lists a lead someone handed over in its own Assigned tab, with who sent it', async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, tasks: [...tasks.tasks, { lead_id: 11, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null, created_at: '2026-11-01T09:30:00+05:30', assigned_by: 'Deeksha Divakar', updated_at: '2026-11-13T09:30:00+05:30' }], leads: { ...tasks.leads, 11: { id: 11, 'Full Name': 'Lead 11', References: 'Migration Leads', Position: 'Nurse', 'Latest Comments': '' } } });
    await render();
    expect(byText('[role=tab]', 'Assigned').textContent).toMatch(/Assigned Leads\s*1/);
    expect(host.textContent).not.toContain('Lead 11'); // not in New leads
    await click(byText('[role=tab]', 'Assigned'));
    expect(host.textContent).toContain('Lead 11');
    expect(host.textContent).toContain('From Deeksha');
  });

  it('opens the lead in a floating window and sends its email in one click', async () => {
    await render();
    await click(host.querySelector('tbody tr'));
    const win = () => host.querySelector('.st-modal');
    expect(host.querySelector('.st-scrim.center')).not.toBeNull();
    expect(win().textContent).toContain('Healthcare professionals');
    expect(win().textContent).toContain('rosa@example.com');
    await click(byText('.st-modal button', 'Send email'));
    expect(mocks.sendLeadEmail).toHaveBeenCalledWith(7);
    expect(win().textContent).toContain('Email sent');
    expect(byText('.st-modal button', 'Send email')).toBeUndefined();
  });

  it('shows a lead with no email without a send button', async () => {
    mocks.getEmailInfo.mockResolvedValueOnce({ success: true, to: '', template: { id: 'pathway', name: 'Pathway', subject: 'S' }, sent: null, sameAddress: null });
    await render();
    await click(host.querySelector('tbody tr'));
    expect(host.querySelector('.st-modal').textContent).toContain('no email address');
    expect(byText('.st-modal button', 'Send email')).toBeUndefined();
  });

  it('has a Leads page with every ATS column that saves an edited cell', async () => {
    mocks.getLeadRows.mockResolvedValue({ rows: [{ task: { lead_id: 7, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, assigned_by: null }, lead: { id: 7, 'Full Name': 'Lead 7', Email: 'rosa@example.com', Position: 'Nurse', References: 'Marketing Leads', Status: 'Sourced', 'Latest Comments': '' } }] });
    await render();
    await click(byText('.st-seg button', 'Leads'));
    expect(mocks.getLeadRows).toHaveBeenCalled();
    expect(host.textContent).toContain('Candidate follow-up date');
    expect(host.textContent).not.toContain('Number previewed'); // tracking columns are for admins
    const cell = [...host.querySelectorAll('td.edit')].find(td => td.textContent === 'Sourced');
    await click(cell);
    const input = host.querySelector('td.edit input');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(input, 'Contacted');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(mocks.editLeadCell).toHaveBeenCalledWith(7, 'Status', 'Contacted', 'Sourced');
    expect(host.textContent).toContain('Contacted');
  });

  it('shows the emails a person sent', async () => {
    mocks.getSentEmails.mockResolvedValue({ rows: [{ at: '2026-11-14T10:00:00+05:30', lead_id: 7, person: 'Vivek', to: 'rosa@example.com', template: 'Healthcare professionals', subject: 'One question', name: 'Lead 7', reference: 'Marketing Leads', position: 'Nurse' }] });
    await render();
    await click(byText('.st-seg button', 'Emails'));
    expect(host.textContent).toContain('rosa@example.com');
    expect(host.textContent).toContain('Healthcare professionals');
    expect(host.textContent).not.toContain('Sent by');
  });
  it('shows when each lead came and when its latest comment was updated to the admin only', async () => {
    await render();
    expect(host.textContent).not.toContain('Lead came');
    expect(host.textContent).not.toContain('Comment updated');
    const times = { 7: { came: '2026-11-13T09:30:00+05:30', cameEstimated: false, commented: '2026-11-13T11:45:00+05:30', commentedBy: 'Vivek Singh' } };
    mocks.loadTasks.mockResolvedValue({ ...tasks, person: 'Harry', tasks: tasks.tasks.map(t => ({ ...t, owner: 'Harry' })), times });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Admin', role: 'admin' }} />); });
    await act(async () => {});
    await click(byText('button.st-nav', 'Harry'));
    await act(async () => {});
    expect(host.textContent).toContain('Lead came');
    expect(host.textContent).toContain('Comment updated');
    expect(byText('tr', 'Lead 7').textContent).toMatch(/9:30:00 am/);
    expect(byText('tr', 'Lead 7').textContent).toMatch(/11:45:00 am/);
  });
  it('keeps a lead with an ATS priority mark in its ordinary queue', async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, leads: { ...tasks.leads, 7: { ...tasks.leads[7], 'Top Priority': 'WhatsApp' } } });
    await render();
    expect(tab('Top priority')).toBeUndefined();
    expect(byText('tr', 'Lead 7')).toBeDefined();
  });
  it('selects every lead of a tab and transfers them to another person after a confirmation', async () => {
    await render();
    await click(host.querySelector('thead input[type=checkbox]'));
    expect(host.textContent).toMatch(/\d+ selected/);
    expect(host.querySelector('.st-selbar select').textContent).not.toContain('Vivek'); // not to themselves
    await act(async () => {
      const sel = host.querySelector('.st-selbar select');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, 'Harry');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click(byText('.st-selbar button', 'Transfer'));
    expect(mocks.assignManyTasks).not.toHaveBeenCalled(); // asks first
    await click(byText('.st-selbar button', 'Yes, transfer'));
    expect(mocks.assignManyTasks).toHaveBeenCalledWith(expect.any(Array), 'Harry');
    expect(mocks.assignManyTasks.mock.calls[0][0].length).toBeGreaterThan(0);
    expect(host.textContent).toContain('moved to Harry');
    expect(host.querySelector('.st-selbar')).toBeNull();
  });
  it('lets a person add and remove leave, and shows who covers', async () => {
    root.render(<TasksBoard member={{ name: 'Harry Rao', role: 'ats' }} />);
    await act(async () => {});
    await click(byText('.st-seg button', 'Leave'));
    expect(mocks.getLeaves).toHaveBeenCalled();
    expect(host.textContent).toContain('On leave now');
    expect(host.textContent).toContain('Deeksha'); // the cover
    await click(byText('button', 'Add leave'));
    expect(mocks.addLeave).toHaveBeenCalledWith('Harry', expect.any(String), expect.any(String));
    await click(byText('button', 'Remove'));
    expect(mocks.removeLeave).toHaveBeenCalledWith('new11111');
    expect(host.textContent).toContain('No leave is planned');
  });
  it('shows the first contact and the four followups on the Leads tab, with a filter on every column', async () => {
    mocks.getLeadRows.mockResolvedValue({ rows: [
      { task: { lead_id: 7, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 2, closed_reason: null, assigned_by: null }, lead: { id: 7, 'Full Name': 'Lead 7', Status: 'Sourced', 'Latest Comments': 'Not responding' }, log: { first_contact: 'Not responding', followup1: 'Not responding | called, no answer' } },
      { task: { lead_id: 8, owner: 'Vivek', pool: 'new', state: 'closed', due_date: null, step: 0, closed_reason: 'dead', assigned_by: null }, lead: { id: 8, 'Full Name': 'Lead 8', Status: 'Sourced', 'Latest Comments': 'Dead lead - wrong number' }, log: { first_contact: 'Dead lead - wrong number' } }
    ] });
    await render();
    await click(byText('.st-seg button', 'Leads'));
    expect(byText('.st-seg button', 'Log')).toBeUndefined();
    for (const h of ['First contact', 'Followup 1', 'Followup 2', 'Followup 3', 'Followup 4']) expect(host.querySelector('thead').textContent).toContain(h);
    expect(host.textContent).toContain('Not responding | called, no answer');
    expect(host.textContent).toContain('2 of 2 leads');
    expect(host.querySelectorAll('thead .rf-btn').length).toBe(host.querySelectorAll('thead th').length); // a filter button on every column
    const search = host.querySelector('.st-search input');
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'wrong number'); search.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(host.textContent).toContain('1 of 2 leads');
    expect(host.textContent).not.toContain('called, no answer');
  });

  it('opens a closed lead again from its window', async () => {
    const reopened = { ...tasks.tasks[3], state: 'active', due_date: '2026-11-13', closed_reason: null };
    mocks.loadTasks.mockResolvedValueOnce(tasks).mockResolvedValue({ ...tasks, tasks: [...tasks.tasks.slice(0, 3), reopened] });
    mocks.reopenTask.mockResolvedValueOnce({ success: true, task: reopened });
    await render();
    await click(tab('Customers Showing Interest'));
    await click(byText('tr', 'Lead 10').querySelector('button.primary'));
    expect(host.querySelector('.st-modal').textContent).toContain('Closed lead');
    expect(host.querySelector('.st-modal').textContent).not.toContain('Save comment');
    await click(byText('.st-modal button', 'Open this lead again'));
    expect(mocks.reopenTask).toHaveBeenCalledWith(10);
    expect(host.querySelector('.st-modal').textContent).toContain('Save comment'); // the comment options are back
  });
});
