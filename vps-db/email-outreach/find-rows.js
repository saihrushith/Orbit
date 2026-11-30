// Runs once over ALL contacts of every list of this mailbox and passes on ONLY the ones that need an email now.
//   first email : no Main Sent Date yet  (at most <emails a day> first emails per list per IST day, set per list in the
//                 dashboard's Drafts page; counting the ones already sent today)
//   follow-up n : first email sent, still "Not Responded", and enough WORKING days have passed since the first email
//                 (n = first follow-up that is still empty)
//   nothing     : the list's sequence is finished, or the next email of the list has no draft yet
// Days are counted in working days only (Monday to Friday, minus the public holidays kept in the "Working day?" node).
// The day the first email goes out is day 1, so follow-ups go out on day 3, 6, 9, 12 (and the cold one on day 15).
// The lists take turns (Healthcare, Universities, Healthcare, ...) so every list moves forward every day.
const TZ = 'Asia/Kolkata';
const FOLLOWUP_DAYS = [3, 6, 9, 12, 15];   // working day number of follow-up 1..5 (first email = day 1)
const STEPS = __STEPS__;                   // emails in each list's sequence (first email + follow-ups)
const HOLIDAYS = new Set($('Working day?').first().json.holidays);
let drafts = null;
try { drafts = JSON.parse($('Read drafts').first().json.drafts || 'null'); } catch (e) { drafts = null; }
if (!drafts || !drafts.lists) throw new Error('The email drafts of this mailbox are missing (dashboard > Drafts).');
// how many emails of a list have a draft (a list stops at its first empty step)
const ready = (list) => {
  const steps = (drafts.lists[list] && drafts.lists[list].steps) || [];
  let n = 0;
  for (const s of steps) { if (!s || !String(s.subject || '').trim() || !(String(s.body || '').trim() || String(s.html || '').trim())) break; n++; }
  return Math.min(n, STEPS[list] || 0);
};
const perDay = (list) => { const n = Number(drafts.lists[list] && drafts.lists[list].perDay); return Number.isInteger(n) && n >= 0 ? n : 100; };

const isoDay = (v) => {
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};
const addDay = (iso) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
const isWorkingDay = (iso) => { const wd = new Date(iso + 'T00:00:00Z').getUTCDay(); return wd !== 0 && wd !== 6 && !HOLIDAYS.has(iso); };
const workingDayNumber = (fromIso, todayIso) => {
  let n = 1;
  for (let d = fromIso; d < todayIso; ) { d = addDay(d); if (isWorkingDay(d)) n++; }
  return n;
};

const today = isoDay(new Date());
if (!isWorkingDay(today)) return [];     // weekend or public holiday: no fresh mail, no follow-ups

const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
const has = (v) => String(v == null ? '' : v).trim() !== '';
const all = $input.all().map(i => i.json.r || i.json);
const sentCol = (n) => (n === 0 ? 'Main Sent Date' : `Follow-up ${n} Sent Date`);
// an address gets the sequence once in this mailbox: the earliest row that already started, else the first row
const firstRowOf = new Map();
for (const r of all) {
  const e = norm(r.Email);
  if (!e) continue;
  const cur = firstRowOf.get(e);
  if (!cur || (has(r['Main Sent Date']) && !has(cur['Main Sent Date']))) firstRowOf.set(e, r);
}
const queues = new Map();   // list -> rows to send
const newLeft = new Map();
for (const list of Object.keys(STEPS)) {
  const sentToday = all.filter(r => r._list === list && has(r['Main Sent Date']) && isoDay(r['Main Sent Date']) === today).length;
  newLeft.set(list, Math.max(0, perDay(list) - sentToday));
  queues.set(list, []);
}
// shuffle (2026-11-30): fresh contacts are taken in random order, not table order, so each day's first emails
// come from all over the list instead of the top rows
const pool = all.slice();
for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
for (const r of pool) {
  const list = r._list;
  if (!queues.has(list) || !has(r.Email)) continue;
  const total = ready(list);
  if (total === 0) continue;                                // no first-email draft yet: the list waits
  if (!has(r['Main Sent Date'])) {
    if (['responded', 'bounced', 'do not contact'].includes(norm(r.Status))) continue;
    if (firstRowOf.get(norm(r.Email)) !== r) continue;     // never email the same address twice
    if (newLeft.get(list) <= 0) continue;                  // today's first emails of this list are used up
    newLeft.set(list, newLeft.get(list) - 1);
    queues.get(list).push({ ...r, action: 'new_lead', followup: 0 });
    continue;
  }
  if (norm(r.Status) !== 'not responded') continue;       // replied / bounced / opted out -> stop (an automatic reply does not change Status)
  let next = 1;
  while (next < STEPS[list] && has(r[sentCol(next)])) next++;
  if (next >= STEPS[list] || next >= total) continue;     // finished, or the next follow-up has no draft yet
  const mainDay = isoDay(r['Main Sent Date']);
  if (mainDay === null || workingDayNumber(mainDay, today) < FOLLOWUP_DAYS[next - 1]) continue;
  queues.get(list).push({ ...r, action: 'follow_up', followup: next });
}
// ONE email per run (2026-11-30): the workflow runs every 100 seconds and sends a single email picked at RANDOM from
// everything due today (first emails of every list and every follow-up step mixed together), so the mailbox never sends
// 100 first emails, then 100 follow-up 1s, then 100 follow-up 2s in blocks, and no run stays open for hours (the long
// runs of both mailboxes together ran the n8n server out of memory).
const due = [...queues.values()].flat();
if (!due.length) return [];
return [{ json: due[Math.floor(Math.random() * due.length)] }];
