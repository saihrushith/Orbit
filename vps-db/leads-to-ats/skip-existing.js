// The lead mappers match an ATS row on phone + position + Reference, so the same person arriving from two sources
// (for example the Meta form and the WhatsApp bot) used to get two rows. Here a new row is NOT added when the ATS
// already has that phone (last 9 digits) and position under any Reference: the existing row gets the blanks filled in
// and the new comments added instead.
const clean = (v) => (v == null ? '' : String(v).trim());
const digits = (v) => clean(v).replace(/\D/g, '');
const key9 = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
const norm = (v) => clean(v).toLowerCase().replace(/\s+/g, ' ');
const keyOf = (phone, position) => (key9(phone).length >= 8 && norm(position) ? key9(phone) + '|' + norm(position) : '');

// A form row ADDED after the watermark (public.orbit_lead_watermark, from 2026-11-28) is a new enquiry: it keeps its own new
// ATS row (and so a new sales task) even when the person is already there. Older rows behave as before.
const lc = $('Lead changes').isExecuted ? $('Lead changes').first().json : null;
const newKeys = new Set();
for (const [tbl, c] of Object.entries((lc && lc.changes) || {})) {
  const w = lc.marks && lc.marks[tbl] != null ? Number(lc.marks[tbl]) : null;
  if (!c || !c.exists || c.baseline || w == null || !Array.isArray(c.rows)) continue;
  for (const r of c.rows) {
    if (!(Number(r.__pk) > w)) continue;
    for (const v of Object.values(r)) { const d = digits(v); if (d.length >= 10 && d.length <= 15) newKeys.add(d.slice(-9)); }
  }
}

const existing = new Map();
for (const i of $('Read ATS rows').all()) {
  const r = i.json || {};
  const k = keyOf(r.PhoneNumber, r.Position);
  if (k && !existing.has(k)) existing.set(k, r);
}

const seen = new Set();
const out = [];
for (const it of $input.all()) {
  const j = it.json || {};
  if (j.op !== 'append') { out.push(it); continue; }
  const k = keyOf(j.PhoneNumber, j.Position);
  if (!k) { out.push(it); continue; }
  if (seen.has(k)) continue;                 // the same person twice in this run
  seen.add(k);
  const ex = existing.get(k);
  if (!ex || newKeys.has(key9(j.PhoneNumber))) { out.push(it); continue; }
  const changed = {};
  if (!clean(ex['Full Name']) && clean(j['Full Name'])) changed['Full Name'] = j['Full Name'];
  if (!clean(ex['Email']) && clean(j['Email'])) changed['Email'] = j['Email'];
  const add = clean(j['New Comments']);
  if (add && !clean(ex['New Comments']).includes(add)) changed['New Comments'] = clean(ex['New Comments']) ? clean(ex['New Comments']) + '\n\n' + add : add;
  if (Object.keys(changed).length) {
    out.push({ json: { op: 'update', __source: j.__source, __update: 'phone_position', ...changed, PhoneNumber: ex.PhoneNumber, Position: ex.Position } });
  }
}
return out;
