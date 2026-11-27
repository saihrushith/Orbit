// Builds "WhatsApp Visitor Visa (081)": the WhatsApp automation rebuilt on 2026-11-27 for the 081 line only
// (+61 424 035 081, phone number id 1326541553874195). The old "Whatsapp Automation Orbit" (M94UZ6HO7cDzfRg6) is kept,
// switched off, as a reference. Nothing else is in this workflow: no visa menu, no other lines, no follow-ups.
//   node build.js <old workflow.json> <out file>   ->  update_workflow operations (addNode / settings / connections)
// Flow: WhatsApp Trigger -> only the 081 line -> parse -> log to the dashboard (messages) + wait 15 s (debounce, so two
// quick messages are answered once) -> one message at a time -> Load Candidate (what to ask next) -> Visitor Agent (AI)
// -> Apply AI Result (save answers, texting style) -> save the Visitor Visa row (Orbit DB, then Leads -> ATS) -> send the
// reply on WhatsApp -> log it for the dashboard.
const fs = require('fs');
const path = require('path');
const [, , oldFile, outFile] = process.argv;
const old = JSON.parse(fs.readFileSync(oldFile, 'utf8'));
const oldNode = (n) => { const x = old.nodes.find(y => y.name === n); if (!x) throw new Error('No node ' + n); return x; };
const here = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const LINE = '1326541553874195';
const PG = { postgres: { id: 'OjaCgTrMLtNRd2ca', name: 'Orbit DB' } };
const Q = "(s => { const d = String(s).split(\"'\").join(\"''\"); return (String(s).includes('$') || String(s).includes('\\\\')) ? \"U&'\" + d.split('\\\\').join('\\\\\\\\').split('$').join('\\\\0024') + \"'\" : \"'\" + d + \"'\"; })";

const COLUMNS = ['Timestamp', 'Phone', 'Name', 'Email', 'Location', 'Visa_Interested', 'Visit_Purpose', 'Employment_Status', 'Travel_Timeline',
  'Previous_Application', 'Australia_Contacts', 'Lead_Source', 'Campaign', 'Outcome', 'Human_Handover_Required', 'Recruiter_Notes',
  'Last_Updated', 'Last_Message', 'Record_Action', 'Nationality', 'Trip_Funding', 'Sponsor_Details', 'Financial_Capacity', 'Travel_History',
  'Visa_Refusal_History', 'Lead_Classification', 'Agent_Review_Required', 'Conversation_Summary', 'Passport_Status'];
// One query, run as one transaction:
//  1. save this person's chat state (public.visitor_chat_state);
//  2. a returning lead keeps their old rows and gets NEW ones at the bottom: a new Visitor Visa row and a new ATS row
//     (same defaults Leads -> ATS uses; the ATS insert trigger gives it a new task). Leads -> ATS then fills that newest
//     ATS row's comments (it reads the ATS newest first, and its "Merge duplicate ATS rows" step is switched off).
//     Every other save updates only the newest Visitor Visa row of the phone (lead-insert.sql).
const PH = "String($json.Phone).replace(/[^0-9]/g, '')";
const ROW = Q + "(JSON.stringify({" + COLUMNS.map(c => `"${c}": ($json.${c}) ?? ''`).join(', ') + "}))";
const newAts = "\"INSERT INTO public.ats (\\\"Date\\\", \\\"Full Name\\\", \\\"Email\\\", \\\"AlternateEmail\\\", \\\"PhoneNumber\\\", \\\"Region\\\", \\\"Position\\\", \\\"References\\\", \\\"Status\\\", \\\"New Comments\\\") VALUES ('\" + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date()) + \"', \" + " +
  Q + "($json.Name || '') + \", \" + " + Q + "($json.Email || '') + \", 'mkleads@gmail.com', '+\" + " + PH + " + \"', 'Australia', 'Visitor Visa', 'Migration Leads', 'Sourced', ''); \"";
const saveQuery = "{{ \"INSERT INTO public.visitor_chat_state (phone, state, updated_at) VALUES ('\" + " + PH + " + \"', \" + " + Q + "(JSON.stringify($json.chatState || {})) + \"::jsonb, now()) ON CONFLICT (phone) DO UPDATE SET state = EXCLUDED.state, updated_at = now(); \" + " +
  "($json.returningLead ? " + newAts + " + \"SELECT public.orbit_lead_insert('visitor_visa', \" : \"SELECT public.orbit_lead_save_latest('visitor_visa', \") + " + ROW + " + \"::jsonb)\" }}";
