// Visitor visa chat (081 line): saves what the person said and picks the next question. The questions and their wording
// are fixed here, so the chat never repeats itself and never says "thanks": whatever the person replies to a question is
// its answer (stored as they said it if the AI could not read it), and the next missing question is asked.
// A question left unanswered (e.g. the travel time when they only gave their name, or one answered with a question
// or an unrelated detail) is asked once more at the end, just before the closing message. Replies after the
// greeting: one capital letter at the start, no punctuation except "?", no emojis. Builds the Visitor Visa row.
const inp = $('Load Candidate (Visitor)').item.json;
const now = new Date().toISOString();
const lead = inp.chatState;   // written back to public.visitor_chat_state by the save node
const base = { ...inp }; delete base.agentSystem; delete base.agentInput; delete base.action; delete base.chatState;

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
function parseAi(text) {
  let s = String(text || '').replace(/```json|```/gi, '').trim();
  const m = s.match(/\{[\s\S]*\}/); if (m) s = m[0];
  return JSON.parse(s);
}

const ORDER = ['full_name', 'travel_date', 'nationality', 'passport_status', 'trip_funding'];
const QUESTION = {
  full_name: 'What is your name?',
  travel_date: 'When are you planning to visit Australia?',
  nationality: 'What is your nationality?',
  passport_status: 'Do you have a valid passport?',
  trip_funding: 'Who will sponsor your trip?'
};
// numbered choices sent on their own lines under the question (kept as written, not run through the texting style);
// a reply that is just the number ("1", "2.", "3)") picks that choice
const OPTIONS = { trip_funding: ['Self', 'Family', 'Sponsor in Australia'] };
const withOptions = (f, text) => [text].concat((OPTIONS[f] || []).map((o, i) => `${i + 1}. ${o}`)).join('\n');
const optionByNumber = (f, text) => { const m = String(text || '').match(/^\s*(\d)\s*[.)]?\s*$/); return m && OPTIONS[f] ? (OPTIONS[f][Number(m[1]) - 1] || '') : ''; };
const GREETING = 'Hi, welcome to Orbit Migration Advisory.';
const CLOSING = 'Thank you for the information our migration agent will call you shortly';
const STOPPED = 'No problem thank you for your time';

