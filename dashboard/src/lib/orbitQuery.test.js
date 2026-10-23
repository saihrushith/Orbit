import { describe, expect, it } from 'vitest';
import { createQueryClient } from './orbitQuery.js';

const recorder = (rows = [], count) => {
  const calls = [];
  const client = createQueryClient(async (req) => { calls.push(req); return { rows, count }; }, async () => 7);
  return { client, calls };
};

describe('query builder', () => {
  it('describes a read as plain data', async () => {
    const { client, calls } = recorder([{ id: 1 }]);
    const res = await client.from('messages').select('body').eq('sender_phone', '61').in('sender_type', ['ai', 'human']).order('created_at', { ascending: false }).limit(1);
    expect(res).toEqual({ data: [{ id: 1 }], error: null, count: null });
    expect(calls[0]).toMatchObject({
      table: 'messages', op: 'select', columns: 'body', limit: 1,
      filters: [{ col: 'sender_phone', op: 'eq', value: '61' }, { col: 'sender_type', op: 'in', value: ['ai', 'human'] }],
      order: [{ col: 'created_at', ascending: false }]
    });
  });

  it('a write returns rows only when select() follows, like the old client', async () => {
    const { client, calls } = recorder([{ id: 'a' }]);
    expect(await client.from('messages').insert([{ body: 'x' }])).toEqual({ data: null, error: null, count: null });
    expect(calls[0]).toMatchObject({ op: 'insert', returning: false });
    const withRows = await client.from('messages').insert([{ body: 'x' }]).select().single();
    expect(withRows.data).toEqual({ id: 'a' });
    expect(calls[1]).toMatchObject({ op: 'insert', returning: true });
  });

  it('single() fails on zero or many rows, maybeSingle() tolerates none', async () => {
    expect((await recorder([]).client.from('t').select().single()).error.code).toBe('PGRST116');
    expect((await recorder([{}, {}]).client.from('t').select().maybeSingle()).error.code).toBe('PGRST116');
    expect(await recorder([]).client.from('t').select().maybeSingle()).toEqual({ data: null, error: null, count: null });
  });

  it('match, range, upsert options and counts', async () => {
    const { client, calls } = recorder([], 42);
    const res = await client.from('conversations').select('id', { count: 'exact' }).match({ a: 1, b: 2 }).range(10, 19);
    expect(res.count).toBe(42);
    expect(calls[0]).toMatchObject({ offset: 10, limit: 10, count: true });
    expect(calls[0].filters).toHaveLength(2);
    await client.from('app_settings').upsert([{ key: 'k' }], { onConflict: 'key' });
    expect(calls[1]).toMatchObject({ op: 'upsert', onConflict: 'key', ignoreDuplicates: false });
  });

  it('turns a failing transport into { error } instead of throwing', async () => {
    const client = createQueryClient(async () => { throw Object.assign(new Error('boom'), { status: 403 }); }, async () => 1);
    expect((await client.from('t').select()).error).toMatchObject({ message: 'boom', status: 403 });
  });

  it('rpc passes through its result', async () => {
    expect(await recorder().client.rpc('claim_auto_followup', {})).toEqual({ data: 7, error: null });
  });
});
