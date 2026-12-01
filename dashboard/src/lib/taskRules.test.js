import { describe, expect, it } from 'vitest';
import { assignExistingLead, assignValues, holdSalesArrival, withoutPriority, istIso, assignNewLead, bucketOf, decide, isPositiveHandover, positiveHandover, POSITIVE_HANDOVER_MARK, queueOf, daysOverdue, firstDueDay, followupDate, isNightMinute, istMinuteOfDay, nextWorkingDay, personOfMember, stepLabel, summarizeTasks } from './taskRules';

const ist = (iso) => Date.parse(`${iso}+05:30`);

it('holds arrivals only from 6 pm IST on the configured day', () => {
  const day = '2026-11-30';
  expect(holdSalesArrival(ist('2026-11-30T17:59:59'), day)).toBe(false);
  expect(holdSalesArrival(ist('2026-11-30T18:00:00'), day)).toBe(true);
  expect(holdSalesArrival(ist('2026-11-30T23:59:59'), day)).toBe(true);
  expect(holdSalesArrival(ist('2026-12-01T00:00:00'), day)).toBe(false);
  expect(holdSalesArrival(ist('2026-12-01T18:30:00'), day)).toBe(false);
  expect(holdSalesArrival(ist('2026-11-30T18:30:00'), null)).toBe(false);
  // 'on' holds every arrival, any time of day, until the setting is cleared
  expect(holdSalesArrival(ist('2026-12-01T01:06:00'), 'on')).toBe(true);
  expect(holdSalesArrival(ist('2026-12-01T11:00:00'), 'on')).toBe(true);
});

describe('working days and followup dates', () => {
  it('skips Sundays and the admin holidays', () => {
    expect(nextWorkingDay('2026-11-15')).toBe('2026-11-16'); // Sunday
    expect(nextWorkingDay('2026-11-16', new Set(['2026-11-16']))).toBe('2026-11-17');
    expect(nextWorkingDay('2026-11-14')).toBe('2026-11-14'); // Saturday works
  });
  it('is two days later, moved to a working day: 13th -> 16th -> 18th -> 20th -> 23rd', () => {
    const h = new Set();
    expect(followupDate('2026-11-13', h)).toBe('2026-11-16');
    expect(followupDate('2026-11-16', h)).toBe('2026-11-18');
    expect(followupDate('2026-11-18', h)).toBe('2026-11-20');
    expect(followupDate('2026-11-20', h)).toBe('2026-11-23');
  });
  it('counts from the day the followup was answered', () => {
    expect(followupDate('2026-11-17', new Set())).toBe('2026-11-19');
  });
});

