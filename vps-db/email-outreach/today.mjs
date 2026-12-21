// Today's numbers and the all-time numbers of a campaign, per sector and per step (first email = step 0).
// "To send today" is what the sender's own planner picks for today, so the page matches what goes out.
import { customCandidates, planOutreach, sentColumn } from './planner.mjs';
import { outreachSchedule } from '../../dashboard/src/lib/outreachAutomation.js';
import { getContacts, getSettings, sendHistory } from './runner.mjs';
import { customState } from './custom.mjs';

const timeZone = 'Asia/Kolkata';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = value => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? dayFormat.format(date) : null;
};
const clean = value => String(value ?? '').trim();
const normal = value => clean(value).toLowerCase();
const JITTER_SECONDS = 2; // the sender waits a random 0-4 s on top of the interval
const MAX_STEPS = 20;

// The last email a contact was sent (-1: none yet).
function lastStep(row) {
  let last = -1;
  for (let step = 0; step < MAX_STEPS; step++) if (clean(row[sentColumn(step)])) last = step;
  return last;
}

function counter() {
  const map = new Map();
  const add = (list, step, field, n = 1) => {
    const key = `${list}:${step}`;
    if (!map.has(key)) map.set(key, { list, step, toSend: 0, sent: 0, pending: 0, failed: 0, sentAll: 0, toCome: 0, replied: 0, bounced: 0 });
    map.get(key)[field] += n;
  };
  return { add, rows: () => [...map.values()].sort((a, b) => a.list.localeCompare(b.list) || a.step - b.step) };
}

// When today's pending emails are done at the current speed, or how many are left when sending stops.
export function finishEstimate({ pending, now, startHour, endHour, cadenceSeconds, sendsToday }) {
  if (!pending) return { done: true };
  if (!sendsToday) return { at: null, left: pending, reason: 'not_today' };
  const today = dayFormat.format(now);
  const at = hour => Date.parse(`${today}T${String(hour).padStart(2, '0')}:00:00+05:30`);
  const start = Math.max(now.getTime(), at(startHour));
  const end = endHour === 24 ? at(0) + 86_400_000 : at(endHour);
  const each = (cadenceSeconds + JITTER_SECONDS) * 1000;
  const fits = Math.max(0, Math.floor((end - start) / each));
  if (pending <= fits) return { at: new Date(start + pending * each).toISOString(), left: 0 };
  return { at: new Date(end).toISOString(), left: pending - fits, reason: 'hours_end' };
}

// Maria's Healthcare contacts still in the contact pool. The pool moves a batch into the list each working day
// (email_pool_take), so these people get the first email later. Counted the way email_pool_take would pick them.
async function poolWaiting(db, mailbox) {
  if (mailbox !== 'maria') return 0;
  try {
    const { rows } = await db.query(`SELECT count(DISTINCT lower(btrim(p."Email")))::int AS n FROM public.email_contacts_all p
      WHERE btrim(coalesce(p."Picked Date", '')) = '' AND p."Email" ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
        AND NOT EXISTS (SELECT 1 FROM public.email_contacts c WHERE lower(btrim(c."Email")) = lower(btrim(p."Email")))
        AND NOT EXISTS (SELECT 1 FROM public.email_contacts_completed c WHERE lower(btrim(c."Email")) = lower(btrim(p."Email")))`);
    return rows[0].n;
  } catch (error) {
    if (error.code === '42P01') return 0; // no pool tables
    throw error;
  }
}

export async function todayReport(db, config, _request, now = new Date()) {
  const { mailbox } = config;
  const { drafts, automation } = await getSettings(db, mailbox);
  const schedule = outreachSchedule(mailbox, automation);
  const today = dayFormat.format(now);
  if (!drafts?.lists) return { today, lists: [], rows: [], finish: { done: true } };
  const rows = await getContacts(db, mailbox);
  const past = { ...await sendHistory(db, mailbox, now), ...await customState(db, mailbox, now) };
  const plan = planOutreach({ mailbox, rows, drafts, automation, now, ...past, wholeDay: true });
  const every = customCandidates({ mailbox, rows, drafts, automation, now, claimed: past.claimed, emailed: past.emailed, queued: past.queued });
  const count = counter();
  const listOfTable = new Map();

  for (const row of past.history) {
    if (!row._list) continue;
    listOfTable.set(row._table, row._list);
    const last = lastStep(row);
    for (let step = 0; step <= last; step++) {
      if (!clean(row[sentColumn(step)])) continue;
      count.add(row._list, step, 'sentAll');
      if (dayOf(row[sentColumn(step)]) === today) count.add(row._list, step, 'sent');
    }
    if (last < 0) continue;
    const status = normal(row.Status);
    if (status === 'bounced') {
      count.add(row._list, last, 'bounced');
      if (dayOf(row['Bounce Date']) === today) count.add(row._list, last, 'failed');
    } else if (status === 'responded' || status === 'do not contact' || clean(row['Responded Date'])) count.add(row._list, last, 'replied');
  }
  for (const item of plan.decisions) if (item.reason === 'eligible') count.add(item.list, item.step, 'pending');
  for (const item of every.items) if (['eligible', 'custom_queued'].includes(item.reason)) count.add(item.list, item.step, 'toCome');
  const pool = every.lists.some(list => list.key === 'healthcare') ? await poolWaiting(db, mailbox) : 0;
  if (pool) count.add('healthcare', 0, 'toCome', pool);
  // Refused by the mail server today without a bounce on the contact (e.g. a rejected address).
  const refused = await db.query(`SELECT list_table, step, count(*)::int AS n FROM public.orbit_outreach_delivery
    WHERE mailbox = $1 AND state = 'needs_review' AND (finished_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date GROUP BY 1, 2`, [mailbox, today]);
  for (const { list_table: table, step, n } of refused.rows) if (listOfTable.has(table)) count.add(listOfTable.get(table), step, 'failed', n);

  const counted = count.rows().map(r => ({ ...r, toSend: r.sent + r.pending }));
  const pending = counted.reduce((sum, r) => sum + r.pending, 0);
  return {
    today, paused: schedule.paused, sendsToday: plan.canSend, startHour: schedule.startHour, endHour: schedule.endHour,
    cadenceSeconds: schedule.cadenceSeconds, pool, lists: every.lists.filter(list => list.total > 0).map(({ key, label, total }) => ({ key, label, total })), rows: counted,
    finish: finishEstimate({ pending, now, startHour: schedule.startHour, endHour: schedule.endHour, cadenceSeconds: schedule.cadenceSeconds, sendsToday: plan.canSend })
  };
}
