// Two-way sync engine around the planner: everything here is pure (strings and objects in, strings and objects
// out) so the same code runs inside n8n's Code nodes and in the tests. Per spreadsheet and run:
//   1. one Google read (spreadsheets.get: values + tab ids + grid size for every synced tab of that spreadsheet)
//   2. one database read (orbit_sync_state() per table: columns, rows, base snapshot)
//   3. planDoc() -> one atomic Google spreadsheets.batchUpdate + one database transaction
// The sheet is written first and the base snapshot only after; if either step fails, the next run sees the
// difference again and finishes the job, so nothing is lost or duplicated.
const { planSync, OID } = require('./planner');

const clean = (v) => (v === null || v === undefined ? '' : String(v));
// n8n's Code sandbox may not offer Buffer, so both helpers fall back to web APIs.
const bytes = (s) => (typeof Buffer !== 'undefined' ? Buffer.byteLength(s, 'utf8') : new TextEncoder().encode(s).length);
const base64 = (s) => (typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64')
  : btoa(Array.from(new TextEncoder().encode(s), b => String.fromCharCode(b)).join('')));

// SQL quoting that never puts a "$" in the query text (n8n's Postgres driver could read "$1" or "$(x)" as a
// parameter): a "$" or "\" switches to a U& literal where "$" is written as \0024.
const uq = (s, quote) => {
  const str = String(s);
  const doubled = str.split(quote).join(quote + quote);
  if (!/[$\\]/.test(str)) return quote + doubled + quote;
  return 'U&' + quote + doubled.replace(/\\/g, '\\\\').replace(/\$/g, '\\0024') + quote;
};
const lit = (s) => uq(s, "'");
const q = (s) => uq(s, '"');
const json = (v) => "convert_from(decode('" + base64(JSON.stringify(v)) + "', 'base64'), 'UTF8')::jsonb";

function hash(s) {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619) >>> 0;
    b = Math.imul(b ^ c, 2246822519) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

function newOid() {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  let s = '';
  for (let i = 0; i < 16; i++) s += chars[Math.floor(Math.random() * 36)];
  return s;
}

// ---------------------------------------------------------------------------------------------- database setup

const SQL_FN_STATE = `
DECLARE
  rel regclass := to_regclass('public.' || quote_ident(tbl));
  pk text; cols jsonb := '[]'; has_oid boolean := false; data jsonb := '[]';
BEGIN
  IF rel IS NOT NULL THEN
    SELECT attname INTO pk FROM pg_attribute WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped AND attidentity <> '' LIMIT 1;
    SELECT coalesce(jsonb_agg(attname ORDER BY attnum), '[]') INTO cols FROM pg_attribute
      WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped AND attname <> coalesce(pk, '') AND attname <> '_orbit_id';
    has_oid := EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = rel AND attname = '_orbit_id' AND NOT attisdropped);
    -- each row also carries its primary key as __pk (one-way tables are compared with the sheet in row order)
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(t) - %L) || jsonb_build_object(''__pk'', to_jsonb(t) -> %L) ' ||
      'ORDER BY to_jsonb(t) -> %L), ''[]'') FROM %s t', coalesce(pk, ''), coalesce(pk, ''), coalesce(pk, ''), rel) INTO data;
  END IF;
  RETURN jsonb_build_object(
    'exists', rel IS NOT NULL, 'pk', pk, 'columns', cols, 'has_oid', has_oid, 'rows', data,
    'base', (SELECT coalesce(jsonb_object_agg(orbit_id, vals), '{}') FROM public.sync_rows WHERE table_name = tbl),
    'synced', EXISTS (SELECT 1 FROM public.sync_tabs WHERE table_name = tbl AND synced_at IS NOT NULL),
    'read_at', clock_timestamp());
END`;

// Marks a table as changed by someone other than the sync (dashboard, workflows), so it is synced next run.
const SQL_FN_DIRTY = `
BEGIN
  IF coalesce(current_setting('orbit.sync', true), '') <> 'on' THEN
    INSERT INTO public.sync_dirty (table_name, dirty_at) VALUES (TG_TABLE_NAME, clock_timestamp())
    ON CONFLICT (table_name) DO UPDATE SET dirty_at = EXCLUDED.dirty_at;
  END IF;
  RETURN NULL;
END`;

