// The Custom engine: emails picked by hand on the dashboard (first emails or follow-ups), sent now or at a chosen time.
// Gaps, sending days, hours and daily limits do not apply; pause, the send spacing, replies, bounces and the delivery
// ledger (never the same step twice) do.
import { customCandidates } from './planner.mjs';
import { outreachSchedule } from '../../dashboard/src/lib/outreachAutomation.js';
import { deliverStep, getContacts, getSettings, normalizeEmail, sendHistory } from './runner.mjs';

export const MAX_PER_JOB = 1000;
export const MAX_QUEUED = 3000;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const istDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const problem = (message, status = 400) => Object.assign(new Error(message), { status });

// What the campaign has to leave alone: who is waiting in the queue, and today's first emails sent on top of the limit.
// Before worker.sql has added the table the campaign carries on as before.
export async function customState(db, mailbox, now) {
  try {
    const waiting = await db.query("SELECT DISTINCT recipient FROM public.orbit_outreach_custom_send WHERE mailbox = $1 AND state = 'queued'", [mailbox]);
    const extra = await db.query(`SELECT list_key, count(*)::int AS sent FROM public.orbit_outreach_custom_send
      WHERE mailbox = $1 AND state = 'sent' AND extra AND step = 0 AND (finished_at AT TIME ZONE 'Asia/Kolkata')::date = $2::date
      GROUP BY list_key`, [mailbox, istDay.format(now)]);
    return { queued: new Set(waiting.rows.map(row => row.recipient)), extraToday: new Map(extra.rows.map(row => [row.list_key, row.sent])) };
  } catch (error) {
    if (error.code !== '42P01') throw error;
    return { queued: new Set(), extraToday: new Map() };
  }
}

async function candidates(db, mailbox, now, { queued }) {
  const settings = await getSettings(db, mailbox);
  const rows = await getContacts(db, mailbox);
  const past = await sendHistory(db, mailbox, now);
  return { settings, rows, ...customCandidates({ mailbox, rows, ...settings, now, claimed: past.claimed, emailed: past.emailed, queued }) };
}

// The contacts that can be picked, and how many of the rest were left out for each reason.
export async function customCandidatesFor(db, config, _request, now = new Date()) {
  const state = await customState(db, config.mailbox, now);
  const { items, lists, today, paused, cadenceSeconds } = await candidates(db, config.mailbox, now, state);
  const excluded = {};
  for (const item of items) if (item.reason !== 'eligible') excluded[item.reason] = (excluded[item.reason] ?? 0) + 1;
  return { today, paused, cadenceSeconds, lists, excluded, candidates: items.filter(item => item.reason === 'eligible').map(({ reason, ...item }) => item) };
}

export async function queueCustom(db, config, request, now = new Date()) {
  const { mailbox } = config;
  const { jobId, actor, actorName = '', sendAt = null, extra = true, items } = request ?? {};
  if (typeof jobId !== 'string' || !uuid.test(jobId) || typeof actor !== 'string' || !actor || actor.length > 255
    || typeof actorName !== 'string' || typeof extra !== 'boolean' || !Array.isArray(items) || !items.length) throw problem('Invalid request');
  if (items.length > MAX_PER_JOB) throw problem(`Pick at most ${MAX_PER_JOB} contacts at a time.`);
  const after = sendAt == null ? now : new Date(sendAt);
  if (Number.isNaN(after.getTime()) || after - now > 60 * 24 * 3600 * 1000) throw problem('Choose a date within the next 60 days.');

  // A repeated request (double click, lost reply) adds nothing.
  const before = await db.query('SELECT count(*)::int AS total FROM public.orbit_outreach_custom_send WHERE mailbox = $1 AND job_id = $2', [mailbox, jobId]);
  if (before.rows[0].total) return { jobId, queued: before.rows[0].total, rejected: {} };
  const waiting = await db.query("SELECT count(*)::int AS total FROM public.orbit_outreach_custom_send WHERE mailbox = $1 AND state = 'queued'", [mailbox]);
  if (waiting.rows[0].total + items.length > MAX_QUEUED) throw problem(`Only ${MAX_QUEUED} emails can wait in the queue. Cancel some or wait for them to go.`);

  const current = await candidates(db, mailbox, now, await customState(db, mailbox, now));
  const index = new Map(current.items.map(item => [`${item.table}:${item.row}`, item]));
  const accepted = [];
  const rejected = {};
  const picked = new Set();
  for (const wanted of items) {
    const found = index.get(`${wanted?.table}:${wanted?.row}`);
    let reason;
    if (!found || found.recipient !== normalizeEmail(wanted.recipient) || found.step !== wanted.step) reason = 'changed';
    else if (found.reason !== 'eligible') reason = found.reason;
    else if (picked.has(found.recipient)) reason = 'duplicate';
    if (reason) {
      rejected[reason] = (rejected[reason] ?? 0) + 1;
      continue;
    }
    picked.add(found.recipient);
    accepted.push({ list_key: found.list, list_table: found.table, list_row: found.row, recipient: found.recipient, step: found.step });
  }
  const added = accepted.length ? await db.query(`INSERT INTO public.orbit_outreach_custom_send
    (mailbox,job_id,actor,actor_name,list_key,list_table,list_row,recipient,step,extra,send_after)
    SELECT $1, $2::uuid, $3, $4, x.list_key, x.list_table, x.list_row, x.recipient, x.step, $5::boolean, $6::timestamptz
    FROM jsonb_to_recordset($7::jsonb) AS x(list_key text, list_table text, list_row bigint, recipient text, step int)
    ON CONFLICT (mailbox, recipient, step) WHERE state = 'queued' DO NOTHING RETURNING 1`,
  [mailbox, jobId, actor, actorName.slice(0, 120), extra, after.toISOString(), JSON.stringify(accepted)]) : { rows: [] };
  return { jobId, queued: added.rows.length, rejected };
}

