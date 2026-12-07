import pg from 'pg';
import { connectionKey, decryptPassword } from '../../dashboard/api/_lib/outreachConnections.mjs';
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { setTimeout as wait } from 'node:timers/promises';
import { automationKey, outreachSchedule, sendDelayMs } from '../../dashboard/src/lib/outreachAutomation.js';
import { startManualApi } from './manual-api.mjs';
import { checkRecipient } from './recipient.mjs';
import { backfillStages, runMailbox } from './runner.mjs';

const mailbox = process.env.ORBIT_OUTREACH_MAILBOX;
if (!['maria', 'sales'].includes(mailbox)) throw new Error('Set ORBIT_OUTREACH_MAILBOX to maria or sales');
const verifying = process.argv.includes('--verify');
const campaignEnabled = process.env.ORBIT_OUTREACH_ENABLE === '1';
const monitorOnly = process.env.ORBIT_OUTREACH_MONITOR === '1' && !campaignEnabled;
if (!verifying && !campaignEnabled && !monitorOnly) throw new Error('Worker disabled. Verify the mailbox cutover before enabling it.');
const required = key => {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
};
const address = required('ORBIT_OUTREACH_ADDRESS').trim().toLowerCase();
if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) throw new Error('Invalid mailbox address');
const syncSince = new Date(required('ORBIT_OUTREACH_SYNC_SINCE'));
if (!Number.isFinite(syncSince.getTime())) throw new Error('Invalid inbox sync start date');
const port = (key, fallback) => {
  const value = Number(process.env[key] || fallback);
  if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error(`Invalid ${key}`);
  return value;
};
const pool = new pg.Pool({ max: 2, connectionTimeoutMillis: 10000 });
let saved;
try {
  const { rows } = await pool.query('SELECT value FROM public.app_settings WHERE key = $1', [connectionKey(mailbox)]);
  saved = JSON.parse(rows[0]?.value ?? '{}');
} catch (error) {
  await pool.end();
  throw error;
}
const smtpPort = saved.smtpPort ?? port('ORBIT_OUTREACH_SMTP_PORT', 465);
const smtp = nodemailer.createTransport({
  host: saved.smtpHost || required('ORBIT_OUTREACH_SMTP_HOST'), port: smtpPort, secure: smtpPort === 465,
  requireTLS: smtpPort !== 465,
  auth: {
    user: saved.smtpUser || process.env.ORBIT_OUTREACH_SMTP_USER || address,
    pass: saved.smtpEncrypted ? decryptPassword(saved.smtpEncrypted, `${mailbox}:smtp`) : required('ORBIT_OUTREACH_SMTP_PASSWORD')
  },
  connectionTimeout: 20000, greetingTimeout: 20000, socketTimeout: 60000
});
const imapOptions = {
  host: saved.imapHost || required('ORBIT_OUTREACH_IMAP_HOST'), port: saved.imapPort ?? port('ORBIT_OUTREACH_IMAP_PORT', 993), secure: true,
  auth: {
    user: saved.imapUser || process.env.ORBIT_OUTREACH_IMAP_USER || address,
    pass: saved.imapEncrypted ? decryptPassword(saved.imapEncrypted, `${mailbox}:imap`) : required('ORBIT_OUTREACH_IMAP_PASSWORD')
  },
  logger: false, connectionTimeout: 20000, socketTimeout: 60000
};

async function inbox({ cursor, since }) {
  const imap = new ImapFlow(imapOptions);
  imap.on('error', () => {});
  try {
    await imap.connect();
    const lock = await imap.getMailboxLock('INBOX', { readOnly: true });
    try {
      const uidValidity = String(imap.mailbox.uidValidity);
      const lastUid = cursor?.uid_validity === uidValidity ? Number(cursor.last_uid) : 0;
      const ids = (await imap.search(lastUid ? { uid: `${lastUid + 1}:*` } : { since }, { uid: true }) || [])
        .filter(uid => uid > lastUid).sort((a, b) => a - b);
      const batch = ids.slice(0, 100);
      const messages = [];
      if (batch.length) {
        for await (const message of imap.fetch(batch, { source: true, uid: true, internalDate: true }, { uid: true })) {
          if (!message.source) throw new Error('IMAP message source unavailable');
          const parsed = await simpleParser(message.source);
          parsed.date = message.internalDate || parsed.date;
          parsed.headers = Object.fromEntries(parsed.headers);
          messages.push({ uid: message.uid, parsed });
        }
      }
      return { uidValidity, messages: messages.sort((a, b) => a.uid - b.uid), backlog: ids.length > batch.length };
    } finally {
      lock.release();
    }
  } finally {
    if (imap.usable) await imap.logout().catch(() => imap.close());
    else imap.close();
  }
}