const ensureSql = () => [
  'CREATE TABLE IF NOT EXISTS public.sync_status (table_name text PRIMARY KEY, checked_at timestamptz NOT NULL, sheet_rows int)',
  'ALTER TABLE public.sync_status ADD COLUMN IF NOT EXISTS note text',
  'CREATE TABLE IF NOT EXISTS public.sync_tabs (table_name text PRIMARY KEY, doc text NOT NULL, tab text NOT NULL, sheet_id bigint, ' +
    'modified_time text, checked_at timestamptz, synced_at timestamptz)',
  'CREATE TABLE IF NOT EXISTS public.sync_rows (table_name text NOT NULL, orbit_id text NOT NULL, vals jsonb NOT NULL, PRIMARY KEY (table_name, orbit_id))',
  'CREATE TABLE IF NOT EXISTS public.sync_dirty (table_name text PRIMARY KEY, dirty_at timestamptz NOT NULL)',
  'CREATE TABLE IF NOT EXISTS public.sync_archive (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, table_name text NOT NULL, ' +
    'orbit_id text, row_data jsonb NOT NULL, reason text NOT NULL, archived_at timestamptz NOT NULL DEFAULT now())',
  'CREATE TABLE IF NOT EXISTS public.sync_conflicts (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, table_name text NOT NULL, ' +
    'orbit_id text NOT NULL, column_name text NOT NULL, sheet_value text, db_value text, kept text NOT NULL DEFAULT \'sheet\', at timestamptz NOT NULL DEFAULT now())',
  'CREATE TABLE IF NOT EXISTS public.sync_lease (id int PRIMARY KEY, until timestamptz NOT NULL)',
  'CREATE OR REPLACE FUNCTION public.orbit_sync_state(tbl text) RETURNS jsonb LANGUAGE plpgsql AS ' + lit(SQL_FN_STATE),
  'CREATE OR REPLACE FUNCTION public.orbit_mark_dirty() RETURNS trigger LANGUAGE plpgsql AS ' + lit(SQL_FN_DIRTY),
].join(';\n');

// Only one run at a time: a lease that expires on its own if a run dies. Returns no row when another run holds it,
// which stops the workflow there. The row it returns carries what "dueDocs" needs.
const takeTurnSql = (minutes = 4) =>
  'WITH l AS (INSERT INTO public.sync_lease (id, until) VALUES (1, now() + interval ' + lit(minutes + ' minutes') + ') ' +
  'ON CONFLICT (id) DO UPDATE SET until = EXCLUDED.until WHERE public.sync_lease.until < now() RETURNING id) ' +
  "SELECT (SELECT coalesce(jsonb_object_agg(table_name, jsonb_build_object('modified_time', modified_time, 'checked_at', checked_at, 'synced_at', synced_at)), '{}') FROM public.sync_tabs) AS tabs, " +
  "(SELECT coalesce(jsonb_object_agg(table_name, dirty_at), '{}') FROM public.sync_dirty) AS dirty FROM l";
const releaseTurnSql = () => "UPDATE public.sync_lease SET until = '-infinity' WHERE id = 1";

const stateSql = (tables) =>
  'SELECT jsonb_build_object(' + tables.map(t => lit(t) + ', public.orbit_sync_state(' + lit(t) + ')').join(', ') + ') AS state';

// ------------------------------------------------------------------------------------------------ choosing work

// Spreadsheets, each with the tabs (jobs) it holds.
function groupDocs(jobs) {
  const docs = [];
  for (const j of jobs) {
    let d = docs.find(x => x.doc === j.doc);
    if (!d) docs.push(d = { doc: j.doc, tabs: [] });
    d.tabs.push(j);
  }
  return docs;
}

/**
 * Which spreadsheets to sync this run. A spreadsheet is due when Google says it changed since its last sync,
 * when one of its tables was changed in the database, when it was never synced, or (safety net) when it was not
 * checked for SAFETY_MINUTES. When Drive can't say (e.g. its credential needs reconnecting), a spreadsheet not
 * checked for UNKNOWN_MINUTES is read anyway, oldest first, so sheet edits still arrive within a few minutes.
 * Due spreadsheets beyond maxDocs wait for the next run (changed ones go first, then the longest unchecked).
 */
