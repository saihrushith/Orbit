// Call tracking summaries (admin page). Events come from /api/track `report`: { person_name, kind, direction, phone, phone9, started_at, duration_sec, missed }.
// kind: 'call' (work SIM), 'whatsapp_call', 'whatsapp_message'. Times are shown in IST by the page.

const blank = () => ({ callsOut: 0, callsIn: 0, callsMissed: 0, callSec: 0, waCalls: 0, waCallSec: 0, msgsOut: 0, msgsIn: 0 });

function add(t, e) {
  if (e.kind === 'whatsapp_message') { if (e.direction === 'out') t.msgsOut += 1; else t.msgsIn += 1; return; }
  const wa = e.kind === 'whatsapp_call';
  if (e.missed) { t.callsMissed += wa ? 0 : 1; if (wa) t.waCalls += 1; return; }
  if (wa) { t.waCalls += 1; t.waCallSec += e.duration_sec; return; }
  if (e.direction === 'out') t.callsOut += 1; else t.callsIn += 1;
  t.callSec += e.duration_sec;
}

// One row per salesperson, busiest talkers first. leads = different numbers they had contact with.
export function byPerson(events) {
  const map = new Map();
  for (const e of events) {
    if (!map.has(e.person_name)) map.set(e.person_name, { person: e.person_name, ...blank(), phones: new Set() });
    const row = map.get(e.person_name);
    add(row, e);
    row.phones.add(e.phone9);
  }
  return [...map.values()].map(({ phones, ...r }) => ({ ...r, leads: phones.size, talkSec: r.callSec + r.waCallSec })).sort((a, b) => b.talkSec - a.talkSec || a.person.localeCompare(b.person));
}

// One row per number: who dealt with it, calls, talk time, messages, last contact. messaged = we sent at least one message; talked = at least one answered call.
export function byLead(events) {
  const map = new Map();
  for (const e of events) {
    if (!map.has(e.phone9)) map.set(e.phone9, { phone9: e.phone9, phone: e.phone, people: new Set(), ...blank(), last: e.started_at, lastBody: '', lastDirection: '' });
    const row = map.get(e.phone9);
    add(row, e);
    row.people.add(e.person_name);
    if (e.started_at >= row.last) { row.last = e.started_at; if (e.body) { row.lastBody = e.body; row.lastDirection = e.direction; } }
  }
  return [...map.values()].map(({ people, ...r }) => ({
    ...r, people: [...people].sort(), talkSec: r.callSec + r.waCallSec,
    messaged: r.msgsOut > 0, talked: r.callSec + r.waCallSec > 0
  })).sort((a, b) => b.last.localeCompare(a.last));
}

// ATS rows added on IST days from..to, split into contacted (any event on that number) and not contacted.
// rows need Date (DD/MM/YYYY) and PhoneNumber. Returns { contacted, notContacted: [row] }.
export function contactSplit(atsRows, leads, from, to) {
  const touched = new Set(leads.map(l => l.phone9));
  const out = { contacted: 0, notContacted: [] };
  for (const r of atsRows) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(r.Date ?? '').trim());
    if (!m) continue;
    const day = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (day < from || day > to) continue;
    const digits = String(r.PhoneNumber ?? '').replace(/\D/g, '');
    if (digits.length < 6) continue;
    if (touched.has(digits.slice(-9))) out.contacted += 1; else out.notContacted.push(r);
  }
  return out;
}

export const minutes = (sec) => `${Math.floor(sec / 3600) ? `${Math.floor(sec / 3600)}h ` : ''}${Math.floor((sec % 3600) / 60)}m ${sec % 60}s`;

// Reply analytics from WhatsApp messages. events are newest-last (the report sorts them that way).
// For every number: how long until the first reply to a lead's first message, and whether the lead is still waiting for a reply.
// Returns { replied, avgReplySec, waiting: [{ phone9, phone, since, person }] } with the longest-waiting first.
export function replyStats(events) {
  const byPhone = new Map();
  for (const e of events) {
    if (e.kind !== 'whatsapp_message') continue;
    if (!byPhone.has(e.phone9)) byPhone.set(e.phone9, []);
    byPhone.get(e.phone9).push(e);
  }
  let replied = 0, total = 0;
  const waiting = [];
  for (const [phone9, list] of byPhone) {
    const firstIn = list.findIndex(e => e.direction === 'in');
    if (firstIn >= 0) {
      const reply = list.slice(firstIn).find(e => e.direction === 'out');
      if (reply) { replied += 1; total += (Date.parse(reply.started_at) - Date.parse(list[firstIn].started_at)) / 1000; }
    }
    const last = list[list.length - 1];
    if (last.direction === 'in') {
      // the first unanswered message of the final run of incoming ones
      let i = list.length - 1;
      while (i > 0 && list[i - 1].direction === 'in') i -= 1;
      waiting.push({ phone9, phone: last.phone, since: list[i].started_at, person: last.person_name, text: last.body || '' });
    }
  }
  waiting.sort((a, b) => a.since.localeCompare(b.since));
  return { replied, avgReplySec: replied ? Math.round(total / replied) : 0, waiting };
}
