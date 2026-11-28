import { beforeAll, describe, expect, it } from 'vitest';
import { browserQuery, denied } from './db.js';
import { issueToken, readToken } from './_lib/session.js';

beforeAll(() => { process.env.ORBIT_AUTH_SECRET = 'x'.repeat(40); });

const admin = { id: 'a1', role: 'admin' };
const sales = { id: 's1', role: 'sales' };

describe('who may change what', () => {
  it('preserves shared conversation access and keeps settings and team writes admin-only', () => {
    expect(denied(sales, { table: 'conversations', op: 'update' })).toBeNull();
    expect(denied(sales, { table: 'team_members', op: 'select' })).toBeNull();
    expect(denied(sales, { table: 'team_members', op: 'update' })).toMatch(/admin/);
    expect(denied(sales, { table: 'app_settings', op: 'upsert' })).toMatch(/admin/);
    expect(denied(admin, { table: 'app_settings', op: 'upsert', onConflict: 'key', values: { key: 'auto_followup_enabled', value: 'true' } })).toBeNull();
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

  it('excludes private settings before projection and suppresses return values on writes', () => {
    const read = { table: 'app_settings', op: 'select', columns: ['value'], count: true };
    for (const member of [sales, admin]) {
      const keys = browserQuery(member, read).filters.at(-1).value;
      expect(keys).toContain('auto_followup_enabled');
      expect(keys).not.toContain('whatsapp_access_token');
      expect(keys).not.toContain('sales_email_smtp');
      expect(keys).not.toContain('master_password');
    }
    const write = { table: 'app_settings', op: 'upsert', onConflict: 'key', values: [{ key: 'whatsapp_access_token' }], returning: true };
    expect(denied(admin, write)).toBeNull();
    expect(browserQuery(admin, write).returning).toBe(false);
  });

  it('keeps internal tables on their dedicated APIs and allows only analytics columns on shared mail reads', () => {
    for (const table of ['track_events', 'track_devices', 'lead_tasks', 'task_events', 'mail_accounts', 'mail_templates', 'webinar_emails']) {
      for (const member of [sales, admin]) expect(denied(member, { table, op: 'select' })).toBe('Not available');
    }
    expect(denied(sales, { table: 'email_messages', op: 'select', columns: 'id,date' })).toBeNull();
    for (const columns of ['*', [], ['body_text'], 'id,body_html']) {
      expect(denied(sales, { table: 'email_messages', op: 'select', columns })).toBe('Not available');
    }
    expect(denied(sales, { table: 'email_messages', op: 'select', columns: 'id', filters: [{ col: 'body_text' }] })).toBe('Not available');
    expect(denied(sales, { table: 'dk_email_messages', op: 'select', columns: 'id' })).toBe('Not available');
    expect(denied(sales, { table: 'email_messages', op: 'update' })).toBe('Not available');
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