function dueDocs({ docs, modified, tabs, dirty, now = Date.now(), maxDocs = 4, all = false, safetyMinutes = 30, unknownMinutes = 2 }) {
  const ago = (t) => (t ? (now - Date.parse(t)) / 60000 : Infinity);
  const scored = docs.map((d, i) => {
    const mt = modified[i] || null;
    const st = d.tabs.map(t => tabs[t.table] || {});
    const isDirty = d.tabs.some(t => dirty[t.table]);
    const changed = mt !== null && st.some(s => !s.modified_time || s.modified_time < mt);
    const fresh = st.some(s => !s.synced_at && ago(s.checked_at) >= 10);
    const unknown = mt === null && st.some(s => ago(s.checked_at) >= unknownMinutes);
    const stale = st.some(s => ago(s.checked_at) >= safetyMinutes);
    const score = all ? 1 : isDirty || changed ? 3 : fresh || unknown ? 2 : stale ? 1 : 0;
    const waited = Math.max(...st.map(s => ago(s.checked_at)));
    return { ...d, modified_time: mt, score, waited, i };
  });
  return scored.filter(d => d.score > 0).sort((a, b) => b.score - a.score || b.waited - a.waited || a.i - b.i)
    .slice(0, all ? docs.length : maxDocs).map(({ waited, ...d }) => d);
}

// Tabs Google Drive confirms unchanged since their last sync (and not changed in the database) are in sync right
// now without reading them: their "checked" time, which the dashboard shows, moves on.
function confirmedSql({ docs, modified, tabs, dirty, due }) {
  const dueDocs = new Set(due.map(d => d.doc));
  const tables = [];
  docs.forEach((d, i) => {
    const mt = modified[i];
    if (!mt || dueDocs.has(d.doc)) return;
    for (const t of d.tabs) {
      const s = tabs[t.table];
      if (s && s.synced_at && s.modified_time && s.modified_time >= mt && !dirty[t.table]) tables.push(t.table);
    }
  });
  return tables.length
    ? 'UPDATE public.sync_status SET checked_at = now() WHERE note IS NULL AND table_name IN (' + tables.map(lit).join(', ') + ')'
    : 'SELECT 1';
}

// ------------------------------------------------------------------------------------------------ Google reads

