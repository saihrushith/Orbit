import { openDrive } from './drive.mjs';
import { openVault } from './googleVault.mjs';
import { createSheetsClient } from './sheets.mjs';
import { RequestError } from './errors.mjs';
import { check, digest, fields, types, validate, planRows } from './mappings.mjs';
import sources from '../sheet-sources.js';
import engine from '../sync/engine.js';

const setup = `
CREATE SCHEMA IF NOT EXISTS orbit_mapping;
CREATE TABLE IF NOT EXISTS orbit_mapping.sources (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, doc text NOT NULL, gid bigint NOT NULL,
 config jsonb NOT NULL, enabled boolean NOT NULL DEFAULT true, actor text NOT NULL,
 checked timestamptz, error text, stats jsonb, UNIQUE(doc,gid));
CREATE TABLE IF NOT EXISTS orbit_mapping.links (
 source bigint REFERENCES orbit_mapping.sources(id), source_key text NOT NULL, ats_id bigint NOT NULL UNIQUE,
 snapshot jsonb NOT NULL, PRIMARY KEY(source,source_key));
`;
const schema = `
SELECT n.nspname AS schema,c.relname AS name,c.relkind AS kind,greatest(c.reltuples,0)::bigint AS estimate,
 json_agg(json_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),
 'required',a.attnotnull,'primary',EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid AND i.indisprimary AND a.attnum=ANY(i.indkey)),
 'links',(SELECT json_agg(format('%s.%I',k.confrelid::regclass,b.attname))
 FROM pg_constraint k JOIN pg_attribute b ON b.attrelid=k.confrelid AND b.attnum=k.confkey[array_position(k.conkey,a.attnum)]
 WHERE k.conrelid=c.oid AND k.contype='f' AND a.attnum=ANY(k.conkey))) ORDER BY a.attnum) AS columns
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
 WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
 AND a.attnum>0 AND NOT a.attisdropped AND has_table_privilege(c.oid,'SELECT')
 GROUP BY n.nspname,c.oid ORDER BY n.nspname,c.relname`;
const root = 'https://sheets.googleapis.com/v4/spreadsheets/';
const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
const available = async (db) =>
  (
    await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='ats' AND data_type IN ('text','character varying') ORDER BY ordinal_position",
    )
  ).rows
    .map((r) => r.column_name)
    .filter((c) => fields.includes(c));
const legacy = new Set((process.env.DIRECT_SYNC_TABLES || '').split(',').filter(Boolean));
const problem = (e) =>
  e instanceof RequestError ? e.message : 'Database operation failed. Retry or check server logs.';

async function inspect(google, doc) {
  check(google, 'Google Sheets is not connected. Configure the service account first.');
  check(typeof doc === 'string' && /^[\w-]{15,150}$/.test(doc), 'Enter a Google spreadsheet ID or link.');
  const r = await google(
    'GET',
    root + doc + '?fields=properties(timeZone),sheets(properties(sheetId,title,gridProperties))',
  );
  return {
    zone: r.properties.timeZone,
    tabs: r.sheets.map((s) => s.properties).filter((s) => s.gridProperties),
  };
}

async function read(google, config) {
  const { doc, tab, gid } = config;
  const info = await inspect(google, doc);
  const sheet = info.tabs.find((t) => t.title === tab && t.sheetId === gid);
  check(sheet, 'Tab changed. Fetch its name and headers again.');
  check(
    sheet.gridProperties.rowCount * sheet.gridProperties.columnCount <= 1500000,
    'Remove unused grid rows or split this tab before importing.',
  );
  const range = encodeURIComponent("'" + tab.replaceAll("'", "''") + "'");
  const r = await google(
    'GET',
    root +
      doc +
      '?ranges=' +
      range +
      '&fields=sheets(properties(sheetId),data(rowData(values(formattedValue,userEnteredValue(formulaValue)))))',
  );
  check(r.sheets?.[0]?.properties.sheetId === gid, 'Tab identity changed.');
  const [head = [], ...lines] = (r.sheets[0].data?.[0]?.rowData || []).map((row) =>
    (row.values || []).map((c) => c.userEnteredValue?.formulaValue || c.formattedValue || ''),
  );
  const headers = head.map((h) => String(h).trim());
  check(
    headers.length && headers.every(Boolean) && new Set(headers).size === headers.length,
    'Use unique, non-empty column names in row 1.',
  );
  check(
    lines.every((row) => row.length <= headers.length),
    'There are values beyond the last header.',
  );
  return { headers, lines };
}

