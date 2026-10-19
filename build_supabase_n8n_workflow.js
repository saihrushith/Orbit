const fs = require('fs');
const path = require('path');

const SUPABASE_PROJECT_URL = 'https://xpgmplgbqxmzphawhrnv.supabase.co';
const SUPABASE_REST_URL = 'https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI';

const rawWorkflowPath = path.join(__dirname, 'Email Marketing automation (1).json');
const targetWorkflowPath = path.join(__dirname, 'Email Marketing automation - Supabase.json');

const workflow = JSON.parse(fs.readFileSync(rawWorkflowPath, 'utf8'));

// Helper to build headers
function makeSupabaseHeaders(prefer = 'resolution=merge-duplicates,return=minimal') {
  return {
    parameters: [
      { name: 'apikey', value: SUPABASE_KEY },
      { name: 'Authorization', value: `Bearer ${SUPABASE_KEY}` },
      { name: 'Content-Type', value: 'application/json' },
      { name: 'Prefer', value: prefer }
    ]
  };
}

// 1. Supabase: Insert Outbound Email (Main)
const nodeInsertMainMsg = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_messages`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({
  thread_id: 'thread_' + ($('Build main email').first().json.Email || '').replace(/[^a-zA-Z0-9]/g, '_'),
  direction: 'outbound',
  folder: 'sent',
  sender_email: 'maria@orbitmigrationadvisory.com',
  sender_name: 'Maria | Business Development Executive',
  recipient_email: $('Build main email').first().json.Email,
  recipient_name: $('Build main email').first().json['Full Name'] || $('Build main email').first().json['First Name'] || $('Build main email').first().json.Email,
  subject: $('Build main email').first().json.mainSubject,
  body_html: $('Build main email').first().json.mainHtml,
  body_text: $('Build main email').first().json.mainHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  lead_class: 'Neutral',
  company: $('Build main email').first().json['Company Name'] || '',
  contact_name: $('Build main email').first().json['Full Name'] || $('Build main email').first().json['First Name'] || '',
  message_id: $('Send main email').first().json.messageId || '',
  is_read: true,
  date: new Date().toISOString()
}) }}`,
    options: { timeout: 8000 }
  },
  id: 'supa_msg_main_01',
  name: 'Supabase: Insert Outbound Email (Main)',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [6736, 5950],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// 2. Supabase: Upsert Lead (Main Sent)
const nodeUpsertMainLead = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_campaign_leads?on_conflict=email`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('resolution=merge-duplicates,return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({
  email: $('Build main email').first().json.Email,
  company: $('Build main email').first().json['Company Name'] || '',
  contact_name: $('Build main email').first().json['Full Name'] || $('Build main email').first().json['First Name'] || '',
  role: $('Build main email').first().json.Role || '',
  status: 'Main Sent',
  main_sent_date: new Date().toISOString(),
  lead_class: 'Neutral',
  lead_reason: 'Main outreach email sent via daily 5:30 AM batch'
}) }}`,
    options: { timeout: 8000 }
  },
  id: 'supa_lead_main_01',
  name: 'Supabase: Upsert Lead (Main Sent)',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [6960, 5950],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// 3. Supabase: Insert Outbound Email (Follow-up)
const nodeInsertFollowMsg = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_messages`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({
  thread_id: 'thread_' + ($('Build follow-up email').first().json.Email || '').replace(/[^a-zA-Z0-9]/g, '_'),
  direction: 'outbound',
  folder: 'sent',
  sender_email: 'maria@orbitmigrationadvisory.com',
  sender_name: 'Maria | Business Development Executive',
  recipient_email: $('Build follow-up email').first().json.Email,
  recipient_name: $('Build follow-up email').first().json['Full Name'] || $('Build follow-up email').first().json['First Name'] || $('Build follow-up email').first().json.Email,
  subject: $('Build follow-up email').first().json.followSubject,
  body_html: $('Build follow-up email').first().json.followHtml,
  body_text: $('Build follow-up email').first().json.followHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  lead_class: 'Neutral',
  company: $('Build follow-up email').first().json['Company Name'] || '',
  contact_name: $('Build follow-up email').first().json['Full Name'] || $('Build follow-up email').first().json['First Name'] || '',
  message_id: $('Send follow-up').first().json.messageId || '',
  is_read: true,
  date: new Date().toISOString()
}) }}`,
    options: { timeout: 8000 }
  },
  id: 'supa_msg_follow_01',
  name: 'Supabase: Insert Outbound Email (Follow-up)',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [6960, 6304],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// 4. Supabase: Upsert Lead (Follow-up Sent)
