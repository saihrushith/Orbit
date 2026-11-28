// Workflows that react to table changes (Leads -> ATS, ATS -> Reports) instead of Google Sheets triggers.
// Each "consumer" remembers a fingerprint (md5 of the row's values) of every row it has handled, per table, and
// on each run gets only rows whose fingerprint it has not seen: new rows and changed rows, like a sheet
// "row added or updated" trigger. Fingerprints are recorded in the same transaction as the writes they caused,
// so a failed run is simply retried. A consumer's first run records every existing row as handled (no replay).
// Pure: SQL strings in, SQL strings out, shared with the n8n Code nodes through bundle.js.
const { lit, q } = require('./engine');

const BASELINE = '__baseline__';

const SQL_FN_CHANGES = `
DECLARE
  rel regclass := to_regclass('public.' || quote_ident(tbl));
  pk text; data jsonb := '[]'; first boolean;
BEGIN
  IF rel IS NULL THEN RETURN jsonb_build_object('exists', false, 'baseline', false, 'rows', '[]'::jsonb); END IF;
  SELECT attname INTO pk FROM pg_attribute WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped AND attidentity <> '' LIMIT 1;
  first := NOT EXISTS (SELECT 1 FROM public.orbit_seen WHERE consumer = cons AND table_name = tbl);
  IF NOT first THEN
    EXECUTE format('SELECT coalesce(jsonb_agg(r ORDER BY (r->>''__pk'')::bigint), ''[]'') FROM (' ||
      'SELECT jsonb_strip_nulls(to_jsonb(t) - %L - ''_orbit_id'') || jsonb_build_object(''__pk'', to_jsonb(t) -> %L, ' ||
      '''__hash'', md5((to_jsonb(t) - %L - ''_orbit_id'')::text)) AS r FROM %s t) x ' ||
      'WHERE NOT EXISTS (SELECT 1 FROM public.orbit_seen s WHERE s.consumer = %L AND s.table_name = %L AND s.row_hash = x.r->>''__hash'')',
      coalesce(pk, ''), coalesce(pk, ''), coalesce(pk, ''), rel, cons, tbl) INTO data;
  END IF;
  RETURN jsonb_build_object('exists', true, 'baseline', first, 'rows', data, 'pk', pk);
END`;

// Records handled fingerprints, then forgets fingerprints of rows that no longer exist (so a row that later
// returns to an earlier value still counts as changed).
const SQL_FN_MARK = `
DECLARE
  rel regclass := to_regclass('public.' || quote_ident(tbl));
  pk text;
BEGIN
  INSERT INTO public.orbit_seen (consumer, table_name, row_hash)
    SELECT cons, tbl, h FROM jsonb_array_elements_text(hashes) h ON CONFLICT DO NOTHING;
  IF rel IS NULL THEN RETURN; END IF;
  SELECT attname INTO pk FROM pg_attribute WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped AND attidentity <> '' LIMIT 1;
  EXECUTE format('DELETE FROM public.orbit_seen s WHERE s.consumer = %L AND s.table_name = %L AND s.row_hash <> %L ' ||
    'AND s.row_hash NOT IN (SELECT md5((to_jsonb(t) - %L - ''_orbit_id'')::text) FROM %s t)',
    cons, tbl, '${BASELINE}', coalesce(pk, ''), rel);
END`;

// First run: everything already in the table counts as handled.
const SQL_FN_BASELINE = `
DECLARE
  rel regclass := to_regclass('public.' || quote_ident(tbl));
  pk text;
BEGIN
  INSERT INTO public.orbit_seen (consumer, table_name, row_hash) VALUES (cons, tbl, '${BASELINE}') ON CONFLICT DO NOTHING;
  IF rel IS NULL THEN RETURN; END IF;
  SELECT attname INTO pk FROM pg_attribute WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped AND attidentity <> '' LIMIT 1;
  EXECUTE format('INSERT INTO public.orbit_seen (consumer, table_name, row_hash) ' ||
    'SELECT %L, %L, md5((to_jsonb(t) - %L - ''_orbit_id'')::text) FROM %s t ON CONFLICT DO NOTHING', cons, tbl, coalesce(pk, ''), rel);
END`;

