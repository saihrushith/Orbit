// The mapper's appends / updates as the former Google Sheets nodes did them, plus "these lead rows are done".
const uq = (s, quote) => {
  const str = String(s);
  const doubled = str.split(quote).join(quote + quote);
  if (!/[$\\]/.test(str)) return quote + doubled + quote;
  return 'U&' + quote + doubled.replace(/\\/g, '\\\\').replace(/\$/g, '\\0024') + quote;
};
const lit = (s) => uq(s, "'");
const q = (s) => uq(s, '"');
const value = (v) => (v === null || v === undefined || String(v) === '' ? 'NULL' : lit(String(v)));
const doBlock = (statements) => (statements.length ? 'DO ' + lit('BEGIN\n' + statements.join(';\n') + ';\nEND') : 'SELECT 1');
const markStatements = function markStatements(consumer, changes) {
  const out = [];
  for (const [table, c] of Object.entries(changes)) {
    if (!c || !c.exists) continue;
    if (c.baseline) out.push('PERFORM public.orbit_seen_baseline(' + lit(consumer) + ', ' + lit(table) + ')');
    else if (c.rows.length) {
      out.push('PERFORM public.orbit_seen_mark(' + lit(consumer) + ', ' + lit(table) + ', ' +
        lit(JSON.stringify(c.rows.map(r => r.__hash))) + '::jsonb)');
    }
  }
  return out;
};
const APPEND_FIELDS = {"Full Name":"Full Name","Email":"Email","AlternateEmail":"AlternateEmail","PhoneNumber":"PhoneNumber","Region":"Region","Position":"Position","References":"References","Status":"Status","New Comments":"New Comments","Latest Comments":"Latest Comments","Screening Date":"Screening Date","Candidate Follow-up Date":"Candidate Follow-up Date","Date":"Created Date"};
const UPDATE_ROUTES = {"phone_position":{"match":["PhoneNumber","Position"],"set":["Full Name","Email","Position","New Comments","Screening Date","PhoneNumber"]},"row_number":{"match":["row_number"],"set":["Full Name","Email","Status","New Comments","PhoneNumber","Position"]},"phone_position_ref":{"match":["PhoneNumber","Position","References"],"set":["PhoneNumber","Position","References","Full Name"]},"phone_with_screening":{"match":["PhoneNumber"],"set":["Full Name","Email","Position","New Comments","Screening Date","PhoneNumber"]},"phone_no_screening":{"match":["PhoneNumber"],"set":["Full Name","Email","Position","New Comments","PhoneNumber"]},"phone_claim":{"match":["PhoneNumber"],"set":["Full Name","Email","Position","References","New Comments"]},"row_claim":{"match":["row_number"],"set":["Full Name","Email","Position","References","New Comments"]},"row_edit":{"match":["row_number"],"set":["Full Name","Email","New Comments"]}};
const atsStatements = function atsStatements(items, columns, table = 'ats', pk = 'id') {
  const t = 'public.' + q(table);
  const has = (c) => columns.includes(c);
  const out = [];
  let appended = 0, updated = 0, skipped = 0;
  for (const it of items) {
    if (it.op === 'append') {
      const cols = Object.keys(APPEND_FIELDS).filter(c => has(c) && it[APPEND_FIELDS[c]] !== undefined);
      out.push('INSERT INTO ' + t + ' (' + cols.map(q).join(', ') + ') VALUES (' + cols.map(c => value(it[APPEND_FIELDS[c]])).join(', ') + ')');
      appended++;
    } else if (it.op === 'update' && UPDATE_ROUTES[it.__update]) {
      const route = UPDATE_ROUTES[it.__update];
      const set = route.set.filter(c => has(c) && it[c] !== undefined);
      if (!set.length) { skipped++; continue; }
      const where = route.match.map(c => (c === 'row_number'
        ? q(pk) + ' = ' + (Number(it.row_number) || 0)
        : 'coalesce(' + q(c) + ", '') = " + lit(it[c] === undefined || it[c] === null ? '' : String(it[c]))));
      out.push('UPDATE ' + t + ' SET ' + set.map(c => q(c) + ' = ' + value(it[c])).join(', ') + ' WHERE ' + q(pk) +
        ' = (SELECT ' + q(pk) + ' FROM ' + t + ' WHERE ' + where.join(' AND ') + ' ORDER BY ' + q(pk) + ' DESC LIMIT 1)'   /* newest row of that lead (a returning lead has a second, newer row) */);
      updated++;
    } else skipped++;
  }
  return { statements: out, appended, updated, skipped };
};
// ---- A repeat lead is a new lead (decided 2026-11-28, from that day on only) ----
// A row ADDED to a lead table after the watermark (public.orbit_lead_watermark, the last row id of each table when this
// started) is a new enquiry: even when that person is already in the ATS it gets its own new ATS row at the bottom, so the
// ATS insert trigger gives it a new sales task. Updates of older lead rows still update the person's newest ATS row.
const clean = (v) => (v == null ? '' : String(v).trim());
const key9 = (v) => { const d = clean(v).replace(/\D/g, ''); return d.length > 9 ? d.slice(-9) : d; };
const norm = (v) => clean(v).toLowerCase().replace(/\s+/g, ' ');
const lc = $('Lead changes').isExecuted ? $('Lead changes').first().json : null;
const watermarks = (lc && lc.marks) || {};
const newKeys = new Set();     // phone keys (last 9 digits) found in lead rows added after the watermark
const watermarkSql = [];
for (const [tbl, c] of Object.entries((lc && lc.changes) || {})) {
  if (!c || !c.exists || c.baseline || !Array.isArray(c.rows) || !c.rows.length) continue;
  const w = watermarks[tbl] == null ? null : Number(watermarks[tbl]);
  let top = null;
  for (const r of c.rows) {
    const pk = Number(r.__pk);
    if (!Number.isFinite(pk)) continue;
    top = top == null ? pk : Math.max(top, pk);
    if (w == null || pk <= w) continue;
    for (const v of Object.values(r)) { const d = clean(v).replace(/\D/g, ''); if (d.length >= 10 && d.length <= 15) newKeys.add(d.slice(-9)); }
  }
  if (top != null) watermarkSql.push('INSERT INTO public.orbit_lead_watermark (tbl, max_id) VALUES (' + lit(tbl) + ', ' + top + ') ON CONFLICT (tbl) DO UPDATE SET max_id = greatest(orbit_lead_watermark.max_id, EXCLUDED.max_id), set_at = now()');
}
const atsRows = $('Read ATS rows').all().map(i => i.json || {});   // newest first
const byRow = new Map(atsRows.map(r => [String(r.row_number), r]));
const todayIst = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date());
const madeNew = new Set();
const asNewLead = (it) => {
  if (it.op !== 'update') return it;
  const ex0 = it.row_number != null ? byRow.get(String(it.row_number)) : null;
  const phone = clean(it.PhoneNumber) || clean(ex0 && ex0.PhoneNumber);
  const k = key9(phone);
  if (k.length < 8 || !newKeys.has(k)) return it;
  const ex = ex0 || atsRows.find(r => key9(r.PhoneNumber) === k && (!it.Position || norm(r.Position) === norm(it.Position))) || {};
  const position = clean(it.Position) || clean(ex.Position);
  const once = k + '|' + norm(position);
  if (madeNew.has(once)) return null;         // one new row per person and position in a run
  madeNew.add(once);
  return { op: 'append', 'Created Date': todayIst, 'Full Name': clean(it['Full Name']) || clean(ex['Full Name']), 'Email': clean(it.Email) || clean(ex.Email),
    'AlternateEmail': clean(ex.AlternateEmail) || 'mkleads@gmail.com', 'PhoneNumber': phone, 'Region': clean(ex.Region) || 'Australia',
    'Position': position, 'References': clean(it.References) || clean(ex.References), 'Status': 'Sourced',
    'New Comments': clean(it['New Comments']) || clean(ex['New Comments']), 'Latest Comments': '', 'Screening Date': '', 'Candidate Follow-up Date': '' };
};

