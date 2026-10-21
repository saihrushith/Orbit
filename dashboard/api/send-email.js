import nodemailer from 'nodemailer';
import {
  HttpError,
  assertSameOrigin,
  parseEmailList,
  rateLimit,
  requireTeamMember,
  sendError
} from './_lib/server.js';

const MAX_BODY_CHARS = 500_000;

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
    const { member } = await requireTeamMember(req, ['admin', 'email_lead']);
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
