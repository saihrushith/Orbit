import { outreachSchedule } from '../../dashboard/src/lib/outreachAutomation.js';
import { outreachLists, outreachSteps } from '../../dashboard/src/lib/outreachEmail.js';

// Decides who is due. Lists, follow-ups and gaps come from the drafts saved on the Drafts page.
const MAILBOXES = ['maria', 'sales'];
const timeZone = 'Asia/Kolkata';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' });
const clean = value => String(value ?? '').trim();
const normalize = value => clean(value).toLowerCase();
const dayOf = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dayFormat.format(date);
};

export const sentColumn = step => step ? `Follow-up ${step} Sent Date` : 'Main Sent Date';

function eligibleDay(fromDay, gap, working) {
  const date = new Date(fromDay + 'T00:00:00Z');
  for (let count = 0; count < gap; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (working(date)) count++;
  }
  return date.toISOString().slice(0, 10);
}

const STOPPED = ['responded', 'bounced', 'do not contact', 'completed', 'invalid', 'disabled'];

function workingCalendar(schedule) {
  const holidays = new Set(schedule.holidays);
  return day => schedule.weekdays.includes(day.getUTCDay()) && !holidays.has(day.toISOString().slice(0, 10));
}

// Each live list of the mailbox: how many emails it has, the gap before each follow-up and how many drafts are written.
function listsFor(mailbox, drafts, schedule) {
  return new Map(outreachLists(mailbox, drafts).filter(item => !item.archived).map(({ key, label, steps: most }) => {
    const draft = drafts.lists[key];
    const total = Math.min(draft?.steps?.length ?? 0, most);
    // working days after the previous email; drafts saved before gaps were per sector use the mailbox ones
    const gaps = Array.from({ length: total }, (_, step) => step ? draft.steps[step].gap ?? schedule.gaps[step - 1] ?? 3 : 0);
    return [key, { label, total, gaps, ready: Math.min(outreachSteps(drafts, key).length, total), perDay: draft?.perDay }];
  }));
}

// The row an address is mailed from, when it is listed more than once.
function firstRows(rows) {
  const firstRow = new Map();
  for (const row of rows) {
    const email = normalize(row.Email);
    if (email && (!firstRow.has(email) || (clean(row['Main Sent Date']) && !clean(firstRow.get(email)['Main Sent Date'])))) {
      firstRow.set(email, row);
    }
  }
  return firstRow;
}

// The next email of one contact, the day it falls due, and why it can never go (if so).
function rowStage(row, list, { today, working, firstRow }) {
  const email = normalize(row.Email);
  const status = normalize(row.Status);
  let step = 0;
  let due = today;
  let reason;
  if (clean(row['Main Sent Date'])) {
    step = 1;
    while (step < list.total && clean(row[sentColumn(step)])) step++;
    const previousDay = dayOf(row[sentColumn(step - 1)]);
    due = previousDay && step < list.total ? eligibleDay(previousDay, list.gaps[step], working) : null;
    if (status !== 'not responded') reason = 'stopped';
    else if (step >= list.total) reason = 'sequence_complete';
    else if (!previousDay) reason = 'invalid_sent_date';
  } else if (STOPPED.includes(status)) {
    // invalid / disabled: an address-check result that came in with the contact file
    reason = 'stopped';
  } else if (email && firstRow.get(email) !== row) {
    reason = 'duplicate';
  }
  if (!email) reason = 'missing_email';
  else if (!reason && step >= list.ready) reason = 'draft_missing';
  return { email, step, due, reason };
}

