// Two-way sync planner for one Google Sheet tab and its Orbit DB table. Pure: it takes what the sheet
// holds now, what the database holds now and what both agreed on at the last sync (the "base"), and
// returns the changes to make on each side. No I/O, so it runs the same in n8n and in tests.
//
// Rows are matched by the hidden ID column (_orbit_id). Within a row, each cell is merged three ways:
//   changed only in the sheet    -> copied to the database
//   changed only in the database -> written to that sheet cell
//   changed in both              -> the sheet wins; the database value is reported as a conflict
// Sheet rows without an ID are new: they get an ID, unless their key (e.g. phone + position) matches
// an existing row, in which case they are merged into it and the duplicate sheet row is removed.
// A row deleted on one side is deleted on the other, unless the other side changed it since the last sync.

const OID = '_orbit_id';
const clean = (v) => (v === null || v === undefined ? '' : String(v));
const digits = (v) => clean(v).replace(/\D/g, '');
const lastDigits = (v, n) => { const d = digits(v); return d.length >= 8 ? d.slice(-n) : ''; };
const lower = (v) => clean(v).trim().toLowerCase();

// How to recognise the same record when a new sheet row arrives (no duplicates). null = never merged.
const KEYS = {
  ats: (r) => { const p = lastDigits(r.PhoneNumber, 9); return p ? p + '|' + lower(r.Position) : ''; },
  crm_sync_state: (r) => lastDigits(r.Phone, 9),
  visa_189: (r) => lastDigits(r.Phone, 9),
  visa_485: (r) => lastDigits(r.Phone, 9),
  visitor_visa: (r) => lastDigits(r.Phone, 9),
  working_holiday_visa: (r) => lastDigits(r.Phone, 9),
  leads: (r) => lastDigits(r.Phone, 9),
  radiographer: (r) => lastDigits(r.Phone, 9),
  scania_technician: (r) => lastDigits(r.Phone, 9),
  toyota_technician: (r) => lastDigits(r.Phone, 9),
  raw_data: (r) => lastDigits(r.Phone, 9),
  meta_leads: (r) => clean(r.id).trim() || lastDigits(r.phone_number, 9),
  email_contacts: (r) => lower(r.Email),
  email_summary: (r) => clean(r.Date).trim(),
  email_contacts_all: (r) => lower(r.Email),
  email_contacts_completed: (r) => lower(r.Email),
};