function buildRow(lead, a, status) {
  const sponsor = [a.sponsor_relationship ? 'Relationship: ' + a.sponsor_relationship : '', a.sponsor_in_australia ? 'Lives in Australia: ' + a.sponsor_in_australia : ''].filter(Boolean).join(' | ');
  return {
    Timestamp: lead.created_at, Phone: inp.senderPhone, Name: a.full_name || '', Email: a.email || '',
    Location: a.residence_country || '', Visa_Interested: 'Australian Visitor Visa', Visit_Purpose: a.visit_purpose || '',
    Employment_Status: a.employment_status || '', Travel_Timeline: a.travel_date || '', Passport_Status: a.passport_status || '',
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

// ---- read the AI (if it failed, the chat still goes on: the reply is stored as said) ----
let ai = {};
try {
  const out = $('Visitor Agent').item.json;
  const raw = out && out.output != null ? (typeof out.output === 'object' ? JSON.stringify(out.output) : String(out.output)) : '';
  if (raw) ai = parseAi(raw) || {};
} catch (e) { ai = {}; }
if (inp.isReset) ai = {};
const msg = inp.isReset ? '' : str(inp.userMessage, 500);
const STOP_RE = /^\s*(stop|unsubscribe|opt[\s-]?out|remove me|(do not|don'?t) (contact|message) me)[\s.!]*$/i;
const stopped = !!msg && (STOP_RE.test(msg) || ai.stop === true);
const isQuestion = !!msg && (ai.is_question === true || /\?\s*$/.test(msg));

// ---- save what this message told us ----
const a = lead.answers = lead.answers || {};
lead.asked = lead.asked || {};
const pending = Array.isArray(lead.pending) ? lead.pending : [];
// a number answering a question with choices is that choice ("1" to who will sponsor = Self); the AI's reading of a bare
// number is ignored then (it could take "3" for a travel time)
const pick = msg && pending.length === 1 ? optionByNumber(pending[0], msg) : '';
const u = pick ? {} : ((ai.updates && typeof ai.updates === 'object') ? ai.updates : {});
const hadName = !!a.full_name;
const setText = (k, v, max = 200) => { const s = str(v, max); if (s) a[k] = s; };
const nm = cleanName(u.full_name); if (nm.length >= 2) a.full_name = titleCase(nm);
setText('travel_date', u.travel_date, 120);
setText('nationality', u.nationality, 80);
setText('visit_purpose', u.visit_purpose, 150);
setText('passport_status', u.passport_status, 80);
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
if (!a.trip_funding && (u.sponsor_relationship || a.sponsored === 'no')) a.trip_funding = a.sponsored === 'no' ? 'Self' : str(u.sponsor_relationship, 150);   // "my son" answers who pays
if (pick) a[pending[0]] = pick;
// whatever they replied to our question is its answer, so it is never asked again
if (msg && !isQuestion && !stopped) {
  const open = pending.filter(f => !a[f]);
  // only when the AI found nothing in the reply and did not say it was about something else (then it is asked again
  // at the end): "next month" to the nationality question becomes the travel date, never the nationality
  if (pending.length === 1 && open.length === 1 && ai.answers_just_asked !== false && !Object.keys(u).length) {
    const f = open[0];
    if (f === 'full_name') { const n = cleanName(msg); if (n) a.full_name = titleCase(n); } else a[f] = str(msg, 150);
  } else if (open.length === 2 && !Object.keys(u).length && msg.split(/\s+/).length <= 4) {
    const n = cleanName(msg); if (n) a.full_name = titleCase(n);   // greeting answered with just a name
  }
}

if (['Hot', 'Warm'].includes(String(ai.lead_classification || '').trim())) lead.leadClass = String(ai.lead_classification).trim();
if (ai.agent_review === true || a.visa_refusal) { lead.agentReview = true; const r = str(ai.agent_review_reason, 150) || (a.visa_refusal ? 'Previous visa refusal' : ''); if (r) lead.agentReviewReason = r; }
const sm = str(ai.summary, 600); if (sm) lead.summary = sm;

// ---- next question (each once; one answered with a question is asked once more at the end) ----
const missing = ORDER.filter(f => !String(a[f] || '').trim());
const firstRound = missing.filter(f => (lead.asked[f] || 0) < 1);
// never the question just asked: an unanswered one waits for the end
const next = firstRound.length ? firstRound[0] : missing.find(f => (lead.asked[f] || 0) < 2 && !pending.includes(f));
const answer = isQuestion ? texting(str(ai.answer, 400)) : '';
const parts = [];
let status = lead.status || 'In Progress';

if (stopped) {
  status = 'Ended'; lead.endReason = 'Applicant stopped the chat'; lead.pending = []; parts.push(STOPPED);
} else if (inp.isFirst) {
  // the greeting asks the name and the travel time together (only the ones not already given)
  const ask = ['full_name', 'travel_date'].filter(f => !a[f]);
  if (ask.length === 2) parts.push(GREETING + ' What is your name and when are you planning to visit Australia?');
  else if (ask.length === 1) parts.push(GREETING + ' ' + QUESTION[ask[0]]);
  else if (next) { parts.push(withOptions(next, GREETING + ' ' + QUESTION[next])); lead.asked[next] = (lead.asked[next] || 0) + 1; }
  else parts.push(GREETING + ' ' + CLOSING + '.');
  for (const f of ask) lead.asked[f] = (lead.asked[f] || 0) + 1;   // a part left unanswered is asked again at the end
  lead.pending = ask.length ? ask : (next ? [next] : []);
  if (!ask.length && !next) status = 'Completed';
} else {
  if (answer) parts.push(answer);
  if (status === 'Completed' || status === 'Ended') { parts.push('Our migration agent will call you shortly'); lead.pending = []; }
  else if (next) { parts.push(withOptions(next, texting((!hadName && a.full_name ? 'Nice meeting you ' + a.full_name + ' ' : '') + QUESTION[next]))); lead.asked[next] = (lead.asked[next] || 0) + 1; lead.pending = [next]; }
  else { parts.push(CLOSING); status = 'Completed'; lead.pending = []; }
}
lead.status = status;
const reply = parts.filter(Boolean).join('\n').slice(0, 1000);

lead.chat_history = [...(lead.chat_history || []), { role: 'user', content: inp.userMessage, at: now }, { role: 'assistant', content: reply, at: now }].slice(-24);
lead.last_active = now;
return [{ json: { ...base, replyMessage: reply, chatState: lead, ...buildRow(lead, a, status) } }];
