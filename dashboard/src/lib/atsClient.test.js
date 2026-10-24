import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./dbClient.js', () => ({ getAccessToken: async () => 'token' }));

const { pushLeadToAts } = await import('./atsClient.js');

const COLUMNS = ['id', 'Date', 'Full Name', 'Email', 'PhoneNumber', 'Position', 'Status', 'New Comments'];
const ROWS = [
  { id: 2, Date: '01/10/2026', 'Full Name': 'Old Match', Email: '', PhoneNumber: '+61400111222', Position: 'OT', Status: 'Sourced', 'New Comments': 'a' },
  { id: 3, Date: '02/10/2026', 'Full Name': 'Maria Santos', Email: '', PhoneNumber: '639171234567', Position: 'OT', Status: 'Sourced', 'New Comments': '' }
];

let calls;
beforeEach(() => {
  calls = [];
  globalThis.fetch = vi.fn(async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const payload = body.action === 'load' ? { success: true, columns: COLUMNS, rows: ROWS } : { success: true, added: 1, merged: 0 };
    return { ok: true, status: 200, json: async () => payload };
  });
});
afterEach(() => { delete globalThis.fetch; });

const writes = () => calls.filter(c => c.action !== 'load');

describe('pushLeadToAts', () => {
  it('updates only the cells that differ on the newest row with the same phone, never the phone or the date', async () => {
    const res = await pushLeadToAts('639171234567', {
      'Full Name': 'Maria Santos', Email: 'maria@x.com', PhoneNumber: '+639171234567', Date: '09/10/2026', Status: 'Contacted', 'Not a column': 'x', Position: ''
    });
    expect(res).toEqual({ action: 'updated', changed: 2 });
    expect(writes().map(w => [w.action, w.id, w.column, w.value, w.expected])).toEqual([
      ['update', 3, 'Email', 'maria@x.com', ''],
      ['update', 3, 'Status', 'Contacted', 'Sourced']
    ]);
  });

  it('matches a phone written differently (last 8 digits)', async () => {
    await pushLeadToAts('61400111222', { 'New Comments': 'b' });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ id: 2, column: 'New Comments', value: 'b', expected: 'a' });
  });

  it('adds a new row, with today as its date, when no row has the phone', async () => {
    const res = await pushLeadToAts('61499999999', { 'Full Name': 'New Person', Position: 'OT' });
    expect(res.action).toBe('added');
    const append = writes()[0];
    expect(append.action).toBe('append');
    expect(append.rows[0]).toMatchObject({ 'Full Name': 'New Person', Position: 'OT' });
    expect(append.rows[0].Date).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
  });

  it('refuses a lead without a phone number', async () => {
    await expect(pushLeadToAts('', { 'Full Name': 'x' })).rejects.toThrow(/phone/i);
    expect(calls).toHaveLength(0);
  });
});