// Insert a JSON record into a table; keys that aren't columns (and the id / _orbit_id columns) are ignored, like a
// Google Sheets append ignored extra fields.
const SQL_FN_INSERT = `
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(k), ', ') INTO cols FROM jsonb_object_keys(data) k
    WHERE k NOT IN ('id', 'row_id', '_orbit_id')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = k);
  IF cols IS NULL THEN RETURN; END IF;
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I, %L)', tbl, cols, cols, tbl, data);
END`;

// Update the rows whose keycol equals data->>keycol with the record's fields, or insert it when there are none
// (a Google Sheets "append or update" matched on one column).
const SQL_FN_UPSERT = `
DECLARE sets text; n int;
BEGIN
  SELECT string_agg(format('%I = r.%I', k, k), ', ') INTO sets FROM jsonb_object_keys(data) k
    WHERE k NOT IN ('id', 'row_id', '_orbit_id')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = k);
  IF sets IS NULL THEN RETURN; END IF;
  EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I, %L) r WHERE coalesce(t.%I, '''') = %L',
    tbl, sets, tbl, data, keycol, coalesce(data->>keycol, ''));
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN PERFORM public.orbit_insert(tbl, data); END IF;
END`;

// Update one row (by id) with the record's fields.
const SQL_FN_UPDATE = `
DECLARE sets text;
BEGIN
  SELECT string_agg(format('%I = r.%I', k, k), ', ') INTO sets FROM jsonb_object_keys(data) k
    WHERE k NOT IN ('id', 'row_id', '_orbit_id')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = k);
  IF sets IS NULL THEN RETURN; END IF;
  EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I, %L) r WHERE t.id = %s', tbl, sets, tbl, data, rowid);
END`;

const setupSql = () => [
  'CREATE TABLE IF NOT EXISTS public.orbit_seen (consumer text NOT NULL, table_name text NOT NULL, row_hash text NOT NULL, ' +
    'PRIMARY KEY (consumer, table_name, row_hash))',
  'CREATE TABLE IF NOT EXISTS public.orbit_lease (name text PRIMARY KEY, until timestamptz NOT NULL)',
  'CREATE OR REPLACE FUNCTION public.orbit_changes(cons text, tbl text) RETURNS jsonb LANGUAGE plpgsql AS ' + lit(SQL_FN_CHANGES),
  'CREATE OR REPLACE FUNCTION public.orbit_seen_mark(cons text, tbl text, hashes jsonb) RETURNS void LANGUAGE plpgsql AS ' + lit(SQL_FN_MARK),
  'CREATE OR REPLACE FUNCTION public.orbit_seen_baseline(cons text, tbl text) RETURNS void LANGUAGE plpgsql AS ' + lit(SQL_FN_BASELINE),
  'CREATE OR REPLACE FUNCTION public.orbit_insert(tbl text, data jsonb) RETURNS void LANGUAGE plpgsql AS ' + lit(SQL_FN_INSERT),
  'CREATE OR REPLACE FUNCTION public.orbit_upsert(tbl text, keycol text, data jsonb) RETURNS void LANGUAGE plpgsql AS ' + lit(SQL_FN_UPSERT),
  'CREATE OR REPLACE FUNCTION public.orbit_update(tbl text, rowid bigint, data jsonb) RETURNS void LANGUAGE plpgsql AS ' + lit(SQL_FN_UPDATE),
].join(';\n');

// One run at a time per consumer; returns a row only when this run got the turn (a dead run's lease expires).
const takeSql = (name, minutes = 10) =>
  'INSERT INTO public.orbit_lease (name, until) VALUES (' + lit(name) + ', now() + interval ' + lit(minutes + ' minutes') + ') ' +
  'ON CONFLICT (name) DO UPDATE SET until = EXCLUDED.until WHERE public.orbit_lease.until < now() RETURNING name';
const releaseSql = (name) => "UPDATE public.orbit_lease SET until = '-infinity' WHERE name = " + lit(name);

const changesSql = (consumer, tables) =>
  'SELECT jsonb_build_object(' + tables.map(t => lit(t) + ', public.orbit_changes(' + lit(consumer) + ', ' + lit(t) + ')').join(', ') + ') AS changes';

