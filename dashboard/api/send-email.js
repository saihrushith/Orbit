import { loadMariaSmtp, mariaSmtpError } from './_lib/mariaSmtp.js';
import { canUseMail, emailMailboxOf, grantedMailboxes, isCustom } from '../src/lib/portalAccess.js';
import { decodeAttachments } from '../src/lib/attachments.js';
import { loadSmtp, sendSalesMail } from './_lib/salesMail.js';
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
// The sales@ mailbox (Srikanth) sends the same way through "Email send - sales@ (dashboard)", which holds the sales@ SMTP credential.
const SALES_WEBHOOK = (process.env.ORBIT_MAIL_SEND_SALES_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-mail-send-sales';
async function sendViaDeeksha(message, url = DEEKSHA_WEBHOOK) {
  const key = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();
  if (!key) throw new HttpError(500, 'The mail service is not configured yet (ORBIT_ATS_WEBHOOK_KEY is missing).');
  let upstream;
  try {
    upstream = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key }, body: JSON.stringify(message), signal: AbortSignal.timeout(40_000) });
  } catch {
    throw new HttpError(502, 'Could not reach the mail service. The email was not sent.');
  }
  const payload = await upstream.json().catch(() => null);
  if (!upstream.ok || !payload?.success) throw new HttpError(502, payload?.error || 'The mail server rejected the message. Please try again later.');
  return payload;
}

// Custom engine page -> the worker's /custom/* routes. Only these request fields are passed on.
const CUSTOM_ACTIONS = {
  customCandidates: ['candidates', []],
  customJobs: ['jobs', []],
  customQueue: ['queue', ['jobId', 'sendAt', 'extra', 'items']],
  customCancel: ['cancel', ['jobId']],
  customPool: ['pool', ['count']]
};