const nodeUpsertFollowLead = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_campaign_leads?on_conflict=email`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('resolution=merge-duplicates,return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({
  email: $('Build follow-up email').first().json.Email,
  company: $('Build follow-up email').first().json['Company Name'] || '',
  contact_name: $('Build follow-up email').first().json['Full Name'] || $('Build follow-up email').first().json['First Name'] || '',
  role: $('Build follow-up email').first().json.Role || '',
  status: 'Follow Up Sent',
  followup_sent_date: new Date().toISOString(),
  lead_class: 'Neutral',
  lead_reason: 'Follow-up email sent'
}) }}`,
    options: { timeout: 8000 }
  },
  id: 'supa_lead_follow_01',
  name: 'Supabase: Upsert Lead (Follow-up Sent)',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [7184, 6304],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// 5. Prepare Supabase Inbound Payload (Code node)
const nodePrepareInbound = {
  parameters: {
    mode: 'runOnceForEachItem',
    jsCode: `// Build payload for Supabase email_messages and email_campaign_leads from incoming email / sheet update
const sheetUpdate = $input.item.json;
const matchRow = $('Match reply to outreach row').item.json;
let parseClass = {};
try {
  parseClass = $('Parse lead class').item.json || {};
} catch (e) {}

const email = String(sheetUpdate.Email || matchRow.Email || '').trim().toLowerCase();
const kind = matchRow.kind || 'reply';
const nowIso = new Date().toISOString();

// Determine folder, lead_class, and status
let folder = 'inbox';
let status = sheetUpdate.Status || matchRow.Status || 'Responded';
let leadClass = parseClass['Lead Class'] || sheetUpdate['Lead Class'] || matchRow['Lead Class'] || 'Neutral';
let leadReason = parseClass['Lead Reason'] || sheetUpdate['Lead Reason'] || matchRow['Lead Reason'] || '';
let subject = matchRow.replySubject || ('Re: Outreach - ' + email);
let body = matchRow.replyText || matchRow['Reply Snippet'] || '';

if (kind === 'bounce') {
  folder = 'bounced';
  status = 'Bounced';
  leadClass = 'Bounced';
  leadReason = 'Delivery failure notice received';
  subject = 'Delivery Failure / Bounce Notice';
  body = sheetUpdate['Reply Snippet'] || 'Mail delivery failed';
} else if (kind === 'auto') {
  folder = 'auto_reply';
  status = 'Auto Reply';
  leadClass = 'Auto Reply';
  leadReason = 'Out-of-office / automatic response';
  subject = 'Auto Reply / Out of Office';
  body = sheetUpdate['Reply Snippet'] || 'Automated out-of-office reply';
} else if (kind === 'optout') {
  folder = 'inbox';
  status = 'Do Not Contact';
  leadClass = 'Cold';
  leadReason = 'Prospect requested to be removed / unsubscribed';
}

return {
  json: {
    email: email,
    message: {
      thread_id: 'thread_' + email.replace(/[^a-zA-Z0-9]/g, '_'),
      direction: 'inbound',
      folder: folder,
      sender_email: email,
      sender_name: email.split('@')[0],
      recipient_email: 'maria@orbitmigrationadvisory.com',
      recipient_name: 'Maria • Orbit Migration Advisory',
      subject: subject,
      body_text: body,
      body_html: '<div style="font-family:sans-serif;font-size:13px;line-height:1.5;">' + body.replace(/\\n/g, '<br/>') + '</div>',
      lead_class: leadClass,
      lead_reason: leadReason,
      is_read: false,
      date: nowIso
    },
    lead: {
      email: email,
      status: status,
      responded_date: (status === 'Responded' || status === 'Do Not Contact') ? nowIso : null,
      auto_reply_date: (status === 'Auto Reply') ? nowIso : null,
      bounce_date: (status === 'Bounced') ? nowIso : null,
      reply_type: matchRow['Reply Type'] || (kind === 'reply' ? 'Human Reply' : kind),
      reply_snippet: (matchRow['Reply Snippet'] || body || '').slice(0, 300),
      lead_class: (['Hot', 'Warm', 'Cold'].includes(leadClass)) ? leadClass : 'Neutral',
      lead_reason: leadReason
    }
  }
};`
  },
  id: 'supa_prep_inbound_01',
  name: 'Prepare Supabase Inbound Payload',
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position: [4380, 5800]
};

// 6. Supabase: Insert Inbound Message
const nodeInsertInboundMsg = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_messages`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ JSON.stringify($json.message) }}',
    options: { timeout: 8000 }
  },
  id: 'supa_msg_inbound_01',
  name: 'Supabase: Insert Inbound Message',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [4580, 5800],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// 7. Supabase: Update Lead Status (Inbound)
const nodeUpdateInboundLead = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_campaign_leads?on_conflict=email`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('resolution=merge-duplicates,return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ JSON.stringify($json.lead) }}',
    options: { timeout: 8000 }
  },
  id: 'supa_lead_inbound_01',
  name: 'Supabase: Update Lead Status (Inbound)',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [4780, 5800],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// 8. Supabase: Upsert Daily Summary
