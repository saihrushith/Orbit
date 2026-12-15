import { addDays, todayInIst } from './leadAnalytics';
import { PEOPLE, summarizeTasks } from './taskRules';
import { OUTREACH_MAILBOXES } from './outreachEmail';

import { MEMBER } from './recruiterSandboxInit';

const nowAt = day => day + 'T05:15:00Z';
const keyById = rows => Object.fromEntries(rows.map(row => [row.id, row]));
const atsColumns = ['id', 'Date', 'Full Name', 'Email', 'Region', 'Position', 'References', 'Status', 'Qualified Lead', 'Latest Comments', 'Assigned To'];
const enquiryStatuses = ['Call initiated', '1st follow up', 'Agreement signed'];
const templates = [{ id: 'sample-first', name: 'Initial enquiry', match: '', subject: 'Thank you for your enquiry', body: 'Hi {First Name}, thank you for getting in touch. Would you like to schedule a short call to discuss the next steps?' }];

function fixtures(rows, today) {
  const ats = rows.map(row => ({
    id: row.id, Date: row.date, 'Full Name': row.name, Email: row.email, Region: 'Australia', Position: row.position,
    References: row.source === 'Meta lead form' ? 'Marketing Leads' : 'Migration Leads', Status: 'Sourced',
    'Qualified Lead': row.qualified ? 'Yes' : '', 'Latest Comments': row.stage === 'new' ? '' : row.reason,
    'Assigned To': PEOPLE[row.id % PEOPLE.length], 'New Comments': 'Sample enquiry received from ' + row.source
  }));
  const tasks = rows.map((row, index) => ({
    lead_id: row.id, owner: ats[index]['Assigned To'], pool: row.stage === 'qualified' ? 'positive' : 'new',
    state: ['converted', 'lost'].includes(row.stage) ? 'closed' : 'active', step: row.stage === 'new' ? 0 : 1,
    due_date: row.due || today, created_at: nowAt(row.stage === 'new' && row.id < 10 ? today : row.date),
    closed_reason: row.stage === 'converted' ? 'converted' : row.stage === 'lost' ? 'dead' : null
  }));
  const events = rows.filter(row => row.stage === 'contacted').map(row => ({
    lead_id: row.id, at: nowAt(row.date), kind: 'saved', person: ats[row.id - 1]['Assigned To'],
    detail: JSON.stringify({ phase: 'first', outcome: 'followup', comment: row.reason })
  }));
  const chat = rows.filter(row => row.source === 'WhatsApp').map(row => ({
    id: 'sample-chat-' + row.id, name: row.name, email: row.email, position: row.position,
    ats_references: 'Migration Leads', created_at: nowAt(row.date), updated_at: nowAt(row.date),
    last_message: 'Can you share more information?', last_message_at: nowAt(row.date), unread_count: 0
  }));
  const messages = chat.map(row => ({
    id: row.id + '-message', conversation_id: row.id, sender_type: 'candidate',
    sender_name: row.name, created_at: row.created_at, body: 'Hello! Can you share more information about the application process?'
  }));
  const emailContacts = rows.map(row => ({
    id: row.id, row_number: row.id, 'Full name': row.name, 'First Name': row.name.split(' ')[0], Email: row.email,
    'Company Name': 'Sample Organisation ' + row.id, Date: row.date, name: row.name, full_name: row.name,
    email: row.email, contact_name: row.name, role: 'Sample contact', status: row.stage === 'new' ? 'Pending' : 'Not Responded',
    company: 'Sample Organisation ' + row.id
  }));
  const mail = (mailbox) => rows.slice(0, 9).map((row, index) => ({
    id: mailbox + '-' + row.id, thread_id: mailbox + '-thread-' + row.id, date: nowAt(row.date),
    direction: index % 3 === 0 ? 'outbound' : 'inbound', folder: index % 3 === 0 ? 'sent' : 'inbox',
    sender_email: index % 3 === 0 ? mailbox + '@example.com' : row.email, sender_name: row.name,
    recipient_email: index % 3 === 0 ? row.email : mailbox + '@example.com',
    subject: index % 3 === 0 ? 'Next steps after your enquiry' : 'Re: Next steps after your enquiry',
    body_text: index % 3 === 0 ? 'Thank you for enquiring. Could we schedule an introductory call?' : 'Thanks for reaching out. Please share the available times.',
    lead_class: ['Hot', 'Warm', 'Cold'][index % 3], is_read: index % 2 === 0
  }));
  const companies = ['Harbour Demo Motors', 'Fern Demo Auto', 'Summit Demo Fleet'];
  const enquiries = companies.map((name, index) => ({
    id: index + 1, source_code: 'SAMPLE-' + (index + 1), sync_state: 'synced',
    values: {
      Name: name, Opportunity_Name__c: 'sample-opportunity', Source__c: 'Australia Email marketing Automotive',
      Status__c: enquiryStatuses[index], Prospect_Industry__c: 'Automobile', Region__c: 'New Zealand',
      Location__c: 'New Zealand', SCSCHAMPS__Last_Name__c: rows[index].name,
      SCSCHAMPS__Email__c: rows[index].email, SCSCHAMPS__Remarks__c: 'Fictional example of a synced business enquiry.'
    }
  }));
  const meta = Array.from({ length: 14 }, (_, index) => ({
    id: index + 1, day: addDays(today, -index), ad_id: 'sample-ad', ad_name: 'Sample enquiry campaign',
    adset_name: 'Sample audience', campaign_name: 'Sample consultation campaign', spend: 132 + index * 7,
    impressions: 3420 + index * 421, reach: 2900 + index * 151, clicks: 48 + index, chats: 7 + index % 5, form_leads: 3 + index % 3
  }));
  return { ats, tasks, events, chat, messages, emailContacts, mail, enquiries, meta };
}