// A lead row's identity is its source table and primary key. Read new rows independently of content
// fingerprints, because two real enquiries can have identical cell values.
const SQL_FN_LEAD_CHANGES = `
DECLARE
  prior jsonb := public.orbit_changes('leads_to_ats', tbl);
  rel regclass := to_regclass('public.' || quote_ident(tbl));
  pk text := prior->>'pk';
  mark bigint;
  initialize boolean;
  added jsonb;
  edited jsonb;
BEGIN
  IF rel IS NULL OR pk IS NULL THEN RETURN prior; END IF;
  SELECT max_id INTO mark FROM public.orbit_lead_watermark w WHERE w.tbl = $1;
  initialize := mark IS NULL;
  IF initialize THEN
    -- Establish the cutover without replaying historical enquiries.
    EXECUTE format('SELECT coalesce(max(%I), 0) FROM %s', pk, rel) INTO mark;
  END IF;
  EXECUTE format(
    'SELECT coalesce(jsonb_agg(r ORDER BY (r->>''__pk'')::bigint), ''[]''::jsonb) FROM (
       SELECT jsonb_strip_nulls(to_jsonb(t) - %1$L - ''_orbit_id'') ||
              jsonb_build_object(''__pk'', t.%2$I::text, ''__hash'', md5((to_jsonb(t) - %1$L - ''_orbit_id'')::text), ''__new'', true) AS r
       FROM %3$s t WHERE t.%2$I > $1 AND NOT EXISTS (
         SELECT 1 FROM public.orbit_lead_processed p WHERE p.tbl = $2 AND p.source_id = t.%2$I
       )
     ) x', pk, pk, rel) INTO added USING mark, tbl;
  SELECT coalesce(jsonb_agg(r ORDER BY (r->>'__pk')::bigint), '[]'::jsonb) INTO edited
    FROM jsonb_array_elements(prior->'rows') r
    WHERE (r->>'__pk')::bigint NOT IN (SELECT (item->>'__pk')::bigint FROM jsonb_array_elements(added) item);
  RETURN prior || jsonb_build_object('rows', edited || added, 'mark', mark::text, 'initialize', initialize);
END`;

const leadSetupSql = () => [
  setupSql(),
  'CREATE TABLE IF NOT EXISTS public.orbit_lead_watermark (tbl text PRIMARY KEY, max_id bigint NOT NULL, set_at timestamptz NOT NULL DEFAULT now())',
  'CREATE TABLE IF NOT EXISTS public.orbit_lead_processed (tbl text NOT NULL, source_id bigint NOT NULL, PRIMARY KEY (tbl, source_id))',
  'CREATE OR REPLACE FUNCTION public.orbit_lead_changes(tbl text) RETURNS jsonb LANGUAGE plpgsql AS ' + lit(SQL_FN_LEAD_CHANGES),
].join(';\n');

const leadChangesSql = (tables) =>
  'SELECT jsonb_build_object(' + tables.map(t => lit(t) + ', public.orbit_lead_changes(' + lit(t) + ')').join(', ') + ') AS changes';

function leadProgressStatements(changes) {
  const statements = [];
  for (const [table, change] of Object.entries(changes)) {
    if (!/^\d+$/.test(change?.mark ?? '')) continue;
    if (change.initialize) statements.push('INSERT INTO public.orbit_lead_watermark (tbl, max_id) VALUES (' + lit(table) + ', ' + lit(change.mark) + '::bigint)' +
      ' ON CONFLICT (tbl) DO NOTHING');
    // Keep the cutover watermark fixed. A lower ID can commit after a higher ID from a concurrent transaction.
    const ids = change.rows.filter(row => row.__new).map(row => String(row.__pk));
    if (ids.some(id => !/^\d+$/.test(id))) throw new Error('Invalid lead source ID');
    if (ids.length) statements.push('INSERT INTO public.orbit_lead_processed (tbl, source_id) SELECT ' + lit(table) +
      ', id::bigint FROM jsonb_array_elements_text(' + lit(JSON.stringify(ids)) + '::jsonb) id ON CONFLICT DO NOTHING');
  }
  return statements;
}

/** Rows of one table's changes as a sheet trigger would give them: header -> value, plus row_number (= id). */
function triggerRows(change, headerOf = {}) {
  if (!change || !change.exists || change.baseline) return [];
  return change.rows.map(r => {
    const out = {};
    for (const [k, v] of Object.entries(r)) if (k !== '__pk' && k !== '__hash') out[headerOf[k] || k] = v;
    out.row_number = r.__pk;
    return out;
  });
}

/** PL/pgSQL statements recording what this run handled (to put after its writes, in the same block). */
function markStatements(consumer, changes) {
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
}

const doBlock = (statements) => (statements.length ? 'DO ' + lit('BEGIN\n' + statements.join(';\n') + ';\nEND') : 'SELECT 1');
const value = (v) => (v === null || v === undefined || String(v) === '' ? 'NULL' : lit(String(v)));

