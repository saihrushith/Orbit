// Sending the sales team's emails. The mailbox is kept in the database settings; its password is stored encrypted (AES-256-GCM, key taken from
// the server's ATS webhook key), is never sent to a browser and can only be changed by an admin. Until a password is saved, mail goes through the
// n8n workflow that holds Deeksha's SMTP credential, so sending works from day one.
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { HttpError } from './errors.js';
import { callData } from './orbitData.js';

export const DEFAULT_SMTP = { host: 'mail.orbitsi.com', port: 465, user: 'migrationassistant12@orbitsi.com', fromName: 'Orbit Migration Advisory' };

const secretKey = () => {
  const base = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();
  if (!base) throw new HttpError(500, 'The server secret is not configured (ORBIT_ATS_WEBHOOK_KEY is missing).');
  return crypto.scryptSync(base, 'orbit-sales-mail', 32);
};
export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secretKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}
export function decryptSecret(blob) {
  const [v, iv, tag, data] = String(blob || '').split(':');
  if (v !== 'v1' || !iv || !tag || !data) throw new HttpError(500, 'The saved mailbox password cannot be read. Enter it again in Holidays & settings.');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(500, 'The saved mailbox password cannot be read. Enter it again in Holidays & settings.');
  }
}

// What the settings screen may see: everything but the password.
export const publicSmtp = (smtp) => ({ host: smtp.host, port: smtp.port, user: smtp.user, fromName: smtp.fromName, hasPassword: Boolean(smtp.passEnc) });

// The saved settings (JSON text or null) over the defaults.
export const parseSmtp = (text) => {
  let saved = {};
  try { saved = text ? JSON.parse(text) : {}; } catch { saved = {}; }
  return { ...DEFAULT_SMTP, ...saved };
};

const FALLBACK_URL = (process.env.ORBIT_MAIL_SEND_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-mail-send-deeksha';

// The saved mailbox settings (JSON text in app_settings) over the defaults.
export async function loadSmtp() {
  const data = await callData({ op: 'query', request: { op: 'select', table: 'app_settings', columns: 'value', filters: [{ col: 'key', op: 'eq', value: 'sales_email_smtp' }], limit: 1 } });
  return parseSmtp(data?.rows?.[0]?.value ?? null);
}

// Sends one mail. Returns { messageId, via }. Throws an HttpError with a message the person can read.
// cc, inReplyTo and attachments ([{ filename, contentType, content }]) are optional; attachments need the saved mailbox password (the n8n fallback cannot carry files).
// icalEvent ({ method, content }) adds a calendar invitation, so Gmail and Outlook show the event card with Add to calendar (SMTP path only).
export async function sendSalesMail(smtp, { to, subject, html, text, cc, inReplyTo, attachments, icalEvent }) {
  if (smtp.passEnc) {
    const transport = nodemailer.createTransport({ host: smtp.host, port: Number(smtp.port) || 465, secure: Number(smtp.port) === 465 || !smtp.port, auth: { user: smtp.user, pass: decryptSecret(smtp.passEnc) }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 25_000 });
    try {
      const info = await transport.sendMail({ from: `"${String(smtp.fromName || DEFAULT_SMTP.fromName).replace(/["\r\n]/g, '')}" <${smtp.user}>`, to, cc: cc && cc.length ? cc : undefined, subject, html, text, inReplyTo: inReplyTo || undefined, references: inReplyTo || undefined, attachments: attachments && attachments.length ? attachments : undefined, icalEvent: icalEvent || undefined });
      return { messageId: info.messageId || '', via: 'dashboard' };
    } catch (err) {
      console.error('Sales mail SMTP error:', err?.code || err?.message);
      throw new HttpError(502, 'The mail server did not accept the email. Check the mailbox settings and try again.');
    } finally {
      transport.close();
    }
  }
  if (attachments && attachments.length) throw new HttpError(400, 'Files can only be attached once the mailbox password is saved (Holidays & settings in the Sales team portal).');
  const key = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();
  if (!key) throw new HttpError(500, 'The mail service is not configured yet (ORBIT_ATS_WEBHOOK_KEY is missing).');
  let upstream;
  try {
    upstream = await fetch(FALLBACK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key }, body: JSON.stringify({ to: Array.isArray(to) ? to : [to], cc: cc || [], subject, html, text, inReplyTo: inReplyTo || '' }), signal: AbortSignal.timeout(40_000) });
  } catch {
    throw new HttpError(502, 'Could not reach the mail service. The email was not sent.');
  }
  const payload = await upstream.json().catch(() => null);
  if (!upstream.ok || !payload?.success) throw new HttpError(502, payload?.error || 'The mail server rejected the message. Please try again later.');
  return { messageId: payload.messageId || '', via: 'n8n' };
}