export async function cancelCustom(db, config, request) {
  if (typeof request?.jobId !== 'string' || !uuid.test(request.jobId)) throw problem('Invalid request');
  const { rows } = await db.query(`UPDATE public.orbit_outreach_custom_send SET state = 'cancelled', finished_at = now()
    WHERE mailbox = $1 AND job_id = $2 AND state = 'queued' RETURNING 1`, [config.mailbox, request.jobId]);
  return { cancelled: rows.length };
}

export async function customJobs(db, config) {
  const { rows } = await db.query(`SELECT job_id, min(created_at) AS created_at, min(send_after) AS send_after, max(actor_name) AS actor_name,
      count(*)::int AS total, min(step)::int AS first_step, max(step)::int AS last_step,
      count(*) FILTER (WHERE state = 'queued')::int AS queued, count(*) FILTER (WHERE state = 'sent')::int AS sent,
      count(*) FILTER (WHERE state = 'skipped')::int AS skipped, count(*) FILTER (WHERE state = 'cancelled')::int AS cancelled,
      array_agg(DISTINCT reason) FILTER (WHERE state = 'skipped') AS reasons
    FROM public.orbit_outreach_custom_send WHERE mailbox = $1 GROUP BY job_id ORDER BY min(created_at) DESC LIMIT 30`, [config.mailbox]);
  return { jobs: rows };
}

// Maria only: moves extra contacts from the pool into the Healthcare list, on top of the daily pick.
export async function takeFromPool(db, config, request, now = new Date()) {
  const count = request?.count;
  if (config.mailbox !== 'maria') throw problem('Only the Maria mailbox has a contact pool.');
  if (!Number.isInteger(count) || count < 1 || count > 500) throw problem('Choose between 1 and 500 contacts.');
  const today = istDay.format(now).split('-').reverse().join('/');
  const taken = await db.query(`SELECT count(*)::int AS total FROM public.email_contacts_all WHERE btrim(coalesce("Picked Date", '')) = $1`, [today]);
  const { rows } = await db.query('SELECT public.email_pool_take($1) AS added', [taken.rows[0].total + count]);
  return { added: Number(rows[0].added) };
}

// Sends at most one queued email. null when nothing was attempted, so the campaign takes this run.
export async function sendCustomStep(db, config, send, now = new Date()) {
  const { mailbox } = config;
  let due;
  try {
    due = (await db.query(`SELECT id, list_table, list_row, recipient, step FROM public.orbit_outreach_custom_send
      WHERE mailbox = $1 AND state = 'queued' AND send_after <= $2 ORDER BY send_after, id LIMIT 50`, [mailbox, now.toISOString()])).rows;
  } catch (error) {
    if (error.code !== '42P01') throw error;
    return null;
  }
  if (!due.length) return null;
  const current = await candidates(db, mailbox, now, { queued: new Set() });
  if (current.paused) return null;
  const contacts = new Map(current.rows.map(row => [`${row._table}:${row.row_number}`, row]));
  const index = new Map(current.items.map(item => [`${item.table}:${item.row}`, item]));
  const finish = (id, state, reason = null) => db.query(
    'UPDATE public.orbit_outreach_custom_send SET state = $2, reason = $3, finished_at = $4 WHERE id = $1', [id, state, reason, now.toISOString()]);

  for (const item of due) {
    const key = `${item.list_table}:${item.list_row}`;
    const found = index.get(key);
    const contact = contacts.get(key);
    const step = Number(item.step);
    let reason;
    if (!found || found.recipient !== item.recipient) reason = 'contact_changed';
    else if (found.reason !== 'eligible') reason = found.reason;
    else if (found.step !== step) reason = found.step > step ? 'already_sent' : 'contact_changed';
    if (reason) {
      await finish(item.id, 'skipped', reason);
      continue;
    }
    // Cancelled, paused or edited while this email was being prepared: leave it for the next run.
    const recheck = async () => {
      const waiting = await db.query("SELECT 1 FROM public.orbit_outreach_custom_send WHERE id = $1 AND state = 'queued'", [item.id]);
      const settings = await getSettings(db, mailbox);
      const latest = (await getContacts(db, mailbox)).find(row => row._table === item.list_table && String(row.row_number) === String(item.list_row));
      return waiting.rows.length > 0 && !outreachSchedule(mailbox, settings.automation).paused
        && normalizeEmail(latest?.Email) === item.recipient && String(latest.Status ?? '') === String(contact.Status ?? '')
        && JSON.stringify(settings.drafts) === JSON.stringify(current.settings.drafts);
    };
    const outcome = await deliverStep(db, config, send, {
      drafts: current.settings.drafts, contact, table: found.table, row: found.row, list: found.list, step, recipient: item.recipient, now, recheck
    });
    if (outcome === 'sent') await finish(item.id, 'sent');
    else if (outcome === 'send_deferred') {
      // just over the hour the ledger keeps a turned-away email closed
      await db.query('UPDATE public.orbit_outreach_custom_send SET send_after = $2 WHERE id = $1',
        [item.id, new Date(now.getTime() + 61 * 60 * 1000).toISOString()]);
    } else if (outcome !== 'changed_before_send') await finish(item.id, 'skipped', outcome);
    return outcome;
  }
  return null;
}
