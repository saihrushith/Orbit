import { outreachSchedule } from '../../dashboard/src/lib/outreachAutomation.js';

// Read-only planner for shadowing the Maria and sales@ n8n workflows.
const POLICIES = {
  maria: { lists: { healthcare: 4, universities: 4, teaching: 5 } },
  sales: { lists: { it_companies: 6, construction: 6, hospitality: 6 } }
};
const timeZone = 'Asia/Kolkata';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFormat = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' });
const clean = value => String(value ?? '').trim();
const normalize = value => clean(value).toLowerCase();
const dayOf = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dayFormat.format(date);
};

function eligibleDay(firstDay, gap, working) {
  const date = new Date(firstDay + 'T00:00:00Z');
  for (let count = 0; count < gap; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (working(date)) count++;
  }
  return date.toISOString().slice(0, 10);
}

// history: every row including completed ones, for today's count. claimed: "email:step" already in the delivery ledger.
// emailed: addresses that have had any email from this mailbox.
export function planOutreach({ mailbox, rows, drafts, automation, now = new Date(), history = rows, claimed = new Set(), emailed = new Set() }) {
  const policy = POLICIES[mailbox];
  if (!Object.hasOwn(POLICIES, mailbox)) throw new Error('Unknown outreach mailbox');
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

  const lists = new Map(Object.entries(policy.lists).map(([list, maxSteps]) => {
    const draft = drafts.lists[list];
    const steps = draft?.steps ?? [];
    const gap = steps.findIndex(step => !clean(step?.subject) || !(clean(step?.body) || clean(step?.html)));
    const budget = Number(schedule.dailyLimits[list] ?? draft?.perDay);
    const dailyLimit = Number.isInteger(budget) && budget >= 0 ? budget : 100;
    return [list, { ready: Math.min(gap < 0 ? steps.length : gap, maxSteps), remaining: dailyLimit - (sentToday.get(list) ?? 0) }];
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
      while (step < policy.lists[row._list] && clean(row[`Follow-up ${step} Sent Date`])) step++;
      const mainDay = dayOf(mainSent);
      due = mainDay && step < policy.lists[row._list] ? eligibleDay(mainDay, schedule.gaps.slice(0, step).reduce((sum, gap) => sum + gap, 0), working) : null;
      if (status !== 'not responded') reason = 'stopped';
      else if (step >= policy.lists[row._list]) reason = 'sequence_complete';
      else if (!mainDay) reason = 'invalid_sent_date';
    } else if (['responded', 'bounced', 'do not contact'].includes(status) || (mailbox === 'maria' && status === 'completed')) {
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