const nodeUpsertSummary = {
  parameters: {
    method: 'POST',
    url: `${SUPABASE_REST_URL}/email_daily_summaries?on_conflict=summary_date`,
    sendHeaders: true,
    headerParameters: makeSupabaseHeaders('resolution=merge-duplicates,return=minimal'),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify((() => {
  const s = $('Build summary counts').first().json;
  const sent = Number(s['Total Mails Sent'] || 0);
  const bounced = Number(s['Bounced'] || 0);
  const autoReply = Number(s['Automated Reply'] || 0);
  const hot = Number(s['Hot'] || 0);
  const warm = Number(s['Warm'] || 0);
  const cold = Number(s['Cold'] || 0);
  const deliveryRate = sent > 0 ? Number((((sent - bounced) / sent) * 100).toFixed(2)) : 0;
  const responseRate = sent > 0 ? Number((((hot + warm + cold) / sent) * 100).toFixed(2)) : 0;
  return {
    summary_date: s['Date'],
    total_sent: sent,
    bounced: bounced,
    automated_reply: autoReply,
    hot: hot,
    warm: warm,
    cold: cold,
    delivery_rate: deliveryRate,
    response_rate: responseRate
  };
})()) }}`,
    options: { timeout: 8000 }
  },
  id: 'supa_summary_01',
  name: 'Supabase: Upsert Daily Summary',
  type: 'n8n-nodes-base.httpRequest',
  typeVersion: 4.2,
  position: [5168, 5632],
  retryOnFail: true,
  maxTries: 2,
  waitBetweenTries: 2000,
  onError: 'continueRegularOutput'
};

// Add new nodes
workflow.nodes.push(
  nodeInsertMainMsg,
  nodeUpsertMainLead,
  nodeInsertFollowMsg,
  nodeUpsertFollowLead,
  nodePrepareInbound,
  nodeInsertInboundMsg,
  nodeUpdateInboundLead,
  nodeUpsertSummary
);

// Reposition nodes slightly so the canvas looks clean
const waitMainNode = workflow.nodes.find(n => n.name === 'Wait 60-64s after main email');
if (waitMainNode) waitMainNode.position = [7184, 6112];

const waitFollowNode = workflow.nodes.find(n => n.name === 'Wait 60-64s after follow-up');
if (waitFollowNode) waitFollowNode.position = [7408, 6512];

// Update Wiring:
// A. Main Email Sent:
// Update main sent status -> Supabase: Insert Outbound Email (Main) -> Supabase: Upsert Lead (Main Sent) -> Wait 60-64s after main email
workflow.connections['Update main sent status'] = {
  main: [[{ node: 'Supabase: Insert Outbound Email (Main)', type: 'main', index: 0 }]]
};
workflow.connections['Supabase: Insert Outbound Email (Main)'] = {
  main: [[{ node: 'Supabase: Upsert Lead (Main Sent)', type: 'main', index: 0 }]]
};
workflow.connections['Supabase: Upsert Lead (Main Sent)'] = {
  main: [[{ node: 'Wait 60-64s after main email', type: 'main', index: 0 }]]
};

// B. Follow-up Email Sent:
// Update follow-up sent date -> Supabase: Insert Outbound Email (Follow-up) -> Supabase: Upsert Lead (Follow-up Sent) -> Wait 60-64s after follow-up
workflow.connections['Update follow-up sent date'] = {
  main: [[{ node: 'Supabase: Insert Outbound Email (Follow-up)', type: 'main', index: 0 }]]
};
workflow.connections['Supabase: Insert Outbound Email (Follow-up)'] = {
  main: [[{ node: 'Supabase: Upsert Lead (Follow-up Sent)', type: 'main', index: 0 }]]
};
workflow.connections['Supabase: Upsert Lead (Follow-up Sent)'] = {
  main: [[{ node: 'Wait 60-64s after follow-up', type: 'main', index: 0 }]]
};

// C. Inbound Response:
// Mark row as responded -> Prepare Supabase Inbound Payload -> Supabase: Insert Inbound Message -> Supabase: Update Lead Status (Inbound) -> Read rows for summary
workflow.connections['Mark row as responded'] = {
  main: [[{ node: 'Prepare Supabase Inbound Payload', type: 'main', index: 0 }]]
};
workflow.connections['Prepare Supabase Inbound Payload'] = {
  main: [[{ node: 'Supabase: Insert Inbound Message', type: 'main', index: 0 }]]
};
workflow.connections['Supabase: Insert Inbound Message'] = {
  main: [[{ node: 'Supabase: Update Lead Status (Inbound)', type: 'main', index: 0 }]]
};
workflow.connections['Supabase: Update Lead Status (Inbound)'] = {
  main: [[{ node: 'Read rows for summary', type: 'main', index: 0 }]]
};

// D. Daily Summary:
// Write Summary tab -> Supabase: Upsert Daily Summary
workflow.connections['Write Summary tab'] = {
  main: [[{ node: 'Supabase: Upsert Daily Summary', type: 'main', index: 0 }]]
};

// Write output file
fs.writeFileSync(targetWorkflowPath, JSON.stringify(workflow, null, 2), 'utf8');
console.log('Successfully generated ' + targetWorkflowPath);
console.log('Total nodes: ' + workflow.nodes.length);
