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

// history: every row including completed ones, for today's count. claimed: "email:step" already in the delivery ledger.
// emailed: addresses that have had any email from this mailbox.
export function planOutreach({ mailbox, rows, drafts, automation, now = new Date(), history = rows, claimed = new Set(), emailed = new Set() }) {
  if (!MAILBOXES.includes(mailbox)) throw new Error('Unknown outreach mailbox');
  const today = dayOf(now);
  if (!today) throw new Error('Invalid planning date');
  const schedule = outreachSchedule(mailbox, automation);
  const holidays = new Set(schedule.holidays);
  const working = day => schedule.weekdays.includes(day.getUTCDay()) && !holidays.has(day.toISOString().slice(0, 10));
  const hour = Number(hourFormat.format(now));
  const canSend = !schedule.paused && working(new Date(today + 'T00:00:00Z')) && hour >= schedule.startHour && hour < schedule.endHour;
  if (!canSend) return { today, cadenceSeconds: schedule.cadenceSeconds, canSend, decisions: [] };
  if (!drafts?.lists) throw new Error('Missing outreach drafts');

  const firstRow = new Map();
  const sentToday = new Map();
  for (const row of rows) {
    const email = normalize(row.Email);
    if (email && (!firstRow.has(email) || (clean(row['Main Sent Date']) && !clean(firstRow.get(email)['Main Sent Date'])))) {
      firstRow.set(email, row);
    }
  }
  for (const row of history) {
    if (clean(row['Main Sent Date']) && dayOf(row['Main Sent Date']) === today) {
      sentToday.set(row._list, (sentToday.get(row._list) ?? 0) + 1);
    }
  }

  const lists = new Map(outreachLists(mailbox, drafts).filter(item => !item.archived).map(({ key, steps: most }) => {
    const draft = drafts.lists[key];
    const total = Math.min(draft?.steps?.length ?? 0, most);
    // working days after the previous email; drafts saved before gaps were per sector use the mailbox ones
    const gaps = Array.from({ length: total }, (_, step) => step ? draft.steps[step].gap ?? schedule.gaps[step - 1] ?? 3 : 0);
    const budget = Number(schedule.dailyLimits[key] ?? draft?.perDay);
    const dailyLimit = Number.isInteger(budget) && budget >= 0 ? budget : 100;
    return [key, { total, gaps, ready: Math.min(outreachSteps(drafts, key).length, total), remaining: dailyLimit - (sentToday.get(key) ?? 0) }];
  }));

  const decisions = [];
  for (const row of rows) {
    const list = lists.get(row._list);
    if (!list) continue;
    const email = normalize(row.Email);
    const status = normalize(row.Status);
    const mainSent = clean(row['Main Sent Date']);
    let step = 0;
    let due = today;
    let reason;
    if (mainSent) {
      step = 1;
      while (step < list.total && clean(row[sentColumn(step)])) step++;
      const previousDay = dayOf(row[sentColumn(step - 1)]);
      due = previousDay && step < list.total ? eligibleDay(previousDay, list.gaps[step], working) : null;
      if (status !== 'not responded') reason = 'stopped';
      else if (step >= list.total) reason = 'sequence_complete';
      else if (!previousDay) reason = 'invalid_sent_date';
    } else if (['responded', 'bounced', 'do not contact', 'completed', 'invalid', 'disabled'].includes(status)) {
      // invalid / disabled: an address-check result that came in with the contact file
      reason = 'stopped';
    } else if (email && firstRow.get(email) !== row) {
      reason = 'duplicate';
    }
    if (!email) reason = 'missing_email';
    else if (!reason && step >= list.ready) reason = 'draft_missing';
    else if (!reason && due > today) reason = 'not_due';
    else if (!reason && step === 0 && emailed.has(email)) reason = 'already_emailed';
    else if (!reason && claimed.has(`${email}:${step}`)) reason = 'held';
    else if (!reason && step === 0) {
      if (list.remaining <= 0) reason = 'daily_limit';
      else list.remaining--;
    }
    decisions.push({ list: row._list, table: row._table, row: row.row_number, step, due, reason: reason ?? 'eligible' });
  }
  return { today, cadenceSeconds: schedule.cadenceSeconds, canSend, decisions };
}