const archiveFolder = process.env.ORBIT_OUTREACH_SENT_FOLDER?.trim() || 'INBOX.Sent.automation';
const mime = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });

async function send(message) {
  const envelope = { ...message, from: { address, name: process.env.ORBIT_OUTREACH_FROM_NAME || '' },
    disableFileAccess: true, disableUrlAccess: true };
  const result = await smtp.sendMail(envelope);
  if (!result.accepted?.length) throw Object.assign(new Error('No accepted recipient'), { code: 'SMTP_NOT_ACCEPTED' });
  // Once SMTP accepts delivery, an archive failure is recorded separately.
  const client = new ImapFlow(imapOptions);
  client.on('error', () => {});
  try {
    await client.connect();
    const raw = await mime.sendMail(envelope);
    await client.append(archiveFolder, raw.message, ['\\Seen']);
    return {};
  } catch {
    return { archiveError: 'SENT_FOLDER_APPEND_FAILED' };
  } finally {
    if (client.usable) await client.logout().catch(() => client.close());
    else client.close();
  }
}

async function getClassifier() {
  if (process.env.OPENAI_API_KEY && process.env.ORBIT_OUTREACH_OPENAI_MODEL) {
    return { apiKey: process.env.OPENAI_API_KEY, model: process.env.ORBIT_OUTREACH_OPENAI_MODEL };
  }
  const { rows } = await pool.query('SELECT model, encrypted_api_key FROM public.orbit_outreach_classifier_config WHERE id = true');
  if (!rows.length) {
    if (campaignEnabled) throw new Error('Reply classifier is not configured.');
    return {};
  }
  return { apiKey: decryptPassword(rows[0].encrypted_api_key, 'outreach:classifier'), model: rows[0].model };
}

const config = {
  mailbox, address, syncSince, campaignEnabled, verifyRecipient: checkRecipient,
  classifier: await getClassifier()
};
const server = !verifying && process.env.ORBIT_OUTREACH_MANUAL_API_KEY ? startManualApi({
  pool, config, send, key: process.env.ORBIT_OUTREACH_MANUAL_API_KEY,
  port: port('ORBIT_OUTREACH_MANUAL_PORT', 8080)
}) : null;
const shutdown = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => shutdown.abort());
try {
  if (verifying) {
    await pool.query('SELECT to_regclass($1)', ['public.orbit_outreach_delivery']).then(({ rows }) => {
      if (!rows[0]?.to_regclass) throw new Error('Apply worker.sql before mailbox verification');
    });
    await smtp.verify();
    const client = new ImapFlow(imapOptions);
    client.on('error', () => {});
    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX', { readOnly: true });
      lock.release();
      const archiveLock = await client.getMailboxLock(archiveFolder, { readOnly: true });
      archiveLock.release();
    } finally {
      if (client.usable) await client.logout().catch(() => client.close());
      else client.close();
    }
    console.info(mailbox, 'SMTP, IMAP and worker database verified');
    shutdown.abort();
  }
  if (!verifying && campaignEnabled) await backfillStages(pool, mailbox);
  while (!shutdown.signal.aborted) {
    let interval = outreachSchedule(mailbox).cadenceSeconds;
    const started = Date.now();
    try {
      const result = await pool.query('SELECT value FROM public.app_settings WHERE key = $1', [automationKey(mailbox)]);
      interval = outreachSchedule(mailbox, result.rows[0] ? JSON.parse(result.rows[0].value) : null).cadenceSeconds;
      const status = monitorOnly ? 'monitor_only' : await runMailbox(pool, config, { inbox, send });
      console.info(mailbox, status);
    } catch (error) {
      const code = String(error.code || error.name || 'UNKNOWN').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40);
      console.error(mailbox, 'worker_run_failed', code);
      await pool.query('INSERT INTO public.orbit_outreach_run_events (mailbox,event_code) VALUES ($1,$2)', [mailbox, code]).catch(() => {});
    }
    await wait(sendDelayMs(interval, Date.now() - started), undefined, { signal: shutdown.signal }).catch(error => {
      if (error.name !== 'AbortError') throw error;
    });
  }
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  smtp.close();
  await pool.end();
}
