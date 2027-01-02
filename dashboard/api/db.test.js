import { beforeAll, describe, expect, it } from 'vitest';
import { denied, redact } from './db.js';
import { OUTREACH_OWNER_ID } from '../src/lib/portalAccess.js';
import { issueToken, readToken } from './_lib/session.js';

beforeAll(() => { process.env.ORBIT_AUTH_SECRET = 'x'.repeat(40); });

const admin = { id: 'a1', role: 'admin' };
const sales = { id: 's1', role: 'sales' };

describe('who may change what', () => {
  it('lets any approved member read everything but only admins change settings and team members', () => {
    expect(denied(sales, { table: 'conversations', op: 'update' })).toBeNull();
    expect(denied(sales, { table: 'team_members', op: 'select' })).toBeNull();
    expect(denied(sales, { table: 'team_members', op: 'update' })).toMatch(/admin/);
    expect(denied(sales, { table: 'app_settings', op: 'upsert' })).toMatch(/admin/);
    expect(denied(admin, { table: 'app_settings', op: 'upsert' })).toBeNull();
    expect(denied(admin, { table: 'team_members', op: 'update' })).toBeNull();
    for (const table of ['ats_phone_copies', 'ats_edit_log', 'ats_lead_events']) {
      expect(denied(admin, { table, op: 'select' })).toBe('Not available');
      expect(denied(sales, { table, op: 'select' })).toBe('Not available');
    }
  });

  it('never creates accounts or removes your own', () => {
    expect(denied(admin, { table: 'team_members', op: 'insert' })).toMatch(/sign-up/);
    expect(denied(admin, { table: 'team_members', op: 'delete', filters: [{ col: 'id', op: 'eq', value: 'a1' }] })).toMatch(/own account/);
    expect(denied(admin, { table: 'team_members', op: 'delete', filters: [{ col: 'id', op: 'eq', value: 'b2' }] })).toBeNull();
  });

  it('gives the superadmin normal admin privileges while protecting their account record', () => {
    const superadmin = { id: OUTREACH_OWNER_ID, role: 'admin' };
    expect(denied(superadmin, { table: 'team_members', op: 'select' })).toBeNull();
    expect(denied(superadmin, { table: 'app_settings', op: 'upsert' })).toBeNull();
    expect(denied(admin, {
      table: 'team_members', op: 'update', filters: [{ col: 'id', op: 'eq', value: OUTREACH_OWNER_ID }]
    })).toMatch(/managed separately/);
  });

  it('keeps the WhatsApp token away from browsers', () => {
    const data = redact({ table: 'app_settings' }, { rows: [{ key: 'whatsapp_access_token', value: 'EAAB' }, { key: 'auto_followup_enabled', value: 'true' }] });
    expect(data.rows[0].value).not.toContain('EAAB');
    expect(data.rows[1].value).toBe('true');
    expect(redact({ table: 'messages' }, { rows: [{ key: 'whatsapp_access_token', value: 'x' }] }).rows[0].value).toBe('x');
  });
});

describe('session tokens', () => {
  it('round-trips and rejects forged or expired tokens', () => {
    const token = issueToken({ id: 'u1', email: 'a@b.c' }, 1_000_000);
    expect(readToken(token, 1_000_000).sub).toBe('u1');
    expect(readToken(token, 1_000_000 + 13 * 3600_000)).toBeNull();
    const [h, p, s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', exp: 9_999_999_999 })).toString('base64url');
    expect(readToken(`${h}.${forged}.${s}`, 1_000_000)).toBeNull();
    expect(readToken('garbage', 1)).toBeNull();
    expect(readToken(`${h}.${p}.`, 1)).toBeNull();
  });
});
