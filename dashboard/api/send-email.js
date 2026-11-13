import nodemailer from 'nodemailer';
import { canUseMail } from '../src/lib/portalAccess.js';
import {
  HttpError,
  assertSameOrigin,
  parseEmailList,
  rateLimit,
  requireTeamMember,
  sendError
} from './_lib/server.js';

const MAX_BODY_CHARS = 500_000;

// Deeksha's mailbox sends through the n8n workflow "Email send - Deeksha (dashboard)", which holds her SMTP credential (nothing of hers is kept here).
const DEEKSHA_WEBHOOK = (process.env.ORBIT_MAIL_SEND_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-mail-send-deeksha';
async function sendViaDeeksha(message) {
  const key = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();
  if (!key) throw new HttpError(500, 'The mail service is not configured yet (ORBIT_ATS_WEBHOOK_KEY is missing).');
  let upstream;
  try {
    upstream = await fetch(DEEKSHA_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key }, body: JSON.stringify(message), signal: AbortSignal.timeout(40_000) });
  } catch {
    throw new HttpError(502, 'Could not reach the mail service. The email was not sent.');
  }
  const payload = await upstream.json().catch(() => null);
  if (!upstream.ok || !payload?.success) throw new HttpError(502, payload?.error || 'The mail server rejected the message. Please try again later.');
  return payload;
}

// Built-in mailbox credentials (owner decision: kept in code, not rotated).
// This file only runs on the server, so they are not shipped to browsers.
// Environment variables override them if set.
const SMTP_USER = process.env.HOSTINGER_SMTP_USER || 'maria@orbitmigrationadvisory.com';
const SMTP_PASSWORD = process.env.HOSTINGER_SMTP_PASSWORD || process.env.MARIA_EMAIL_PASSWORD || '~@IY5/Fn2zA#';

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.HOSTINGER_SMTP_HOST || 'smtp.hostinger.com',
    port: 465,
    secure: true,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD }
  });
  return transporter;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    assertSameOrigin(req);
    const viaDeeksha = req.body?.mailbox === 'deeksha';
    const { member } = viaDeeksha ? await requireTeamMember(req) : await requireTeamMember(req, ['admin', 'email_lead']);
    if (viaDeeksha && !canUseMail(member)) throw new HttpError(403, 'This mailbox is for Deeksha and admins');
    rateLimit(`email:${member.id}`, 20, 60_000);

    const { to, subject, html, text, inReplyTo, cc } = req.body || {};
    const toList = parseEmailList(to, 1);
    const ccList = parseEmailList(cc, 5);
    if (toList.length === 0) throw new HttpError(400, 'Missing recipient');
    if (!subject || typeof subject !== 'string' || subject.length > 300) {
      throw new HttpError(400, 'Subject is required (max 300 characters)');
    }
    if (!html && !text) throw new HttpError(400, 'Email body is required');
    if (String(html || '').length > MAX_BODY_CHARS || String(text || '').length > MAX_BODY_CHARS) {
      throw new HttpError(413, 'Email body is too large');
    }

    // Only forward real RFC 5322 Message-IDs; internal row IDs are not valid here.
    const threadRef = typeof inReplyTo === 'string' && /^<[^<>\s]+@[^<>\s]+>$/.test(inReplyTo) ? inReplyTo : undefined;

    if (viaDeeksha) {
      const out = await sendViaDeeksha({ to: toList, cc: ccList, subject: subject.replace(/[\r\n]+/g, ' '), html: html || '', text: text || '', inReplyTo: threadRef || '' });
      console.log(`Email sent by ${member.email} from Deeksha's mailbox to ${toList[0]}`);
      return res.status(200).json({ success: true, messageId: out.messageId || '' });
    }

    const fromName = (process.env.HOSTINGER_SMTP_FROM_NAME || 'Maria • Orbit Migration Advisory').replace(/["\r\n]/g, '');

    const info = await getTransporter().sendMail({
      from: `"${fromName}" <${SMTP_USER}>`,
      to: toList,
      cc: ccList.length ? ccList : undefined,
      subject: subject.replace(/[\r\n]+/g, ' '),
      html: html || undefined,
      text: text || undefined,
      inReplyTo: threadRef,
      references: threadRef
    });

    console.log(`Email sent by ${member.email} to ${toList[0]}: ${info.messageId}`);
    return res.status(200).json({ success: true, messageId: info.messageId });
  } catch (err) {
    if (!(err instanceof HttpError)) {
      // SMTP failures: report a clean message without leaking server details.
      console.error('SMTP delivery error:', err);
      return res.status(502).json({ success: false, error: 'The mail server rejected the message. Please try again later.' });
    }
    return sendError(res, err);
  }
}