async function prepare(db, google, config, id) {
  const { doc, tab, gid } = config;
  const data = await read(google, config);
  check(
    !sources.jobs.some((j) => j.doc === doc && j.tab === tab),
    'This tab already has a registered sync. Avoid running two writers.',
  );
  const busy = await db.query('SELECT 1 FROM public.sync_tabs WHERE doc=$1 AND (tab=$2 OR sheet_id=$3)', [
    doc,
    tab,
    gid,
  ]);
  check(!busy.rowCount, 'This tab already belongs to a database table.');
  check(
    digest(config.headers) === digest(data.headers),
    'Headers changed. Fetch and review the columns again.',
  );
  validate(config, data.headers, await available(db));
  const mapped = new Set([
    config.key,
    ...config.maps.flatMap((m) => m.parts?.map((p) => p.source) ?? [m.source]).filter(Boolean),
  ]);
  for (const row of data.lines) {
    for (const col of mapped) {
      check(
        !String(row[data.headers.indexOf(col)] ?? '').startsWith('='),
        'Mapped columns must contain values, not formulas.',
      );
    }
  }
  const links = id
    ? (
        await db.query(
          `SELECT l.source_key,l.snapshot,l.ats_id,to_jsonb(a) AS current
    FROM orbit_mapping.links l LEFT JOIN public.ats a ON a.id=l.ats_id WHERE source=$1`,
          [id],
        )
      ).rows
    : [];
  const plan = planRows(config, data.lines, links);
  return { ...plan, hash: digest(data), token: digest([config, data]) };
}

