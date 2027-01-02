import { CRM_SETTING_PREFIX } from '../src/lib/crmStage.js';
// The dashboard's database access. Every call needs a signed-in, approved team member; the rules below decide
// which tables each person may change. The query itself is checked again by the private n8n data API.
import { HttpError } from './_lib/errors.js';
import { assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import mailboxConnection from './_lib/mailboxConnection.js';
import { callData } from './_lib/orbitData.js';

import { canUseOrbitOutreach, isOutreachOwner, OUTREACH_OWNER_ID, OUTREACH_OWNER_EMAIL, OUTREACH_MAILBOX, SALESFORCE_ONLY_ROLE, emailMailboxOf, emailTableAllowed, grantedMailboxes, hasPortal, isCustom } from '../src/lib/portalAccess.js';
import { SHEET_FEEDS } from '../src/lib/sheetLeads.js';

import { automationKey, outreachSchedule } from '../src/lib/outreachAutomation.js';

const WHATSAPP_TOKEN_KEY = 'whatsapp_access_token';
// a read filtered to exactly one settings key
const onlyKey = (filters, key) => Array.isArray(filters) && filters.length === 1 && filters[0].col === 'key' && filters[0].op === 'eq' && filters[0].value === key;
const MAIL_CONNECTION_KEYS = new Set(['email_worker_connection_maria', 'email_worker_connection_sales']);
const SECRET_SETTINGS = new Set([WHATSAPP_TOKEN_KEY, 'master_password', ...MAIL_CONNECTION_KEYS]);

const readsOwnProfile = (member, request) => request.table === 'team_members' && request.op === 'select'
  && request.filters?.length === 1 && request.filters[0].col === 'id' && request.filters[0].op === 'eq' && request.filters[0].value === member.id;

// What one cold-email mailbox may reach: its own tables and its drafts and schedule settings.
function mailboxDenied(mailbox, request) {
  const write = request.op !== 'select';
  if (!emailTableAllowed({ role: 'email_lead', name: mailbox === 'sales' ? 'Srikanth' : 'Rahul' }, request.table, 'db')) return 'Not available';
  if (request.table === 'team_members' && write) return 'Only an admin can change team members';
  if (request.table === 'app_settings') {
    const keys = [OUTREACH_MAILBOX[mailbox].draftsKey, automationKey(mailbox)];
    if (!write) return keys.some(key => onlyKey(request.filters, key)) ? null : 'Not available';
    const rows = Array.isArray(request.values) ? request.values : [request.values];
    return request.op === 'upsert' && rows.length && rows.every(r => r && keys.includes(r.key)) ? null : 'Only an admin can change settings';
  }
  return null;
}

// What the Analytics reports read (src/lib/adData.js), and only those columns.
const REPORT_READS = new Map([
  ...SHEET_FEEDS.map(f => [f.table, [f.phone, f.day, f.campaignColumn, f.organic].filter(Boolean)]),
  ['messages', ['sender_phone', 'created_at']]
]);
function reportRead(request) {
  if (request.op !== 'select') return false;
  if (request.table === 'meta_ad_insights') return true;
  const allowed = REPORT_READS.get(request.table);
  const columns = String(request.columns || '*').split(',').map(c => c.trim());
  return Boolean(allowed) && columns.every(c => allowed.includes(c));
}

// Returns a message when this member may not run this request.
export function denied(member, request) {
  const write = request.op !== 'select';
  const admin = member.role === 'admin';
  if (isOutreachOwner(member) || member.role === SALESFORCE_ONLY_ROLE) return readsOwnProfile(member, request) ? null : 'Not available';
  if (isCustom(member)) {
    if (readsOwnProfile(member, request)) return null;
    if (request.table !== 'team_members' && grantedMailboxes(member).some(box => !mailboxDenied(box, request))) return null;
    return hasPortal(member, 'analytics') && reportRead(request) ? null : 'Not available';
  }
  // Email accounts (Rahul, Srikanth) reach only their own mailbox's tables and its drafts setting.
  const mailbox = emailMailboxOf(member);
  if (mailbox) return mailboxDenied(mailbox, request);
  switch (request.table) {
    case 'team_members':
      if (request.op === 'insert' || request.op === 'upsert') return 'Accounts are created at sign-up';
      if (write && !admin) return 'Only an admin can change team members';
      if (write && (request.filters || []).some(f => f.op === 'eq' &&
        (f.col === 'id' && f.value === OUTREACH_OWNER_ID ||
         f.col === 'email' && String(f.value).trim().toLowerCase() === OUTREACH_OWNER_EMAIL))) {
        return 'This account is managed separately';
      }
      if (request.op === 'delete' && (request.filters || []).some(f => f.col === 'id' && f.op === 'eq' && f.value === member.id)) return 'You cannot remove your own account';
      return null;
    case 'app_settings':
      if (write) {
        const values = Array.isArray(request.values) ? request.values : [request.values];
        if (values.some(row => row?.key?.startsWith?.(CRM_SETTING_PREFIX))
          || (request.filters || []).some(filter => filter.col === 'key' && filter.value?.startsWith?.(CRM_SETTING_PREFIX))) {
          return 'Use CRM to change these stages';
        }
        if (values.some(row => MAIL_CONNECTION_KEYS.has(row?.key))
          || (request.filters || []).some(filter => filter.col === 'key' && MAIL_CONNECTION_KEYS.has(filter.value))) {
          return 'Use Mailbox connection to change these settings';
        }
      }
      if (write && !admin) return 'Only an admin can change settings';
      return null;
    // Phone-copy tracking and the ATS edit log are only ever read by the server (api/phone-copy.js), never through this open path.
    case 'ats_phone_copies':
    case 'ats_edit_log':
    case 'ats_lead_events':
    case 'saved_filters': // only api/saved-filters.js, which scopes every call to the signed-in person
    case 'lead_followups': // the comment log: only api/tasks.js
    case 'auto_emails': // the automatic first-contact emails: only api/mail.js
    case 'ats': // only api/sales-board.js reads its Reference and Position; the sheet itself goes through api/ats.js
      return 'Not available';
    default:
      return null;
  }
}

// Secrets (the WhatsApp token) are only ever used by the server, never sent to a browser.
export function redact(request, data) {
  if (request.table !== 'app_settings' || !data?.rows) return data;
  return { ...data, rows: data.rows.filter(r => !r.key?.startsWith(CRM_SETTING_PREFIX)).map(r => (SECRET_SETTINGS.has(r.key) ? { ...r, value: r.value ? '••••••••' : '' } : r)) };
}

export default async function handler(req, res) {
  // Only an opaque recipient token can reach this public action. GET never changes data.
  if (req.query?.unsubscribe !== undefined) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Robots-Tag','noindex');
    const token=req.query.unsubscribe;
    if(typeof token!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(token))return res.status(400).send('Invalid unsubscribe link');
    if(req.method==='GET'){
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.status(200).send('<!doctype html><title>Orbit Outreach</title><h1>Stop Orbit Outreach emails</h1><form method="post"><button name="List-Unsubscribe" value="One-Click">Unsubscribe</button></form>');
    }
    const body=typeof req.body==='string'?Object.fromEntries(new URLSearchParams(req.body)):req.body;
    if(req.method!=='POST'||body?.['List-Unsubscribe']!=='One-Click')return res.status(400).send('Invalid request');
    const {OUTREACH_URL,OUTREACH_TOKEN,VERCEL_ENV}=process.env;
    if(VERCEL_ENV==='production'&&OUTREACH_TOKEN&&OUTREACH_URL?.startsWith('https://')){
      try{
        const response=await fetch(OUTREACH_URL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
          headers:{Authorization:'Bearer '+OUTREACH_TOKEN,'Content-Type':'application/json'},
          body:JSON.stringify(req.query.workspace==='test'?{workspace:'test',op:'testing',payload:{op:'unsubscribe',token}}:{op:'unsubscribe',token})});
        if(response.ok&&(await response.json()).data)return res.status(200).send('You have unsubscribed from Orbit Outreach.');
      }catch{ /* Keep the token and upstream errors private. */ }
    }
    return res.status(503).send('Unable to unsubscribe. Please retry or reply STOP to the sender.');
  }
  // Return readiness only. Never expose mailbox metadata or upstream errors.
  if (req.method === 'GET' && req.query?.outreachHealth === '1') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30');
    const { OUTREACH_URL, OUTREACH_TOKEN, VERCEL_ENV } = process.env;
    if (VERCEL_ENV !== 'production' || !OUTREACH_TOKEN || !OUTREACH_URL?.startsWith('https://')) {
      return res.status(503).json({ ready: false });
    }
    try {
      const response = await fetch(OUTREACH_URL, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { Authorization: 'Bearer ' + OUTREACH_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'status' })
      });
      const { data } = await response.json();
      if (response.ok && data?.config && Array.isArray(data.boxes) && data.live && data.sync) {
        return res.status(200).json({ ready: true });
      }
    } catch { /* Respond with the same result for all upstream failures. */ }
    return res.status(503).json({ ready: false });
  }
  if (req.body?.mailboxConnection) return mailboxConnection(req, res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, undefined, { allowSalesforceOnly: true, allowCustom: true });
    rateLimit(`db:${member.id}`, 900, 60_000);
    if (req.body?.outreach) {
      if (!canUseOrbitOutreach(member)) throw new HttpError(403, 'Outreach access required');
      const { OUTREACH_URL, OUTREACH_TOKEN } = process.env;
      if (!OUTREACH_URL?.startsWith('https://') || !OUTREACH_TOKEN || process.env.VERCEL_ENV === 'preview' && process.env.OUTREACH_STAGE !== 'sandbox')
        throw new HttpError(503, 'Outreach service is not connected. Test mode is available.');
      const response = await fetch(OUTREACH_URL, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45000),
        headers: { Authorization: 'Bearer ' + OUTREACH_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({...req.body.outreach, actor:String(member.name||member.id).slice(0,120)})
      });
      res.setHeader('Cache-Control','private, no-store');
      const result = await response.json().catch(() => null);
      if (!result || typeof result !== 'object') {
        return res.status(502).json({ error: 'Outreach is temporarily unavailable. Keep your edits open and retry.' });
      }
      return res.status(response.status).json(result);
    }
    let request = req.body?.request;
    if (!request || typeof request !== 'object') throw new HttpError(400, 'Invalid request');
    const reason = denied(member, request);
    if (reason) throw new HttpError(403, reason);
    if (member.role === SALESFORCE_ONLY_ROLE || (isCustom(member) && request.table === 'team_members')) return res.status(200).json({ success: true, data: { rows: [member] } });
    if (request.table === 'team_members') {
      const filters = request.filters ?? [];
      if (!Array.isArray(filters) || (request.op !== 'select' && !filters.length)) {
        throw new HttpError(400, 'Select the team accounts to change');
      }
      request = { ...request, filters: [...filters, { col: 'id', op: 'neq', value: OUTREACH_OWNER_ID }] };
    }
    // Saving an empty placeholder over the real token would lock the WhatsApp line out.
    if (request.table === 'app_settings' && request.op !== 'select') {
      const rows = Array.isArray(request.values) ? request.values : request.values ? [request.values] : [];
      for (const row of rows) {
        const mailbox = ['maria', 'sales'].find(name => automationKey(name) === row?.key);
        if (!mailbox) continue;
        try {
          row.value = JSON.stringify(outreachSchedule(mailbox, JSON.parse(row.value)));
        } catch (error) {
          throw new HttpError(400, error.message || 'Invalid outreach settings');
        }
      }
      if (rows.some(r => SECRET_SETTINGS.has(r?.key) && /^•+$/.test(String(r.value || '')))) {
        request.values = rows.filter(r => !(SECRET_SETTINGS.has(r?.key) && /^•+$/.test(String(r.value || ''))));
        if (!request.values.length) return res.status(200).json({ success: true, data: { rows: [] } });
      }
    }
    if (request.table === 'app_settings' && ['select', 'update', 'delete'].includes(request.op)) {
      request.filters = [...(request.filters || []), ...[...MAIL_CONNECTION_KEYS].map(value => ({ col: 'key', op: 'neq', value }))];
    }
    const columns = request.table === 'app_settings' && request.op === 'select' && request.columns
      ? (Array.isArray(request.columns) ? request.columns : String(request.columns).split(',')).map(column => String(column).trim()).filter(Boolean)
      : [];
    const addKey = columns.length > 0 && !columns.includes('*') && !columns.includes('key');
    const data = redact(request, await callData({ op: 'query', request: addKey ? { ...request, columns: [...columns, 'key'] } : request }));
    if (addKey && data?.rows) data.rows = data.rows.map(({ key, ...row }) => row);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
}
