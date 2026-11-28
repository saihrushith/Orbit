// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  loadTasks: vi.fn(),
  openTask: vi.fn(async () => ({ history: [{ at: '2026-11-12T10:30:00+05:30', by: 'Vivek', text: 'called, no answer' }], lead: { Email: 'rosa@example.com', Region: 'VIC', Status: 'Sourced', 'Qualified Lead': 'Yes', Date: '12/11/2026' } })),
  moreTasks: vi.fn(async () => ({ success: true, added: 10 })),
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

const tasks = {
  success: true, person: 'Vivek', people: ['Vivek'], today: '2026-11-13', holidays: [], queued: 40, dripPerDay: 10, live: true, nursesVisible: true, doneToday: 3, activity: [0, 1, 2, 3, 4, 5, 3].map((saves, i) => ({ day: `2026-11-${String(7 + i).padStart(2, '0')}`, saves })),
  tasks: [
    { lead_id: 7, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null, created_at: '2026-11-13T09:30:00+05:30' },
    { lead_id: 8, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-11', step: 2, closed_reason: null, created_at: '2026-11-05T09:30:00+05:30' },
    { lead_id: 9, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-16', step: 1, closed_reason: null },
    { lead_id: 10, owner: 'Vivek', pool: 'new', state: 'closed', due_date: null, step: 1, closed_reason: 'positive' }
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

const render = async () => { await act(async () => { root.render(<TasksBoard member={{ name: 'Vivek Singh', accessProfile: 'Vivek', role: 'ats' }} />); }); await act(async () => {}); };
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const byText = (sel, text) => [...host.querySelectorAll(sel)].find(e => e.textContent.includes(text));

describe('TasksBoard', () => {
  it('puts a lead that came today in New leads and the late followup in Due leads, with the ATS comment', async () => {
    await render();
    expect(host.textContent).toContain('My tasks – Vivek');
    expect(host.textContent).toContain('Lead 7');
    expect(host.textContent).not.toContain('Lead 8'); // a followup: under Due leads
    expect(host.textContent).not.toContain('Lead 9'); // due Monday: under Upcoming
    expect(byText('[role=tab]', 'New leads').textContent).toMatch(/New leads\s*1/);
    expect(byText('[role=tab]', 'Due leads').textContent).toMatch(/Due leads\s*1/);
    expect(byText('[role=tab]', 'Upcoming').textContent).toMatch(/Upcoming\s*1/);
    expect(byText('[role=tab]', 'Positive').textContent).toMatch(/Positive\s*1/);
    expect(byText('[role=tab]', 'Nurses')).toBeUndefined(); // only Deeksha has the Nurses list
    await click(byText('[role=tab]', 'Due leads'));
    expect(host.textContent).toContain('Lead 8');
    expect(host.textContent).toContain('2d late');
    expect(host.textContent).toContain('Followup 2 of 4');
  });

  it('a new lead that already has a comment, or came on an earlier day, is a Due lead', async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, touched: [7] });
    await render();
    expect(byText('[role=tab]', 'New leads').textContent).toMatch(/New leads\s*0/);
    expect(byText('[role=tab]', 'Due leads').textContent).toMatch(/Due leads\s*2/);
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

  it("shows today's progress and filters the list by the latest comment", async () => {
    await render();
    expect(host.textContent).toContain('3 done today');
    expect(host.textContent).toContain('2 leads to work today, 1 of them overdue');
    await click(byText('[role=tab]', 'Due leads'));
    await click(byText('button.st-chip', 'Followup - Not Responding'));
    expect(host.textContent).toContain('Lead 8');
    expect(host.textContent).not.toContain('Lead 7');
  });

  it('opens the next lead after saving', async () => {
    const more = { lead_id: 11, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-12', step: 1, closed_reason: null, created_at: '2026-11-05T10:30:00+05:30' };
    mocks.loadTasks.mockResolvedValue({ ...tasks, tasks: [...tasks.tasks, more], leads: { ...tasks.leads, 11: { id: 11, 'Full Name': 'Lead 11', PhoneNumber: '+61400000011', References: 'Marketing Leads', Position: 'Radiographer', 'Latest Comments': '' } } });
    await render();
    await click(byText('[role=tab]', 'Due leads'));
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

  it("a Positive lead of Deeksha goes to Harry, and every option has a followup date", async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, person: 'Deeksha', people: ['Deeksha'], tasks: tasks.tasks.map(t => ({ ...t, owner: 'Deeksha' })) });
    await act(async () => { root.render(<TasksBoard member={{ name: 'Deeksha Divakar', accessProfile: 'Deeksha', role: 'ats' }} />); });
    await act(async () => {});
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    await click(byText('label', 'Positive').querySelector('input'));
    expect(host.textContent).toContain('The lead goes to Harry to call');
    expect(host.textContent).toContain("goes to Harry's Positive tab to call: today");
    expect(host.querySelector('.st-other input[type="date"]')).toBeTruthy();
    await click(byText('label', 'Dead lead').querySelector('input'));
    expect(host.querySelector('.st-other input[type="date"]')).toBeTruthy();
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
    await act(async () => { root.render(<TasksBoard member={{ name: 'Deeksha Divakar', accessProfile: 'Deeksha', role: 'ats' }} />); });
    await act(async () => {});
    expect(byText('[role=tab]', 'Nurses')).toBeDefined();
    expect(host.textContent).toContain('2 leads to work today'); // the nurse lead is not daily work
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

  it('offers Close on new and older leads, and saves it', async () => {
    const older = { lead_id: 40, owner: 'Vivek', pool: 'existing', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null };
    mocks.loadTasks.mockResolvedValue({ ...tasks, tasks: [...tasks.tasks, older], leads: { ...tasks.leads, 40: { id: 40, 'Full Name': 'Older Olive', PhoneNumber: '+61400000040', References: 'Marketing Leads', Position: 'Radiographer', 'Latest Comments': '' } } });
    await render();
    await click(byText('tr', 'Lead 7').querySelector('button.primary'));
    expect(byText('label', 'Close this lead')).toBeDefined(); // a new lead can be closed too
    await click(byText('button', 'Close')); // the panel's Close button
    await click(byText('[role=tab]', 'Existing leads'));
    await click(byText('tr', 'Older Olive').querySelector('button.primary'));
    await click(byText('label', 'Close this lead').querySelector('input'));
    expect(host.textContent).toContain('The lead moves to Closed');
    await click(byText('button', 'Save comment'));
    expect(mocks.saveTask).toHaveBeenCalledWith(40, 'closed', '', undefined, '');
  });

  it('asks whether to add 10 more older leads when today\'s are done', async () => {
    await render();
    expect(host.textContent).toContain("Today's older leads are done");
    expect(host.textContent).toContain('40 more are waiting');
    await click(byText('button', 'Add 10 more'));
    expect(mocks.moreTasks).toHaveBeenCalledTimes(1);
    await click(byText('button', 'Not now'));
    expect(host.textContent).not.toContain("Today's older leads are done");
  });
  it('lists a lead someone handed over in its own Assigned tab, with who sent it', async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, tasks: [...tasks.tasks, { lead_id: 11, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null, created_at: '2026-11-01T09:30:00+05:30', assigned_by: 'Deeksha Divakar' }], leads: { ...tasks.leads, 11: { id: 11, 'Full Name': 'Lead 11', References: 'Migration Leads', Position: 'Nurse', 'Latest Comments': '' } } });
    await render();
    expect(byText('[role=tab]', 'Assigned').textContent).toMatch(/Assigned\s*1/);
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
  it('lists a lead with the Top Priority mark on its own Top priority tab, ahead of the other queues', async () => {
    mocks.loadTasks.mockResolvedValue({ ...tasks, priority: [7], priorityAt: { 7: { at: '2026-11-16T09:15:00+05:30', estimated: false, source: 'WhatsApp' } }, leads: { ...tasks.leads, 7: { ...tasks.leads[7], 'Top Priority': 'WhatsApp' } } });
    await render();
    expect(byText('[role=tab]', 'Top priority').textContent).toMatch(/Top priority\s*1/);
    expect(host.textContent).not.toContain('Lead 7'); // no longer in New leads
    await click(byText('[role=tab]', 'Top priority'));
    expect(host.textContent).toContain('Lead 7');
    expect(host.textContent).toContain('Marked top priority');
    expect(byText('tr', 'Lead 7').textContent).toMatch(/9:15:00 am/);
    expect(byText('tr', 'Lead 7').textContent).toContain('WhatsApp');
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
    root.render(<TasksBoard member={{ name: 'Harry Rao', accessProfile: 'Harry', role: 'ats' }} />);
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
    mocks.loadTasks.mockResolvedValue({ ...tasks });
    mocks.reopenTask.mockResolvedValueOnce({ success: true, task: { lead_id: 10, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-13', step: 1, closed_reason: null } });
    await render();
    await click(byText('[role=tab]', 'Positive'));
    await click(byText('tr', 'Lead 10').querySelector('button.primary'));
    expect(host.querySelector('.st-modal').textContent).toContain('Closed lead');
    expect(host.querySelector('.st-modal').textContent).not.toContain('Save comment');
    await click(byText('.st-modal button', 'Open this lead again'));
    expect(mocks.reopenTask).toHaveBeenCalledWith(10);
    expect(host.querySelector('.st-modal').textContent).toContain('Save comment'); // the comment options are back
  });
});