async function apply(db, google, source) {
  const { config, id } = source;
  const plan = await prepare(db, google, config, id);
  if (plan.writes.length) {
    const latest = await read(google, config);
    check(digest(latest) === plan.hash, 'Sheet changed while syncing. Will retry.');
    const requests = plan.writes.map((w) => ({
      updateCells: {
        start: { sheetId: config.gid, rowIndex: w.row - 1, columnIndex: w.col },
        rows: [{ values: [{ userEnteredValue: { stringValue: w.output } }] }],
        fields: 'userEnteredValue',
      },
    }));
    check(Buffer.byteLength(JSON.stringify(requests)) < 1900000, 'Write batch too large. Split the updates.');
    await google('POST', root + config.doc + ':batchUpdate', { requests });
  }
  // Each mapping and its new ATS record commit together. A retry cannot insert an already linked lead.
  await db.query('BEGIN');
  try {
    for (const { prior, id: key, patch, base } of plan.changes) {
      const cols = Object.keys(patch);
      if (!prior) {
        const values = [...Object.values(patch), config.reference.trim()];
        const result = await db.query(
          'INSERT INTO public.ats (' +
            [...cols, 'References'].map(quote).join(',') +
            ') VALUES (' +
            values.map((_, i) => '$' + (i + 1)).join(',') +
            ') RETURNING id',
          values,
        );
        await db.query('INSERT INTO orbit_mapping.links VALUES ($1,$2,$3,$4)', [
          id,
          key,
          result.rows[0].id,
          base,
        ]);
      } else {
        const rc = await db.query('SELECT to_jsonb(a) AS record FROM public.ats a WHERE id=$1 FOR UPDATE', [
          prior.ats_id,
        ]);
        check(
          rc.rowCount && config.maps.every((m) => rc.rows[0].record[m.target] === prior.current[m.target]),
          'ATS changed during sync. Retrying.',
        );
        if (cols.length)
          await db.query(
            'UPDATE public.ats SET ' +
              cols.map((c, i) => quote(c) + '=$' + (i + 2)).join(',') +
              ' WHERE id=$1',
            [prior.ats_id, ...Object.values(patch)],
          );
        await db.query('UPDATE orbit_mapping.links SET snapshot=$3 WHERE source=$1 AND source_key=$2', [
          id,
          key,
          base,
        ]);
      }
    }
    const stats = { rows: plan.count, added: plan.added, updated: plan.updated, written: plan.writes.length };
    await db.query('UPDATE orbit_mapping.sources SET checked=now(),error=null,stats=$2 WHERE id=$1', [
      id,
      stats,
    ]);
    await db.query('COMMIT');
    return stats;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}

async function run(pool, google, id, drive, actor) {
  const db = await pool.connect();
  try {
    const lock = await db.query("SELECT pg_try_advisory_lock(hashtext('ats-map:'||$1::text)) AS ok", [id]);
    check(lock.rows[0].ok, 'Already syncing. Refresh shortly.');
    const source = (await db.query('SELECT * FROM orbit_mapping.sources WHERE id=$1 AND enabled', [id]))
      .rows[0];
    check(source, 'Connection paused or missing.');
    check(
      !source.config.oauth || !actor || source.actor === String(actor),
      'Only the Google connection owner can sync this file.',
    );
    try {
      const client = source.config.oauth ? (await drive.access(source.actor)).sheets : google;
      return await apply(db, client, source);
    } catch (e) {
      await db.query('UPDATE orbit_mapping.sources SET error=$2 WHERE id=$1', [id, problem(e)]);
      throw e;
    }
  } finally {
    db.release(true);
  }
}

// Existing registered tables retain their own three-way merge and conflict archive.
// Opt in only AFTER removing the corresponding jobs from the previous scheduler.
export async function selectWriter(doc, google, drive) {
  check(/^[\w-]{15,150}$/.test(doc), 'Invalid registered spreadsheet ID.');
  for (const [name, get] of [
    ['Service account', () => google],
    ['OAuth', () => drive?.registeredAccount()],
  ]) {
    try {
      const client = await get();
      if (client && (await client.canEdit(doc))) return { client, name };
    } catch {
      /* Metadata checks only. Never retry writes with another credential. */
    }
  }
  throw new RequestError(400, 'Could not verify editor access. Check Google sharing and retry.');
}

export async function checkRegistered(pool, google, drive, doc) {
  const { rows } = await pool.query(
    'SELECT table_name,tab,sheet_id,synced_at FROM public.sync_tabs WHERE doc=$1',
    [doc],
  );
  check(rows.length, 'Unknown registered spreadsheet.');
  const { client, name } = await selectWriter(doc, google, drive);
  const meta = await client('GET', root + doc + '?fields=sheets(properties(sheetId,title))');
  return {
    success: true,
    writer: name,
    tabs: rows.map((r) => ({
      table: r.table_name,
      ready: Boolean(
        r.synced_at &&
        r.sheet_id != null &&
        meta.sheets.some((s) => s.properties.sheetId === Number(r.sheet_id) && s.properties.title === r.tab),
      ),
    })),
  };
}
async function registered(pool, google, drive) {
  if (!legacy.size) return;
  const rows = (
    await pool.query(
      'SELECT table_name,doc,tab,sheet_id FROM public.sync_tabs WHERE table_name=ANY($1) AND synced_at IS NOT NULL',
      [[...legacy]],
    )
  ).rows;
  const docs = engine.groupDocs(
    rows.map(({ table_name: table, doc, tab, sheet_id }) => {
      // Registered recruitment tabs are in the live registry but not the older workflow builder.
      // Never infer a merge key for a newly discovered table.
      const mapping = sources.jobs.find((j) => j.table === table);
      return {
        ...(mapping || { longHeaderNames: {}, keyTable: '' }),
        table,
        doc,
        tab,
        mode: 'sync',
        gid: Number(sheet_id),
      };
    }),
  );
  for (const { doc, tabs } of docs) {
    const db = await pool.connect();
    try {
      const lock = await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS ok', ['sync:' + doc]);
      if (!lock.rows[0].ok) continue;
      const { client } = await selectWriter(doc, google, drive);
      const fetchSheet = () => client('GET', engine.readUrl(doc, tabs));
      const response = await fetchSheet();
      check(
        tabs.every((t) =>
          response.sheets?.some((s) => s.properties.title === t.tab && s.properties.sheetId === t.gid),
        ),
        'Google tab identity changed.',
      );
      const { state } = (await db.query(engine.stateSql(tabs.map((t) => t.table)))).rows[0];
      check(
        tabs.every((t) => state[t.table]?.synced && state[t.table].has_oid),
        'Missing sync baseline.',
      );
      const plan = engine.planDoc({ doc, tabs, response, state });
      if (plan.requests.length) {
        const latest = await fetchSheet();
        check(digest(response) === digest(latest), 'The spreadsheet changed during sync.');
        await client('POST', root + doc + ':batchUpdate', { requests: plan.requests });
      }
      await db.query(plan.apply_sql);
    } catch (e) {
      await db.query(engine.notesSql(doc, tabs, problem(e)));
    } finally {
      db.release(true);
    }
  }
}

export async function databaseService(pool, google, schedule = true) {
  await pool.query(setup);
  const vault = await openVault(pool, process.env.ATS_VAULT_KEY);
  if (vault?.current()) google = createSheetsClient(vault.current());
  const drive = vault && (await openDrive(pool, process.env.ATS_VAULT_KEY));
  async function tick() {
    try {
      const ids = await pool.query(
        'SELECT id FROM orbit_mapping.sources WHERE enabled ORDER BY checked NULLS FIRST',
      );
      for (const { id } of ids.rows) {
        try {
          await run(pool, google, id, drive);
        } catch (e) {
          console.error('Mapping failed', id, e.name);
        }
      }
      await registered(pool, google, drive);
    } catch (e) {
      console.error('Sync unavailable', e.name);
    } finally {
      setTimeout(tick, 60000).unref();
    }
  }
  if ((google || drive) && schedule) void tick();
  return async ({ op, config, id, actor, token, enabled, doc, raw, property }) => {
    if (op === 'registeredAccess') return checkRegistered(pool, google, drive, doc);
    if (op?.startsWith('drive')) {
      check(drive, 'Drive storage unavailable.');
      return drive.handle({ op, actor: String(actor), config, raw });
    }
    if (op === 'googleTest' || op === 'googleSave') {
      check(vault, 'Credential storage is not configured.');
      const result = await vault.handle({ op, raw, actor, doc, property });
      if (op === 'googleSave') {
        const start = !google && !drive && schedule;
        google = createSheetsClient(vault.current());
        if (start) void tick();
      }
      return result;
    }
    if (op === 'catalog') {
      const tables = (await pool.query(schema)).rows;
      const connections = (
        await pool.query(
          'SELECT actor,id,config,enabled,checked,error,stats FROM orbit_mapping.sources ORDER BY id',
        )
      ).rows;
      const status = (
        await pool.query(
          'SELECT t.table_name,t.doc,t.tab,s.checked_at,s.note IS NOT NULL AS issue FROM public.sync_tabs t LEFT JOIN public.sync_status s USING(table_name)',
        )
      ).rows;
      const registry = new Map(
        sources.jobs.map((j) => [j.table, { table_name: j.table, doc: j.doc, tab: j.tab }]),
      );
      for (const entry of status) registry.set(entry.table_name, entry);
      return {
        success: true,
        tables,
        connections: connections
          .filter((c) => !c.config.oauth || c.actor === String(actor))
          .map(({ actor, ...rest }) => rest),
        drive: drive && (await drive.status(actor)),
        registered: [...registry.values()].map((s) => ({
          ...s,
          direct: !!google && legacy.has(s.table_name),
        })),
        connected: !!google,
        vault: vault?.status(),
        fields: await available(pool),
        types,
      };
    }
    const client = config?.oauth === true ? await drive.bind(String(actor), config) : google;
    check(!config?.oauth || config.oauth === true, 'Invalid Google source.');
    if (op === 'tabs') return { success: true, ...(await inspect(client, config?.oauth ? config.doc : doc)) };
    if (op === 'headers') return { success: true, headers: (await read(client, config)).headers };
    if (op === 'toggle') {
      check(typeof enabled === 'boolean', 'Choose pause or resume.');
      const changed = await pool.query(
        "UPDATE orbit_mapping.sources SET enabled=$2 WHERE id=$1 AND (config->>'oauth' IS DISTINCT FROM 'true' OR actor=$3)",
        [id, enabled, String(actor)],
      );
      check(changed.rowCount, 'Unknown source.');
      return { success: true };
    }
    if (op === 'retry') return { success: true, stats: await run(pool, google, id, drive, actor) };
    check(op === 'preview' || op === 'save', 'Unknown operation.');
    const plan = await prepare(pool, client, config);
    if (op === 'preview')
      return { success: true, examples: plan.examples, count: plan.count, token: plan.token };
    check(token === plan.token, 'The sheet or mapping has changed. Preview again.');
    const saved = await pool.query(
      'INSERT INTO orbit_mapping.sources(doc,gid,config,actor) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
      [config.doc, config.gid, config, String(actor)],
    );
    check(saved.rowCount, 'This tab already has a mapping. Check the connections list.');
    return { success: true, id: saved.rows[0].id };
  };
}

export function configuredGoogle() {
  const raw = process.env.ATS_GOOGLE_JSON_BASE64;
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64').toString());
    if (c.type === 'service_account' && c.client_email && c.private_key)
      return createSheetsClient({
        type: c.type,
        client_email: c.client_email,
        private_key: c.private_key,
      });
  } catch {
    console.error('Invalid Google service account configuration');
  }
  return null;
}