describe('who gets a lead', () => {
  it('Sales team goes to the Nurses list of Deeksha, Marketing to Vivek', () => {
    expect(assignNewLead({ reference: 'Sales team', atMs: ist('2026-11-13T11:00:00') })).toEqual({ owner: 'Deeksha', pool: 'nurses' });
    expect(assignNewLead({ reference: 'Toyota Leads', atMs: ist('2026-11-13T23:00:00') })).toEqual({ owner: 'Vivek', pool: 'new' });
  });
  it('splits migration by the IST time: 6:30 PM - 9:30 AM Deeksha, otherwise Harry', () => {
    const who = (t) => assignNewLead({ reference: 'Migration Leads', atMs: ist(`2026-11-13T${t}`) }).owner;
    expect(who('18:29:00')).toBe('Harry');
    expect(who('18:30:00')).toBe('Deeksha');
    expect(who('23:00:00')).toBe('Deeksha');
    expect(who('02:00:00')).toBe('Deeksha');
    expect(who('09:29:00')).toBe('Deeksha');
    expect(who('09:30:00')).toBe('Harry');
    expect(who('14:00:00')).toBe('Harry');
    expect(isNightMinute(istMinuteOfDay(ist('2026-11-13T00:00:00')))).toBe(true);
  });
  it('a lead that arrives on a Sunday is due on Monday', () => {
    expect(firstDueDay(ist('2026-11-14T23:00:00'), new Set())).toBe('2026-11-14');
    expect(firstDueDay(ist('2026-11-15T10:00:00'), new Set())).toBe('2026-11-16');
  });
  it('existing leads: only never commented, not responding or dead; Migration Leads alternate; others to Harry', () => {
    expect(assignExistingLead({ reference: 'Marketing Leads', comment: '' })).toMatchObject({ owner: 'Vivek', pool: 'existing' });
    expect(assignExistingLead({ reference: 'Marketing Leads', comment: 'called, interested' })).toBeNull();
    expect(assignExistingLead({ reference: 'Marketing Leads', comment: 'Dead lead' })).toMatchObject({ owner: 'Vivek' });
    expect(assignExistingLead({ reference: 'Migration Leads', comment: 'not responding' }, 0).owner).toBe('Deeksha');
    expect(assignExistingLead({ reference: 'Migration Leads', comment: 'not responding' }, 1).owner).toBe('Harry');
    expect(assignExistingLead({ reference: 'AU University', comment: '' }).owner).toBe('Harry');
    expect(assignNewLead({ reference: 'Social Selling', atMs: ist('2026-11-13T11:00:00') })).toEqual({ owner: 'Deeksha', pool: 'new' });
    expect(assignExistingLead({ reference: 'social selling', comment: '' })).toMatchObject({ owner: 'Deeksha', pool: 'existing' });
    expect(assignNewLead({ reference: 'LinkedIn Leads Deeksha', atMs: ist('2026-11-13T11:00:00') })).toEqual({ owner: 'Deeksha', pool: 'new' });
    expect(assignExistingLead({ reference: 'LinkedIn Leads Deeksha', comment: '' })).toMatchObject({ owner: 'Deeksha', pool: 'existing' });
    expect(assignNewLead({ reference: 'LinkedIn Leads', atMs: ist('2026-11-13T23:00:00') })).toEqual({ owner: 'Harry', pool: 'new' });
    expect(assignExistingLead({ reference: 'LinkedIn Leads', comment: '' })).toMatchObject({ owner: 'Harry', pool: 'existing' });
    expect(assignExistingLead({ reference: 'Sales team', comment: 'anything' })).toMatchObject({ owner: 'Deeksha', pool: 'nurses' });
  });
  it('knows the three people by first name', () => {
    expect(personOfMember({ name: 'Vivek Singh' })).toBe('Vivek');
    expect(personOfMember({ name: 'Deeksha Divakar' })).toBe('Deeksha');
    expect(personOfMember({ name: 'Harry' })).toBe('Harry');
    expect(personOfMember({ name: 'Sirisha' })).toBeNull();
  });
});

describe('a Positive lead of Deeksha goes to Harry', () => {
  const ctx = { today: '2026-11-13', holidays: new Set() };
  it('only her own Positive saves are handed over', () => {
    expect(isPositiveHandover({ owner: 'Deeksha', pool: 'new' }, 'positive')).toBe(true);
    expect(isPositiveHandover({ owner: 'Deeksha', pool: 'existing' }, 'positive')).toBe(true);
    expect(isPositiveHandover({ owner: 'Harry', pool: 'new' }, 'positive')).toBe(false);
    expect(isPositiveHandover({ owner: 'Deeksha', pool: 'nurses' }, 'positive')).toBe(false);
    expect(isPositiveHandover({ owner: 'Deeksha', pool: 'new' }, 'dead')).toBe(false);
  });
  it('the lead stays open for Harry, due today or on the day Deeksha picked, and shows in his Positive tab', () => {
    const task = { owner: 'Deeksha', pool: 'new', step: 1 };
    const today = positiveHandover(decide(task, { kind: 'positive' }, ctx), ctx);
    expect(today).toMatchObject({ owner: 'Harry', pool: 'positive', state: 'active', due_date: '2026-11-13', closed_reason: null, assigned_by: POSITIVE_HANDOVER_MARK, step: 1 });
    const later = positiveHandover(decide(task, { kind: 'positive', date: '2026-11-18' }, ctx), ctx);
    expect(later).toMatchObject({ owner: 'Harry', state: 'active', due_date: '2026-11-18' });
    expect(queueOf({ lead_id: 1, ...today }, '2026-11-13')).toBe('positive');
    expect(queueOf({ lead_id: 1, ...later }, '2026-11-13')).toBe('upcoming');
    expect(stepLabel({ ...today, step: 0 })).toBe('Positive lead');
  });
  it('Harry finishing it (Positive again) closes it as his own Positive lead', () => {
    const open = { owner: 'Harry', pool: 'positive', state: 'active', step: 0 };
    expect(decide(open, { kind: 'positive' }, ctx)).toMatchObject({ state: 'closed', closed_reason: 'positive' });
    expect(isPositiveHandover(open, 'positive')).toBe(false);
  });
});