function respond(payload, status = 200) {
  return Response.json(payload, { status });
}

function readDb({ table, filters = [], limit, offset = 0, order = [] }, data) {
  const { ats, tasks, events, chat, messages, mail, emailContacts, meta, settings } = data;
  const tables = {
    team_members: [MEMBER], ats, lead_tasks: tasks, task_events: events, conversations: chat, messages,
    meta_ad_insights: meta, email_messages: mail('maria'), sl_email_messages: mail('sales'), dk_email_messages: mail('deeksha'),
    email_campaign_leads: emailContacts, sl_email_campaign_leads: emailContacts, dk_email_campaign_leads: emailContacts,
    app_settings: settings
  };
  const rows = (tables[table] || []).filter(row => filters.every(({ col, op, value }) => {
    if (op === 'eq' || op === 'is') return row[col] === value;
    if (op === 'neq') return row[col] !== value;
    if (op === 'in') return value.includes(row[col]);
    if (op === 'gte') return row[col] >= value;
    if (op === 'lte') return row[col] <= value;
    if (op === 'lt') return row[col] < value;
    if (op === 'gt') return row[col] > value;
    if (op === 'ilike') return String(row[col] || '').toLowerCase().includes(String(value).replaceAll('%', '').toLowerCase());
    return false;
  }));
  rows.sort((a, b) => {
    for (const { col, ascending } of order) {
      const result = String(a[col] ?? '').localeCompare(String(b[col] ?? ''), undefined, { numeric: true });
      if (result) return ascending ? result : -result;
    }
    return 0;
  });
  return { rows: rows.slice(offset, limit == null ? undefined : offset + limit), count: rows.length };
}

function readTasks(body, data, today) {
  const { action, op, person = PEOPLE[0], leadId, from = today, to = today } = body;
  const leads = keyById(data.ats);
  const tasks = data.tasks.filter(task => task.owner === person);
  const task = data.tasks.find(row => row.lead_id === leadId);
  if (action === 'leadComments' || action === 'marketingHistory') return { rows: [], history: [], hasMore: false };
  if (action === 'load') return { person, today, tasks, leads, queueEvents: data.events, times: {}, holidays: [], holidayRows: [], nursesVisible: true, live: false };
  if (action === 'open') return { lead: leads[leadId], task, history: [], newComments: leads[leadId]?.['New Comments'] };
  if (action === 'rows' || action === 'personLeads') return { person, today, rows: tasks.map(task => ({ task, lead: leads[task.lead_id], log: {}, times: {}, track: {} })) };
  if (action === 'summary') return { today, summary: summarizeTasks(data.tasks, data.events, { today, from, to }), worked: [] };
  if (action === 'customers') return { today, people: PEOPLE, leadsByPerson: Object.fromEntries(PEOPLE.map(person => [person, data.tasks.filter(task => task.owner === person).length])), rows: [] };
  if (action === 'contactSearch') return { ids: data.ats.filter(row => row.Email.includes(body.query || '')).map(row => row.id) };
  if (action === 'held' || action === 'emails' || action === 'tracking' || action === 'marketingList') return { rows: [] };
  if (action === 'leaves' && op === 'list') return { leaves: [] };
  if (action === 'emailSettings' && op === 'get') return { smtp: { host: '', user: '', port: 465 }, templates };
  if (action === 'emailInfo') return { to: leads[leadId]?.Email, template: templates[0], sent: null, sameAddress: null };
  return null;
}

