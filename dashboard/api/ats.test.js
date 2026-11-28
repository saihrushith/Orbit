import { describe, expect, it } from 'vitest';
import atsHandler, { authorizeAtsUpdate, scopeAppend, trafficReport, validateAtsRequest } from './ats.js';

const fakeRes = () => {
  const res = { statusCode: 200, headers: {}, body: null };
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { res.body = body; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  return res;
};

describe('validateAtsRequest', () => {
  it('passes through only the fields each action needs', () => {
    expect(validateAtsRequest({ action: 'load', user: { id: 'spoofed' } })).toEqual({ action: 'load', table: 'ats' });
    expect(validateAtsRequest({ action: 'update', id: 12, column: 'Status', value: 'Placed', expected: 'Sourced', extra: 1 }))
      .toEqual({ action: 'update', id: 12, column: 'Status', value: 'Placed', expected: 'Sourced', table: 'ats' });
    expect(validateAtsRequest({ action: 'update', id: 12, column: 'Status', value: '' }).expected).toBe('');
  });

  it('rejects bad rows, columns and oversized cells', () => {
    expect(() => validateAtsRequest({ action: 'update', id: 1, column: 'Status', value: 'x' })).toThrow(/Invalid row/);
    expect(() => validateAtsRequest({ action: 'update', id: '5', column: 'Status', value: 'x' })).toThrow(/Invalid row/);
    expect(() => validateAtsRequest({ action: 'update', id: 5, column: '', value: 'x' })).toThrow(/Invalid column/);
    expect(() => validateAtsRequest({ action: 'update', id: 5, column: 'Status', value: 'x'.repeat(50_001) })).toThrow(/at most/);
  });

  it('requires a new row to have at least one filled, text-only field', () => {
    expect(() => validateAtsRequest({ action: 'append', values: { Status: '  ' } })).toThrow(/at least one/);
    expect(() => validateAtsRequest({ action: 'append', values: { Status: 5 } })).toThrow(/at most/);
    expect(validateAtsRequest({ action: 'append', values: { 'Full Name': 'Asha' } }).rows).toEqual([{ 'Full Name': 'Asha' }]);
  });

  it('accepts many pasted rows and says which row is wrong', () => {
    const rows = Array.from({ length: 250 }, (_, i) => ({ 'Full Name': 'Person ' + i, Status: 'Sourced' }));
    expect(validateAtsRequest({ action: 'append', rows }).rows).toHaveLength(250);
    expect(() => validateAtsRequest({ action: 'append', rows: [{ A: 'x' }, { A: ' ' }] })).toThrow(/row 2/);
    expect(() => validateAtsRequest({ action: 'append', rows: [] })).toThrow(/between 1 and/);
    expect(() => validateAtsRequest({ action: 'append', rows: Array.from({ length: 2001 }, () => ({ A: 'x' })) })).toThrow(/between 1 and/);
  });

  it('takes the sheet to work on, but never a Reports tab or anything that is not a plain table name', () => {
    expect(validateAtsRequest({ action: 'load', table: 'visa_189' }).table).toBe('visa_189');
    expect(validateAtsRequest({ action: 'tables', table: 'x' })).toEqual({ action: 'tables' });
    expect(() => validateAtsRequest({ action: 'load', table: 'report_migration' })).toThrow(/Unknown sheet/);
    expect(() => validateAtsRequest({ action: 'load', table: 'ats; drop table ats' })).toThrow(/Unknown sheet/);
    expect(() => validateAtsRequest({ action: 'load', table: 5 })).toThrow(/Unknown sheet/);
  });

  it('rejects unknown actions and oversized views', () => {
    expect(() => validateAtsRequest({ action: 'purge' })).toThrow(/Unknown action/);
    expect(() => validateAtsRequest({ action: 'saveView', view: { filters: { a: ['x'.repeat(100_001)] } } })).toThrow(/too large/);
  });
});

describe('delete rows', () => {
  it('requires an administrator to delete from any sheet', () => {
    const request = { action: 'delete', table: 'ats', ids: [7] };
    expect(() => scopeAppend(request, { role: 'ats', accessProfile: 'Harry' })).toThrow(/admin/);
    expect(scopeAppend(request, { role: 'admin' })).toBe(request);
  });

  it('takes a list of row ids for one sheet', () => {
    expect(validateAtsRequest({ action: 'delete', table: 'email_contacts_all', ids: [5, 6] })).toEqual({ action: 'delete', ids: [5, 6], table: 'email_contacts_all' });
  });
  it('rejects empty, oversized or invalid id lists', () => {
    expect(() => validateAtsRequest({ action: 'delete', ids: [] })).toThrow(/between 1 and/);
    expect(() => validateAtsRequest({ action: 'delete', ids: Array.from({ length: 1001 }, (_, i) => i + 2) })).toThrow(/between 1 and/);
    expect(() => validateAtsRequest({ action: 'delete', ids: [1] })).toThrow(/Invalid row/);
    expect(() => validateAtsRequest({ action: 'delete', ids: ['7'] })).toThrow(/Invalid row/);
  });
});

it('requires a branch-compatible reference on scoped edits', async () => {
  await expect(authorizeAtsUpdate({ action: 'update', table: 'ats', column: 'References', value: 'Marketing Leads' }, 'migration')).rejects.toMatchObject({ status: 403 });
});

describe('ats handler', () => {
  it('only accepts POST', async () => {
    const res = fakeRes();
    await atsHandler({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(405);
  });

  it('requires a signed-in user', async () => {
    const res = fakeRes();
    await atsHandler({ method: 'POST', headers: {}, body: { action: 'load' } }, res);
    expect(res.statusCode).toBe(401);
  });
});

describe('website traffic (Google Analytics)', () => {
  it('needs real dates in a sensible range', () => {
    expect(validateAtsRequest({ action: 'analytics', from: '2026-11-01', to: '2026-11-14' })).toEqual({ action: 'analytics', from: '2026-11-01', to: '2026-11-14', kind: 'overview' });
    expect(() => validateAtsRequest({ action: 'analytics', from: '2026-11-14', to: '2026-11-01' })).toThrow('Invalid dates');
    expect(() => validateAtsRequest({ action: 'analytics', from: '2026-02-31', to: '2026-03-01' })).toThrow('Invalid dates');
    expect(() => validateAtsRequest({ action: 'analytics', from: '2025-01-01', to: '2026-11-14' })).toThrow('at most');
  });
  it('asks for the channel report when told to', () => {
    expect(validateAtsRequest({ action: 'analytics', kind: 'channels', from: '2026-11-01', to: '2026-11-14' }).kind).toBe('channels');
  });
  it('says plainly when the property is not set up', async () => {
    delete process.env.GA4_PROPERTY_ID;
    await expect(trafficReport({ from: '2026-11-01', to: '2026-11-14' }, { role: 'ats', email: 'x@y.com' })).rejects.toThrow('not connected yet');
  });
});

describe('adding rows by the team (scopeAppend)', () => {
  const rows = [{ 'Full Name': 'Asha' }];
  const append = (table = 'ats', r = rows) => ({ action: 'append', table, rows: r });
  it('an admin adds anything, untouched', () => {
    const req = append('visa_485');
    expect(scopeAppend(req, { role: 'admin', name: 'Sai' })).toBe(req);
  });
  it('only the three salespeople add rows, and only to the ATS sheet', () => {
    expect(() => scopeAppend(append('visa_485'), { role: 'team', name: 'Ravi' })).toThrow(/Only an admin/);
    expect(() => scopeAppend(append(), { role: 'team', name: 'Ravi' })).toThrow(/Sales team portal/);   // only the sales team adds leads
  });
  it("Vivek's rows are Marketing rows and his own; Deeksha's and Harry's are Migration rows and their own", () => {
    expect(scopeAppend(append(), { role: 'team', name: 'Vivek Singh', accessProfile: 'Vivek' }).rows).toEqual([{ 'Full Name': 'Asha', References: 'Marketing Leads', 'Assigned To': 'Vivek' }]);
    expect(scopeAppend(append(), { role: 'team', name: 'Harry', accessProfile: 'Harry' }).rows).toEqual([{ 'Full Name': 'Asha', 'Assigned To': 'Harry' }]);
    expect(scopeAppend(append('ats', [{ 'Full Name': 'B', 'Assigned To': 'Deeksha' }]), { role: 'team', name: 'Harry', accessProfile: 'Harry' }).rows[0]['Assigned To']).toBe('Deeksha'); // a name they typed stays
  });
  it('a row of the other side is refused', () => {
    expect(() => scopeAppend(append('ats', [{ 'Full Name': 'B', References: 'Marketing Leads' }]), { role: 'team', name: 'Harry', accessProfile: 'Harry' })).toThrow(/Marketing/);
    expect(() => scopeAppend(append('ats', [{ 'Full Name': 'B', References: 'Migration Leads' }]), { role: 'team', name: 'Vivek', accessProfile: 'Vivek' })).toThrow(/Migration|Marketing/);
  });
});