describe('what a save does', () => {
  const ctx = { today: '2026-11-13', holidays: new Set() };
  it('dead and positive close the lead', () => {
    expect(decide({ pool: 'new', step: 0 }, { kind: 'dead' }, ctx)).toMatchObject({ state: 'closed', closed_reason: 'dead' });
    expect(decide({ pool: 'new', step: 2 }, { kind: 'positive' }, ctx)).toMatchObject({ state: 'closed', closed_reason: 'positive' });
  });
  it('not responding schedules four followups, one at a time, then stops', () => {
    let t = { pool: 'new', step: 0 };
    const days = [];
    let today = '2026-11-13';
    for (let i = 0; i < 4; i += 1) {
      const d = decide(t, { kind: 'not_responding' }, { today, holidays: new Set() });
      expect(d.state).toBe('active');
      days.push(d.due_date);
      t = { ...t, ...d };
      today = d.due_date;
    }
    expect(days).toEqual(['2026-11-16', '2026-11-18', '2026-11-20', '2026-11-23']);
    expect(decide(t, { kind: 'not_responding' }, { today, holidays: new Set() })).toMatchObject({ state: 'closed', closed_reason: 'finished', due_date: null });
  });
  it('the Nurses list has no automatic followups', () => {
    expect(decide({ pool: 'nurses', step: 0 }, { kind: 'not_responding' }, ctx)).toMatchObject({ state: 'active', due_date: null });
  });
  it('other may have no followup date (the lead stays open), a date must not be in the past, and moves to a working day', () => {
    expect(decide({ pool: 'new', step: 2 }, { kind: 'other' }, ctx)).toMatchObject({ state: 'active', due_date: null, step: 2, closed_reason: null });
    expect(() => decide({ pool: 'new', step: 0 }, { kind: 'other', date: '2026-11-12' }, ctx)).toThrow('past');
    expect(decide({ pool: 'new', step: 1 }, { kind: 'other', date: '2026-11-15' }, ctx)).toMatchObject({ due_date: '2026-11-16', step: 1 });
    expect(decide({ pool: 'nurses', step: 0 }, { kind: 'other' }, ctx)).toMatchObject({ due_date: null });
  });
  it('every option can carry a followup date: the lead stays open and comes back that day', () => {
    expect(decide({ pool: 'new', step: 1 }, { kind: 'dead', date: '2026-11-17' }, ctx)).toMatchObject({ state: 'active', due_date: '2026-11-17', step: 1, closed_reason: null });
    expect(decide({ pool: 'new', step: 1 }, { kind: 'positive', date: '2026-11-15' }, ctx)).toMatchObject({ state: 'active', due_date: '2026-11-16', closed_reason: null });   // Sunday -> Monday
    expect(decide({ pool: 'new', step: 1 }, { kind: 'not_responding', date: '2026-11-14' }, ctx)).toMatchObject({ state: 'active', due_date: '2026-11-14', step: 2 });   // the chosen day, not the automatic one
    expect(decide({ pool: 'new', step: 4 }, { kind: 'not_responding', date: '2026-11-20' }, ctx)).toMatchObject({ state: 'active', due_date: '2026-11-20', step: 4 });   // a chosen day keeps the lead open after the 4th followup
    expect(() => decide({ pool: 'new', step: 0 }, { kind: 'positive', date: '2026-11-12' }, ctx)).toThrow('past');
    expect(decide({ pool: 'new', step: 0 }, { kind: 'positive' }, ctx)).toMatchObject({ state: 'closed', closed_reason: 'positive' });   // without a date nothing changes
  });
  it('a new, due or older lead can be closed by hand', () => {
    expect(decide({ pool: 'existing', step: 1 }, { kind: 'closed' }, ctx)).toMatchObject({ state: 'closed', closed_reason: 'closed', due_date: null });
    expect(decide({ pool: 'new', step: 0 }, { kind: 'closed' }, ctx)).toMatchObject({ state: 'closed', closed_reason: 'closed', due_date: null });
  });
  it('rejects an unknown comment', () => {
    expect(() => decide({ pool: 'new' }, { kind: 'maybe' }, ctx)).toThrow('Pick a comment');
  });
});

