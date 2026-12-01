// The sales task rules, shared by the server (api/tasks.js) and the Tasks screen. Everything here is IST and pure (no I/O).
//
// People: Vivek works the Marketing leads, Deeksha and Harry the Migration leads.
// Pools: 'new' (leads that came after go-live), 'existing' (the older leads, fed in a few a day), 'nurses' (Deeksha's Sales team list, no automatic followups).
// A lead's task is one row: owner, pool, state ('queued' | 'active' | 'closed'), due_date, step (how many times "Not responding" was saved) and closed_reason.
// Followups: after "Not responding" the next followup is 2 days later, moved to the next working day (Sunday and the admin's holidays are off).
// Only one followup is scheduled at a time; after the 4th followup answers "Not responding" again the lead stops (finished).
import { addDays, daysBetween, istDayOf } from './leadAnalytics.js';
import { scopeOfReference } from './atsScope.js';
import { commentGroupOf } from './atsInsights.js';

export const PEOPLE = ['Vivek', 'Deeksha', 'Harry'];
export const MAX_FOLLOWUPS = 4;
export const FOLLOWUP_GAP_DAYS = 2;
export const DEFAULT_DRIP_PER_DAY = 10;
export const NIGHT_START_MINUTE = 18 * 60 + 30; // 6:30 PM IST
export const NIGHT_END_MINUTE = 9 * 60 + 30;    // 9:30 AM IST
export const KINDS = { dead: 'Dead lead', not_responding: 'Followup - Not Responding', positive: 'Positive', converted: 'Converted', closed: 'Closed - not contacting', meeting: 'Meeting scheduled with Shreya' };
// Dead lead, Followup - Not Responding, Positive and Converted all take a note, and the comment is written "<Kind> - <note>" (the start decides how it is counted).
export const NOTE_KINDS = ['dead', 'not_responding', 'positive', 'converted', 'meeting'];
// Converted is the only one where the note is optional, and it takes no followup date: the lead became a customer and the task ends.
export const OPTIONAL_NOTE_KINDS = ['converted', 'meeting'];
export const stripKindPrefix = (kind, text) => String(text ?? '').replace(new RegExp('^\\s*' + KINDS[kind].replace(/\s+/g, '\\s+') + '\\s*-?\\s*', 'i'), '').trim();
export const CLOSED_REASONS = { dead: 'Dead lead', positive: 'Positive', converted: 'Converted (customer)', closed: 'Closed, not contacting', finished: 'Finished (4 followups, no response)' };
const IST_MS = 19_800_000;
const SALES_SHIFT_START_HOUR = 6;
const SALES_SHIFT_OFFSET = SALES_SHIFT_START_HOUR * 3_600_000;
export const salesDayOf = (ms = Date.now()) => Number.isFinite(ms) ? istDayOf(ms - SALES_SHIFT_OFFSET) : null;
export const salesDayStart = (day) => `${day}T0${SALES_SHIFT_START_HOUR}:00:00+05:30`;


// "Vivek Singh" -> 'Vivek'; anyone who is not one of the three has no tasks.
export function personOfMember(member) {
  const first = String(member?.name ?? '').trim().split(/\s+/)[0].toLowerCase();
  return PEOPLE.find(p => p.toLowerCase() === first) || null;
}

export const istMinuteOfDay = (ms) => Math.floor(((ms + IST_MS) % 86_400_000) / 60_000);
export const isNightMinute = (minute) => minute >= NIGHT_START_MINUTE || minute < NIGHT_END_MINUTE;
// 0 = Sunday .. 6 = Saturday of an IST day string
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const istWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' });
const weekdayOf = (day) => WEEKDAYS.indexOf(istWeekday.format(new Date(`${day}T12:00:00+05:30`)));

