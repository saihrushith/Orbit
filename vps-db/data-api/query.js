// Turns a structured request from the dashboard / Vercel API into one SQL statement for Orbit DB.
// Nothing here trusts its input: tables and columns come from the fixed lists below, every value is a quoted literal.
//
// request = { op: 'select'|'insert'|'upsert'|'update'|'delete', table, columns: ['a','b'] | '*',
//   filters: [{ col, op: 'eq'|'neq'|'gt'|'gte'|'lt'|'lte'|'in'|'is'|'like'|'ilike'|'contains', value }],
//   order: [{ col, ascending, nullsFirst }], limit, offset, values: {...}|[...], onConflict: 'col', ignoreDuplicates,
//   returning: true|false, count: true }
// Result of the statement (one jsonb): { rows: [...], count?: n }

const COLUMNS = {
  app_settings: ['key', 'value', 'description', 'updated_at'],
  conversations: ['id', 'phone', 'business_phone_number_id', 'business_phone_label', 'name', 'email', 'profession', 'registration_status',
    'registration_eta', 'english_test_type', 'english_scores', 'english_eta', 'relocation_preference', 'lead_status', 'lead_source', 'campaign',
    'ai_qualification', 'human_handover_required', 'recruiter_notes', 'outcome', 'alternate_email', 'region', 'position', 'ats_references',
    'ats_status', 'screening_date', 'candidate_followup_date', 'latest_comments', 'new_comments', 'salesforce_id', 'current_country',
    'current_city', 'qualification', 'experience_years', 'skills_assessment', 'current_visa', 'visa_expiry', 'meeting_time_melbourne',
    'custom_fields', 'last_message', 'last_message_at', 'unread_count', 'created_at', 'updated_at', 'last_inbound_at', 'auto_followup_count',
    'last_auto_followup_at'],
  messages: ['id', 'conversation_id', 'business_phone_number_id', 'sender_phone', 'sender_type', 'sender_name', 'body', 'message_id', 'status', 'created_at'],
  email_account_config: ['id', 'email', 'display_name', 'company_name', 'imap_server', 'imap_port', 'imap_encryption', 'smtp_server', 'smtp_port',
    'smtp_encryption', 'smtp_auth_required', 'status', 'daily_quota', 'daily_sent_count', 'last_sync_at', 'created_at', 'updated_at'],
  email_campaign_leads: ['id', 'row_number', 'email', 'company', 'contact_name', 'role', 'status', 'main_sent_date', 'followup_sent_date',
    'responded_date', 'reply_type', 'reply_snippet', 'auto_reply_date', 'bounce_date', 'lead_class', 'lead_reason', 'assigned_to', 'industry',
    'state', 'created_at', 'updated_at'],
  email_messages: ['id', 'thread_id', 'lead_id', 'direction', 'folder', 'sender_email', 'sender_name', 'recipient_email', 'recipient_name',
    'subject', 'body_html', 'body_text', 'lead_class', 'lead_reason', 'company', 'contact_name', 'is_read', 'is_flagged', 'message_id',
    'in_reply_to', 'headers', 'date', 'created_at'],
  email_daily_summaries: ['id', 'summary_date', 'total_sent', 'bounced', 'automated_reply', 'hot', 'warm', 'cold', 'delivery_rate', 'response_rate',
    'notes', 'created_at', 'updated_at'],
  // Meta ads per ad per day; written by the n8n ingest workflow straight to the database, read here by the Analytics tab
  meta_ad_insights: ['id', 'day', 'ad_id', 'ad_name', 'adset_id', 'adset_name', 'campaign_id', 'campaign_name', 'spend', 'impressions', 'reach', 'clicks', 'chats', 'form_leads', 'updated_at'],
  // Who copied which ATS phone number and when (admin-only, see dashboard/api/phone-copy.js), and the ATS edit log it is compared with.
  ats_phone_copies: ['id', 'at', 'table_name', 'row_id', 'phone', 'user_id', 'user_email', 'user_name'],
  ats_lead_events: ['id', 'at', 'row_id', 'kind', 'by_name', 'estimated', 'detail'],
  // Each person's named filters per dashboard screen (see dashboard/api/saved-filters.js).
  saved_filters: ['id', 'user_id', 'scope', 'name', 'value', 'created_at', 'updated_at'],
  // Only the columns the sales analytics needs to know which leads count (admin API, see dashboard/api/sales-board.js).
  // The Sales team Tasks screen reads the lead details it shows (name, phone, latest comment) from here.
  ats: ['id', 'References', 'Position', 'Full Name', 'PhoneNumber', 'Latest Comments', 'New Comments', 'Date', 'Email', 'AlternateEmail', 'Region', 'Status', 'Screening Date', 'Candidate Follow-up Date', 'Qualified Lead', 'Sales Qualified Lead', 'Lead Relevancy', 'Top Priority', 'Category', 'Assigned To'],
  // Raw WhatsApp ad-click contacts: the Campaign says the lead came from a Meta ad (Analytics > Meta ads).
  raw_data: ['id', 'Phone', 'Campaign', 'Lead_Source', 'First_Contact', 'Line'],
  // Meta instant-form leads: a lead in the ATS with one of these phones came from a Meta form.
  meta_leads: ['id', 'phone_number', 'campaign_name', 'is_organic', 'created_time'],
  rn_eoi: ['id', 'phone_number', 'campaign_name', 'is_organic', 'created_time'],
  skilled_migration: ['id', 'phone_number', 'campaign_name', 'is_organic', 'created_time'],
  visa_417_form: ['id', 'phone_number', 'campaign_name', 'is_organic', 'created_time'],
  working_holiday_417: ['id', 'phone_number', 'campaign_name', 'is_organic', 'created_time'],
  // The other lead tabs (Analytics > Meta vs our leads counts their rows per day; only the day, the source and the campaign are readable, never a phone).
  au_candidates_form: ['id', 'campaign_name', 'is_organic', 'created_time'],
  poss_copy: ['id', 'campaign_name', 'is_organic', 'created_time'],
  leads: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  radiographer: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  scania_technician: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  toyota_technician: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  visa_189: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  visitor_visa: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  working_holiday_visa: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  visa_485: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  family_visa: ['id', 'Timestamp', 'Campaign', 'Lead_Source'],
  // Call tracking (admin-only, see dashboard/api/track.js). token_hash is only ever compared on the server.
  track_devices: ['id', 'created_at', 'person_name', 'kind', 'token_hash', 'work_sim', 'work_whatsapp', 'last_seen_at', 'revoked'],
  track_events: ['id', 'received_at', 'device_id', 'person_name', 'kind', 'direction', 'phone', 'phone9', 'started_at', 'duration_sec', 'missed', 'body'],
  ats_edit_log: ['id', 'at', 'user_email', 'user_name', 'action', 'row_id', 'column_name', 'old_value', 'new_value', 'table_name'],
  // Sales tasks (dashboard/api/tasks.js): who works which lead, the tracker events, the days off and the days the older leads were fed in.
  lead_tasks: ['lead_id', 'owner', 'pool', 'state', 'due_date', 'step', 'closed_reason', 'assigned_by', 'created_at', 'updated_at', 'converted_at', 'converted_by', 'converted_note'],
  task_events: ['id', 'at', 'lead_id', 'person', 'kind', 'detail', 'opened_at'],
  lead_followups: ['lead_id', 'owner', 'first_contact', 'followup1', 'followup2', 'followup3', 'followup4', 'updated_at'],
  // The automatic first-contact emails (queue and result, one row per lead; see dashboard/api/_lib/autoMail.js and auto-mail.sql).
  auto_emails: ['lead_id', 'email', 'status', 'is_new', 'queued_at', 'at', 'template_id', 'subject', 'position', 'reference', 'message_id', 'error', 'attempts'],
  // Webinar emails (dashboard/api/_lib/webinar.js, webinar-emails.sql).
  webinar_emails: ['id', 'campaign', 'email', 'name', 'status', 'queued_at', 'sent_at', 'error', 'message_id', 'subject', 'html'],
  work_holidays: ['day', 'name'],
  task_drip: ['person', 'day', 'count'],
  // Email automation for one mailbox at a time (api/mail.js and the n8n workflow "Email automation - Deeksha").
  mail_accounts: ['id', 'name', 'from_name', 'from_email', 'daily_cap', 'ramp_start', 'ramp_step', 'send_time', 'gaps', 'paused', 'connected_at', 'created_at'],
  mail_templates: ['id', 'account_id', 'step', 'subject', 'body', 'active', 'updated_at'],
  mail_contacts: ['id', 'account_id', 'email', 'name', 'company', 'role', 'status', 'step', 'last_sent_at', 'next_due', 'reply_class', 'reply_at', 'notes', 'created_at'],
  mail_messages: ['id', 'account_id', 'contact_id', 'direction', 'step', 'subject', 'body', 'at', 'message_id', 'class'],
  mail_daily: ['account_id', 'day', 'sent', 'replies', 'bounces'],
  // Deeksha mailbox in the shape of the old email system (the Outlook-style screen reads these): same columns as the email_* tables.
  dk_email_messages: ['id', 'thread_id', 'lead_id', 'direction', 'folder', 'sender_email', 'sender_name', 'recipient_email', 'recipient_name',
    'subject', 'body_html', 'body_text', 'lead_class', 'lead_reason', 'company', 'contact_name', 'is_read', 'is_flagged', 'message_id',
    'in_reply_to', 'headers', 'date', 'created_at'],
  dk_email_campaign_leads: ['id', 'row_number', 'email', 'company', 'contact_name', 'role', 'status', 'main_sent_date', 'followup_sent_date',
    'responded_date', 'reply_type', 'reply_snippet', 'auto_reply_date', 'bounce_date', 'lead_class', 'lead_reason', 'assigned_to', 'industry',
    'state', 'created_at', 'updated_at'],
  dk_email_daily_summaries: ['id', 'summary_date', 'total_sent', 'bounced', 'automated_reply', 'hot', 'warm', 'cold', 'delivery_rate', 'response_rate',
    'notes', 'created_at', 'updated_at'],
  // The sales@ mailbox (Srikanth's email dashboard, workflow "Email Marketing automation (sales@)"): same columns as the email_* tables.
  sl_email_messages: ['id', 'thread_id', 'lead_id', 'direction', 'folder', 'sender_email', 'sender_name', 'recipient_email', 'recipient_name',
    'subject', 'body_html', 'body_text', 'lead_class', 'lead_reason', 'company', 'contact_name', 'is_read', 'is_flagged', 'message_id',
    'in_reply_to', 'headers', 'date', 'created_at'],
  sl_email_campaign_leads: ['id', 'row_number', 'email', 'company', 'contact_name', 'role', 'status', 'main_sent_date', 'followup_sent_date',
    'responded_date', 'reply_type', 'reply_snippet', 'auto_reply_date', 'bounce_date', 'lead_class', 'lead_reason', 'assigned_to', 'industry',
    'state', 'created_at', 'updated_at'],
  sl_email_daily_summaries: ['id', 'summary_date', 'total_sent', 'bounced', 'automated_reply', 'hot', 'warm', 'cold', 'delivery_rate', 'response_rate',
    'notes', 'created_at', 'updated_at'],
  dk_email_contacts: ['id', 'Date', 'Full name ', 'First Name', 'Last Name', 'Designation', 'Linkdln Link', 'Email', 'Company Name', 'Website', 'Employee Size',
    'Industry', 'Source', 'Link', 'Job Title', 'Region', 'Target Priority', 'Likely Overseas Hiring', 'Number of Facilities', 'Sponsorship',
    'Prospecting Hypothesis', 'State', 'Country', 'Valid/Invalid', 'Status', 'Main Sent Date', 'Follow-up 1 Sent Date', 'Follow-up 2 Sent Date',
    'Follow-up 3 Sent Date', 'Follow-up 4 Sent Date', 'Responded Date', 'Original Message ID', 'Last Message ID', 'Reply Type', 'Reply Snippet',
    'Auto Reply Date', 'Bounce Date', 'Lead Class', 'Lead Reason', 'Input Hash', 'Email Validation Date', 'Validation Detail', 'Reoon Status', 'Reoon Score'],
  // password_hash is never readable or writable through this path (see auth.js)
  team_members: ['id', 'email', 'name', 'role', 'branch', 'status', 'is_active', 'approved_at', 'approved_by', 'last_active_at', 'created_at'],
};