describe('buckets and labels', () => {
  it('sorts tasks by their due date', () => {
    const today = '2026-11-13';
    expect(bucketOf({ state: 'queued' }, today)).toBe('queued');
    expect(bucketOf({ state: 'closed' }, today)).toBe('closed');
    expect(bucketOf({ state: 'active', due_date: '2026-11-12' }, today)).toBe('overdue');
    expect(bucketOf({ state: 'active', due_date: today }, today)).toBe('today');
    expect(bucketOf({ state: 'active', due_date: '2026-11-16' }, today)).toBe('upcoming');
    expect(bucketOf({ state: 'active', due_date: null }, today)).toBe('today');
  });
  it('labels the step', () => {
    expect(stepLabel({ pool: 'new', step: 0 })).toBe('First contact');
    expect(stepLabel({ pool: 'new', step: 2 })).toBe('Followup 2 of 4');
    expect(stepLabel({ pool: 'nurses', step: 3 })).toBe('Nurses list');
  });
});

describe('IST timestamps', () => {
  it('writes a moment the way it is read in India', () => {
    expect(istIso(Date.parse('2026-11-13T09:32:05+05:30'))).toBe('2026-11-13T09:32:05+05:30');
    expect(istIso(Date.parse('2026-11-13T23:50:00+05:30'))).toBe('2026-11-13T23:50:00+05:30');
  });
});

describe('admin summary', () => {
  it('counts per person and how long they take from opening to saving', () => {
    const tasks = [
      { lead_id: 1, owner: 'Vivek', pool: 'new', state: 'active', due_date: '2026-11-12', step: 0, created_at: '2026-11-12T09:30:00+05:30' },
      { lead_id: 2, owner: 'Vivek', pool: 'new', state: 'closed', closed_reason: 'positive', due_date: null, step: 1, created_at: '2026-11-12T09:30:00+05:30' },
      { lead_id: 3, owner: 'Harry', pool: 'existing', state: 'queued', due_date: null, step: 0, created_at: '2026-11-01T05:30:00+05:30' }
    ];
    const events = [
      { at: '2026-11-13T09:30:00+05:30', lead_id: 2, person: 'Vivek', kind: 'opened' },
      { at: '2026-11-13T09:32:00+05:30', lead_id: 2, person: 'Vivek', kind: 'saved', detail: 'positive', opened_at: '2026-11-13T09:30:00+05:30' },
      { at: '2026-11-13T10:30:00+05:30', lead_id: 1, person: 'Vivek', kind: 'opened' }
    ];
    const s = summarizeTasks(tasks, events, { today: '2026-11-13', from: '2026-11-13', to: '2026-11-13' });
    expect(s.Vivek).toMatchObject({ total: 2, overdue: 1, positive: 1, saves: 1, opened: 2, openedNoSave: 1, avgSecondsToSave: 120 });
    expect(s.Vivek.outcomes.positive).toBe(1);
    expect(s.Harry.queued).toBe(1);
    expect(s.All.total).toBe(3);
    expect(s.daily).toEqual([{ day: '2026-11-13', Vivek: 1, Deeksha: 0, Harry: 0 }]);
    expect(s.Vivek.leadsWorked).toBe(1);
    expect(s.Vivek.hours[9]).toBe(1); // 04:02 UTC is 9:32 AM IST
  });
  it('leaves the Nurses list out of every number and ages the overdue ones', () => {
    const tasks = [
      { lead_id: 1, owner: 'Deeksha', pool: 'nurses', state: 'active', due_date: null, step: 0, created_at: '2026-11-01T05:30:00+05:30' },
      { lead_id: 2, owner: 'Deeksha', pool: 'new', state: 'active', due_date: '2026-11-05', step: 0, created_at: '2026-11-01T05:30:00+05:30' },
      { lead_id: 3, owner: 'Deeksha', pool: 'new', state: 'active', due_date: '2026-11-12', step: 0, created_at: '2026-11-01T05:30:00+05:30' }
    ];
    const events = [{ at: '2026-11-13T09:32:00+05:30', lead_id: 1, person: 'Deeksha', kind: 'saved', detail: 'dead', opened_at: '2026-11-13T09:30:00+05:30' }];
    const s = summarizeTasks(tasks, events, { today: '2026-11-13', from: '2026-11-13', to: '2026-11-13' });
    expect(s.Deeksha.total).toBe(2);
    expect(s.Deeksha.saves).toBe(0);
    expect(s.Deeksha.byPool.nurses).toBeUndefined();
    expect(s.Deeksha.aging).toEqual({ d1: 1, d3: 0, d7: 1 });
  });
});