async function customEngine(req, member, workerUrl, workerKey) {
  const [route, fields] = CUSTOM_ACTIONS[req.body.action];
  if (!workerUrl || !workerKey || !workerUrl.startsWith('https://')) throw new HttpError(503, 'The Orbit mail worker is not configured.');
  const body = Object.fromEntries(fields.map(field => [field, req.body[field]]));
  if (route === 'queue') Object.assign(body, { actor: String(member.id), actorName: String(member.name || member.email || '') });
  let response;
  try {
    response = await fetch(new URL(`custom/${route}`, workerUrl.replace(/\/?$/, '/')), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(40000),
      headers: { 'Content-Type': 'application/json', 'X-Orbit-Mail-Key': workerKey }, body: JSON.stringify(body)
    });
  } catch {
    throw new HttpError(502, 'Could not reach the mail worker. Check the queue before trying again.');
  }
  if (response.status === 404) throw new HttpError(503, 'Update the mail worker on the server to use the Custom engine.');
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw new HttpError([400, 413, 503].includes(response.status) ? response.status : 502, result?.error || 'The mail worker could not do that.');
  return result;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    assertSameOrigin(req);
    const viaDeeksha = req.body?.mailbox === 'deeksha';
    const viaSales = req.body?.mailbox === 'sales';
    const { member } = await requireTeamMember(req, viaDeeksha ? undefined : ['admin', 'email_lead'], { allowCustom: true });
    if (isCustom(member) && !viaDeeksha && !grantedMailboxes(member).includes(viaSales ? 'sales' : 'maria')) throw new HttpError(403, 'This mailbox is not part of your access');
    if (viaDeeksha && !canUseMail(member)) throw new HttpError(403, 'This mailbox is for Deeksha and admins');
    // an email account sends only from its own mailbox (Srikanth: sales@, Rahul: Maria's)
    const own = emailMailboxOf(member);
    if (own && own !== (viaSales ? 'sales' : viaDeeksha ? 'deeksha' : 'maria')) throw new HttpError(403, 'You can only send from your own mailbox');
    rateLimit(`email:${member.id}`, 20, 60_000);

    // Use the configured Orbit worker for migrated mailboxes.
    const workerUrl = viaDeeksha ? '' : process.env[viaSales ? 'ORBIT_MAIL_WORKER_SALES_URL' : 'ORBIT_MAIL_WORKER_MARIA_URL']?.trim();
    const workerKey = viaDeeksha ? '' : process.env[viaSales ? 'ORBIT_MAIL_WORKER_SALES_KEY' : 'ORBIT_MAIL_WORKER_MARIA_KEY']?.trim();
    if (Object.hasOwn(CUSTOM_ACTIONS, req.body?.action ?? '')) {
      if (viaDeeksha) throw new HttpError(400, 'The Custom engine is for the Maria and sales@ mailboxes.');
      const url = process.env[viaSales ? 'ORBIT_MAIL_MONITOR_SALES_URL' : 'ORBIT_MAIL_MONITOR_MARIA_URL']?.trim() || workerUrl;
      return res.status(200).json(await customEngine(req, member, url, workerKey));
    }
    if (req.body?.action === 'deliveryActivity') {
      const monitorUrl = viaDeeksha ? '' : process.env[viaSales ? 'ORBIT_MAIL_MONITOR_SALES_URL' : 'ORBIT_MAIL_MONITOR_MARIA_URL']?.trim() || workerUrl;
      if (!monitorUrl) return res.status(200).json({ success: true, active: false, deliveries: [] });
      if (!workerKey || !monitorUrl.startsWith('https://')) throw new HttpError(503, 'The Orbit mail worker is not configured.');
      let result;
      try {
        const response = await fetch(new URL('activity', monitorUrl.replace(/\/?$/, '/')), {
          headers: { 'X-Orbit-Mail-Key': workerKey }, redirect: 'error', signal: AbortSignal.timeout(10000)
        });
        if (response.ok) result = await response.json();
      } catch {
        // Surface a temporary status without exposing the worker address.
      }
      if (!result?.success) throw new HttpError(502, 'Delivery history unavailable.');
      return res.status(200).json({ ...result, active: true });
    }

    const { to, subject, html, text, inReplyTo, cc } = req.body || {};
    let attachments;
    try { attachments = decodeAttachments(req.body?.attachments); } catch (e) { throw new HttpError(e.status || 400, e.message); }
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

    // Only forward real RFC 5322 Message-IDs; internal row IDs are not valid here. Received mail is stored without the <>.
    const ref = typeof inReplyTo === 'string' && !inReplyTo.startsWith('mail|') ? `<${inReplyTo.replace(/^<|>$/g, '')}>` : '';
    const threadRef = /^<[^<>\s]+@[^<>\s]+>$/.test(ref) ? ref : undefined;

    if (workerUrl) {
      if (!workerKey || !workerUrl.startsWith('https://')) throw new HttpError(503, 'The Orbit mail worker is not configured.');
      const requestId = req.body?.requestId;
      if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId)) {
        throw new HttpError(400, 'Missing mail request identifier.');
      }
      let response;
      try {
        response = await fetch(new URL('send', workerUrl.replace(/\/?$/, '/')), {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(40000),
          headers: { 'Content-Type': 'application/json', 'X-Orbit-Mail-Key': workerKey },
          body: JSON.stringify({ requestId, actor: String(member.id), to: toList[0], cc: ccList,
            subject: subject.replace(/[\r\n]+/g, ' '), html: html || '', text: text || '', inReplyTo: threadRef,
            attachments: req.body.attachments, exact: req.body.exact === true })
        });
      } catch {
        throw new HttpError(502, 'Delivery could not be confirmed. Check Sent before retrying.');
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new HttpError(response.status === 409 ? 409 : 502, result.error || 'The Orbit mail worker could not confirm delivery.');
      return res.status(200).json({ success: true, messageId: result.messageId, message: result.message });
    }

    if (viaSales) {
      if (attachments.length) throw new HttpError(400, 'Files cannot be attached from the sales@ mailbox yet. Send it without files.');
      const message = { to: toList, cc: ccList, subject: subject.replace(/[\r\n]+/g, ' '), html: html || '', text: text || '', inReplyTo: threadRef || '' };
      if (req.body?.exact === true) message.exact = true;   // a Drafts-page test: sent like the automation's own emails
      const out = await sendViaDeeksha(message, SALES_WEBHOOK);
      console.log(`Email sent by ${member.email} from the sales@ mailbox to ${toList[0]}`);
      return res.status(200).json({ success: true, messageId: out.messageId || '' });
    }

    if (viaDeeksha) {
      const message = { to: toList, cc: ccList, subject: subject.replace(/[\r\n]+/g, ' '), html: html || '', text: text || '', inReplyTo: threadRef || '' };
      // With files the mail goes through the saved mailbox login (the same sender as the sales team); without files it goes through the n8n workflow as before.
      const out = attachments.length ? await sendSalesMail(await loadSmtp(), { ...message, inReplyTo: message.inReplyTo, attachments }) : await sendViaDeeksha(message);
      console.log(`Email sent by ${member.email} from Deeksha's mailbox to ${toList[0]}${attachments.length ? ` with ${attachments.length} file(s)` : ''}`);
      return res.status(200).json({ success: true, messageId: out.messageId || '' });
    }

    const fromName = (process.env.HOSTINGER_SMTP_FROM_NAME || 'Maria • Orbit Migration Advisory').replace(/["\r\n]/g, '');

    const { user, transport } = await loadMariaSmtp();
    try {
      const info = await transport.sendMail({
        from: req.body?.exact === true ? user : { name: fromName, address: user },
        to: toList, cc: ccList.length ? ccList : undefined,
        subject: subject.replace(/[\r\n]+/g, ' '), html: html || undefined, text: text || undefined,
        inReplyTo: threadRef, references: threadRef, attachments: attachments.length ? attachments : undefined
      });
      return res.status(200).json({ success: true, messageId: info.messageId });
    } catch (error) {
      console.error('Maria SMTP delivery error', { code: error.code, responseCode: error.responseCode, command: error.command });
      throw new HttpError(502, mariaSmtpError(error));
    } finally {
      transport.close();
    }
  } catch (err) {
    if (!(err instanceof HttpError)) {
      // SMTP failures: report a clean message without leaking server details.
      console.error('Mail request failed', { code: err.code, name: err.name });
      return res.status(502).json({ success: false, error: 'The mail server rejected the message. Please try again later.' });
    }
    return sendError(res, err);
  }
}