const SHEET_FIELDS = 'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),data(rowData(values(formattedValue))))';
const readUrl = (doc, tabs) =>
  'https://sheets.googleapis.com/v4/spreadsheets/' + doc + '?' +
  tabs.map(t => 'ranges=' + encodeURIComponent("'" + t.tab.replace(/'/g, "''") + "'")).join('&') +
  '&fields=' + encodeURIComponent(SHEET_FIELDS);

// Every date and time in the sheets is Indian time. Workflows that stamp a row with a UTC time (2026-10-23T05:30:00.000Z)
// get it rewritten as the same moment in IST (2026-10-23T11:00:00.000+05:30), in the sheet and the database alike.
const toIst = (v) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/.test(v) && !Number.isNaN(Date.parse(v))
  ? new Date(Date.parse(v) + 19800000).toISOString().replace('Z', '+05:30') : v);

// title -> { sheetId, rowCount, columnCount, values, istFixes } from a spreadsheets.get response.
function extractTabs(response) {
  const out = {};
  for (const s of (response && response.sheets) || []) {
    const p = s.properties || {};
    const rowData = (s.data && s.data[0] && s.data[0].rowData) || [];
    const istFixes = [];
    const values = rowData.map((r, ri) => {
      const cells = (r.values || []).map((c, ci) => {
        const raw = clean(c.formattedValue);
        const v = toIst(raw);
        if (v !== raw) istFixes.push({ row: ri + 1, col: ci, value: v });
        return v;
      });
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      return cells;
    });
    while (values.length && !values[values.length - 1].length) values.pop();
    out[p.title] = { sheetId: p.sheetId, rowCount: (p.gridProperties || {}).rowCount || 0,
      columnCount: (p.gridProperties || {}).columnCount || 0, values, istFixes };
  }
  return out;
}

const tabsHash = (tabs, titles) => hash(JSON.stringify(titles.map(t => (tabs[t] ? tabs[t].values : null))));

// ------------------------------------------------------------------------------------------------ planning

function truncateBytes(s, max) {
  let out = '';
  for (const ch of s) { if (bytes(out + ch) > max) break; out += ch; }
  return out;
}

// Header row -> table columns. Blank headers are skipped (their cells are left alone), long headers get their
// configured short name (or an automatic one), repeated headers get " (2)", " (3)"...
function sheetColumns(header, longHeaderNames, pk) {
  const columns = [];
  const colIndex = {};
  let oidIndex = -1;
  header.forEach((raw, i) => {
    const h = clean(raw);
    if (h.trim() === OID) { if (oidIndex === -1) oidIndex = i; return; }
    if (!h.trim()) return;
    let c = longHeaderNames[h] || h;
    if (bytes(c) > 63) c = truncateBytes(c, 54) + '_' + hash(c).slice(0, 8);
    if (c === pk) c = truncateBytes(c, 56) + '_sheet';
    const first = c;
    for (let n = 2; c in colIndex; n++) c = truncateBytes(first, 56) + ' (' + n + ')';
    columns.push(c);
    colIndex[c] = i;
  });
  return { columns, colIndex, oidIndex };
}

// Sheet edits as one ordered list of Google batchUpdate requests: cell writes (in the row numbers as read), then
// row deletions bottom-up, then new rows at the end. Google applies them atomically, all or nothing.
function sheetRequests({ sheetId, columnCount, oidIndex, setup, colIndex, columns, cellWrites, deleteRows, appendRows }) {
  const value = (v) => (v === '' ? {} : { userEnteredValue: { stringValue: String(v) } });
  const reqs = [];
  if (oidIndex >= columnCount) reqs.push({ appendDimension: { sheetId, dimension: 'COLUMNS', length: oidIndex - columnCount + 1 } });
  const writes = setup ? [{ row: 1, col: oidIndex, value: OID }, ...cellWrites] : cellWrites.slice();
  // Neighbouring cells of one column go in one request (the ID column at setup is a single request).
  writes.sort((a, b) => a.col - b.col || a.row - b.row);
  for (let i = 0; i < writes.length;) {
    let j = i + 1;
    while (j < writes.length && writes[j].col === writes[i].col && writes[j].row === writes[j - 1].row + 1) j++;
    const run = writes.slice(i, j);
    reqs.push({ updateCells: {
      range: { sheetId, startRowIndex: run[0].row - 1, endRowIndex: run[run.length - 1].row, startColumnIndex: run[0].col, endColumnIndex: run[0].col + 1 },
      rows: run.map(w => ({ values: [value(w.value)] })), fields: 'userEnteredValue' } });
    i = j;
  }
  if (setup) reqs.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: oidIndex, endIndex: oidIndex + 1 },
    properties: { hiddenByUser: true }, fields: 'hiddenByUser' } });
  for (const r of deleteRows) reqs.push({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: r - 1, endIndex: r } } });
  if (appendRows.length) {
    reqs.push({ appendCells: { sheetId, fields: 'userEnteredValue', rows: appendRows.map(a => {
      const cells = Array.from({ length: oidIndex + 1 }, () => ({}));
      for (const c of columns) cells[colIndex[c]] = value(clean(a.values[c]));
      cells[oidIndex] = value(a.oid);
      return { values: cells };
    }) } });
  }
  return reqs;
}

const nonEmpty = (v) => Object.fromEntries(Object.entries(v).filter(([, x]) => clean(x) !== ''));

/**
 * One tab: what to change in the sheet (requests) and in the database (sql, a PL/pgSQL fragment).
 * Returns { note } instead when the tab must be left alone this run.
 */
