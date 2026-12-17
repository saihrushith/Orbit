import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databaseService } from './database.mjs';
import { planRows, normalize, validate } from './mappings.mjs';
const config = {
  scope: 'marketing',
  reference: 'Marketing Leads',
  alias: 'March',
  zone: 'America/New_York',
  format: 'yyyy-MM-dd',
  doc: 'testing_document_id_1234',
  gid: 42,
  tab: 'First',
  key: 'ID',
  headers: ['ID', 'Address'],
  maps: [{ source: 'Address', target: 'Email', type: 'Email', write: true }],
};
test('scope, identity and conflicting edits', () => {
  assert.throws(() => validate({ ...config, scope: 'migration' }, config.headers, ['Email']));
  assert.throws(() =>
    planRows(
      config,
      [
        ['a', 'me@example.com'],
        ['a', 'me@example.com'],
      ],
      [],
    ),
  );
  const links = [
    { source_key: 'a', snapshot: { Email: 'me@example.com' }, current: { Email: 'new@example.com' } },
  ];
  assert.throws(() => planRows(config, [], links));
  assert.throws(() => planRows(config, [['a', 'other@example.com']], links));
  assert.equal(planRows(config, [['a', 'me@example.com']], links).writes[0].output, 'new@example.com');
});
test('normalize time, keep date-only dates, reject DST gaps and overlaps', () => {
  assert.equal(normalize('2026-05-01 22:30', 'Date and time', config), '02/05/2026 08:00');
  assert.equal(normalize('2026-05-01', 'Date', config), '01/05/2026');
  for (const d of ['2026-03-08 02:30', '2026-11-01 01:30'])
    assert.throws(() => normalize(d, 'Date and time', config));
});
test(
  'catalog, preview, import, retry, two-way edits and pause',
  { skip: !process.env.PGLITE_MODULE },
  async () => {
    const { PGlite } = await import(process.env.PGLITE_MODULE);
    const pg = new PGlite();
    await pg.exec(
      'CREATE TABLE ats(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,"Email" text,"References" text); CREATE TABLE sync_tabs(table_name text, doc text,tab text,sheet_id bigint); CREATE TABLE sync_status(table_name text,checked_at timestamptz,note text)',
    );
    const db = {
      query: async (sql, args) => {
        if (sql.includes('CREATE SCHEMA')) return pg.exec(sql);
        const r = await pg.query(sql, args);
        return { ...r, rowCount: r.rows.length || r.affectedRows };
      },
      connect: async () => db,
      release: () => {},
    };
    const lines = [config.headers, ['12', 'A@example.com']];
    const properties = { sheetId: 42, title: 'First', gridProperties: { columnCount: 3, rowCount: 10 } };
    const service = await databaseService(
      db,
      async (method, url, body) => {
        if (method === 'POST') {
          lines[1][1] = body.requests[0].updateCells.rows[0].values[0].userEnteredValue.stringValue;
          return {};
        }
        return {
          properties: { timeZone: 'Asia/Kolkata' },
          sheets: [
            {
              properties,
              data: [
                {
                  rowData: lines.map((row) => ({
                    values: row.map((formattedValue) => ({ formattedValue })),
                  })),
                },
              ],
            },
          ],
        };
      },
      false,
    );
    const catalog = await service({ op: 'catalog' });
    assert.ok(catalog.tables.some((t) => t.name === 'ats'));
    assert.ok(catalog.tables.find((t) => t.name === 'links').columns[0].links.length);
    const { token } = await service({ op: 'preview', config });
    await assert.rejects(service({ op: 'save', config, token: 'stale' }));
    const { id } = await service({ op: 'save', config, token });
    await assert.rejects(service({ op: 'save', config, token }));
    const retry = () => service({ op: 'retry', id });
    assert.equal((await retry()).stats.added, 1);
    assert.equal((await retry()).stats.added, 0);
    lines[1][1] = 'b@example.com';
    assert.equal((await retry()).stats.updated, 1);
    await pg.query('UPDATE ats SET "Email"=$1', ['c@example.com']);
    await retry();
    assert.equal(lines[1][1], 'c@example.com');
    await service({ op: 'toggle', enabled: false, id });
    await assert.rejects(retry());
    await pg.close();
  },
);
test('fixed position and owner are insert defaults and cannot write back', () => {
  const maps = [
    ...config.maps,
    ...['Position', 'Assigned To'].map((target) => ({
      target,
      fixed: ' Example ',
      type: 'Trim',
      write: false,
    })),
  ];
  const cfg = { ...config, maps },
    available = maps.map((m) => m.target);
  validate(cfg, cfg.headers, available);
  const rows = [['1', 'a@example.org']];
  const { base, patch } = planRows(cfg, rows, []).changes[0];
  assert.equal(patch.Position, 'Example');
  assert.equal(patch['Assigned To'], 'Example');
  const next = planRows(cfg, rows, [
    { source_key: '1', snapshot: base, current: { ...base, Position: 'Changed' } },
  ]);
  assert.deepEqual(next.changes, []);
  assert.deepEqual(next.writes, []);
  maps[1].write = true;
  assert.throws(() => validate(cfg, cfg.headers, available));
});
test('manual contacts and insert defaults preview, retry, then accept sheet changes', () => {
  const cfg = {
    ...config,
    maps: [
      { target: 'Email', type: 'Email', fixed: 'A@example.org', write: false },
      { target: 'Region', source: 'Address', fallback: 'India', type: 'Trim', write: true },
    ],
  };
  validate(cfg, cfg.headers, ['Email', 'Region']);
  const first = planRows(
    cfg,
    [
      ['1', ''],
      ['2', 'Australia'],
    ],
    [],
  );
  assert.deepEqual(first.examples, [
    { Email: 'a@example.org', Region: 'India' },
    { Email: 'a@example.org', Region: 'Australia' },
  ]);
  const { base, patch } = first.changes[0];
  const links = [{ source_key: '1', snapshot: base, current: patch }];
  const retry = planRows(cfg, [['1', '']], links);
  assert.deepEqual(retry.writes, []);
  assert.deepEqual(retry.changes, []);
  assert.equal(planRows(cfg, [['1', 'Canada']], links).changes[0].patch.Region, 'Canada');
  assert.throws(() => planRows({ ...cfg, maps: [{ ...cfg.maps[0], fixed: 'invalid' }] }, [['1', '']], []));
});
test('combined comments preserve label order, skip blanks and never send a combined answer back', () => {
  const m = {
    target: 'New Comments',
    type: 'Text',
    write: false,
    parts: [
      { source: 'Age', label: 'Age' },
      { source: 'Country', label: 'Current Country' },
      { source: 'Visa', label: 'Visa Interested:' },
    ],
  };
  const c = {
    ...config,
    headers: [...config.headers, 'Visa', 'Age', 'Country'],
    maps: [...config.maps, m, { target: 'Region', source: 'Country', type: 'Trim' }],
  };
  const check = () => validate(c, c.headers, ['Email', 'New Comments', 'Region']);
  check();
  const rows = [['1', 'a@example.org', 'No', '37', 'Australia']];
  const first = planRows(c, rows, []);
  assert.equal(first.examples[0]['New Comments'], 'Age: 37\nCurrent Country: Australia\nVisa Interested: No');
  const { base } = first.changes[0];
  const links = [{ source_key: '1', snapshot: base, current: base }];
  rows[0][3] = '';
  assert.equal(
    planRows(c, rows, links).changes[0].patch['New Comments'],
    'Current Country: Australia\nVisa Interested: No',
  );
  links[0].current = { ...base, 'New Comments': 'manual' };
  assert.throws(() => planRows(c, rows, links), /Both sides/);
  m.write = true;
  assert.throws(check);
  m.write = false;
  m.parts.push(m.parts[0]);
  assert.throws(check);
});
test('mixed ISO imports, numeric date choices, offsets and precision on writeback', () => {
  const cfg = { ...config, format: 'auto' };
  const stamp = '2026-12-02T05:51:41.922Z';
  for (const format of ['auto', 'iso', 'dd/MM/yyyy']) {
    assert.equal(normalize(stamp, 'Date', { ...cfg, format }), '02/12/2026');
    assert.equal(normalize(stamp, 'Date and time', { ...cfg, format }), '02/12/2026 11:21');
  }
  assert.equal(normalize('2026-12-02T23:30:00-04:00', 'Date', cfg), '03/12/2026');
  assert.equal(normalize('03/12/2026', 'Date', cfg, true, stamp), '2026-12-03T05:51:41.922Z');
  assert.equal(normalize('13/12/2026 5:01 PM', 'Date and time', cfg), '14/12/2026 03:31');
  assert.throws(() => normalize('02/12/2026', 'Date', cfg));
  assert.equal(normalize('02/12/2026', 'Date', { ...cfg, format: 'MM/dd/yyyy' }), '12/02/2026');
  assert.throws(() => normalize('2026-02-30T11:00:00Z', 'Date', cfg));
});