// history: every row including completed ones, for today's count. claimed: "email:step" already in the delivery ledger.
// emailed: addresses that have had any email from this mailbox. queued: addresses waiting in the Custom engine.
// extraToday: list -> first emails the Custom engine sent today on top of the daily limit.
export function planOutreach({ mailbox, rows, drafts, automation, now = new Date(), history = rows, claimed = new Set(), emailed = new Set(), queued = new Set(), extraToday = new Map() }) {
  if (!MAILBOXES.includes(mailbox)) throw new Error('Unknown outreach mailbox');
  const today = dayOf(now);
  if (!today) throw new Error('Invalid planning date');
  const schedule = outreachSchedule(mailbox, automation);
  const working = workingCalendar(schedule);
  const hour = Number(hourFormat.format(now));
  const canSend = !schedule.paused && working(new Date(today + 'T00:00:00Z')) && hour >= schedule.startHour && hour < schedule.endHour;
  if (!canSend) return { today, cadenceSeconds: schedule.cadenceSeconds, canSend, decisions: [] };
  if (!drafts?.lists) throw new Error('Missing outreach drafts');

  const firstRow = firstRows(rows);
  const sentToday = new Map();
  for (const row of history) {
    if (clean(row['Main Sent Date']) && dayOf(row['Main Sent Date']) === today) {
      sentToday.set(row._list, (sentToday.get(row._list) ?? 0) + 1);
    }
  }
  const lists = listsFor(mailbox, drafts, schedule);
  const remaining = new Map([...lists].map(([key, list]) => {
    const budget = Number(schedule.dailyLimits[key] ?? list.perDay);
    const dailyLimit = Number.isInteger(budget) && budget >= 0 ? budget : 100;
    return [key, dailyLimit - Math.max(0, (sentToday.get(key) ?? 0) - (extraToday.get(key) ?? 0))];
  }));

  const decisions = [];
  for (const row of rows) {
    const list = lists.get(row._list);
    if (!list) continue;
    let { email, step, due, reason } = rowStage(row, list, { today, working, firstRow });
    if (!reason && due > today) reason = 'not_due';
    else if (!reason && step === 0 && emailed.has(email)) reason = 'already_emailed';
    else if (!reason && claimed.has(`${email}:${step}`)) reason = 'held';
    else if (!reason && queued.has(email)) reason = 'custom_queued';
    else if (!reason && step === 0) {
      if (remaining.get(row._list) <= 0) reason = 'daily_limit';
      else remaining.set(row._list, remaining.get(row._list) - 1);
    }
    decisions.push({ list: row._list, table: row._table, row: row.row_number, step, due, reason: reason ?? 'eligible' });
  }
  return { today, cadenceSeconds: schedule.cadenceSeconds, canSend, decisions };
}

// Who the Custom engine may send to right now: every contact's next email, whatever the day, hour, gap or daily limit
// says. Replies, bounces, finished contacts and emails already sent stay ruled out.
export function customCandidates({ mailbox, rows, drafts, automation, now = new Date(), claimed = new Set(), emailed = new Set(), queued = new Set() }) {
  if (!MAILBOXES.includes(mailbox)) throw new Error('Unknown outreach mailbox');
  const today = dayOf(now);
  if (!today) throw new Error('Invalid planning date');
  if (!drafts?.lists) throw new Error('Missing outreach drafts');
  const schedule = outreachSchedule(mailbox, automation);
  const working = workingCalendar(schedule);
  const firstRow = firstRows(rows);
  const lists = listsFor(mailbox, drafts, schedule);
  const items = [];
  for (const row of rows) {
    const list = lists.get(row._list);
    if (!list) continue;
    let { email, step, due, reason } = rowStage(row, list, { today, working, firstRow });
    if (!reason && step === 0 && emailed.has(email)) reason = 'already_emailed';
    else if (!reason && claimed.has(`${email}:${step}`)) reason = 'held';
    else if (!reason && queued.has(email)) reason = 'custom_queued';
    items.push({
      list: row._list, table: row._table, row: row.row_number, recipient: email, step, due, reason: reason ?? 'eligible',
      name: clean(row['First Name'] || row['Full Name']), company: clean(row['Company Name']),
      lastSent: step ? row[sentColumn(step - 1)] ?? null : null
    });
  }
  return {
    today, paused: schedule.paused, cadenceSeconds: schedule.cadenceSeconds, items,
    lists: [...lists].map(([key, { label, total, ready, gaps }]) => ({ key, label, total, ready, gaps }))
  };
}