function planTab({ job, sheet, state, newOid: makeOid = newOid, massDeleteMin = 20 }) {
  if (!sheet) return { note: 'Tab "' + job.tab + '" was not found in the spreadsheet' };
  const exists = !!(state && state.exists);
  const header = sheet.values[0] || [];
  const pk = exists && state.pk ? state.pk : header.includes('id') ? 'row_id' : 'id';
  const { columns, colIndex, oidIndex: foundOid } = sheetColumns(header, job.longHeaderNames || {}, pk);
  if (!columns.length) return { note: 'The sheet has no header row, nothing synced (the table was kept as it was)' };

  const width = sheet.values.reduce((w, r) => Math.max(w, r.length), 0);
  const setup = foundOid === -1;
  const oidIndex = setup ? width : foundOid;
  const rows = sheet.values.slice(1);
  const dbCols = exists ? state.columns : [];
  const added = columns.filter(c => !dbCols.includes(c));
  const removed = dbCols.filter(c => !columns.includes(c));
  // First sync (or the ID column was removed from the sheet): the sheet as it is becomes the table.
  const first = setup || !exists || !state.has_oid || !state.synced;
  const dbRows = exists ? state.rows : [];
  const base = exists && !first ? state.base : {};

  let plan;
  if (first) {
    plan = { dbInsert: [], dbUpdate: [], dbDelete: [], conflicts: [], merged: [], cellWrites: [], deleteRows: [], appendRows: [], newBase: {} };
    const seen = new Set();
    rows.forEach((cells, i) => {
      const row = Object.fromEntries(columns.map(c => [c, clean(cells[colIndex[c]])]));
      let oid = setup ? '' : clean(cells[oidIndex]).trim();
      if (columns.every(c => !row[c].trim())) {
        if (oid) plan.cellWrites.push({ row: i + 2, col: oidIndex, value: '' });
        return;
      }
      if (!oid || seen.has(oid)) { oid = makeOid(); plan.cellWrites.push({ row: i + 2, col: oidIndex, value: oid }); }
      seen.add(oid);
      plan.dbInsert.push({ oid, values: row });
      plan.newBase[oid] = row;
    });
    if (dbRows.length > massDeleteMin && plan.dbInsert.length < dbRows.length / 2) {
      return { note: 'The sheet has ' + plan.dbInsert.length + ' rows but the table has ' + dbRows.length + ', not syncing (was the sheet cleared?)' };
    }
  } else {
    // keyTable picks the duplicate rule; '' turns duplicate merging off for this tab (see NO_MERGE in sheet-sources.js).
    plan = planSync({ table: 'keyTable' in job ? job.keyTable : job.table, columns, colIndex, oidIndex, rows, dbRows, base, newOid: makeOid });
    const live = dbRows.length;
    if (plan.dbDelete.length > massDeleteMin && plan.dbDelete.length > live / 2) {
      return { note: plan.dbDelete.length + ' of ' + live + ' rows are gone from the sheet, not syncing (was the sheet cleared?)' };
    }
    if (plan.deleteRows.length > massDeleteMin && plan.deleteRows.length > rows.length / 2) {
      return { note: plan.deleteRows.length + ' sheet rows would be removed, not syncing (was the table emptied?)' };
    }
  }

  // UTC stamps found in the sheet are rewritten as IST there too (unless this run already writes that cell).
  const written = new Set(plan.cellWrites.map(w => w.row + ':' + w.col));
  const istWrites = (sheet.istFixes || []).filter(f => f.row > 1 && !written.has(f.row + ':' + f.col));
  const requests = sheetRequests({ sheetId: sheet.sheetId, columnCount: sheet.columnCount, oidIndex, setup, colIndex, columns,
    cellWrites: [...plan.cellWrites, ...istWrites], deleteRows: plan.deleteRows, appendRows: plan.appendRows });

  // ---- database: one PL/pgSQL block, run inside its own savepoint by the caller
  const t = 'public.' + q(job.table);
  const tl = lit(job.table);
  const sql = [];
  if (!exists) sql.push('CREATE TABLE ' + t + ' (' + q(pk) + ' bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY)');
  for (const c of removed) {
    sql.push('INSERT INTO public.sync_archive (table_name, orbit_id, row_data, reason) SELECT ' + tl + ', ' +
      (exists && state.has_oid ? '_orbit_id' : 'NULL') + ', jsonb_build_object(' + lit(c) + ', ' + q(c) + '), ' +
      lit('column "' + c + '" removed from the sheet') + ' FROM ' + t + ' WHERE coalesce(' + q(c) + "::text, '') <> ''");
    sql.push('ALTER TABLE ' + t + ' DROP COLUMN ' + q(c));
  }
  for (const c of added) sql.push('ALTER TABLE ' + t + ' ADD COLUMN ' + q(c) + ' text');
  if (!exists || !state.has_oid) {
    sql.push('ALTER TABLE ' + t + " ADD COLUMN _orbit_id text NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 16)");
  }
  sql.push('CREATE UNIQUE INDEX IF NOT EXISTS ' + q(truncateBytes(job.table, 50) + '_orbit_id') + ' ON ' + t + ' (_orbit_id)');
  sql.push('CREATE OR REPLACE TRIGGER orbit_dirty AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ' + t +
    ' FOR EACH STATEMENT EXECUTE FUNCTION public.orbit_mark_dirty()');

  const data = { ins: plan.dbInsert.map(x => ({ oid: x.oid, v: x.values })), upd: plan.dbUpdate.map(u => ({ oid: u.oid, s: u.set })),
    del: plan.dbDelete.map(oid => ({ oid, v: nonEmpty(dbRows.find(r => r[OID] === oid) || {}) })).map(x => { delete x.v[OID]; delete x.v.__pk; return x; }),
    conflicts: plan.conflicts };
  if (first) {
    sql.push('INSERT INTO public.sync_archive (table_name, orbit_id, row_data, reason) SELECT ' + tl + ', ' +
      (exists && state.has_oid ? '_orbit_id' : 'NULL') + ", to_jsonb(x), 'replaced by the sheet at first sync' FROM " + t + ' x');
    sql.push('DELETE FROM ' + t);
  }
  if (data.ins.length) {
    sql.push('INSERT INTO ' + t + ' (_orbit_id, ' + columns.map(q).join(', ') + ") SELECT x->>'oid', " +
      columns.map(c => "NULLIF(x->'v'->>" + lit(c) + ", '')").join(', ') + " FROM jsonb_array_elements(d->'ins') x");
  }
  if (data.upd.length) {
    const touched = columns.filter(c => data.upd.some(u => c in u.s));
    sql.push('UPDATE ' + t + ' AS z SET ' + touched.map(c => q(c) + ' = CASE WHEN u.s ? ' + lit(c) + " THEN NULLIF(u.s->>" + lit(c) + ", '') ELSE z." + q(c) + ' END').join(', ') +
      " FROM (SELECT x->>'oid' AS oid, x->'s' AS s FROM jsonb_array_elements(d->'upd') x) u WHERE z._orbit_id = u.oid");
  }
  if (data.del.length) {
    // Only rows still exactly as read are deleted; a row changed in the meantime stays (and returns to the sheet next run).
    sql.push("WITH x AS (SELECT e->>'oid' AS oid, e->'v' AS v FROM jsonb_array_elements(d->'del') e), " +
      'gone AS (DELETE FROM ' + t + ' AS z USING x WHERE z._orbit_id = x.oid AND ' +
      "(SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM jsonb_each_text(to_jsonb(z) - " + lit(pk) + " - '_orbit_id') AS e(k, v) WHERE v <> '') = x.v " +
      'RETURNING z.*) INSERT INTO public.sync_archive (table_name, orbit_id, row_data, reason) SELECT ' + tl +
      ", g._orbit_id, to_jsonb(g), 'deleted in the Google Sheet' FROM gone g");
  }
  if (data.conflicts.length) {
    sql.push('INSERT INTO public.sync_conflicts (table_name, orbit_id, column_name, sheet_value, db_value) SELECT ' + tl +
      ", c->>'oid', c->>'column', c->>'sheet', c->>'db' FROM jsonb_array_elements(d->'conflicts') c");
  }

  // Base snapshot: only what changed.
  const oldBase = exists ? state.base : {};
  const baseSet = {};
  const same = (a, b) => !!a && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(k => clean(a[k]) === clean(b[k]));
  for (const [oid, v] of Object.entries(plan.newBase)) if (first || !same(oldBase[oid], v)) baseSet[oid] = v;
  const baseDel = first ? [] : Object.keys(oldBase).filter(oid => !(oid in plan.newBase));
  if (first) sql.push('DELETE FROM public.sync_rows WHERE table_name = ' + tl);
  else if (baseDel.length) sql.push('DELETE FROM public.sync_rows WHERE table_name = ' + tl + " AND orbit_id IN (SELECT jsonb_array_elements_text(d->'base_del'))");
  if (Object.keys(baseSet).length) {
    sql.push('INSERT INTO public.sync_rows (table_name, orbit_id, vals) SELECT ' + tl + ", e.key, e.value FROM jsonb_each(d->'base_set') e " +
      'ON CONFLICT (table_name, orbit_id) DO UPDATE SET vals = EXCLUDED.vals');
  }
  data.base_set = baseSet;
  data.base_del = baseDel;

  const rowsAfter = Object.keys(plan.newBase).length;
  const changes = {
    db_inserted: plan.dbInsert.length, db_updated: plan.dbUpdate.length, db_deleted: plan.dbDelete.length,
    sheet_cells: plan.cellWrites.length, sheet_rows_removed: plan.deleteRows.length, sheet_rows_added: plan.appendRows.length,
    merged_duplicates: plan.merged.length, conflicts: plan.conflicts.length, first_sync: first, columns_added: added, columns_removed: removed,
  };
  return { requests, sql, data, rowsAfter, changes, sheetId: sheet.sheetId, readAt: exists ? state.read_at : null };
}

