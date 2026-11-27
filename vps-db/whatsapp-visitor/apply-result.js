// Visitor visa chat (081 line): applies the AI's answer. Saves every fact as soon as it is given, keeps track of which
// questions were asked, makes the reply look like a person texting (after the first message: one capital letter at the
// start, no punctuation except "?", no emojis) and builds the Visitor Visa row (saved to Orbit DB, then the ATS).
const inp = $('Load Candidate (Visitor)').item.json;
const now = new Date().toISOString();
const store = $getWorkflowStaticData('global');
store.visitorV2 = store.visitorV2 || {};
const lead = store.visitorV2[inp.senderPhone];
const base = { ...inp }; delete base.agentSystem; delete base.agentInput; delete base.action;

const str = (v, max = 200) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s ? s.slice(0, max) : ''; };
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i;
const cleanEmail = (v) => { const m = String(v ?? '').match(EMAIL_RE); return m ? m[0].toLowerCase().slice(0, 120) : ''; };
const cleanName = (v) => str(v, 80).replace(/[^\p{L}\p{M}\s'.-]/gu, '').trim();
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// texting style: first letter capital, everything else lowercase, only "?" kept (emails and numbers left intact)
function texting(s) {
  let t = String(s || '').replace(/\p{Extended_Pictographic}|️|‍/gu, '');
  const keep = [];
  t = t.replace(EMAIL_RE, (m) => { keep.push(m.toLowerCase()); return '\u0000' + (keep.length - 1) + '\u0000'; });
  t = t.replace(/(\d)[.,:](\d)/g, '$1\u0001$2');            // 12.5, 10:30, 1,000 stay as they are
  t = t.replace(/['’`]/g, '').replace(/[^\p{L}\p{N}\s?\u0000\u0001]/gu, ' ');
  t = t.replace(/\u0001/g, '.').replace(/\s*\?\s*/g, '? ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
  t = t.toLowerCase().replace(/\u0000(\d+)\u0000/g, (m, i) => keep[Number(i)]);
  return t.replace(/\?\s*$/, '?').replace(/^(\p{L})/u, (c) => c.toUpperCase());
}
// the first message: proper capitals and punctuation, only emojis removed
const firstStyle = (s) => String(s || '').replace(/\p{Extended_Pictographic}|️|‍/gu, '').replace(/[ \t]+/g, ' ').trim();

function parseAi(text) {
  let s = String(text || '').replace(/```json|```/gi, '').trim();
  const m = s.match(/\{[\s\S]*\}/); if (m) s = m[0];
  return JSON.parse(s);
}
const HICCUP = 'Sorry something went wrong on my side could you send that again?';
const CLOSING = 'Thanks for sharing the details our migration agent will call you shortly';
const CORE = (x) => ['full_name', 'travel_date', 'nationality', 'visit_purpose', 'trip_funding']
  .concat(x.sponsored === 'yes' ? ['sponsor_relationship', 'sponsor_in_australia'] : []);
const missing = (x) => CORE(x).filter(f => !String(x[f] || '').trim());

function buildRow(lead, a, status) {
  const sponsor = a.sponsored === 'yes'
    ? [a.sponsor_relationship ? 'Relationship: ' + a.sponsor_relationship : '', a.sponsor_in_australia ? 'Lives in Australia: ' + a.sponsor_in_australia : ''].filter(Boolean).join(' | ')
    : '';
  return {
    Timestamp: lead.created_at, Phone: inp.senderPhone, Name: a.full_name || lead.profileName || '', Email: a.email || '',
    Location: a.residence_country || '', Visa_Interested: 'Australian Visitor Visa', Visit_Purpose: a.visit_purpose || '',
    Employment_Status: a.employment_status || '', Travel_Timeline: a.travel_date || '',
    Previous_Application: a.visa_refusal ? 'Refused - ' + a.visa_refusal : '', Australia_Contacts: a.sponsor_in_australia === 'Yes' ? (a.sponsor_relationship || 'Sponsor') + ' in Australia' : '',
    Lead_Source: lead.leadSource || '', Campaign: lead.campaign || '',
    Outcome: status === 'Ended' ? 'Ended - ' + (lead.endReason || 'Applicant stopped') : (status === 'Completed' ? 'Completed - Agent to call' : 'In progress'),
    // Recruiter_Notes is the field the Leads -> ATS mapping already copies into the ATS comments, so the new
    // visitor details travel to the ATS and the sales dashboard through it (each is also saved in its own column)
    Human_Handover_Required: lead.agentReview ? 'Yes' : 'No',
    Recruiter_Notes: [
      a.nationality ? 'Nationality: ' + a.nationality : '', a.trip_funding ? 'Trip funding: ' + a.trip_funding : '',
      sponsor ? 'Sponsor: ' + sponsor : '', a.financial_capacity ? 'Financial capacity: ' + a.financial_capacity : '',
      a.travel_history ? 'Travel history: ' + a.travel_history : '', a.visa_refusal ? 'Visa refusal: ' + a.visa_refusal : '',
      lead.leadClass ? 'Lead: ' + lead.leadClass : '', lead.agentReview ? 'Agent review: ' + (lead.agentReviewReason || 'Yes') : '',
      lead.summary ? 'Summary: ' + lead.summary : ''
    ].filter(Boolean).join(' | ').slice(0, 1500),
    Last_Updated: now, Last_Message: inp.userMessage, Record_Action: 'Updated',
    Nationality: a.nationality || '', Trip_Funding: a.trip_funding || '', Sponsor_Details: sponsor,
    Financial_Capacity: a.financial_capacity || '', Travel_History: a.travel_history || '', Visa_Refusal_History: a.visa_refusal || '',
    Lead_Classification: lead.leadClass || '', Agent_Review_Required: lead.agentReview ? 'Yes' : 'No', Conversation_Summary: lead.summary || ''
  };
}

let ai = null, err = '';
try {
  const out = $('Visitor Agent').item.json;
  const raw = out && out.output != null ? (typeof out.output === 'object' ? JSON.stringify(out.output) : String(out.output)) : '';
  if (!raw) err = String(out?.error?.message || out?.error || 'Empty reply from the AI').slice(0, 300);
  else ai = parseAi(raw);
} catch (e) { err = 'Could not read the AI reply: ' + String(e.message || e).slice(0, 200); }
if (!err && (!ai || typeof ai.reply !== 'string' || !ai.reply.trim())) err = 'AI reply missing';
const STOP_RE = /^\s*(stop|unsubscribe|opt[\s-]?out|remove me|(do not|don'?t) (contact|message) me)[\s.!]*$/i;
if (lead && STOP_RE.test(String(inp.userMessage || ''))) { ai = { reply: 'No problem thank you for your time', updates: {}, asked: [], status: 'ended' }; err = ''; }
if (err || !lead) {
  const l = lead || { created_at: now, answers: {}, leadSource: inp.leadSource || '', campaign: inp.campaign || '' };
  return [{ json: { ...base, replyMessage: HICCUP, aiError: err || 'no record', ...buildRow(l, l.answers || {}, l.status || 'In Progress') } }];
}

// ---- save what this message told us ----
const a = lead.answers;
const u = (ai.updates && typeof ai.updates === 'object') ? ai.updates : {};
const setText = (k, v, max = 200) => { const s = str(v, max); if (s) a[k] = s; };
const name = cleanName(u.full_name); if (name.length >= 2) a.full_name = titleCase(name);
setText('travel_date', u.travel_date, 120);
setText('nationality', u.nationality, 80);
setText('visit_purpose', u.visit_purpose, 150);
setText('trip_funding', u.trip_funding, 150);
if (/^(yes|no)$/i.test(String(u.sponsored || '').trim())) a.sponsored = String(u.sponsored).trim().toLowerCase();
setText('sponsor_relationship', u.sponsor_relationship, 120);
if (/^(yes|no)$/i.test(String(u.sponsor_in_australia || '').trim())) a.sponsor_in_australia = /^y/i.test(u.sponsor_in_australia) ? 'Yes' : 'No';
setText('residence_country', u.residence_country, 80);
setText('employment_status', u.employment_status, 150);
setText('financial_capacity', u.financial_capacity, 250);
setText('travel_history', u.travel_history, 250);
setText('visa_refusal', u.visa_refusal, 250);
const em = cleanEmail(u.email); if (em) a.email = em;

// the questions this reply asks count as asked (a "which country is that?" clarification does not)
const lead2 = lead;
lead2.asked = lead2.asked || {};
const askedBefore = { ...lead2.asked };   // the chat is finished only when nothing could still be asked BEFORE this reply
if (!ai.clarifying) for (const f of (Array.isArray(ai.asked) ? ai.asked : [])) if (CORE(a).includes(f) && !String(a[f] || '').trim()) lead2.asked[f] = (lead2.asked[f] || 0) + 1;
if (inp.isFirst) { for (const f of ['full_name', 'travel_date']) if (!a[f]) lead2.asked[f] = Math.max(lead2.asked[f] || 0, 1); }

if (['Hot', 'Warm'].includes(String(ai.lead_classification || '').trim())) lead.leadClass = String(ai.lead_classification).trim();
if (ai.agent_review === true || a.visa_refusal) { lead.agentReview = true; const r = str(ai.agent_review_reason, 150) || (a.visa_refusal ? 'Previous visa refusal' : ''); if (r) lead.agentReviewReason = r; }
const sm = str(ai.summary, 600); if (sm) lead.summary = sm;

// ---- status and reply ----
let status = lead.status || 'In Progress';
const stillOpen = missing(a).filter(f => (askedBefore[f] || 0) < 2);
let reply = String(ai.reply || '').trim();
if (ai.status === 'ended') { status = 'Ended'; lead.endReason = 'Applicant stopped the chat'; }
else if (status !== 'Ended') {
  if (!stillOpen.length && status !== 'Completed') { status = 'Completed'; if (/\?\s*$/.test(reply) || !/agent/i.test(reply)) reply = CLOSING; }
  else if (stillOpen.length) status = 'In Progress';
}
lead.status = status;
reply = (inp.isFirst ? firstStyle(reply) : texting(reply)).slice(0, 1000) || HICCUP;

lead.chat_history = [...(lead.chat_history || []), { role: 'user', content: inp.userMessage, at: now }, { role: 'assistant', content: reply, at: now }].slice(-24);
lead.last_active = now;
return [{ json: { ...base, replyMessage: reply, ...buildRow(lead, a, status) } }];
