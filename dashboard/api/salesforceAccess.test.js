import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SALESFORCE_ONLY_ROLE } from '../src/lib/portalAccess.js';
import { canAccessPortal } from '../src/lib/teamAuth.js';
import { issueToken, readToken } from './_lib/session.js';
import { requireTeamMember } from './_lib/server.js';
import { denied } from './db.js';

const { callData } = vi.hoisted(() => ({ callData: vi.fn() }));
vi.mock('./_lib/orbitData.js', () => ({ callData, getDb: () => null }));

const member = { id: 'salesforce-fixture', email: 'scope@example.invalid', role: SALESFORCE_ONLY_ROLE, status: 'approved', is_active: true };
beforeEach(() => {
  vi.stubEnv('ORBIT_AUTH_SECRET', 'test-only-signing-key-0000000000000000');
  callData.mockResolvedValue({ rows: [member] });
});
afterEach(() => vi.unstubAllEnvs());

test('Salesforce-only sessions are rejected by endpoints unless explicitly allowed', async () => {
  const token = issueToken(member);
  const req = { headers: { authorization: 'Bearer ' + token } };
  expect(readToken(token)).toMatchObject({ sub: member.id, salesforceOnly: true });
  expect(readToken(token.slice(3))).toBeNull();
  await expect(requireTeamMember(req)).rejects.toMatchObject({ status: 403 });
  await expect(requireTeamMember(req, ['admin'])).rejects.toMatchObject({ status: 403 });
  await expect(requireTeamMember(req, ['admin', SALESFORCE_ONLY_ROLE])).resolves.toMatchObject({ member });
  const legacy = { headers: { authorization: 'Bearer ' + issueToken({ ...member, role: 'sales' }) } };
  await expect(requireTeamMember(legacy, ['admin', SALESFORCE_ONLY_ROLE])).rejects.toMatchObject({ status: 401 });
});

test('the role opens only Salesforce Data and can read only its own profile', () => {
  expect(canAccessPortal(member, 'salesforce')).toBe(true);
  for (const portal of ['admin', 'sales', 'ats', 'ats-marketing', 'mail', 'email', 'email-sales', 'analytics', 'content']) {
    expect(canAccessPortal(member, portal)).toBe(false);
  }
  const self = { table: 'team_members', op: 'select', filters: [{ col: 'id', op: 'eq', value: member.id }] };
  expect(denied(member, self)).toBeNull();
  expect(denied(member, { ...self, filters: [] })).toBeTruthy();
  expect(denied(member, { ...self, op: 'update' })).toBeTruthy();
  expect(denied(member, { ...self, table: 'conversations' })).toBeTruthy();
});