/**
 * One-way tab (job.mode === 'mirror'): the table is an exact copy of the sheet, id = sheet row number, and the
 * sheet is never written. Used for tabs other workflows still write by row number (see SYNC_TABLES). The table is
 * only rewritten when its contents differ from the sheet.
 */
function planMirror({ job, sheet, state, massDropMin = 20 }) {
  if (!sheet) return { note: 'Tab "' + job.tab + '" was not found in the spreadsheet' };
  const exists = !!(state && state.exists);
  const header = sheet.values[0] || [];
  const pk = exists && state.pk ? state.pk : header.includes('id') ? 'row_id' : 'id';
  const { columns, colIndex } = sheetColumns(header, job.longHeaderNames || {}, pk);
  if (!columns.length) return { note: 'The sheet has no header row, nothing synced (the table was kept as it was)' };

  // Like the old mirror: a cell is stored only when it is not empty; a row only when something in it is not blank.
  const rows = [];
  sheet.values.slice(1).forEach((cells, i) => {
    const v = {};
    let any = false;
    for (const c of columns) {
      const x = clean(cells[colIndex[c]]);
      if (x === '') continue;
      v[c] = x;
      if (x.trim()) any = true;
    }
    if (any) rows.push({ pk: i + 2, v });
  });
  const dbRows = exists ? state.rows.map(r => {
    const v = { ...r };
    const key = Number(v.__pk);
    delete v.__pk;
    delete v[OID];
    return { pk: key, v };
  }) : [];
  const canon = (list) => JSON.stringify(list.map(r => [r.pk, Object.keys(r.v).sort().map(k => [k, r.v[k]])]));
  const sameColumns = exists && state.columns.length === columns.length && state.columns.every((c, i) => c === columns[i]);
  const unchanged = sameColumns && canon(rows) === canon(dbRows);
  if (!unchanged && dbRows.length > massDropMin && rows.length < dbRows.length / 2) {
    return { note: 'The sheet has ' + rows.length + ' rows but the table has ' + dbRows.length + ', not syncing (was the sheet cleared?)' };
  }

  const t = 'public.' + q(job.table);
  const sql = [];
  if (!unchanged) {
    if (!sameColumns) {
      sql.push('DROP TABLE IF EXISTS ' + t);
      sql.push('CREATE TABLE ' + t + ' (' + q(pk) + ' bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY' +
        columns.map(c => ', ' + q(c) + ' text').join('') + ')');
    } else {
      sql.push('DELETE FROM ' + t);
    }
    if (rows.length) {
      sql.push('INSERT INTO ' + t + ' (' + [pk, ...columns].map(q).join(', ') + ") OVERRIDING SYSTEM VALUE SELECT (x->>'pk')::bigint, " +
        columns.map(c => "x->'v'->>" + lit(c)).join(', ') + " FROM jsonb_array_elements(d->'rows') x");
    }
    sql.push('PERFORM setval(pg_get_serial_sequence(' + lit(t) + ', ' + lit(pk) + '), GREATEST((SELECT max(' + q(pk) + ') FROM ' + t + '), 1))');
  }
  return {
    requests: [], sql, data: unchanged ? {} : { rows }, rowsAfter: rows.length, sheetId: sheet.sheetId, readAt: null,
    changes: { one_way: true, rewritten: !unchanged, rows: rows.length, columns_changed: exists && !sameColumns },
  };
}

