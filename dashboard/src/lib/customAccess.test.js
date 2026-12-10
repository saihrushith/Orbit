// Logins with hand-picked dashboards: they get exactly what was granted, and the server refuses the rest.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../../api/_lib/orbitData.js', () => ({ callData: vi.fn(), getDb: () => null }));

import { callData } from '../../api/_lib/orbitData.js';
import { denied } from '../../api/db.js';
import { checkCustom } from '../../api/ats.js';
import { requireTeamMember } from '../../api/_lib/server.js';
import { createAccount } from '../../api/_lib/accounts.js';
import { issueToken } from '../../api/_lib/session.js';
import { blockedPortals, canUseMail, cleanAccess, customRows, restrictedScope } from './portalAccess.js';
import { canAccessPortal } from './teamAuth.js';

const login = (access, name = 'Priya') => ({ id: 'c1', name, role: 'custom', status: 'approved', access: cleanAccess(access) });
const painter = login({ portals: ['ats-marketing'], references: ['Marketing Leads'], positions: ['Spray Painter'] });
const rows = [
  { id: 2, References: 'Marketing Leads', Position: ' spray  painter ' },
  { id: 3, References: 'Marketing Leads', Position: 'Chef' },
  { id: 4, References: 'Scania Leads', Position: 'Spray Painter' },
  { id: 5, References: '', Position: 'Spray Painter' }
];

describe('custom logins', () => {
  beforeEach(() => { callData.mockReset(); process.env.ORBIT_AUTH_SECRET = 'x'.repeat(40); });

  it('add rows only when allowed, and only leads they could see', async () => {
    const append = (rows) => ({ action: 'append', table: 'ats', rows });
    await expect(checkCustom(append([{ References: 'Marketing Leads', Position: 'Spray Painter' }]), painter)).rejects.toThrow('Can add rows');
    const adder = login({ portals: ['ats-marketing'], references: ['Marketing Leads'], positions: ['Spray Painter'], addRows: true });
    const ok = await checkCustom(append([{ References: 'marketing leads', Position: 'Spray Painter', 'Assigned To': 'Vivek' }]), adder);
    expect(ok.rows).toEqual([{ References: 'marketing leads', Position: 'Spray Painter' }]);
    await expect(checkCustom(append([{ References: 'Marketing Leads', Position: 'Chef' }]), adder)).rejects.toThrow('outside your access');
    const side = await checkCustom(append([{ References: '', Position: 'Chef' }]), login({ portals: ['ats-marketing'], addRows: true }));
    expect(side.rows[0].References).toBe('Marketing Leads');
    expect(cleanAccess({ portals: ['mail'], addRows: true }).addRows).toBe(false);
  });

  it('see only the matching leads of the granted dashboard', () => {
    expect(customRows(rows, painter).map(r => r.id)).toEqual([2]);
    expect(customRows(rows, login({ portals: ['ats-marketing'] })).map(r => r.id)).toEqual([2, 3, 4]);
    expect(customRows(rows, login({ portals: ['ats'] })).map(r => r.id)).toEqual([5]);
    expect(customRows(rows, login({}))).toEqual([]);
  });

  it('open only the granted dashboards, whatever their first name is', () => {
    const harry = login({ portals: ['content'] }, 'Harry Deeksha');
    expect(canAccessPortal(harry, 'content')).toBe(true);
    for (const portal of ['ats', 'ats-marketing', 'admin', 'sales', 'mail', 'salesforce']) expect(canAccessPortal(harry, portal)).toBe(false);
    expect(canUseMail(login({ portals: ['content'] }, 'Deeksha'))).toBe(false);
    expect(restrictedScope(harry)).toBeNull();
    expect(blockedPortals(harry)).toEqual([]);
  });

  it('can edit a lead they were given, and nothing else in the ATS', async () => {
    callData.mockResolvedValueOnce({ rows: [rows[0]] });
    await expect(checkCustom({ action: 'update', table: 'ats', id: 2, column: 'Status' }, painter)).resolves.toBeTruthy();
    callData.mockResolvedValueOnce({ rows: [rows[1]] });
    await expect(checkCustom({ action: 'update', table: 'ats', id: 3, column: 'Status' }, painter)).rejects.toThrow('not part of your access');
    for (const request of [{ action: 'update', table: 'ats', id: 2, column: 'References' }, { action: 'append', table: 'ats' }, { action: 'delete', table: 'ats' },
      { action: 'load', table: 'email_contacts' }, { action: 'analytics' }]) {
      await expect(checkCustom(request, painter)).rejects.toThrow();
    }
  });

  it('reach only their own profile and what their dashboards read', () => {
    const self = { op: 'select', table: 'team_members', filters: [{ col: 'id', op: 'eq', value: 'c1' }] };
    expect(denied(painter, self)).toBeNull();
    for (const table of ['team_members', 'app_settings', 'conversations', 'messages', 'raw_data', 'email_messages']) {
      expect(denied(painter, { op: 'select', table })).toBe('Not available');
    }
    const analyst = login({ portals: ['analytics'] });
    expect(denied(analyst, { op: 'select', table: 'messages', columns: 'sender_phone,created_at' })).toBeNull();
    expect(denied(analyst, { op: 'select', table: 'messages', columns: '*' })).toBe('Not available');
    expect(denied(analyst, { op: 'update', table: 'raw_data' })).toBe('Not available');
    const mailer = login({ portals: ['email-sales'] });
    expect(denied(mailer, { op: 'select', table: 'sl_email_messages' })).toBeNull();
    expect(denied(mailer, { op: 'select', table: 'email_messages' })).toBe('Not available');
    expect(denied(mailer, { op: 'upsert', table: 'app_settings', values: { key: 'access:c1', value: '{}' } })).toBe('Not available');
  });

  it('are refused by endpoints that did not opt in, and have no access when none is saved', async () => {
    callData.mockImplementation(async ({ request }) => (request.table === 'team_members'
      ? { rows: [{ id: 'c9', name: 'No Grants', role: 'custom', status: 'approved', is_active: true }] }
      : { rows: [] }));
    const req = { headers: { authorization: `Bearer ${issueToken({ id: 'c9', email: 'a@b.co' })}` } };
    await expect(requireTeamMember(req)).rejects.toThrow('not allowed');
    const { member } = await requireTeamMember(req, undefined, { allowCustom: true });
    expect(member.access.portals).toEqual([]);
  });

  it('are approved only after their access is saved', async () => {
    const calls = [];
    callData.mockImplementation(async (body) => { calls.push(body.op === 'query' ? `${body.request.op} ${body.request.table}` : body.op); return { id: 'n1' }; });
    await createAccount({ name: 'New', email: 'new@orbit.test', password: 'long enough', access: { portals: ['content'] } }, { name: 'Admin' });
    expect(calls).toEqual(['auth_signup', 'upsert app_settings', 'update team_members']);
    await expect(createAccount({ name: 'N', email: 'n@orbit.test', password: 'long enough', access: { portals: [] } }, { name: 'Admin' })).rejects.toThrow('at least one');
    await expect(createAccount({ name: 'N', email: 'n@orbit.test', password: 'long enough', access: { portals: ['analytics', 'ats'], positions: ['Chef'] } }, { name: 'Admin' })).rejects.toThrow('Analytics');
  });
});
