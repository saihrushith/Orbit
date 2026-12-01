// Visitor visa chat (081 line): saves what the person said and sends the reply. The intake questions are fixed text, same
// words and same order every time (user, 2026-11-28); the AI only reads the answers and writes answers to company questions
// (about_us) and the "regarding <it> our migration expert will talk with you on a call" line once every detail is in.
// Questions asked before every detail is in get "before I explain that I have a few questions for you..." and the same question again.
// The greeting, the closing line and the 1/2/3 options for who pays are fixed here. Builds the Visitor Visa row.
const inp = $('Load Candidate (Visitor)').item.json;
const now = new Date().toISOString();
const lead = inp.chatState;   // written back to public.visitor_chat_state by the save node
const base = { ...inp }; delete base.agentSystem; delete base.agentInput; delete base.action; delete base.chatState;

const str = (v, max = 200) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s ? s.slice(0, max) : ''; };
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i;
const cleanEmail = (v) => { const m = String(v ?? '').match(EMAIL_RE); return m ? m[0].toLowerCase().slice(0, 120) : ''; };
// placeholders Parse Messages writes for a voice note, photo, file or sticker: never an answer (once saved "Unsupportedmessage" as a name)
const NON_TEXT = /\[(UNSUPPORTED_MESSAGE|STICKER)\]/gi;
const cleanName = (v) => { const n = str(String(v ?? '').replace(NON_TEXT, ' '), 80).replace(/[^\p{L}\p{M}\s'.-]/gu, '').trim(); return /^(unsupported\s*message|sticker)$/i.test(n) ? '' : n; };
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

function parseAi(text) {
  let s = String(text || '').replace(/```json|```/gi, '').trim();
  const m = s.match(/\{[\s\S]*\}/); if (m) s = m[0];
  return JSON.parse(s);
}

const ORDER = ['full_name', 'travel_date', 'nationality', 'passport_status', 'trip_funding'];
// the questions never change (user, 2026-11-28: "dont reframe the questions ask same questions"): same words, same order,
// and a question re-asked goes out word for word. The bot is Shelly Rose from Orbit Migration Advisory.
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const QUESTION = {
  full_name: 'What is your name?', travel_date: 'When are you planning to visit Australia?', nationality: 'What is your nationality?',
  passport_status: 'Do you have a valid passport?', trip_funding: 'Who will sponsor your trip?'
};
// any question while details are still missing (fees, work, documents, anything off track) is held back politely, then the
// same question again; questions about the company or Shelly herself are answered (ai.about_us)
// (user 2026-11-28: "mention what they are asking and customize that message everytime"): the line names their topic
// (ai.topic, else a guess from the words) and never uses the same wording twice in a row
const DEFER_LINES = [
  (t) => 'Before I explain about ' + t + ' I have a few questions for you then we can talk about it',
  (t) => 'I will tell you about ' + t + ' but first I need a few details from you',
  (t) => 'We can talk about ' + t + ' once I get a few details from you',
  (t) => 'Let me get a few details from you first then I will come to ' + t
];
function guessTopic(text) {
  const s = String(text || '').toLowerCase();
  if (/price|pricing|fee|cost|charge|how much|amount|money/.test(s)) return 'the pricing';
  if (/how long|processing|time take|takes time/.test(s)) return 'the processing time';
  if (/work|job|salon|employ/.test(s)) return 'working in Australia';
  if (/document|papers|checklist/.test(s)) return 'the documents';
  if (/chance|eligib|approv|reject|refus/.test(s)) return 'your chances';
  return 'that';
}
function deferLine(topic, rawText) {
  let t = String(topic || '').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  if (!t || /^(that|it|this)$/i.test(t)) t = guessTopic(rawText);
  const last = Number.isInteger(lead.deferIdx) ? lead.deferIdx : -1;
  let i = Math.floor(Math.random() * DEFER_LINES.length);
  if (i === last) i = (i + 1) % DEFER_LINES.length;
  lead.deferIdx = i;
  return DEFER_LINES[i](t);
}
// numbered choices sent on their own lines under the question (kept as written, not run through the texting style);
// a reply that is just the number ("1", "2.", "3)") picks that choice
const OPTIONS = { trip_funding: ['Self', 'Family', 'Sponsor in Australia'] };
const withOptions = (f, text) => [text].concat((OPTIONS[f] || []).map((o, i) => `${i + 1}. ${o}`)).join('\n');
const optionByNumber = (f, text) => { const m = String(text || '').match(/^\s*(\d)\s*[.)]?\s*$/); return m && OPTIONS[f] ? (OPTIONS[f][Number(m[1]) - 1] || '') : ''; };
const GREETING = 'Hi I am Shelly Rose from Orbit Migration Advisory';
const GREET_ASK = 'What is your name and when are you planning to visit Australia?';
const CLOSING = 'Thank you for the information our migration expert will call you shortly';
const STOPPED = pickOne(['No problem thank you for your time', 'No worries take care', 'Sure I will not message you again take care']);
const AFTER_CLOSE = pickOne(['Our migration expert will call you shortly', 'Our expert will be in touch soon', 'You will get a call from our migration expert soon']);
const CALLS_LINE = /migration (agent|expert) (will|can)|be in touch|get a call/i;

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
const rawMsg = String(inp.userMessage || '');
// only a voice note / photo / file / sticker: nothing is saved from it and the person is asked to type instead
const nonText = !inp.isReset && /\[(UNSUPPORTED_MESSAGE|STICKER)\]/i.test(rawMsg) && !rawMsg.replace(NON_TEXT, '').trim();
if (nonText) ai = {};
const msg = (inp.isReset || nonText) ? '' : str(rawMsg.replace(NON_TEXT, ' '), 500);
const STOP_RE = /^\s*(stop|unsubscribe|opt[\s-]?out|remove me|(do not|don'?t) (contact|message) me)[\s.!]*$/i;
const stopped = !!msg && (STOP_RE.test(msg) || ai.stop === true);
// a question also counts when it sits on one line of a burst next to an answer ("what are your pricing details" + "indian"),
// even without a "?": any line that opens like a question or asks about price / fees / cost
const ASK_LINE = /^\s*(what|wt|how|why|where|which|can|could|is|are|r|do|does|will|would|tell me|i want to know|pls tell|please tell)\b|\b(price|pricing|fee|fees|cost|charges?|how much|how long|processing time)\b/i;
const asksLine = String(rawMsg).replace(NON_TEXT, ' ').split(/\n+/).some(l => l.trim() && (/\?/.test(l) || ASK_LINE.test(l)));
// the ad's pre-filled opener ("Hello! Can I get more info on this?") is a plain hello, not a question: it gets the greeting
// and the first question only, never a hold-back line (user 2026-12-01)
const AD_OPENER = /^\s*((hi|hello|hey)( there)?[\s!.,]*)?((can|could|may) i (get|have|know) (some )?(more )?(info|information|details)( on| about| for)? (this|it|that)|i (want|would like|d like) (to know )?(some )?(more )?(info|information|details)( on| about| for)? (this|it|that)|(tell me |send me )?more (info|information|details)( please| pls)?)[\s?.!]*$/i;
const adOpener = AD_OPENER.test(String(rawMsg).trim());
const isQuestion = !!msg && !adOpener && (ai.is_question === true || asksLine);

// ---- save what this message told us ----
const a = lead.answers = lead.answers || {};
const before = { ...a };
lead.asked = lead.asked || {};
const pending = Array.isArray(lead.pending) ? lead.pending : [];
// a number answering a question with choices is that choice ("1" to who will sponsor = Self); the AI's reading of a bare
// number is ignored then (it could take "3" for a travel time)
const pick = msg && pending.length === 1 ? optionByNumber(pending[0], msg) : '';
const u = pick ? {} : ((ai.updates && typeof ai.updates === 'object') ? ai.updates : {});
const hadName = !!a.full_name;
// Value checks (100-chat test, 2026-11-28): a bare yes/no is never who pays, a name, a country or a date; a bare number
// is only ever an option pick; a passport answer must be about the passport ("July" or "1" once landed there).
const YESNO = /^\s*(ye+s+|yeah+|yep|yup+|ya+|y|ha+n?|haa+n|ji+|ji haan|si|s\u00ed|sure|ok yes|of\s?course|ofcourse|correct|oui|sim|evet|ja|da|\u0646\u0639\u0645|\u0627\u064a\u0648\u0647|no|nope|nah|nahi|na|non|nao|n\u00e3o|hayir|nein|\u0644\u0627)\s*[.!\u{1f44d}]*\s*$/iu;
const isNo = (s) => /^\s*(no|nope|nah|nahi|na|non|nao|n\u00e3o|hayir|nein|\u0644\u0627)(\s|$|[.!])/iu.test(s);
const BARE_NUM = /^\s*\d+\s*[.)]?\s*$/;
const PASSPORT_OK = /(yes|no|valid|expir|renew|appl|lost|pass|have|got|ready|process|haan|ji|si\b|nahi|maybe|not sure|idk)/i;
const fits = (k, v) => {
  const s = String(v ?? '').trim();
  if (!s || BARE_NUM.test(s)) return false;
  if (k === 'passport_status') return PASSPORT_OK.test(s);
  if (['trip_funding', 'travel_date', 'nationality', 'full_name'].includes(k)) return !YESNO.test(s);
  return true;
};
const setText = (k, v, max = 200) => { const s = str(v, max); if (s && fits(k, s)) a[k] = s; };
// words that are never a name (once "this is a scam" became the name "This")
const NOT_NAME = new Set(['this', 'that', 'is', 'a', 'an', 'the', 'it', 'ok', 'okay', 'yes', 'no', 'hi', 'hello', 'hey', 'hmm', 'maybe', 'idk',
  'sure', 'thanks', 'thank', 'you', 'whatever', 'scam', 'fake', 'who', 'what', 'why', 'how', 'please', 'later', 'not', 'i', 'me', 'my', 'am',
  'want', 'need', 'job', 'work', 'visa', 'info', 'more', 'good', 'fine', 'bye', 'stop', 'and', 'or', 'next', 'month', 'year', 'soon']);
const nameLike = (s) => { const w = cleanName(s).toLowerCase().split(/\s+/).filter(Boolean); return w.length > 0 && w.length <= 4 && !w.some(x => NOT_NAME.has(x)); };
const nm = cleanName(u.full_name); if (nm.length >= 2 && nameLike(nm)) a.full_name = titleCase(nm);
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
if (msg && !isQuestion && !stopped && ai.wants_work !== true) {   // a work request is never an answer
  const open = pending.filter(f => !a[f]);
  // only when the AI found nothing in the reply and did not say it was about something else (then it is asked again
  // at the end): "next month" to the nationality question becomes the travel date, never the nationality
  if (pending.length === 1 && open.length === 1 && ai.answers_just_asked !== false && !Object.keys(u).length) {
    const f = open[0];
    if (f === 'full_name') { if (nameLike(msg)) a.full_name = titleCase(cleanName(msg)); } else if (fits(f, msg)) a[f] = str(msg, 150);
  } else if (open.length === 2 && !Object.keys(u).length && nameLike(msg)) {
    a.full_name = titleCase(cleanName(msg));   // greeting answered with just a name
  }
}
// a bare yes/no (also one line of a burst such as "Haaa" + "what about ur company") answers the passport question
// when that is still open (asked now or earlier), whatever was asked last
const yesLine = msg && !stopped ? String(rawMsg).split(/\n+/).map(l => l.trim()).find(l => YESNO.test(l)) : '';
if (yesLine && !a.passport_status && (pending.includes('passport_status') || (lead.asked.passport_status || 0) > 0)) a.passport_status = isNo(yesLine) ? 'No' : 'Yes';

if (['Hot', 'Warm'].includes(String(ai.lead_classification || '').trim())) lead.leadClass = String(ai.lead_classification).trim();
if (ai.agent_review === true || a.visa_refusal) { lead.agentReview = true; const r = str(ai.agent_review_reason, 150) || (a.visa_refusal ? 'Previous visa refusal' : ''); if (r) lead.agentReviewReason = r; }
const sm = str(ai.summary, 600); if (sm) lead.summary = sm;

// ---- next question (each once; one answered with a question is asked once more at the end) ----
const missing = ORDER.filter(f => !String(a[f] || '').trim());
const firstRound = missing.filter(f => (lead.asked[f] || 0) < 1);
// never the question just asked: an unanswered one waits for the end
// the question just asked may go again right away only when this reply answered a different one ("who pays?" ->
// "yes" for the passport): then asking it again is not a repeat, it simply was not answered yet
const answeredOther = ORDER.some(f => !String(before[f] || '').trim() && String(a[f] || '').trim() && !pending.includes(f));
const blocked = (f) => pending.includes(f) && !answeredOther && !isQuestion;
// off track = THIS message asks us something instead of answering (user 2026-11-28: 'next month' and 'indian' got the
// 'before I explain' line because the AI kept flagging work from earlier in the chat). A message that answered a question
// still gets it when it also asks something (is_question / a question line); only a stale wants_work flag is ignored then.
const answeredNow = ORDER.some(f => !String(before[f] || '').trim() && String(a[f] || '').trim());
const offTrack = isQuestion || (!answeredNow && !adOpener && ai.wants_work === true);
// a question they skipped to ask us something is asked again, word for word; that repeat does not use up one of its two
// tries (so the details still all get collected), up to three repeats per question
lead.held = lead.held || {};
const reask = offTrack ? pending.filter(f => missing.includes(f) && (lead.held[f] || 0) < 3) : [];
const next = reask[0] || (firstRound.length ? firstRound[0] : missing.find(f => (lead.asked[f] || 0) < 2 && !blocked(f)));
// ---- the reply: the AI's own words (listening, texting tone) whenever they stay inside the rules below ----
const clean = (s) => String(s || '').replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '').replace(/!{2,}/g, '!')
  .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 700);
const aiReply = clean(ai.reply);
const answer = isQuestion ? clean(ai.answer).slice(0, 400) : '';
const asking = String(ai.asking || '').trim();
if (ai.wants_work === true) lead.mode = 'work';
const nice = !hadName && a.full_name ? 'Nice meeting you ' + a.full_name.split(' ')[0] + '. ' : '';
const parts = [];
let status = lead.status || 'In Progress';
const markAsked = (f) => { lead.asked[f] = (lead.asked[f] || 0) + 1; lead.pending = [f]; };
function respond() {
  if (status === 'Completed' || status === 'Ended') {   // chat already closed: a short friendly reply, nothing asked
    // a one-word reaction alone ("Nice") reads like a bot: then the fixed line goes with it
    const short = aiReply && aiReply.split(/\s+/).length < 3;
    parts.push(answer ? answer : (aiReply && asking === '' && !short ? aiReply : AFTER_CLOSE)); lead.pending = []; return;
  }
  const about = ai.about_us === true && answer;
  if (!next) {   // every detail is in: their question gets "regarding <it> our migration expert will talk with you on a call", then the closing
    if (offTrack) parts.push(answer || 'Regarding that our migration expert will talk with you on a call');
    if (!CALLS_LINE.test(parts.join(' '))) parts.push(CLOSING);
    status = 'Completed'; lead.pending = []; return;
  }
  if (offTrack) parts.push(about || deferLine(ai.topic, rawMsg));
  if (reask.length) {   // the same question(s) again, word for word
    for (const f of reask) lead.held[f] = (lead.held[f] || 0) + 1;
    lead.pending = reask;
    parts.push(reask.length === 2 ? GREET_ASK : withOptions(reask[0], nice + QUESTION[reask[0]])); return;
  }
  parts.push(withOptions(next, nice + QUESTION[next]));
  markAsked(next);
}

if (nonText && !inp.isFirst && status !== 'Completed' && status !== 'Ended') {
  parts.push("Sorry, I can only read text messages here. Could you type it out for me?");
} else if (stopped) {
  status = 'Ended'; lead.endReason = 'Applicant stopped the chat'; lead.pending = []; parts.push(STOPPED);
} else if (inp.isFirst) {
  // the greeting asks the name and the travel time together (only the ones not already given); a real question in the
  // first message is answered right after "Hi, welcome to Orbit Migration Advisory."
  const ask = ['full_name', 'travel_date'].filter(f => !a[f]);
  let q;
  if (ask.length === 2) q = GREET_ASK;
  else if (ask.length === 1) q = QUESTION[ask[0]];
  else if (next) { q = withOptions(next, QUESTION[next]); lead.asked[next] = (lead.asked[next] || 0) + 1; }
  else q = CLOSING + '.';
  const lead1 = ai.about_us === true && answer ? answer : (offTrack && q !== CLOSING + '.' ? deferLine(ai.topic, rawMsg) : '');
  // greeting, the answer or hold-back line, and the question go out as separate messages (user 2026-11-30)
  if (lead1) parts.push(GREETING, lead1, q); else parts.push(GREETING + ' ' + q);
  for (const f of ask) lead.asked[f] = (lead.asked[f] || 0) + 1;   // a part left unanswered is asked again at the end
  lead.pending = ask.length ? ask : (next ? [next] : []);
  if (!ask.length && !next) status = 'Completed';
} else {
  respond();
}
lead.status = status;
// texting style (user, 2026-11-28): only the first letter capital (and I), no punctuation except "?".
// Full words only (user, 2026-11-30): no shortcuts. Any shortcut or squashed contraction (the AI's, or "won't" once the
// apostrophe is stripped) is written out in full: u -> you, ur -> your, wt -> what, abt -> about, im -> I am, dont -> do not.
// Only the numbered option lines ("1. Self") are sent exactly as written.
const SHORT = { 'u': 'you', 'ur': 'your', 'urs': 'yours', 'r': 'are', 'wt': 'what', 'wts': 'what is', 'abt': 'about', 'pls': 'please', 'plz': 'please',
  'coz': 'because', 'bcoz': 'because', 'msg': 'message', 'msgs': 'messages', 'tmrw': 'tomorrow', 'thx': 'thanks', 'cu': 'see you',
  'urself': 'yourself', 'ull': 'you will', 'uve': 'you have', 'ud': 'you would', 'youre': 'you are', 'youll': 'you will', 'youve': 'you have',
  'im': 'i am', 'ive': 'i have', 'dont': 'do not', 'doesnt': 'does not', 'didnt': 'did not', 'cant': 'cannot', 'wont': 'will not',
  'isnt': 'is not', 'arent': 'are not', 'wasnt': 'was not', 'wouldnt': 'would not', 'couldnt': 'could not', 'shouldnt': 'should not',
  'whats': 'what is', 'thats': 'that is', 'theres': 'there is', 'info': 'information' };
const SHORT_RE = new RegExp('\\b(' + Object.keys(SHORT).sort((x, y) => y.length - x.length).join('|').replace(/ /g, '\\s+') + ')\\b', 'g');
function texting(s) {
  let t = String(s || '');
  const keep = [];
  t = t.replace(EMAIL_RE, (m) => { keep.push(m.toLowerCase()); return '\u0000' + (keep.length - 1) + '\u0000'; });
  t = t.replace(/(\d)([.,:])(\d)/g, (m, x, sep, y) => x + ({ '.': '\u0001', ',': '\u0002', ':': '\u0003' })[sep] + y);   // 12.5, 10:30, 1,000 stay as they are
  t = t.replace(/['\u2019`]/g, '').replace(/[^\p{L}\p{N}\s?\u0000-\u0003]/gu, ' ');
  t = t.toLowerCase().replace(SHORT_RE, (m) => SHORT[m.replace(/\s+/g, ' ')] || m);
  t = t.replace(/\u0001/g, '.').replace(/\u0002/g, ',').replace(/\u0003/g, ':').replace(/\s*\?\s*/g, '? ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, ' ').trim();
  t = t.replace(/\bi\b/g, 'I');   // before the emails come back, so an address is never touched
  t = t.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[Number(i)]);
  return t.replace(/^(\p{L})/u, (c) => c.toUpperCase());
}
// a person does not start every message with "Got it" or read their answer back ("Got it, Ghana."): a first sentence that
// only acknowledges or echoes what they just said is dropped when a question follows it, and so is an opener our
// previous message already used
const prevBot = [...(lead.chat_history || [])].reverse().find(x => x.role === 'assistant');
const prevOpener = prevBot ? (String(prevBot.content).toLowerCase().match(/^(got it|ok great|okay|ok|great|noted|alright|perfect|sure|no worries)\b/) || [])[1] : '';
const ACK = /^(got it|ok great|okay|ok|great|noted|alright|perfect|sure|no worries|cool)\b/i;
const msgWords = new Set(String(msg).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3));
function humanise(part) {
  const s = String(part).trim();
  const m = s.match(/^([^?\n]*?[.!])\s+(\S[\s\S]*)$/);          // first sentence + the rest
  if (!m || !ACK.test(m[1]) || !/\?/.test(m[2])) {
    const o = s.match(ACK);
    if (o && prevOpener && o[1].toLowerCase() === prevOpener) { const rest = s.slice(o[0].length).replace(/^[\s,.!-]+/, ''); if (rest) return rest; }
    return s;
  }
  const first = m[1], words = first.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const echo = words.some(w => msgWords.has(w)) || /\b(ur|your|you r|you're|youre)\b/i.test(first);
  const bare = words.length <= 3;
  const same = prevOpener && first.toLowerCase().startsWith(prevOpener);
  return (echo || bare || same) && words.length <= 10 ? m[2] : s;
}
parts.forEach((p, i) => { if (p && i === parts.findIndex(Boolean)) parts[i] = humanise(p); });
// no filler at all (user, 2026-11-28: "you dont need to say got it thanks like that everytime"): an opening
// "got it / ok / thanks / great / noted / sure ..." is cut from every AI part; "Nice meeting you <name>", the closing line
// and the stop line are fixed text and stay
const FILLER = /^(got it|ok great|ok cool|okay|ok|great|noted|alright|all right|perfect|sure|no worries|no problem|cool|nice|awesome|understood|i see|thanks|thank you|thx|ty)\b(?!\s+(meeting|for your time|for ur time|you for (the|ur|your) (info|time)|u for (the|ur) (info|time)))[\s,.!:;-]*/i;
const THANKS_SENTENCE = /^(thanks|thank you|thx)\b[^.?!\n]*[.!]\s*/i;
const unfill = (s) => { let t = String(s || '').trim(), prev; do { prev = t; t = t.replace(THANKS_SENTENCE, '').replace(FILLER, '').trim(); } while (t && t !== prev); return t; };
parts.forEach((p, i) => {
  if (!p || p === CLOSING || p === STOPPED || p === AFTER_CLOSE || String(p).startsWith(GREETING) || /^nice meeting/i.test(String(p))) return;
  const t = String(p).split(/\n\s*\n/).map(unfill).filter(Boolean).map(b => b.charAt(0).toUpperCase() + b.slice(1)).join('\n\n');
  parts[i] = t;
});
// one WhatsApp bubble per part; option lines kept as written under their question
const styled = (part) => {
  const lines = String(part).split('\n');
  const opts = lines.filter(l => /^\s*\d\.\s/.test(l)), text = lines.filter(l => !/^\s*\d\.\s/.test(l)).join('\n');
  return [texting(text)].concat(opts).filter(Boolean).join('\n');
};
const reply = parts.filter(Boolean).flatMap(p => String(p).replace(/\n\s*\n(?=\s*\d\.\s)/g, '\n').split(/\n\s*\n/)).map(styled).filter(Boolean).join('\n\n').slice(0, 1000);

lead.chat_history = [...(lead.chat_history || []), { role: 'user', content: inp.userMessage, at: now }, { role: 'assistant', content: reply, at: now }].slice(-24);
lead.last_active = now;
return [{ json: { ...base, replyMessage: reply, chatState: lead, ...buildRow(lead, a, status) } }];