const statusSql = (job, rows, note) =>
  'INSERT INTO public.sync_status (table_name, checked_at, sheet_rows, note) VALUES (' + lit(job.table) + ', now(), ' + rows + ', ' + (note ? lit(note) : 'NULL') + ') ' +
  'ON CONFLICT (table_name) DO UPDATE SET ' + (note ? 'note = EXCLUDED.note' : 'checked_at = EXCLUDED.checked_at, sheet_rows = EXCLUDED.sheet_rows, note = NULL');

const tabsSql = (job, doc, sheetId, modifiedTime, synced) =>
  'INSERT INTO public.sync_tabs (table_name, doc, tab, sheet_id, modified_time, checked_at, synced_at) VALUES (' +
  [lit(job.table), lit(doc), lit(job.tab), sheetId === undefined || sheetId === null ? 'NULL' : Number(sheetId),
    modifiedTime ? lit(modifiedTime) : 'NULL', 'now()', synced ? 'now()' : 'NULL'].join(', ') + ') ' +
  'ON CONFLICT (table_name) DO UPDATE SET doc = EXCLUDED.doc, tab = EXCLUDED.tab, checked_at = EXCLUDED.checked_at' +
  (synced ? ', sheet_id = EXCLUDED.sheet_id, modified_time = EXCLUDED.modified_time, synced_at = EXCLUDED.synced_at' : '');