function columnLetter(i) {
  let s = '';
  let n = i + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/**
 * @param {object} p
 * @param {string} p.table          table name (picks the duplicate key)
 * @param {string[]} p.columns      the table's data columns (no pk, no _orbit_id)
 * @param {object} p.colIndex       column -> its 0-based column in the sheet (the engine maps headers to columns)
 * @param {number} p.oidIndex       0-based sheet column of the hidden _orbit_id
 * @param {string[][]} p.rows       the tab's rows below the header (sheet row 2 first), as displayed
 * @param {object[]} p.dbRows       current database rows: { _orbit_id, <column>: value }
 * @param {object} p.base           _orbit_id -> { <column>: value } as agreed at the last sync
 * @param {() => string} p.newOid   makes a fresh ID
 */
function planSync({ table, columns, colIndex, oidIndex, rows, dbRows, base, newOid }) {
  const keyOf = KEYS[table] || null;
  const asRow = (cells) => Object.fromEntries(columns.map(c => [c, clean(cells[colIndex[c]])]));
  const isBlank = (row) => columns.every(c => !row[c].trim());

  const db = new Map(dbRows.map(r => [r[OID], Object.fromEntries(columns.map(c => [c, clean(r[c])]))]));
  const result = {
    status: 'ok',
    dbInsert: [],      // { oid, values }
    dbUpdate: [],      // { oid, set: { col: value } }
    dbDelete: [],      // oid
    conflicts: [],     // { oid, column, sheet, db }
    merged: [],        // { oid, intoRow } duplicates merged into an existing record
    cellWrites: [],    // { row, col, value }  (row = sheet row number, col = column index)
    deleteRows: [],    // sheet row numbers, highest first
    appendRows: [],    // { oid, values }  rows to add at the bottom of the sheet
    newBase: {},       // oid -> values after this sync
  };
  const update = (oid, col, value) => {
    let u = result.dbUpdate.find(x => x.oid === oid);
    if (!u) { u = { oid, set: {} }; result.dbUpdate.push(u); }
    u.set[col] = value;
  };

  // 1. Read the sheet. The first row carrying an ID owns it; a copied row repeating an ID counts as new.
  const sheetRows = [];
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i] || [];
    const row = asRow(cells);
    let oid = clean(cells[oidIndex]).trim();
    // A row whose contents were cleared counts as deleted; its leftover ID is cleared too.
    if (isBlank(row)) { if (oid) result.cellWrites.push({ row: i + 2, col: oidIndex, value: '' }); continue; }
    if (oid && seen.has(oid)) oid = '';
    if (oid) seen.add(oid);
    sheetRows.push({ rowNumber: i + 2, oid, row });
  }

  // 2. Rows on both sides: merge cell by cell.
  const live = new Map(); // oid -> merged values, for rows that stay
  const rowOf = new Map(); // oid -> sheet row number
  const merge = (s) => {
    const d = db.get(s.oid);
    const b = base[s.oid];
    const out = {};
    columns.forEach((c) => {
      const sv = s.row[c];
      const dv = d[c];
      if (sv === dv) { out[c] = sv; return; }
      const bv = b ? clean(b[c]) : undefined;
      if (bv !== undefined && sv === bv) {        // only the database changed
        out[c] = dv;
        result.cellWrites.push({ row: s.rowNumber, col: colIndex[c], value: dv });
      } else {                                    // the sheet changed (or both did, or first sync)
        if (bv !== undefined && dv !== bv) result.conflicts.push({ oid: s.oid, column: c, sheet: sv, db: dv });
        out[c] = sv;
        update(s.oid, c, sv);
      }
    });
    live.set(s.oid, out);
    rowOf.set(s.oid, s.rowNumber);
  };
  for (const s of sheetRows.filter(x => x.oid && db.has(x.oid))) merge(s);

  // 2b. A sheet row without an ID whose key matches a database row the sheet no longer shows is that same
  // record with its ID lost (rows pasted back in, or copied from elsewhere): it gets its ID back.
  if (keyOf) {
    const missing = new Map();
    for (const [oid, d] of db) if (!live.has(oid)) { const k = keyOf(d); if (k && !missing.has(k)) missing.set(k, oid); }
    for (const s of sheetRows.filter(x => !x.oid)) {
      const k = keyOf(s.row);
      const oid = k ? missing.get(k) : undefined;
      if (!oid) continue;
      missing.delete(k);
      s.oid = oid;
      result.cellWrites.push({ row: s.rowNumber, col: oidIndex, value: oid });
      merge(s);
    }
  }

  // 3. Rows whose ID the sheet has but the database does not.
  for (const s of sheetRows.filter(x => x.oid && !db.has(x.oid))) {
    if (base[s.oid]) {
      result.deleteRows.push(s.rowNumber);        // deleted in the database since the last sync
    } else {
      result.dbInsert.push({ oid: s.oid, values: s.row }); // an ID we have never seen: keep the row as new
      live.set(s.oid, s.row);
      rowOf.set(s.oid, s.rowNumber);
    }
  }

  // 4. Rows the database has but the sheet no longer shows.
  for (const [oid, d] of db) {
    if (live.has(oid)) continue;
    const b = base[oid];
    if (b && columns.every(c => clean(b[c]) === d[c])) {
      result.dbDelete.push(oid);                  // deleted in the sheet, unchanged in the database
    } else {
      result.appendRows.push({ oid, values: { ...d } }); // new in the database, or changed since
      live.set(oid, d);
    }
  }

  // 5. New sheet rows (no ID): merge into an existing record with the same key, otherwise add.
  const byKey = new Map();
  if (keyOf) for (const [oid, v] of live) { const k = keyOf(v); if (k && !byKey.has(k)) byKey.set(k, oid); }
  for (const s of sheetRows.filter(x => !x.oid)) {
    const k = keyOf ? keyOf(s.row) : '';
    const into = k ? byKey.get(k) : undefined;
    if (into) {
      const target = live.get(into);
      columns.forEach((c) => {
        const v = s.row[c];
        if (!v.trim() || v === target[c]) return;
        target[c] = v;
        if (db.has(into) && !result.dbInsert.some(x => x.oid === into)) update(into, c, v);
        else { const ins = result.dbInsert.find(x => x.oid === into); if (ins) ins.values[c] = v; }
        const r = rowOf.get(into);
        if (r) result.cellWrites.push({ row: r, col: colIndex[c], value: v });
        else { const app = result.appendRows.find(a => a.oid === into); if (app) app.values[c] = v; }
      });
      result.merged.push({ fromRow: s.rowNumber, into });
      result.deleteRows.push(s.rowNumber);
    } else {
      const oid = newOid();
      result.dbInsert.push({ oid, values: s.row });
      result.cellWrites.push({ row: s.rowNumber, col: oidIndex, value: oid });
      live.set(oid, s.row);
      rowOf.set(oid, s.rowNumber);
      if (k) byKey.set(k, oid);
    }
  }

  // A row being removed from the sheet must not also receive cell writes.
  const removed = new Set(result.deleteRows);
  result.cellWrites = result.cellWrites.filter(w => !removed.has(w.row));
  result.deleteRows.sort((a, b) => b - a);
  for (const [oid, v] of live) result.newBase[oid] = { ...v };
  return result;
}

module.exports = { planSync, KEYS, OID, columnLetter };