// ---------------------------------------------------------------------------------------- Leads -> ATS writes

// What the former Google Sheets nodes wrote: "Append new lead to ATS" (Created Date goes to the Date column) and
// the five "Update ATS (...)" nodes, each matching on its own columns and writing its own fields. Like those
// nodes, an update changes the first matching row only, and a field the item doesn't carry is left alone.
const APPEND_FIELDS = {
  'Full Name': 'Full Name', Email: 'Email', AlternateEmail: 'AlternateEmail', PhoneNumber: 'PhoneNumber', Region: 'Region',
  Position: 'Position', References: 'References', Status: 'Status', 'New Comments': 'New Comments',
  'Latest Comments': 'Latest Comments', 'Screening Date': 'Screening Date', 'Candidate Follow-up Date': 'Candidate Follow-up Date',
  Date: 'Created Date',
};
const UPDATE_ROUTES = {
  phone_position: { match: ['PhoneNumber', 'Position'], set: ['Full Name', 'Email', 'Position', 'New Comments', 'Screening Date', 'PhoneNumber'] },
  row_number: { match: ['row_number'], set: ['Full Name', 'Email', 'Status', 'New Comments', 'PhoneNumber', 'Position'] },
  phone_position_ref: { match: ['PhoneNumber', 'Position', 'References'], set: ['PhoneNumber', 'Position', 'References', 'Full Name'] },
  phone_with_screening: { match: ['PhoneNumber'], set: ['Full Name', 'Email', 'Position', 'New Comments', 'Screening Date', 'PhoneNumber'] },
  phone_no_screening: { match: ['PhoneNumber'], set: ['Full Name', 'Email', 'Position', 'New Comments', 'PhoneNumber'] },
  phone_claim: { match: ['PhoneNumber'], set: ['Full Name', 'Email', 'Position', 'References', 'New Comments'] },
  row_claim: { match: ['row_number'], set: ['Full Name', 'Email', 'Position', 'References', 'New Comments'] },
  row_edit: { match: ['row_number'], set: ['Full Name', 'Email', 'New Comments'] },
};

/**
 * Statements applying the mapper's output to the ats table.
 * @param items  mapper output: { op: 'append' | 'update', __update: route, ...fields }
 * @param columns the ats table's columns (fields for columns it doesn't have are skipped)
 */
function atsStatements(items, columns, table = 'ats', pk = 'id') {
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
        ' = (SELECT ' + q(pk) + ' FROM ' + t + ' WHERE ' + where.join(' AND ') + ' ORDER BY ' + q(pk) + ' DESC LIMIT 1)');
      updated++;
    } else skipped++;
  }
  return { statements: out, appended, updated, skipped };
}

// ------------------------------------------------------------------------------------- ATS -> Reports writes

const REPORT_TABLES = { 'Health Care': 'report_health_care', Blank: 'report_blank', Migration: 'report_migration',
  'Organic Migration': 'report_organic_migration', Scania: 'report_scania', Toyota: 'report_toyota' };

/** Statements applying the Reports router's plan (op update / append / delete on a tab, row_number = id). */
// Fields that aren't columns of the report table are ignored (orbit_insert / orbit_update), as the old Sheets nodes
// ignored extra data.
function reportStatements(items) {
  const out = [];
  for (const it of items) {
    const table = REPORT_TABLES[it.tab];
    if (!table) continue;
    const fields = Object.fromEntries(Object.entries(it).filter(([k]) => !['op', 'tab', 'row_number'].includes(k)));
    const record = lit(JSON.stringify(fields)) + '::jsonb';
    const id = Number(it.row_number) || 0;
    if (it.op === 'append') out.push('PERFORM public.orbit_insert(' + lit(table) + ', ' + record + ')');
    else if (it.op === 'update') out.push('PERFORM public.orbit_update(' + lit(table) + ', ' + id + ', ' + record + ')');
    else if (it.op === 'delete') out.push('DELETE FROM public.' + q(table) + ' WHERE id = ' + id);
  }
  return out;
}

module.exports = {
  setupSql, leadSetupSql, leadChangesSql, leadProgressStatements, takeSql, releaseSql, changesSql, triggerRows, markStatements, doBlock, atsStatements, reportStatements,
  APPEND_FIELDS, UPDATE_ROUTES, REPORT_TABLES, value,
};