const MAX_LIMIT = 5000;
const MAX_FILTERS = 20;
const MAX_ROWS_WRITE = 2000;

const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
const lit = (v) => {
  const s = String(v);
  if (s.includes('\0')) fail('Invalid value');
  return "'" + s.split("'").join("''") + "'";
};
const q = (c, alias = '') => alias + '"' + c + '"';
const jsonLit = (v) => lit(JSON.stringify(v)) + '::jsonb';

function tableOf(r) {
  if (typeof r.table !== 'string' || !Object.prototype.hasOwnProperty.call(COLUMNS, r.table)) fail('Unknown table');
  return r.table;
}
function colOf(table, c, alias = '') {
  if (typeof c !== 'string' || !COLUMNS[table].includes(c)) fail('Unknown column: ' + String(c).slice(0, 60));
  return q(c, alias);
}

function selectList(table, columns, alias = '') {
  if (columns === undefined || columns === null || columns === '*') return COLUMNS[table].map(c => q(c, alias)).join(', ');
  const list = Array.isArray(columns) ? columns : String(columns).split(',');
  const clean = list.map(c => String(c).trim()).filter(Boolean);
  if (!clean.length || clean.includes('*')) return COLUMNS[table].map(c => q(c, alias)).join(', ');
  return clean.map(c => colOf(table, c, alias)).join(', ');
}

