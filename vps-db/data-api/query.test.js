const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuery } = require('./query');

test('a read lists only known columns and quotes every value', () => {
  const sql = buildQuery({ op: 'select', table: 'messages', columns: 'body,created_at', filters: [{ col: 'sender_phone', op: 'eq', value: "x' OR '1'='1" }], order: [{ col: 'created_at', ascending: false }], limit: 5 });
  assert.match(sql, /SELECT "body", "created_at" FROM public\."messages" WHERE "sender_phone" = 'x'' OR ''1''=''1' ORDER BY "created_at" DESC LIMIT 5/);
});

test('unknown tables, columns and unsafe writes are refused', () => {
  const bad = [
    { op: 'select', table: 'pg_user' },
    { op: 'select', table: 'messages', columns: 'body;drop table messages' },
    { op: 'select', table: 'team_members', columns: 'password_hash' },
    { op: 'update', table: 'messages', values: { body: 'x' } },
    { op: 'delete', table: 'messages' },
    { op: 'insert', table: 'messages', values: [] },
    { op: 'upsert', table: 'app_settings', values: { key: 'k' } },
    { op: 'select', table: 'messages', filters: [{ col: 'body', op: 'drop', value: 1 }] },
    { op: 'frobnicate', table: 'messages' }
  ];
  for (const request of bad) assert.throws(() => buildQuery(request), undefined, JSON.stringify(request));
});

test('a write merges on the key and returns rows only when asked', () => {
  const sql = buildQuery({ op: 'upsert', table: 'app_settings', values: [{ key: 'k', value: 'v' }], onConflict: 'key' });
  assert.match(sql, /ON CONFLICT \("key"\) DO UPDATE SET "value" = EXCLUDED\."value"/);
  assert.match(buildQuery({ op: 'insert', table: 'messages', values: { sender_phone: '1', sender_type: 'ai', body: 'x' }, returning: false }), /RETURNING 1 AS ok/);
});

test('an update filters on the aliased table so a value with quotes cannot change its meaning', () => {
  const sql = buildQuery({ op: 'update', table: 'conversations', values: { name: 'a"b' }, filters: [{ col: 'id', op: 'eq', value: 'x"y' }] });
  assert.match(sql, /WHERE z\."id" = 'x"y'/);
});