function readMail(body, data, today) {
  const { action } = body;
  if (action === 'overview') return { account: { from_email: 'deeksha@example.com', from_name: 'Deeksha' }, cap: 60, sentToday: 12 };
  if (action === 'webinar') {
    const config = {
      campaign: 'sample-confirmation', name: 'Registration confirmation', title: 'First steps for new applicants',
      subject: 'Your webinar registration', greeting: 'Hi {{first_name}},', intro: 'Thanks for registering for the sample webinar.',
      headline: '', startUtc: nowAt(addDays(today, 7)), dateText: 'Next week · 4:15 PM Melbourne time',
      host: 'Sample Advisor', zoomUrl: 'https://example.com/', meetingId: '', passcode: '', posterUrl: '',
      description: 'A guide to preparing for your first consultation.', points: ['How to prepare', 'What happens next'],
      closing: 'We look forward to seeing you.', questionsTo: '', signature: 'Sample team'
    };
    const rows = data.ats.slice(0, 4).map(row => ({ 'Full Name': row['Full Name'], Email: row.Email, 'In Australia': 'Yes' }));
    const numbers = { total: rows.length, eligible: rows.length, sent: 0, notSent: rows.length, queued: 0, failed: 0, inAustralia: rows.length, outside: 0, perDay: [{ day: today, n: rows.length }], byVisa: [], byCourse: [], byInterest: [] };
    return { selected: config.campaign, config, rows, numbers, emails: [config], perEmail: { [config.campaign]: numbers }, log: [], state: { paused: true, running: false } };
  }
  if (action === 'autoTemplates') return { templates };
  if (action === 'autoContacts') {
    const rows = data.ats.map(row => ({
      lead_id: row.id, name: row['Full Name'], email: row.Email, position: row.Position, template_id: templates[0].name,
      status: row.id < 8 ? 'sent' : 'queued', at: nowAt(row.Date)
    }));
    const visible = rows.filter(row => (body.status === 'all' || body.status === row.status) &&
      [row.name, row.email, row.position].join(' ').toLowerCase().includes((body.q || '').toLowerCase()));
    return { rows: visible, total: visible.length, counts: { all: rows.length, sent: 7, queued: rows.length - 7 } };
  }
  if (action === 'autoStats') return {
    config: { setUp: true, on: true, perDay: 60, from: '09:00', to: '17:00' },
    totals: { sentToday: 12, sentInRange: 48, sentAll: 68, queuedNew: 3, queuedBacklog: 17, skipped: 0, failed: 0 },
    replies: { people: 6, messages: 7, bounced: 1, automatic: 1, byClass: [{ name: 'Warm', count: 4 }], latest: [], otherInbound: 0 },
    daily: [{ day: today, sent: 12, failed: 0 }], byPosition: [{ name: 'Skilled migration', count: 22 }],
    byTemplate: [{ name: 'Initial enquiry', count: 48 }], byReference: [{ name: 'Migration Leads', count: 48 }],
    latest: [], recent: []
  };
  if (action === 'deliveryActivity') return {
    active: true, campaignEnabled: true, errors: [], deliveries: data.ats.slice(0, 6).map((row, index) => ({
      id: row.id, recipient: row.Email, state: index < 4 ? 'sent' : index === 4 ? 'sending' : 'needs_review',
      step: index % 2, attempted_at: nowAt(row.Date), updated_at: nowAt(row.Date), verification: 'DOMAIN_ACCEPTS_MAIL'
    }))
  };
  if (action === 'customJobs') return { jobs: [] };
  if (action === 'customCandidates') {
    const lists = OUTREACH_MAILBOXES[body.mailbox]?.lists || [];
    return { lists, candidates: data.ats.slice(0, 8).map(row => ({
      row: row.id, email: row.Email, name: row['Full Name'], table: lists[0]?.table, list: lists[0]?.key,
      step: 1, due: today, sent: nowAt(row.Date)
    })) };
  }
  return null;
}