const items = $input.all().map(i => i.json).filter(j => j && (j.op === 'append' || j.op === 'update')).map(asNewLead).filter(Boolean);
// A new lead row that changed nothing (the same person sends the same form again) still gets its new ATS row: a copy of
// their newest ATS row's details, as a fresh Sourced lead.
const covered = new Set(items.map(it => key9(clean(it.PhoneNumber) || clean((byRow.get(String(it.row_number)) || {}).PhoneNumber))));
for (const k of newKeys) {
  if (covered.has(k)) continue;
  const ex = atsRows.find(r => key9(r.PhoneNumber) === k);
  if (!ex) continue;
  const once = k + '|' + norm(ex.Position);
  if (madeNew.has(once)) continue;
  madeNew.add(once);
  items.push({ op: 'append', 'Created Date': todayIst, 'Full Name': clean(ex['Full Name']), 'Email': clean(ex.Email), 'AlternateEmail': clean(ex.AlternateEmail) || 'mkleads@gmail.com',
    'PhoneNumber': clean(ex.PhoneNumber), 'Region': clean(ex.Region) || 'Australia', 'Position': clean(ex.Position), 'References': clean(ex.References), 'Status': 'Sourced',
    'New Comments': clean(ex['New Comments']), 'Latest Comments': '', 'Screening Date': '', 'Candidate Follow-up Date': '' });
}
const atsColumns = Object.keys($('Read ATS rows').first().json || {});
const columns = atsColumns.includes('PhoneNumber') ? atsColumns : [...Object.keys(APPEND_FIELDS), 'row_number'];
const w = atsStatements(items, columns);
const marks = lc ? markStatements("leads_to_ats", lc.changes) : [];
return [{ json: { sql: doBlock([...w.statements, ...marks, ...watermarkSql]),
  summary: { appended: w.appended, updated: w.updated, skipped: w.skipped, tables_marked: marks.length, repeat_leads_as_new: madeNew.size } } }];