import { createHash } from 'node:crypto';
import { activeVersions, renderOutreach, outreachHtmlToText } from '../../dashboard/src/lib/outreachEmail.js';
import { automationKey } from '../../dashboard/src/lib/outreachAutomation.js';
import { planOutreach, sentColumn } from './planner.mjs';
import { matchReplies, normalizeIncoming } from './incoming.mjs';
import { classifyReply } from './classifier.mjs';
import { maintainCampaignLists, recordSummary } from './maintenance.mjs';
import { customState, sendCustomStep } from './custom.mjs';

const tables = {
  maria: { messages: 'email_messages', contacts: 'email_campaign_leads' },
  sales: { messages: 'sl_email_messages', contacts: 'sl_email_campaign_leads' }
};
export const normalizeEmail = value => String(value ?? '').trim().toLowerCase();

async function transaction(db, action) {
  await db.query('BEGIN');
  try {
    const value = await action();
    await db.query('COMMIT');
    return value;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

export async function getContacts(db, mailbox, includeCompleted = false) {
  const { rows } = await db.query(includeCompleted ? 'SELECT r FROM public.email_list_rows($1, true) AS r'
    : 'SELECT r FROM public.email_list_rows($1) AS r', [mailbox]);
  return rows.map(({ r }) => r);
}

export async function getSettings(db, mailbox) {
  const draftKey = `email_drafts_${mailbox}`;
  const settingKey = automationKey(mailbox);
  const result = await db.query('SELECT key, value FROM public.app_settings WHERE key = ANY($1)', [[draftKey, settingKey]]);
  const values = new Map(result.rows.map(row => [row.key, JSON.parse(row.value)]));
  return { drafts: values.get(draftKey), automation: values.get(settingKey) };
}

async function insertMessage(db, table, message, { replaceClassification = false } = {}) {
  const fields = Object.keys(message);
  const parameters = fields.map((_, index) => `$${index + 1}`);
  const conflict = replaceClassification
    ? 'DO UPDATE SET lead_class = excluded.lead_class, lead_reason = excluded.lead_reason'
    : 'DO NOTHING';
  await db.query(`INSERT INTO public.${table} (${fields.join(',')}) VALUES (${parameters.join(',')}) ON CONFLICT (message_id) ${conflict}`, Object.values(message));
}

const stageOf = step => ({ sequence_stage: step ? `Follow-Up ${step}` : 'Fresh Outreach', followup_number: step });
const RETRY_LIMIT = 3;

// Sends saved without their place in the sequence get it from the delivery ledger.
export async function backfillStages(db, mailbox) {
  await db.query(`UPDATE public.${tables[mailbox].messages} m SET headers = jsonb_build_object(
      'sequence_stage', CASE WHEN d.step = 0 THEN 'Fresh Outreach' ELSE 'Follow-Up ' || d.step END, 'followup_number', d.step)
    FROM public.orbit_outreach_delivery d WHERE d.mailbox = $1 AND d.message_id = m.message_id AND NOT coalesce(m.headers ? 'followup_number', false)`, [mailbox]);
}

// What the ledger and the Sent history rule out before anything is planned.
export async function sendHistory(db, mailbox, now) {
  const history = await getContacts(db, mailbox, true);
  const ledger = await db.query(`SELECT recipient, step FROM public.orbit_outreach_delivery WHERE mailbox = $1
    AND NOT (state = 'needs_review' AND coalesce(error_code, '') LIKE 'RETRY:%'
      AND coalesce((envelope->>'attempts')::int, 0) < $2 AND finished_at <= $3::timestamptz - interval '1 hour')`,
  [mailbox, RETRY_LIMIT, now.toISOString()]);
  const outbound = await db.query(`SELECT DISTINCT lower(btrim(recipient_email)) AS email
    FROM public.${tables[mailbox].messages} WHERE direction = 'outbound'`);
  const claimed = new Set(ledger.rows.map(row => `${row.recipient}:${row.step}`));
  const emailed = new Set(outbound.rows.map(row => row.email));
  for (const row of history) if (String(row['Main Sent Date'] ?? '').trim()) emailed.add(normalizeEmail(row.Email));
  return { history, claimed, emailed };
}

// 'mailbox': our side could not send at all. 'retry': this message was turned away for now. 'held': the address was
// refused, or the message may have gone out.
function failureKind(error) {
  const status = Number(error.responseCode);
  const command = String(error.command ?? '');
  if (command.startsWith('RCPT') && [550, 551, 553].includes(status)) return 'held';
  if (['EAUTH', 'EDNS'].includes(error.code) || command.startsWith('AUTH') || command === 'MAIL FROM'
    || /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|^Connection timeout|^Greeting never received/.test(error.message)) return 'mailbox';
  return status >= 400 ? 'retry' : 'held';
}

async function recordEvent(db, mailbox, code) {
  await db.query('INSERT INTO public.orbit_outreach_run_events (mailbox,event_code) VALUES ($1,$2)', [mailbox, code]);
}

async function updateList(db, contact, patch) {
  await db.query('SELECT public.email_list_update($1, $2, $3::jsonb)', [contact._table, contact.row_number, JSON.stringify(patch)]);
}

async function updateCampaignLead(db, table, email, patch) {
  const fields = Object.keys(patch);
  const parameters = fields.map((_, index) => `$${index + 2}`);
  const changes = fields.map(field => `${field} = excluded.${field}`);
  await db.query(`INSERT INTO public.${table} (email,${fields.join(',')}) VALUES ($1,${parameters.join(',')})
    ON CONFLICT (email) DO UPDATE SET ${changes.join(',')}, updated_at = now()`, [email, ...Object.values(patch)]);
}

function threadId(mailbox, email) {
  return `orbit-${mailbox}-${createHash('sha256').update(email).digest('hex')}`;
}

async function getThread(db, mailbox, email, referenceIds) {
  const { rows } = await db.query(`SELECT thread_id FROM public.${tables[mailbox].messages}
    WHERE (direction = 'outbound' AND lower(recipient_email) = $1)
      OR lower(trim(both '<>' from message_id)) = ANY($2::text[])
    ORDER BY (lower(trim(both '<>' from message_id)) = ANY($2::text[])) DESC NULLS LAST, date DESC LIMIT 1`, [email, referenceIds]);
  return rows[0]?.thread_id || threadId(mailbox, email);
}

async function recordIncoming(db, config, message) {
  const { mailbox, address } = config;
  const table = tables[mailbox].messages;
  const seen = await db.query(`SELECT 1 FROM public.${table} WHERE message_id IN ($1, $2) LIMIT 1`,
    [message.msgKey, `<${message.msgKey}>`]);
  if (seen.rowCount) return;
  const matches = matchReplies(await getContacts(db, mailbox, true), [message]);
  const match = matches[0];
  const email = normalizeEmail(match?.Email || message.senderEmail);
  const incoming = {
    thread_id: await getThread(db, mailbox, email, message.refIds), direction: 'inbound',
    folder: message.isBounce ? 'bounced' : message.isAutoReply ? 'auto_reply' : 'inbox',
    sender_email: message.senderEmail, sender_name: message.senderName.slice(0, 255), recipient_email: address,
    subject: message.subject.slice(0, 500), body_html: message.bodyHtml, body_text: message.bodyTextFull,
    message_id: message.msgKey, date: message.receivedAt,
    lead_class: message.isBounce ? 'Bounced' : message.isAutoReply ? 'Auto Reply' : match?.['Lead Class'] || 'Neutral'
  };
  await transaction(db, async () => {
    await insertMessage(db, table, incoming);
    for (const update of matches) {
      const { kind, msgKey, receivedAt, replySubject, replyText, Email, row_number, _table, ...patch } = update;
      await updateList(db, update, patch);
      const fields = { reply_type: patch['Reply Type'], reply_snippet: patch['Reply Snippet'] };
      if (patch.Status) fields.status = patch.Status;
      if (patch['Responded Date']) fields.responded_date = patch['Responded Date'];
      if (patch['Auto Reply Date']) fields.auto_reply_date = patch['Auto Reply Date'];
      if (patch['Bounce Date']) fields.bounce_date = patch['Bounce Date'];
      if (patch['Lead Class']) fields.lead_class = patch['Lead Class'];
      if (patch['Lead Reason']) fields.lead_reason = patch['Lead Reason'];
      await updateCampaignLead(db, tables[mailbox].contacts, normalizeEmail(Email), fields);
    }
  });
  if (match?.kind === 'reply') {
    const classification = await classifyReply(match, config.classifier);
    await transaction(db, async () => {
      await updateList(db, match, { 'Lead Class': classification['Lead Class'], 'Lead Reason': classification['Lead Reason'] });
      await updateCampaignLead(db, tables[mailbox].contacts, email, {
        lead_class: classification['Lead Class'], lead_reason: classification['Lead Reason']
      });
      await insertMessage(db, table, { ...incoming, lead_class: classification['Lead Class'], lead_reason: classification['Lead Reason'] }, { replaceClassification: true });
    });
  }
}

export async function syncInbox(db, config, inbox) {
  const { mailbox } = config;
  const { rows } = await db.query('SELECT uid_validity, last_uid FROM public.orbit_outreach_inbox_cursor WHERE mailbox = $1', [mailbox]);
  const { uidValidity, messages, backlog } = await inbox({ cursor: rows[0], since: config.syncSince });
  for (const { uid, parsed } of messages) {
    const [message] = normalizeIncoming([parsed], config.address);
    if (message) {
      try {
        await recordIncoming(db, config, message);
      } catch (error) {
        // Bad data (SQLSTATE 22, 23) will fail every time; anything else is retried on the next run.
        if (!/^2[23]/.test(error.code ?? '')) throw error;
        await recordEvent(db, mailbox, 'INBOX_MESSAGE_SKIPPED');
      }
    }
    await db.query(`INSERT INTO public.orbit_outreach_inbox_cursor (mailbox,uid_validity,last_uid)
      VALUES ($1,$2,$3) ON CONFLICT (mailbox) DO UPDATE SET uid_validity = excluded.uid_validity,last_uid = excluded.last_uid`, [mailbox, uidValidity, uid]);
  }
  return { backlog };
}

// Sends one prepared email of a sequence: address check, render, ledger claim, SMTP, then the records. recheck() runs
// just before the claim, so a change made while preparing stops the send.
export async function deliverStep(db, config, send, { drafts, contact, table, row, list, step, recipient, now, recheck }) {
  const { mailbox, address } = config;
  const verification = config.verifyRecipient ? await config.verifyRecipient(recipient, {
    skip: /^skip check$/i.test(String(contact['Valid/Invalid'] ?? '').trim())
  }) : (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient) ? null : 'INVALID_ADDRESS');
  const rejected = ['INVALID_ADDRESS', 'DOMAIN_NOT_FOUND', 'DOMAIN_REFUSES_MAIL'].includes(verification);

  // A contact is given a version with the first email and keeps it, even after that version is switched off.
  const testing = drafts.lists[list].versions?.length > 1;
  const active = activeVersions(drafts.lists[list]);
  const version = step ? String(contact.Version ?? '').trim() || 'A' : active[Math.floor(Math.random() * active.length)];
  let previous = null;
  if (step > 0) {
    const result = await db.query(`SELECT envelope, finished_at FROM public.orbit_outreach_delivery
      WHERE mailbox = $1 AND recipient = $2 AND list_table = $3 AND list_row = $4
        AND step < $5 AND state = 'sent' ORDER BY step DESC LIMIT 1`, [mailbox, recipient, table, row, step]);
    const last = result.rows[0];
    if (last?.envelope?.html) previous = { ...last.envelope, date: last.finished_at };
  }
  const rendered = renderOutreach(drafts, list, step, contact, [], version, previous);
  if (!rendered) return 'draft_missing';
  const messageId = `<orbit-${createHash('sha256').update(`${mailbox}:${recipient}:${step}`).digest('hex')}@${address.split('@')[1]}>`;
  const thread = await getThread(db, mailbox, recipient, []);
  const text = outreachHtmlToText(rendered.html);
  const envelope = {
    to: recipient, subject: rendered.subject, html: rendered.html, text, messageId,
    inReplyTo: step ? contact['Last Message ID'] || contact['Original Message ID'] || undefined : undefined,
    references: step ? contact['Original Message ID'] || undefined : undefined
  };
  if (!await recheck()) return 'changed_before_send';
  const claim = await db.query(`INSERT INTO public.orbit_outreach_delivery (mailbox,recipient,step,list_table,list_row,message_id,state,envelope,verification_code)
    VALUES ($1,$2,$3,$4,$5,$6,'sending',$7::jsonb,$8) ON CONFLICT (mailbox,recipient,step) DO UPDATE SET state = 'sending',
      list_table = excluded.list_table, list_row = excluded.list_row, claimed_at = now(), finished_at = NULL,
      envelope = excluded.envelope || jsonb_build_object('attempts', orbit_outreach_delivery.envelope->'attempts')
    WHERE orbit_outreach_delivery.state = 'needs_review' AND orbit_outreach_delivery.error_code LIKE 'RETRY:%' RETURNING 1`, [mailbox, recipient, step, table, row, messageId, JSON.stringify(envelope), verification]);
  if (!claim.rowCount) return 'already_claimed';
  if (rejected) {
    await db.query("UPDATE public.orbit_outreach_delivery SET state = 'needs_review', error_code = $2 WHERE message_id = $1", [messageId, verification]);
    return 'invalid_recipient';
  }
  let result;
  try {
    result = await send(envelope);
  } catch (error) {
    const code = String(error.code || 'SMTP_OUTCOME_UNKNOWN').slice(0, 60);
    const kind = failureKind(error);
    if (kind === 'mailbox') {
      await db.query('DELETE FROM public.orbit_outreach_delivery WHERE message_id = $1', [messageId]);
      await recordEvent(db, mailbox, code);
      return 'send_deferred';
    }
    if (kind === 'retry') {
      await db.query(`UPDATE public.orbit_outreach_delivery SET state = 'needs_review', error_code = $2, finished_at = $3,
        envelope = jsonb_set(envelope, '{attempts}', to_jsonb(coalesce((envelope->>'attempts')::int, 0) + 1)) WHERE message_id = $1`,
      [messageId, `RETRY:${code}`, now.toISOString()]);
      return 'send_deferred';
    }
    await db.query(`UPDATE public.orbit_outreach_delivery SET state = 'needs_review', error_code = $2 WHERE message_id = $1`, [messageId, code]);
    return 'needs_review';
  }
  const at = new Date().toISOString();
  await transaction(db, async () => {
    await insertMessage(db, tables[mailbox].messages, {
      thread_id: thread, direction: 'outbound', folder: 'sent', sender_email: address, recipient_email: recipient,
      subject: rendered.subject.slice(0, 500), body_html: rendered.html, body_text: text, date: at, message_id: messageId,
      is_read: true, headers: JSON.stringify({ ...stageOf(step), list, version })
    });
    await updateList(db, contact, {
      [sentColumn(step)]: at, 'Last Message ID': messageId,
      ...(step ? {} : { Status: 'Not Responded', 'Original Message ID': messageId, ...(testing && { Version: version }) })
    });
    await updateCampaignLead(db, tables[mailbox].contacts, recipient,
      step ? { status: 'Follow Up Sent', followup_sent_date: at } : { status: 'Main Sent', main_sent_date: at });
    await db.query(`UPDATE public.orbit_outreach_delivery SET state = 'sent', finished_at = $2, error_code = $3 WHERE message_id = $1`, [messageId, at, result?.archiveError ?? null]);
  });
  return 'sent';
}

export async function sendCampaignStep(db, config, send, now = new Date()) {
  const { mailbox, address } = config;
  const { drafts, automation } = await getSettings(db, mailbox);
  const rows = await getContacts(db, mailbox);
  const past = { ...await sendHistory(db, mailbox, now), ...await customState(db, mailbox, now) };
  const { decisions } = planOutreach({ mailbox, rows, drafts, automation, now, ...past });
  const candidates = decisions.filter(item => item.reason === 'eligible');
  const index = new Map(rows.map(row => [`${row._table}:${row.row_number}`, row]));
  if (!candidates.length) return 'idle';
  const { list, table, row, step } = candidates[Math.floor(Math.random() * candidates.length)];
  const contact = index.get(`${table}:${row}`);
  const recipient = normalizeEmail(contact.Email);
  // A paused campaign or a changed contact invalidates the prepared send.
  const recheck = async () => {
    const currentSettings = await getSettings(db, mailbox);
    const latestContacts = await getContacts(db, mailbox);
    const { queued } = await customState(db, mailbox, now);
    const currentPlan = planOutreach({ mailbox, rows: latestContacts, ...currentSettings, now, ...past, queued });
    return currentPlan.decisions.some(item => item.table === table && item.row === row && item.step === step && item.reason === 'eligible')
      && normalizeEmail(latestContacts.find(item => item._table === table && item.row_number === row)?.Email) === recipient
      && JSON.stringify(currentSettings.drafts) === JSON.stringify(drafts);
  };
  return deliverStep(db, config, send, { drafts, contact, table, row, list, step, recipient, now, recheck });
}

export async function runMailbox(pool, config, { inbox, send, now }) {
  const db = await pool.connect();
  let locked = false;
  try {
    const key = 'orbit-outreach:' + config.mailbox;
    const result = await db.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS locked', [key]);
    locked = result.rows[0].locked;
    if (!locked) return 'busy';
    const synced = await syncInbox(db, config, inbox);
    if (synced.backlog) return 'inbox_backlog';
    const timestamp = now ?? new Date();
    const settings = await getSettings(db, config.mailbox);
    if (planOutreach({ mailbox: config.mailbox, rows: [], ...settings, now: timestamp }).canSend) {
      await maintainCampaignLists(db, config.mailbox, settings.drafts, settings.automation);
    }
    // One email per run: what was picked in the Custom engine goes before the automatic campaign.
    const outcome = await sendCustomStep(db, config, send, timestamp) ?? await sendCampaignStep(db, config, send, timestamp);
    await recordSummary(db, config.mailbox, await getContacts(db, config.mailbox, true));
    return outcome;
  } finally {
    // Close this session so advisory locks cannot leak into a reused connection.
    db.release(locked);
  }
}

export async function sendManualMessage(db, config, send, request) {
  const { mailbox, address } = config;
  const { id, actor, to, cc, subject, html, text, inReplyTo, attachments, exact } = request;
  const hash = createHash('sha256').update(mailbox + ':' + id).digest('hex');
  const messageId = `<orbit-manual-${hash}@${address.split('@')[1]}>`;
  const envelope = { to, cc, subject, html, text, inReplyTo, references: inReplyTo, messageId,
    attachments: attachments.map(({ filename, contentType, content }) => ({ filename, contentType, size: content.length })) };
  const claim = await db.query(`INSERT INTO public.orbit_outreach_manual_delivery
    (mailbox,request_id,actor,message_id,state,envelope) VALUES ($1,$2,$3,$4,'sending',$5::jsonb)
    ON CONFLICT DO NOTHING RETURNING 1`, [mailbox, id, actor, messageId, JSON.stringify(envelope)]);
  const table = tables[mailbox].messages;
  if (claim.rowCount) {
    let result;
    try {
      result = await send({ ...envelope, attachments });
    } catch {
      await db.query(`UPDATE public.orbit_outreach_manual_delivery SET state = 'needs_review', error_code = 'SMTP_OUTCOME_UNKNOWN' WHERE message_id = $1`, [messageId]);
      return { state: 'needs_review', messageId };
    }
    const thread = await getThread(db, mailbox, to, inReplyTo ? [inReplyTo.replace(/[<>]/g, '').toLowerCase()] : []);
    await transaction(db, async () => {
      // exact = a Drafts-page test: sent like a campaign email, kept out of Sent and the analytics
      if (!exact) await insertMessage(db, table, {
        thread_id: thread, direction: 'outbound', folder: 'sent', sender_email: address, recipient_email: to,
        subject, body_html: html, body_text: text, message_id: messageId, is_read: true,
        headers: JSON.stringify({ cc, attachments: envelope.attachments.map(file => ({ name: file.filename, size: file.size })) })
      });
      await db.query(`UPDATE public.orbit_outreach_manual_delivery SET state = 'sent', finished_at = now(), error_code = $2 WHERE message_id = $1`, [messageId, result?.archiveError ?? null]);
    });
  }
  const { rows: [delivery] } = await db.query('SELECT state,actor FROM public.orbit_outreach_manual_delivery WHERE message_id = $1', [messageId]);
  if (!delivery || delivery.actor !== actor) return { state: 'needs_review' };
  const { rows: [message] } = await db.query(`SELECT * FROM public.${table} WHERE message_id = $1`, [messageId]);
  return { state: delivery.state, messageId, message };
}