describe('which tab a task shows in', () => {
  const today = '2026-11-13';
  const base = { lead_id: 7, pool: 'new', state: 'active', due_date: '2026-11-13', step: 0, closed_reason: null, created_at: '2026-11-13T09:30:00+05:30' };
  it('a lead that came today and has no comment is a New lead', () => {
    expect(queueOf(base, today)).toBe('new');
    // the ATS Top Priority mark puts an open lead on the Top priority tab, even when its followup is later; a closed lead or a Nurses lead is not moved
    expect(queueOf(base, today, new Set(), new Set(), new Set([base.lead_id]))).toBe('priority');
    expect(queueOf({ ...base, step: 1, due_date: '2026-11-20' }, today, new Set(), new Set(), new Set([base.lead_id]))).toBe('priority');
    expect(queueOf({ ...base, state: 'closed', closed_reason: 'positive' }, today, new Set(), new Set(), new Set([base.lead_id]))).toBe('positive');
    expect(queueOf({ ...base, pool: 'nurses' }, today, new Set(), new Set(), new Set([base.lead_id]))).toBe('nurses');
    // a lead handed over by someone else sits in Assigned while it is open, and in Upcoming until its followup is due
    expect(queueOf({ ...base, assigned_by: 'Deeksha Divakar' }, today)).toBe('assigned');
    expect(queueOf({ ...base, assigned_by: 'Deeksha Divakar', step: 1, due_date: '2026-11-20' }, today)).toBe('upcoming');
    expect(queueOf({ ...base, assigned_by: 'Deeksha Divakar', state: 'closed', closed_reason: 'dead' }, today)).toBe('closed');
    // a lead only covering for someone on leave is not a handover: it stays in New / Due / Existing like any other lead
    expect(queueOf({ ...base, assigned_by: 'Harry (on leave)' }, today)).toBe('new');
    expect(queueOf({ ...base, assigned_by: 'Harry (on leave)', created_at: '2026-11-12T22:00:00+05:30', due_date: '2026-11-12' }, today)).toBe('due');
    expect(queueOf({ ...base, assigned_by: 'Harry (on leave)', pool: 'existing' }, today)).toBe('existing');
  });
  it('it moves to Due leads when the India day ends, or once it has a comment', () => {
    expect(queueOf({ ...base, created_at: '2026-11-12T22:00:00+05:30', due_date: '2026-11-12' }, today)).toBe('due');
    expect(queueOf(base, today, new Set([7]))).toBe('due');
  });
  it('every followup that is due today or late is a Due lead, later ones are Upcoming', () => {
    expect(queueOf({ ...base, step: 1, created_at: '2026-11-05T09:30:00+05:30' }, today)).toBe('due');
    expect(queueOf({ ...base, step: 1, due_date: '2026-11-10' }, today)).toBe('due');
    expect(queueOf({ ...base, step: 1, due_date: '2026-11-16' }, today)).toBe('upcoming');
  });
  it('older leads, the Nurses list and finished leads keep their own tabs', () => {
    expect(queueOf({ ...base, pool: 'existing' }, today)).toBe('existing');
    expect(queueOf({ ...base, pool: 'nurses', due_date: null }, today)).toBe('nurses');
    expect(queueOf({ ...base, state: 'closed', closed_reason: 'positive' }, today)).toBe('positive');
    expect(queueOf({ ...base, state: 'closed', closed_reason: 'dead' }, today)).toBe('closed');
  });
});