if (require.main === module && process.argv.includes('--save-query')) { console.log(JSON.stringify(saveQuery)); process.exit(0); }

const merge = oldNode('Debounce Merge (B2)').parameters.jsCode
  .replace('// Flow: Wait 7s', '// Flow: Wait 15s').replace('const GAP_MS=5500;', 'const GAP_MS=15000;   // messages up to 15 s apart are one burst (e.g. the name, then the travel date)');
if (!merge.includes('GAP_MS=15000')) throw new Error('debounce gap not changed');

const nodes = [
  { name: 'WhatsApp Trigger', type: 'n8n-nodes-base.whatsAppTrigger', typeVersion: 1, position: [0, 300], credentials: { whatsAppTriggerApi: { id: 'VeNQTnYrk74gcyJV', name: 'WhatsApp OAuth account' } }, parameters: { updates: ['messages'], options: {} } },
  { name: 'Only the 081 line', type: 'n8n-nodes-base.if', typeVersion: 2, position: [220, 300], parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 1 }, conditions: [{ id: 'line-081', leftValue: "={{ String($json.metadata?.phone_number_id || $json.body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id || $json.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id || '') }}", rightValue: LINE, operator: { type: 'string', operation: 'equals' } }], combinator: 'and' }, options: {} } },
  { name: 'Parse Messages', type: 'n8n-nodes-base.code', typeVersion: 2, position: [440, 300], parameters: { jsCode: oldNode('Parse Messages (B2)').parameters.jsCode } },
  { name: 'Log Inbound', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position: [660, 140], credentials: PG, parameters: { ...oldNode('Supabase: Log Inbound (Line 2)').parameters } },
  { name: 'Debounce Wait', type: 'n8n-nodes-base.wait', typeVersion: 1.1, position: [660, 300], parameters: { amount: 15 } },
  { name: 'Debounce: Last Reply', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position: [880, 300], credentials: PG, parameters: { ...oldNode('Debounce: Last Reply (B2)').parameters, query: oldNode('Debounce: Last Reply (B2)').parameters.query.split("$('Debounce Wait (B2)')").join("$('Debounce Wait')") } },
  { name: 'Debounce: Recent Messages', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position: [1100, 300], credentials: PG, parameters: { ...oldNode('Debounce: Recent Messages (B2)').parameters, query: oldNode('Debounce: Recent Messages (B2)').parameters.query.split("$('Debounce Wait (B2)')").join("$('Debounce Wait')") } },
  { name: 'Debounce Merge', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1320, 300], parameters: { jsCode: merge.split("$('Debounce Wait (B2)')").join("$('Debounce Wait')").split("$('Debounce: Last Reply (B2)')").join("$('Debounce: Last Reply')") } },
  { name: 'One Message at a Time (B2)', type: 'n8n-nodes-base.splitInBatches', typeVersion: 3, position: [1540, 300], parameters: { options: {} } },
  { name: 'Load Candidate (Visitor)', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1760, 380], parameters: { jsCode: here('load-candidate.js') } },
  { name: 'Ignore? (Visitor)', type: 'n8n-nodes-base.if', typeVersion: 2, position: [1980, 380], parameters: { ...oldNode('Ignore? (Visitor)').parameters } },
  { name: 'Visitor Agent', type: '@n8n/n8n-nodes-langchain.agent', typeVersion: 1.7, position: [2200, 460], parameters: { promptType: 'define', text: '={{ $json.agentInput }}', options: { systemMessage: '={{ $json.agentSystem }}' } } },
  { name: 'Visitor Chat Model', type: '@n8n/n8n-nodes-langchain.lmChatOpenAi', typeVersion: 1.2, position: [2200, 660], credentials: { openAiApi: { id: 'S6TsaKGcmP4qOT52', name: 'OpenAI account' } }, parameters: { ...oldNode('Visitor Chat Model').parameters } },
  { name: 'Apply AI Result (Visitor)', type: 'n8n-nodes-base.code', typeVersion: 2, position: [2420, 460], parameters: { jsCode: here('apply-result.js') } },
  { name: 'Save Visitor Visa row', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position: [2640, 460], credentials: PG, parameters: { operation: 'executeQuery', query: saveQuery, options: {} } },
  { name: 'WhatsApp: Send Reply (Visitor)', type: 'n8n-nodes-base.whatsApp', typeVersion: 1, position: [2860, 460], credentials: { whatsAppApi: { id: '95Ee1Z271w6ixyWB', name: 'WhatsApp account' } }, parameters: { operation: 'send', phoneNumberId: "={{ $('Apply AI Result (Visitor)').first().json.businessPhoneNumberId || '" + LINE + "' }}", recipientPhoneNumber: "={{ $('Apply AI Result (Visitor)').first().json.senderPhone }}", textBody: "={{ $('Apply AI Result (Visitor)').first().json.replyMessage }}", additionalFields: {} } },
  { name: 'Confirm Delivery (Visitor)', type: 'n8n-nodes-base.code', typeVersion: 2, position: [3080, 380], parameters: { jsCode: "return [{ json: { delivered: !!$json.messages?.[0]?.id } }];" } },
  { name: 'Log Outbound (Visitor)', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position: [3080, 560], credentials: PG, parameters: { ...oldNode('Supabase: Log Outbound (Visitor)').parameters } },
  { name: 'Log Failed (Visitor)', type: 'n8n-nodes-base.postgres', typeVersion: 2.5, position: [3080, 740], credentials: PG, parameters: { ...oldNode('Supabase: Log Failed (Visitor)').parameters } }
];
const settings = [
  ['Log Inbound', { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 5, waitBetweenTries: 3000 }],
  ['Debounce: Last Reply', { onError: 'continueRegularOutput', alwaysOutputData: true, executeOnce: true, retryOnFail: true, maxTries: 5, waitBetweenTries: 3000 }],
  ['Debounce: Recent Messages', { onError: 'continueRegularOutput', alwaysOutputData: true, executeOnce: true, retryOnFail: true, maxTries: 5, waitBetweenTries: 3000 }],
  ['Visitor Agent', { onError: 'continueErrorOutput', retryOnFail: true, maxTries: 3, waitBetweenTries: 1500 }],
  ['Save Visitor Visa row', { onError: 'continueErrorOutput', retryOnFail: true, maxTries: 3, waitBetweenTries: 2000 }],
  ['WhatsApp: Send Reply (Visitor)', { onError: 'continueErrorOutput' }],
  ['Log Outbound (Visitor)', { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 5, waitBetweenTries: 3000 }],
  ['Log Failed (Visitor)', { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 5, waitBetweenTries: 3000 }]
];
const C = (source, target, sourceIndex = 0, connectionType) => ({ type: 'addConnection', source, target, sourceIndex, targetIndex: 0, ...(connectionType ? { connectionType } : {}) });
const connections = [
  C('WhatsApp Trigger', 'Only the 081 line'), C('Only the 081 line', 'Parse Messages'),
  C('Parse Messages', 'Log Inbound'), C('Parse Messages', 'Debounce Wait'),
  C('Debounce Wait', 'Debounce: Last Reply'), C('Debounce: Last Reply', 'Debounce: Recent Messages'), C('Debounce: Recent Messages', 'Debounce Merge'),
  C('Debounce Merge', 'One Message at a Time (B2)'), C('One Message at a Time (B2)', 'Load Candidate (Visitor)', 1),
  C('Load Candidate (Visitor)', 'Ignore? (Visitor)'), C('Ignore? (Visitor)', 'One Message at a Time (B2)', 0), C('Ignore? (Visitor)', 'Visitor Agent', 1),
  C('Visitor Chat Model', 'Visitor Agent', 0, 'ai_languageModel'),
  C('Visitor Agent', 'Apply AI Result (Visitor)', 0), C('Visitor Agent', 'Apply AI Result (Visitor)', 1),
  C('Apply AI Result (Visitor)', 'Save Visitor Visa row'),
  C('Save Visitor Visa row', 'WhatsApp: Send Reply (Visitor)', 0), C('Save Visitor Visa row', 'WhatsApp: Send Reply (Visitor)', 1),
  C('WhatsApp: Send Reply (Visitor)', 'Confirm Delivery (Visitor)', 0), C('WhatsApp: Send Reply (Visitor)', 'Log Outbound (Visitor)', 0),
  C('WhatsApp: Send Reply (Visitor)', 'One Message at a Time (B2)', 1), C('WhatsApp: Send Reply (Visitor)', 'Log Failed (Visitor)', 1),
  C('Confirm Delivery (Visitor)', 'One Message at a Time (B2)')
];
const ops = [
  ...nodes.map(node => ({ type: 'addNode', node })),
  ...settings.map(([nodeName, s]) => ({ type: 'setNodeSettings', nodeName, settings: s })),
  ...connections,
  { type: 'removeNode', nodeName: 'Stub' }
];
fs.writeFileSync(outFile, JSON.stringify(ops));
console.log(ops.length, 'operations,', JSON.stringify(ops).length, 'characters');