function where(table, filters, alias = '') {
  if (!filters || !filters.length) return '';
  if (!Array.isArray(filters) || filters.length > MAX_FILTERS) fail('Too many filters');
  return ' WHERE ' + filters.map((f) => {
    const col = colOf(table, f && f.col, alias);
    switch (f.op) {
      case 'eq': return col + ' = ' + lit(f.value);
      case 'neq': return col + ' <> ' + lit(f.value);
      case 'gt': return col + ' > ' + lit(f.value);
      case 'gte': return col + ' >= ' + lit(f.value);
      case 'lt': return col + ' < ' + lit(f.value);
      case 'lte': return col + ' <= ' + lit(f.value);
      case 'like': return col + '::text LIKE ' + lit(f.value);
      case 'ilike': return col + '::text ILIKE ' + lit(f.value);
      case 'in': {
        if (!Array.isArray(f.value) || f.value.length > 1000) fail('Invalid list');
        return f.value.length ? col + ' IN (' + f.value.map(lit).join(', ') + ')' : 'false';
      }
      case 'is': {
        const v = f.value === null ? 'null' : String(f.value).toLowerCase();
        if (!['null', 'true', 'false'].includes(v)) fail('Invalid is-filter');
        return col + ' IS ' + (v === 'null' ? 'NULL' : v.toUpperCase());
      }
      case 'contains': return col + ' @> ' + jsonLit(f.value);
      case 'notnull': return col + ' IS NOT NULL';
      default: return fail('Unknown filter');
    }
  }).join(' AND ');
}