describe('only working days count for late and due leads', () => {
  const hol = new Set(['2026-11-03']);
  it('late days skip Sundays and holidays', () => {
    const t = { state: 'active', due_date: '2026-11-13' }; // a Friday
    expect(daysOverdue(t, '2026-11-14')).toBe(1);        // Saturday is a working day
    expect(daysOverdue(t, '2026-11-15')).toBe(1);        // Sunday does not count
    expect(daysOverdue(t, '2026-11-16')).toBe(2);        // Monday
    expect(daysOverdue({ state: 'active', due_date: '2026-11-02' }, '2026-11-04', hol)).toBe(1); // Tuesday 3 Nov is a holiday
  });
  it('a lead due on Saturday is not overdue on Sunday', () => {
    expect(bucketOf({ state: 'active', due_date: '2026-11-14' }, '2026-11-15')).toBe('today');
    expect(bucketOf({ state: 'active', due_date: '2026-11-14' }, '2026-11-16')).toBe('overdue');
  });
  it('untouched leads move from New to Due on the next working day, not on a Sunday or holiday', () => {
    const sat = { lead_id: 1, pool: 'new', state: 'active', due_date: '2026-11-14', step: 0, created_at: '2026-11-14T10:00:00+05:30' };
    expect(queueOf(sat, '2026-11-14')).toBe('new');
    expect(queueOf(sat, '2026-11-15')).toBe('new');   // Sunday: still the same working day
    expect(queueOf(sat, '2026-11-16')).toBe('due');   // Monday
    const sun = { ...sat, lead_id: 2, due_date: '2026-11-16', created_at: '2026-11-15T10:00:00+05:30' };
    expect(queueOf(sun, '2026-11-15')).toBe('upcoming');
    expect(queueOf(sun, '2026-11-16')).toBe('new');   // came on Sunday: a new lead on Monday
  });
});

describe('assignValues', () => {
  const by = 'Deeksha Divakar';
  const input = { to: 'Harry', by, today: '2026-11-13', holidays: new Set() };
  it('a Positive lead handed over stays Positive and only changes hands', () => {
    const v = assignValues({ owner: 'Deeksha', pool: 'new', state: 'closed', closed_reason: 'positive' }, input);
    expect(v).toMatchObject({ owner: 'Harry', assigned_by: by });
    expect(v.state).toBeUndefined();
    expect(v.closed_reason).toBeUndefined();
  });
  it('any other closed lead is opened again for the new owner, an open one is due the next working day (today when it is one)', () => {
    expect(assignValues({ owner: 'Deeksha', pool: 'new', state: 'closed', closed_reason: 'dead' }, input)).toMatchObject({ owner: 'Harry', state: 'active', closed_reason: null, pool: 'new', due_date: '2026-11-13' });
    expect(assignValues({ owner: 'Deeksha', pool: 'nurses', state: 'active' }, input)).toMatchObject({ state: 'active', pool: 'new', due_date: '2026-11-13' });
  });
});

