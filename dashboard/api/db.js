// Browser-facing database access. Dedicated server APIs use the private data webhook directly.
import { HttpError } from './_lib/errors.js';
import { assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';
import { OUTREACH_MAILBOX, canUseMail, emailMailboxOf, emailTableAllowed } from '../src/lib/portalAccess.js';
import { SHEET_FEEDS } from '../src/lib/sheetLeads.js';

const SHARED_TABLES = new Set(['conversations', 'messages']);
const ANALYTICS_TABLES = new Set(['meta_ad_insights', ...SHEET_FEEDS.map(feed => feed.table)]);
const MAIL_TABLE = /^(?:sl_|dk_)?email_(?:messages|campaign_leads|daily_summaries)$/;
const MAIL_ANALYTICS_COLUMNS = {
  email_messages: 'id,thread_id,direction,folder,sender_email,recipient_email,subject,lead_class,headers,date,message_id',
  email_campaign_leads: 'row_number,email,status,bounce_date'
};
const PUBLIC_SETTINGS = ['whatsapp_phone_number_id', 'whatsapp_phone_number_id_2', 'auto_followup_enabled'];
const DRAFT_SETTINGS = Object.values(OUTREACH_MAILBOX).map(box => box.draftsKey);
const SETTING_KEYS = [...PUBLIC_SETTINGS, ...DRAFT_SETTINGS, 'whatsapp_access_token'];
const OPERATIONS = new Set(['select', 'insert', 'upsert', 'update', 'delete']);

const onlyKey = (filters, key) => Array.isArray(filters) && filters.length === 1 && filters[0]?.col === 'key' && filters[0].op === 'eq' && filters[0].value === key;
const settingRows = request => Array.isArray(request.values) ? request.values : [request.values];
const allowedSettingWrite = (request, keys) => request.op === 'upsert' && request.onConflict === 'key'
  && settingRows(request).length > 0 && settingRows(request).every(row => row && keys.includes(row.key));

function analyticsMailRead(request) {
  if (request.op !== 'select' || !Object.hasOwn(MAIL_ANALYTICS_COLUMNS, request.table)) return false;
  const allowed = new Set(MAIL_ANALYTICS_COLUMNS[request.table].split(','));
  const columns = Array.isArray(request.columns) ? request.columns : String(request.columns ?? '').split(',');
  return columns.length > 0 && columns.every(col => typeof col === 'string' && allowed.has(col.trim()))
    && [request.filters, request.order].every(list => list == null || (Array.isArray(list) && list.every(item => allowed.has(item?.col))));
}

export function denied(member, request) {
  const write = request.op !== 'select';
  const admin = member.role === 'admin';
  const mailbox = emailMailboxOf(member);
  if (!OPERATIONS.has(request.op)) return 'Not available';
  if (member.role === 'email_lead' && !emailTableAllowed(member, request.table, 'db')) return 'Not available';

  if (request.table === 'team_members') {
    if (request.op === 'insert' || request.op === 'upsert') return 'Accounts are created at sign-up';
    if (write && !admin) return 'Only an admin can change team members';
    if (request.op === 'delete' && Array.isArray(request.filters) && request.filters.some(f => f?.col === 'id' && f.op === 'eq' && f.value === member.id)) return 'You cannot remove your own account';
    return null;
  }
  if (request.table === 'app_settings') {
    if (mailbox) {
      const key = OUTREACH_MAILBOX[mailbox].draftsKey;
      return (write ? allowedSettingWrite(request, [key]) : onlyKey(request.filters, key)) ? null : 'Not available';
    }
    if (!write) return null;
    if (!admin) return 'Only an admin can change settings';
    return allowedSettingWrite(request, SETTING_KEYS) ? null : 'Not available';
  }
  if (MAIL_TABLE.test(request.table)) {
    return admin || mailbox || (request.table.startsWith('dk_') && canUseMail(member)) || analyticsMailRead(request) ? null : 'Not available';
  }
  return SHARED_TABLES.has(request.table) || (!write && ANALYTICS_TABLES.has(request.table)) ? null : 'Not available';
}

export function browserQuery(member, request) {
  if (request.table === 'app_settings') {
    // Apply the key restriction before projection, ordering or counting. Secret writes never return their values.
    if (request.op !== 'select') return { ...request, returning: false };
    const mailbox = emailMailboxOf(member);
    const keys = mailbox ? [OUTREACH_MAILBOX[mailbox].draftsKey]
      : member.role === 'admin' ? [...PUBLIC_SETTINGS, ...DRAFT_SETTINGS] : PUBLIC_SETTINGS;
    return { ...request, filters: [...(request.filters || []), { col: 'key', op: 'in', value: keys }] };
  }
  if (request.table === 'team_members' && request.op === 'delete' && request.filters?.length) {
    return { ...request, filters: [...request.filters, { col: 'id', op: 'neq', value: member.id }] };
  }
  return request;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req);
    rateLimit(`db:${member.id}`, 900, 60_000);
    const request = req.body?.request;
    if (!request || typeof request !== 'object' || Array.isArray(request) || typeof request.table !== 'string'
      || (request.filters != null && !Array.isArray(request.filters))) throw new HttpError(400, 'Invalid request');
    const reason = denied(member, request);
    if (reason) throw new HttpError(403, reason);
    const query = browserQuery(member, request);
    if (query.table === 'app_settings' && query.op !== 'select') {
      query.values = settingRows(query).filter(row => row.key !== 'whatsapp_access_token' || !/^•+$/.test(String(row.value || '')));
      if (!query.values.length) return res.status(200).json({ success: true, data: { rows: [] } });
    }
    const data = await callData({ op: 'query', request: query });
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return sendError(res, err);
  }
}