function orderBy(table, order) {
  if (!order || !order.length) return '';
  return ' ORDER BY ' + order.map(o => colOf(table, o.col) + (o.ascending === false ? ' DESC' : ' ASC') +
    (o.nullsFirst === true ? ' NULLS FIRST' : o.nullsFirst === false ? ' NULLS LAST' : '')).join(', ');
}

const rowsOf = (v) => {
  const rows = Array.isArray(v) ? v : [v];
  if (!rows.length || rows.length > MAX_ROWS_WRITE) fail('Between 1 and ' + MAX_ROWS_WRITE + ' rows per write');
  for (const r of rows) if (!r || typeof r !== 'object' || Array.isArray(r)) fail('Invalid row');
  return rows;
};
const keysOf = (table, rows) => {
  const keys = [...new Set(rows.flatMap(r => Object.keys(r)))];
  if (!keys.length) fail('Nothing to write');
  keys.forEach(k => colOf(table, k));
  return keys;
};

// One statement returning one jsonb value: { rows, count }
function buildQuery(request) {
  const r = request || {};
  const table = tableOf(r);
  const t = 'public.' + q(table);
  const returning = r.returning === false ? ' RETURNING 1 AS ok' : ' RETURNING ' + selectList(table, r.columns);
  const wrap = (inner) => 'WITH x AS (' + inner + ') SELECT jsonb_build_object(\'rows\', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM x), \'[]\'::jsonb))';

  switch (r.op) {
    case 'select': {
      const limit = Math.min(Math.max(Number(r.limit) || MAX_LIMIT, 0), MAX_LIMIT);
      const offset = Math.max(Number(r.offset) || 0, 0);
      const w = where(table, r.filters);
      const body = 'SELECT ' + selectList(table, r.columns) + ' FROM ' + t + w + orderBy(table, r.order) + ' LIMIT ' + limit + ' OFFSET ' + offset;
      const count = r.count ? ', \'count\', (SELECT count(*) FROM ' + t + w + ')' : '';
      return 'WITH x AS (' + body + ') SELECT jsonb_build_object(\'rows\', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM x), \'[]\'::jsonb)' + count + ')';
    }
    case 'insert':
    case 'upsert': {
      const rows = rowsOf(r.values);
      const keys = keysOf(table, rows);
      const cols = keys.map(k => q(k)).join(', ');
      let conflict = '';
      if (r.op === 'upsert') {
        const target = r.onConflict ? String(r.onConflict).split(',').map(c => colOf(table, c.trim())) : null;
        if (!target) fail('upsert needs onConflict');
        const sets = keys.filter(k => !r.onConflict.split(',').map(s => s.trim()).includes(k));
        conflict = ' ON CONFLICT (' + target.join(', ') + ')' + (r.ignoreDuplicates || !sets.length ? ' DO NOTHING'
          : ' DO UPDATE SET ' + sets.map(k => q(k) + ' = EXCLUDED.' + q(k)).join(', '));
      }
      return wrap('INSERT INTO ' + t + ' (' + cols + ') SELECT ' + cols + ' FROM jsonb_populate_recordset(NULL::' + t + ', ' + jsonLit(rows) + ')' + conflict + returning);
    }
    case 'update': {
      if (!r.values || typeof r.values !== 'object' || Array.isArray(r.values)) fail('Invalid values');
      const keys = keysOf(table, [r.values]);
      if (!(r.filters && r.filters.length)) fail('An update needs a filter');
      return wrap('UPDATE ' + t + ' AS z SET ' + keys.map(k => q(k) + ' = v.' + q(k)).join(', ') + ' FROM jsonb_populate_record(NULL::' + t + ', ' + jsonLit(r.values) + ') v' +
        where(table, r.filters, 'z.') + (r.returning === false ? ' RETURNING 1 AS ok' : ' RETURNING ' + selectList(table, r.columns, 'z.')));
    }
    case 'delete': {
      if (!(r.filters && r.filters.length)) fail('A delete needs a filter');
      return wrap('DELETE FROM ' + t + where(table, r.filters) + returning);
    }
    default:
      return fail('Unknown operation');
  }
}

module.exports = { buildQuery, COLUMNS };