describe('the numbers leave Top priority leads out', () => {
  const task = (id, extra = {}) => ({ lead_id: id, owner: 'Harry', pool: 'new', state: 'active', due_date: '2026-11-16', step: 0, closed_reason: null, created_at: '2026-11-10T09:00:00+05:30', assigned_by: null, ...extra });
  const saved = (id, at, extra = {}) => ({ at, lead_id: id, person: 'Harry', kind: 'saved', detail: 'not_responding', opened_at: null, ...extra });
  const opts = { today: '2026-11-16', from: '2026-11-16', to: '2026-11-16' };

  it('does not count the tasks and the work of a lead that carries the mark', () => {
    const tasks = [task(1), task(2), task(3, { pool: 'existing' })];
    const events = [saved(1, '2026-11-16T10:00:00+05:30'), saved(2, '2026-11-16T11:00:00+05:30')];
    const out = summarizeTasks(tasks, events, { ...opts, priority: new Set(['2']) });
    expect(out.Harry.total).toBe(2);          // lead 2 is left out; the Existing lead 3 counts as a Due lead
    expect(out.Harry.today).toBe(2);
    expect(out.Harry.saves).toBe(1);
    expect(out.All.saves).toBe(1);
  });
  it('does not count a comment saved while the lead carried the mark, even after the mark is gone', () => {
    const events = [saved(1, '2026-11-16T10:00:00+05:30'), { at: '2026-11-16T10:00:00+05:30', lead_id: 1, person: 'Harry', kind: 'priority', detail: 'saved' }, saved(1, '2026-11-16T12:00:00+05:30')];
    const out = summarizeTasks([task(1)], events, opts);
    expect(out.Harry.saves).toBe(1);          // only the later save
  });
  it('withoutPriority drops the marker events, the marked leads and the matching saves only', () => {
    const events = [saved(1, '2026-11-16T10:00:00+05:30'), { at: '2026-11-16T10:00:03+05:30', lead_id: 1, person: 'Harry', kind: 'priority' }, saved(2, '2026-11-16T10:00:00+05:30'), saved(3, '2026-11-16T10:00:00+05:30')];
    expect(withoutPriority(events, new Set(['3'])).map(e => e.lead_id)).toEqual([2]);
  });
  it('counts the open leads that were handed over as assigned', () => {
    const tasks = [task(1, { assigned_by: 'Deeksha Divakar' }), task(2, { assigned_by: 'Deeksha Divakar', state: 'closed', closed_reason: 'positive' }), task(3)];
    expect(summarizeTasks(tasks, [], opts).Harry.assigned).toBe(1);
  });
});

describe('Converted: the lead became a customer', () => {
  const ctx = { today: '2026-11-13', holidays: new Set() };
  it('ends the task as converted, with or without a followup date', () => {
    expect(decide({ pool: 'new', step: 2 }, { kind: 'converted' }, ctx)).toEqual({ state: 'closed', due_date: null, step: 2, closed_reason: 'converted' });
    expect(decide({ pool: 'new', step: 0 }, { kind: 'converted', date: '2026-11-20' }, ctx).state).toBe('closed');
  });
  it('is not listed in any queue (the Customers tab shows it) and is not reopened by a handover', () => {
    const task = { lead_id: 7, owner: 'Harry', pool: 'new', state: 'closed', closed_reason: 'converted' };
    expect(queueOf(task, '2026-11-13')).toBeNull();
    expect(assignValues(task, { to: 'Deeksha', by: 'Admin', today: '2026-11-13' })).toMatchObject({ owner: 'Deeksha', assigned_by: 'Admin' });
    expect(assignValues(task, { to: 'Deeksha', by: 'Admin', today: '2026-11-13' }).state).toBeUndefined();
  });
  it('is counted per person in the numbers', () => {
    const tasks = [{ lead_id: 1, owner: 'Harry', pool: 'new', state: 'closed', closed_reason: 'converted', created_at: '2026-11-10T10:00:00+05:30' }];
    const events = [{ at: '2026-11-12T10:00:00+05:30', lead_id: 1, person: 'Harry', kind: 'saved', detail: 'converted' }];
    const s = summarizeTasks(tasks, events, { today: '2026-11-13', from: '2026-11-07', to: '2026-11-13' });
    expect(s.Harry.converted).toBe(1);
    expect(s.Harry.outcomes.converted).toBe(1);
    expect(s.All.finished).toBe(0);
  });
});