// A moment as an IST timestamp ('2026-11-13T09:32:05+05:30'), the way every time is written to the database.
const istParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export function istIso(ms = Date.now()) {
  const p = Object.fromEntries(istParts.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+05:30`;
}

// holidays = Set of 'YYYY-MM-DD'. Sunday is always off.
export const isWorkingDay = (day, holidays = new Set()) => weekdayOf(day) !== 0 && !holidays.has(day);
export function nextWorkingDay(day, holidays = new Set()) {
  let d = day;
  for (let i = 0; i < 400 && !isWorkingDay(d, holidays); i += 1) d = addDays(d, 1);
  return d;
}
// The next followup after a task was answered on `fromDay`.
export const followupDate = (fromDay, holidays) => nextWorkingDay(addDays(fromDay, FOLLOWUP_GAP_DAYS), holidays);

const refOf = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export const isSalesTeamReference = (reference) => refOf(reference) === 'sales team';
// These references always go to Deeksha; LinkedIn Leads always go to Harry.
export const isDeekshaReference = (reference) => ['social selling', 'linkedin leads deeksha'].includes(refOf(reference));
export const isHarryReference = (reference) => refOf(reference) === 'linkedin leads';
export const isMigrationLeadsReference = (reference) => refOf(reference) === 'migration leads';

// The setting is either 'on' (every new arrival waits in Held Leads until the admin assigns it, until the setting is
// cleared; user 2026-12-01) or an IST date (a one-evening hold from 6 pm, by the lead's original arrival time).
export const holdSalesArrival = (atMs, holdDay) => holdDay === 'on' || Boolean(holdDay && istDayOf(atMs) === holdDay && istMinuteOfDay(atMs) >= 18 * 60);

// Who gets a lead that has just arrived (atMs = the moment it entered the ATS).
// Sales team -> Deeksha's Nurses list; Social selling and LinkedIn Leads Deeksha -> Deeksha; LinkedIn Leads -> Harry; Marketing -> Vivek; Migration -> Deeksha from 6:30 PM to 9:30 AM IST, Harry otherwise.
export function assignNewLead({ reference, atMs }) {
  if (isSalesTeamReference(reference)) return { owner: 'Deeksha', pool: 'nurses' };
  if (isDeekshaReference(reference)) return { owner: 'Deeksha', pool: 'new' };
  if (isHarryReference(reference)) return { owner: 'Harry', pool: 'new' };
  if (scopeOfReference(reference) === 'marketing') return { owner: 'Vivek', pool: 'new' };
  return { owner: isNightMinute(istMinuteOfDay(atMs)) ? 'Deeksha' : 'Harry', pool: 'new' };
}
// The first day a new lead is due: the day it arrived, or the next working day.
export const firstDueDay = (atMs, holidays) => nextWorkingDay(istDayOf(atMs), holidays);

// Existing leads that become tasks: nobody has commented yet, or the comment says not responding / dead.
const EXISTING_GROUPS = new Set(['No comment', 'Not responding', 'Dead lead - not responded', 'Dead lead - no WhatsApp']);
export const isExistingTaskComment = (comment) => EXISTING_GROUPS.has(commentGroupOf(comment));

// Existing lead -> { owner, pool } or null when it is not a task. `splitIndex` numbers the "Migration Leads" leads taken so far
// (they alternate Deeksha / Harry so each gets half); every other migration reference goes to Harry, Marketing to Vivek.
export function assignExistingLead({ reference, comment }, splitIndex = 0) {
  if (isSalesTeamReference(reference)) return { owner: 'Deeksha', pool: 'nurses', counted: false };
  if (!isExistingTaskComment(comment)) return null;
  if (isDeekshaReference(reference)) return { owner: 'Deeksha', pool: 'existing', counted: false };
  if (isHarryReference(reference)) return { owner: 'Harry', pool: 'existing', counted: false };
  if (scopeOfReference(reference) === 'marketing') return { owner: 'Vivek', pool: 'existing', counted: false };
  if (isMigrationLeadsReference(reference)) return { owner: splitIndex % 2 === 0 ? 'Deeksha' : 'Harry', pool: 'existing', counted: true };
  return { owner: 'Harry', pool: 'existing', counted: false };
}

// Leave: Harry and Deeksha cover each other. `leaves` = [{ id, person, from, to }] (IST days, both included).
export const LEAVE_COVER = { Harry: 'Deeksha', Deeksha: 'Harry' };
export const onLeave = (leaves, person, day) => (leaves || []).some(l => l.person === person && l.from <= day && day <= l.to);
// How a lead handed over for a leave is marked, so it can go back when the leave ends.
export const leaveMark = (person) => `${person} (on leave)`;
// A lead someone handed over by hand (Assign button, ATS Assigned To). A lead only covering for a leave is not one: it keeps its normal tab.
export const isHandedOver = (task) => !!task.assigned_by && task.assigned_by !== POSITIVE_HANDOVER_MARK && !String(task.assigned_by).endsWith(' (on leave)');

// What a handover changes. A Positive lead keeps its Positive state and only changes hands (it shows in the new owner's Positive tab);
// any other closed lead is opened again for the new owner, and an open one is due the next working day.
export function assignValues(task, { to, by, today, holidays = new Set() }) {
  const base = { owner: to, assigned_by: by, updated_at: istIso() };
  if (task.state === 'closed' && (task.closed_reason === 'positive' || task.closed_reason === 'converted')) return base;
  const values = { ...base, state: 'active', due_date: nextWorkingDay(today, holidays) };
  if (task.state === 'closed') { values.pool = 'new'; values.closed_reason = null; }
  else if (task.pool === 'nurses') values.pool = 'new';
  return values;
}

// The text written to Latest Comments for a save.
// Dead lead, Not responding and Positive are written "<Kind> - <note>" (the note is asked for); without a note it is just the kind.
export const commentTextFor = (kind, text) => {
  const t = String(text ?? '').trim();
  if (kind === 'other') return t;
  if (NOTE_KINDS.includes(kind) && t) return `${KINDS[kind]} - ${t}`;
  return KINDS[kind];
};
// Older saves stored only the outcome, while current saves include the note and due date.
export function decodeCall(detail) {
  if (detail?.startsWith('{')) {
    try { return JSON.parse(detail); } catch { /* legacy detail */ }
  }
  return { outcome: detail || 'other' };
}

// The comment log keeps what was saved at each step of the contact cycle: step 0 is the first contact, steps 1 to 4 the followups.
export const STEP_COLUMNS = ['first_contact', 'followup1', 'followup2', 'followup3', 'followup4'];
export const stepColumn = (step) => STEP_COLUMNS[Math.min(Math.max(Number(step) || 0, 0), STEP_COLUMNS.length - 1)];

// What a save does to a task. task = { pool, step }, input = { kind: 'dead'|'not_responding'|'positive'|'other'|'closed', date? ('YYYY-MM-DD') }.
// Every option can carry a followup date the person picks: the lead then stays open and comes back on that day (moved to the next working day).
// Without a date: Dead lead and Positive finish the lead, Not responding schedules the automatic followup, Other keeps it open with no date.
// Returns { state, due_date, step, closed_reason } or throws an Error with a message for the person.
export function decide(task, input, { today, holidays = new Set() }) {
  const step = Number(task?.step) || 0;
  const nurses = task?.pool === 'nurses';
  const date = input?.date;
  let later = null;
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('Pick a valid followup date.');
    if (date < today) throw new Error('The followup date cannot be in the past.');
    later = nextWorkingDay(date, holidays);
  }
  const open = (due, s = step) => ({ state: 'active', due_date: due, step: s, closed_reason: null });
  switch (input?.kind) {
    case 'dead': return later ? open(later) : { state: 'closed', due_date: null, step, closed_reason: 'dead' };
    case 'positive': return later ? open(later) : { state: 'closed', due_date: null, step, closed_reason: 'positive' };
    case 'converted': return { state: 'closed', due_date: null, step, closed_reason: 'converted' }; // a customer: no followup, whatever date was picked
    case 'closed':
      return { state: 'closed', due_date: null, step, closed_reason: 'closed' };
    case 'not_responding': {
      if (nurses) return open(later, step + 1); // the Nurses list has no automatic followups
      const count = step + 1;
      if (later) return open(later, Math.min(count, MAX_FOLLOWUPS)); // the person chose the followup day
      if (count > MAX_FOLLOWUPS) return { state: 'closed', due_date: null, step: count, closed_reason: 'finished' }; // the 4th followup got no answer either
      return open(followupDate(today, holidays), count);
    }
    case 'meeting': return open(task.due_date);
    case 'other': return open(later); // the followup date is optional: without one the lead stays open with no date
    default: throw new Error('Pick a comment.');
  }
}

// Deeksha's Positive leads go to Harry, who calls them: the task changes hands and stays open in his Positive tab (due today, or the followup date Deeksha picked).
// Harry's own Positive leads, and every other person's, are not handed over.
export const POSITIVE_FROM = 'Deeksha';
export const POSITIVE_TO = 'Harry';
export const POSITIVE_HANDOVER_MARK = 'Deeksha (positive handover)';
export const isPositiveHandover = (task, kind) => kind === 'positive' && task?.owner === POSITIVE_FROM && task?.pool !== 'nurses';
export function positiveHandover(next, { today, holidays = new Set() }) {
  const due = next.state === 'active' && next.due_date ? next.due_date : nextWorkingDay(today, holidays);
  return { ...next, owner: POSITIVE_TO, pool: 'positive', state: 'active', closed_reason: null, assigned_by: POSITIVE_HANDOVER_MARK, due_date: due };
}

// Where a task shows: 'queued' (waiting to be fed in), 'closed', 'upcoming' (due later), 'today' (due today or no date), 'overdue'.
// Only working days count: a lead due on Saturday is not overdue on Sunday, it is due when work starts again.
export function bucketOf(task, today, holidays = new Set()) {
  if (task.state === 'queued') return 'queued';
  if (task.state === 'closed') return 'closed';
  if (!task.due_date) return 'today';
  if (task.due_date > today) return 'upcoming';
  return task.due_date === today || daysOverdue(task, today, holidays) === 0 ? 'today' : 'overdue';
}

// The day the team is working "now": today, or the last working day when today is a Sunday or a holiday.
export function workDay(today, holidays = new Set()) {
  let d = today;
  for (let i = 0; i < 400 && !isWorkingDay(d, holidays); i += 1) d = addDays(d, -1);
  return d;
}
// The working day a lead belongs to: the day it arrived, or the next working day when it arrived on a Sunday or a holiday.
export const arrivalDay = (task, holidays = new Set()) => (task.created_at ? nextWorkingDay(istDayOf(Date.parse(task.created_at)), holidays) : null);

// The tab a task shows in. 'priority' = the ATS Top Priority mark is set; 'new' = a new lead that arrived today and nobody has commented on yet (when the next working day starts it moves to 'due');
// 'due' = every other new lead or followup that is due: untouched leads from earlier days and all followups due today or late.
// A lead someone handed over ('assigned', from assigned_by) has its own tab while it is open; older leads keep theirs, the Nurses list is separate, later followups are 'upcoming'. `touched` = ids of leads that already have a saved comment.
export function queueOf(task, today, touched = new Set(), holidays = new Set(), priority = new Set()) {
  if (task.state === 'closed') return task.closed_reason === 'converted' ? null : task.closed_reason === 'positive' ? 'positive' : 'closed'; // converted leads live in the Customers tab
  if (task.state !== 'active') return null;
  if (task.pool === 'nurses') return 'nurses';
  if (priority.has(task.lead_id)) return 'priority'; // the ATS Top Priority mark: the lead wrote to us again and goes first, whatever its followup date
  if (task.pool === 'positive') return bucketOf(task, today, holidays) === 'upcoming' ? 'upcoming' : 'positive'; // a Positive lead handed to Harry to call
  if (bucketOf(task, today, holidays) === 'upcoming') return 'upcoming';
  if (isHandedOver(task)) return 'assigned';
  if (task.pool === 'existing') return 'existing';
  const arrivedToday = arrivalDay(task, holidays) === workDay(today, holidays);
  const untouched = !task.step && !touched.has(task.lead_id);
  return arrivedToday && untouched ? 'new' : 'due';
}

// "Followup 2 of 4" for the step a task is on; step 0 is the first contact.
export const stepLabel = (task) => (task.pool === 'nurses' ? 'Nurses list' : !task.step ? (task.pool === 'positive' ? 'Positive lead' : 'First contact') : `Followup ${Math.min(task.step, MAX_FOLLOWUPS)} of ${MAX_FOLLOWUPS}`);

// ---- Admin analytics ---------------------------------------------------------------------------------------------------------------
// tasks = [{ lead_id, owner, pool, state, due_date, step, closed_reason, created_at }], events = [{ at, lead_id, person, kind, detail, opened_at }].
// Result: per person (and 'All'): what is open, overdue, waiting, finished, and how fast they work; `daily` = comments saved per day.
// The Nurses list is a temporary work list, so it is left out of every number.
// Top priority leads are left out of every number: they have usually been called already, so counting them would only mix up the work. That is the leads
// that carry the mark now, and the comments saved while a lead carried it (the server writes a 'priority' event next to such a save, at the same moment).
// `priorityIds` = Set of lead ids (as text). The 'priority' events themselves are dropped too.
export function withoutPriority(allEvents, priorityIds = new Set()) {
  const marks = new Map();
  for (const e of allEvents) if (e.kind === 'priority') { const k = String(e.lead_id); if (!marks.has(k)) marks.set(k, []); marks.get(k).push(Date.parse(e.at)); }
  const near = (e) => (marks.get(String(e.lead_id)) || []).some(t => Math.abs(t - Date.parse(e.at)) <= 10_000);
  return allEvents.filter(e => e.kind !== 'priority' && !priorityIds.has(String(e.lead_id)) && !(e.kind === 'saved' && near(e)));
}

// The numbers of the three people (and everyone) for a period. Nurses and Top priority leads are not counted; Existing leads count as Due leads (today / overdue),
// and the open leads someone handed over are counted as `assigned`.
export function summarizeTasks(allTasks, allEvents, { today, from, to, holidays = new Set(), priority = new Set() }) {
  const nurseLeads = new Set(allTasks.filter(t => t.pool === 'nurses').map(t => String(t.lead_id)));
  const tasks = allTasks.filter(t => t.pool !== 'nurses' && !priority.has(String(t.lead_id)));
  const events = withoutPriority(allEvents.filter(e => !nurseLeads.has(String(e.lead_id))), priority);
  const inRange = (iso) => { const d = salesDayOf(Date.parse(iso)); return d >= from && d <= to; };
  const people = [...PEOPLE, 'All'];
  const out = {};
  for (const p of people) {
    out[p] = { person: p, total: 0, assigned: 0, queued: 0, today: 0, overdue: 0, upcoming: 0, positive: 0, converted: 0, dead: 0, closed: 0, finished: 0, byPool: {}, saves: 0, opened: 0, openedNoSave: 0, leadsWorked: 0, workedSet: new Set(), hours: Array(24).fill(0), aging: { d1: 0, d3: 0, d7: 0 }, outcomes: { dead: 0, not_responding: 0, positive: 0, converted: 0, other: 0, closed: 0 }, secondsToSave: [], avgSecondsToSave: null, medianSecondsToSave: null, firstTouchHours: [], avgFirstTouchHours: null, assignedIn: 0, weekdays: Array(7).fill(0), activeDays: 0, avgPerActiveDay: null, medianFirstTouchHours: null, fastestSeconds: null, slowestSeconds: null };
  }
  const bump = (p, f) => { f(out[p]); f(out.All); };
  for (const t of tasks) {
    if (!out[t.owner]) continue;
    const b = bucketOf(t, today, holidays);
    bump(t.owner, (o) => {
      o.total += 1;
      if (t.state === 'active' && isHandedOver(t)) o.assigned += 1;
      o.byPool[t.pool] = (o.byPool[t.pool] || 0) + 1;
      if (b === 'queued') o.queued += 1; else if (b === 'today') o.today += 1; else if (b === 'upcoming') o.upcoming += 1;
      else if (b === 'overdue') {
        o.overdue += 1;
        const late = daysOverdue(t, today, holidays);
        if (late >= 7) o.aging.d7 += 1; else if (late >= 3) o.aging.d3 += 1; else o.aging.d1 += 1;
      }
      if (t.state === 'closed') { if (t.closed_reason === 'positive') o.positive += 1; else if (t.closed_reason === 'converted') o.converted += 1; else if (t.closed_reason === 'dead') o.dead += 1; else if (t.closed_reason === 'closed') o.closed += 1; else o.finished += 1; }
    });
  }
  const created = new Map(tasks.map(t => [String(t.lead_id), t.created_at]));
  const firstSave = new Map();
  const daily = [];
  for (let d = from; d <= to && daily.length < 366; d = addDays(d, 1)) daily.push({ day: d, Vivek: 0, Deeksha: 0, Harry: 0 });
  const dailyOf = new Map(daily.map(x => [x.day, x]));
  for (const e of events) {
    if (!inRange(e.at) || !out[e.person]) continue;
    if (e.kind === 'opened') bump(e.person, (o) => { o.opened += 1; });
    else if (e.kind === 'saved') {
      const secs = e.opened_at ? Math.max(0, Math.round((Date.parse(e.at) - Date.parse(e.opened_at)) / 1000)) : null;
      bump(e.person, (o) => {
        o.saves += 1;
        o.workedSet.add(String(e.lead_id));
        o.hours[Math.floor(((Date.parse(e.at) + IST_MS) % 86_400_000) / 3_600_000)] += 1;
        o.weekdays[weekdayOf(salesDayOf(Date.parse(e.at)))] += 1;
        const outcome = decodeCall(e.detail).outcome;
        const kind = o.outcomes[outcome] !== undefined ? outcome : 'other';
        o.outcomes[kind] += 1;
        if (secs !== null) o.secondsToSave.push(secs);
      });
      const slot = dailyOf.get(salesDayOf(Date.parse(e.at)));
      if (slot) slot[e.person] += 1;
      if (!firstSave.has(String(e.lead_id))) firstSave.set(String(e.lead_id), e);
    } else if (e.kind === 'assigned') {
      bump(e.person, (o) => { o.assignedIn += 1; });
    }
  }
  for (const [lead, e] of firstSave) {
    const made = created.get(lead);
    if (made && out[e.person]) {
      const hours = (Date.parse(e.at) - Date.parse(made)) / 3_600_000;
      if (hours >= 0) bump(e.person, (o) => { o.firstTouchHours.push(hours); });
    }
  }
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  for (const p of people) {
    const o = out[p];
    o.avgSecondsToSave = avg(o.secondsToSave);
    o.medianSecondsToSave = median(o.secondsToSave);
    o.avgFirstTouchHours = avg(o.firstTouchHours);
    o.medianFirstTouchHours = median(o.firstTouchHours);
    o.fastestSeconds = o.secondsToSave.length ? Math.min(...o.secondsToSave) : null;
    o.slowestSeconds = o.secondsToSave.length ? Math.max(...o.secondsToSave) : null;
    o.activeDays = daily.filter(d => (p === 'All' ? PEOPLE.some(q => d[q] > 0) : d[p] > 0)).length;
    o.avgPerActiveDay = o.activeDays ? o.saves / o.activeDays : null;
    o.openedNoSave = Math.max(0, o.opened - o.saves);
    o.leadsWorked = o.workedSet.size;
    delete o.workedSet;
    delete o.secondsToSave;
    delete o.firstTouchHours;
  }
  out.daily = daily;
  return out;
}

// Whole days a task has been overdue (0 when it is not).
// Working days late (Sundays and holidays do not count): the days after the due date up to today.
export function daysOverdue(task, today, holidays = new Set()) {
  if (task.state !== 'active' || !task.due_date || task.due_date >= today) return 0;
  let n = 0;
  for (let d = addDays(task.due_date, 1); d <= today; d = addDays(d, 1)) if (isWorkingDay(d, holidays)) n += 1;
  return n;
}