// A note for every tab of a spreadsheet that could not be synced this run (read or write failed).
function notesSql(doc, tabs, note) {
  const n = note.replace(/\s+/g, ' ').slice(0, 500);
  return tabs.map(j => statusSql(j, 0, n) + ';\n' + tabsSql(j, doc, null, null, false)).join(';\n');
}

/**
 * Plans one spreadsheet. Returns:
 *   requests     Google spreadsheets.batchUpdate requests (empty: nothing to write to the sheet)
 *   verify_hash  hash of the tabs being written, to re-check just before writing that nobody changed them meanwhile
 *   write_titles the tab titles being written
 *   apply_sql    the database transaction to run once the sheet write succeeded (or straight away when there is none)
 *   summary      per table, what changed (or the note why it was skipped)
 */
function planDoc({ doc, tabs, response, state, modifiedTime, newOid: makeOid = newOid }) {
  const sheets = extractTabs(response);
  const requests = [];
  const writeTitles = [];
  const blocks = [];
  const summary = {};
  for (const job of tabs) {
    const sheet = sheets[job.tab];
    const p = job.mode === 'mirror'
      ? planMirror({ job, sheet, state: state[job.table] })
      : planTab({ job, sheet, state: state[job.table], newOid: makeOid });
    if (p.note) {
      summary[job.table] = { note: p.note };
      blocks.push(statusSql(job, 0, p.note) + ';\n' + tabsSql(job, doc, sheet && sheet.sheetId, null, false) + ';');
      continue;
    }
    summary[job.table] = p.changes;
    if (p.requests.length) { requests.push(...p.requests); writeTitles.push(job.tab); }
    const dirtyClear = p.readAt
      ? 'DELETE FROM public.sync_dirty WHERE table_name = ' + lit(job.table) + ' AND dirty_at <= ' + lit(p.readAt) + '::timestamptz'
      : 'DELETE FROM public.sync_dirty WHERE table_name = ' + lit(job.table);
    // Each table in its own sub-block (a savepoint): one table failing doesn't hold back the others.
    blocks.push('BEGIN\nd := ' + json(p.data) + ';\n' +
      [...p.sql, dirtyClear, statusSql(job, p.rowsAfter, ''), tabsSql(job, doc, p.sheetId, modifiedTime, true)].join(';\n') + ';\n' +
      'EXCEPTION WHEN OTHERS THEN\n' +
      'INSERT INTO public.sync_status (table_name, checked_at, sheet_rows, note) VALUES (' + lit(job.table) +
      ", now(), 0, 'Database error: ' || SQLERRM) ON CONFLICT (table_name) DO UPDATE SET note = EXCLUDED.note;\n" +
      'END;');
  }
  const body = 'DECLARE d jsonb;\nBEGIN\n' +
    "PERFORM set_config('orbit.sync', 'on', true);\n" +
    'PERFORM pg_advisory_xact_lock(hashtext(' + lit('sync:' + doc) + '));\n' +
    blocks.join('\n') + '\nEND';
  return {
    requests, write_titles: writeTitles,
    verify_hash: tabsHash(sheets, writeTitles),
    apply_sql: 'DO ' + lit(body),
    summary,
  };
}

module.exports = {
  ensureSql, takeTurnSql, releaseTurnSql, stateSql, groupDocs, dueDocs, confirmedSql, readUrl, extractTabs, toIst, tabsHash,
  sheetColumns, sheetRequests, planTab, planMirror, planDoc, notesSql, newOid, lit, q, hash,
  clean, uq, statusSql, tabsSql, SHEET_FIELDS,
};