export function createRecruiterTransport(rows, origin, today = todayInIst()) {
  const settings = Object.entries(OUTREACH_MAILBOXES).map(([mailbox, box]) => ({
    key: box.key,
    value: JSON.stringify({ sender: mailbox === 'maria' ? 'Maria' : 'Sales', footer: { signature: 'Sample team', logo: '', disclaimer: '' }, lists: Object.fromEntries(box.lists.map(list => [list.key, {
      perDay: 60, steps: [
        { subject: templates[0].subject, body: templates[0].body },
        { subject: 'Following up on your enquiry', body: 'Hi {First Name}, did you have any questions about next steps?', gap: 3 }
      ]
    }])) })
  }));
  const data = { ...fixtures(rows, today), settings };
  const list = [...new Set(Object.values(OUTREACH_MAILBOXES).flatMap(box => box.lists.map(sector => sector.table)))];
  const emailSheet = { columns: ['id', 'Date', 'Full name', 'First Name', 'Email', 'Company Name'], rows: data.emailContacts };
  const version = 'recruiter-demo';
  const opportunity = { id: 'sample-opportunity', name: 'Sample Automotive Outreach' };

  return async (input, init) => {
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const url = new URL(typeof input === 'string' ? input : input.url, origin);
    const { body = '{}' } = init || {};
    if (url.origin !== origin || init?.method !== 'POST') return respond({ success: false, error: 'Recruiter access is read-only.' }, 403);
    const request = JSON.parse(body);
    const { action, op, table } = request;
    let payload;
    switch (url.pathname) {
      case '/api/db':
        if (request.request?.op === 'select') payload = { data: readDb(request.request, data) };
        break;
      case '/api/auth':
        if (action === 'touch') payload = {};
        if (action === 'refresh') payload = { session: { access_token: version, user: MEMBER } };
        break;
      case '/api/ats':
        if (action === 'tables') payload = { tables: ['ats', ...list].map(t => ({ table_name: t, label: t, row_count: rows.length })) };
        if (action === 'load') payload = !table || table === 'ats' ? { rows: data.ats, columns: atsColumns, version } : { ...emailSheet, version };
        if (action === 'version') payload = { version, server_time: new Date().toISOString() };
        if (action === 'analytics') payload = {
          totals: { sessions: 634, activeUsers: 530, newUsers: 392, keyEvents: 42, engagedSessions: 451 },
          daily: [{ date: today, sessions: 83, activeUsers: 70, newUsers: 52, engagedSessions: 64, keyEvents: 7 }],
          channels: [{ name: 'Organic Search', sessions: 318, engagedSessions: 222 }],
          sourceMedium: [{ name: 'google / organic', sessions: 318, activeUsers: 286, engagedSessions: 222, keyEvents: 28 }],
          campaigns: [], landingPages: [], countries: []
        };
        if (action === 'leadStatus' && request.operation === 'list') payload = { rows: [] };
        break;
      case '/api/tasks':
        payload = readTasks(request, data, today);
        break;
      case '/api/phone-copy':
        if (action === 'status') payload = { rows: [], entries: {} };
        if (action === 'row') payload = { activity: null };
        break;
      case '/api/saved-filters':
        if (['get', 'list', 'load'].includes(action)) payload = { filters: [], view: null };
        break;
      case '/api/mail':
      case '/api/send-email':
        payload = readMail(request, data, today);
        break;
      case '/api/track':
        if (action === 'devices' || action === 'report') payload = { devices: [], calls: [], rows: [], events: [] };
        break;
      case '/api/sales-board':
        if (action === 'content' && op === 'list') {
          const blog = request.which === 'blogs';
          payload = { rows: [
            { row: 1, stage: 'idea', Title: blog ? 'How to prepare for a visa consultation' : 'Three questions for your first consultation', Status: 'New', 'Content Type': blog ? 'Blog' : 'Social post' },
            { row: 2, stage: 'active', Title: blog ? 'Planning your next steps after an initial enquiry' : 'What happens after you submit an enquiry', Status: 'Draft', Content: 'A sample checklist covering the first consultation, required documents, and next steps.' }
          ] };
        }
        if (action === 'salesforce') {
          if (op === 'list') payload = { rows: data.enquiries, defaultOpportunity: opportunity,
            analytics: { total: 3, synced: 3, review: 0, working: 2, followups: 0, statuses: enquiryStatuses.map(label => ({ label, total: 1 })), regions: [{ label: 'New Zealand', total: 3 }] } };
          if (op === 'source') payload = { rows: data.enquiries.map(row => ({ id: row.id, code: row.source_code, name: row.values.Name, contact: row.values.SCSCHAMPS__Last_Name__c })) };
          if (op === 'opportunity') payload = { rows: [opportunity] };
          if (op === 'report') payload = { rows: data.enquiries };
        }
        if (action === 'day' || action === 'daily') payload = { rows: [], days: [], events: [] };
        break;
    }
    return payload ? respond({ success: true, ...payload }) : respond({ success: false, error: 'This action is unavailable in the read-only walkthrough.' }, 403);
  };
}

