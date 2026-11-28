import { describe, expect, it } from 'vitest';
import { canAccessPortal } from './teamAuth';
import { emailMailboxOf } from './portalAccess';
import { defaultMapping } from './atsGrid';
import { denied } from '../../api/db.js';
import { scopeAppend } from '../../api/ats.js';

const rahul = { id: 'r', name: 'Rahul', accessProfile: 'maria', role: 'email_lead', status: 'approved' };
const srikanth = { id: 's', name: 'Srikanth', accessProfile: 'sales', role: 'email_lead', status: 'approved' };
const admin = { id: 'a', name: 'Boss', role: 'admin', status: 'approved' };
const deeksha = { id: 'd', name: 'Deeksha Divakar', accessProfile: 'Deeksha', role: 'ats', status: 'approved' };

describe('email dashboards: who opens what', () => {
  it('Rahul opens only Maria\'s email dashboard, Srikanth only the sales@ one', () => {
    expect(emailMailboxOf(rahul)).toBe('maria');
    expect(emailMailboxOf(srikanth)).toBe('sales');
    for (const p of ['ats', 'ats-marketing', 'admin', 'sales', 'mail', 'analytics', 'content', 'email-sales']) expect(canAccessPortal(rahul, p)).toBe(false);
    expect(canAccessPortal(rahul, 'email')).toBe(true);
    for (const p of ['ats', 'admin', 'sales', 'mail', 'email']) expect(canAccessPortal(srikanth, p)).toBe(false);
    expect(canAccessPortal(srikanth, 'email-sales')).toBe(true);
  });

  it('denies an approved email account without a configured profile, regardless of display name', () => {
    const member = { role: 'email_lead', status: 'approved', name: 'Srikanth' };
    expect(canAccessPortal(member, 'email-sales')).toBe(false);
    expect(canAccessPortal(member, 'ats')).toBe(false);
    expect(denied(member, { table: 'sl_email_messages', op: 'select' })).toBe('Not available');
    expect(() => scopeAppend({ action: 'load', table: 'ats' }, member)).toThrow();
  });

  it('admins open both, Deeksha keeps her own mailbox and not the others', () => {
    expect(canAccessPortal(admin, 'email')).toBe(true);
    expect(canAccessPortal(admin, 'email-sales')).toBe(true);
    expect(canAccessPortal(deeksha, 'mail')).toBe(true);
    expect(canAccessPortal(deeksha, 'email')).toBe(false);
    expect(canAccessPortal(deeksha, 'email-sales')).toBe(false);
  });
});

describe('api/db.js for email accounts', () => {
  const sel = (table, filters) => ({ op: 'select', table, filters });
  it('reads only their own mailbox tables', () => {
    expect(denied(srikanth, sel('sl_email_messages'))).toBeNull();
    expect(denied(srikanth, sel('email_messages'))).toBe('Not available');
    expect(denied(rahul, sel('email_messages'))).toBeNull();
    expect(denied(rahul, sel('sl_email_messages'))).toBe('Not available');
    expect(denied(rahul, sel('conversations'))).toBe('Not available');
  });

  it('reads and saves only their own drafts setting', () => {
    expect(denied(rahul, sel('app_settings', [{ col: 'key', op: 'eq', value: 'email_drafts_maria' }]))).toBeNull();
    expect(denied(rahul, sel('app_settings', [{ col: 'key', op: 'eq', value: 'whatsapp_access_token' }]))).toBe('Not available');
    expect(denied(rahul, sel('app_settings'))).toBe('Not available');
    expect(denied(srikanth, { op: 'upsert', table: 'app_settings', values: [{ key: 'email_drafts_sales', value: '{}' }], onConflict: 'key' })).toBeNull();
    expect(denied(srikanth, { op: 'upsert', table: 'app_settings', values: [{ key: 'email_drafts_maria', value: '{}' }], onConflict: 'key' })).not.toBeNull();
    expect(denied(srikanth, { op: 'update', table: 'team_members', values: { role: 'admin' }, filters: [{ col: 'id', op: 'eq', value: 's' }] })).not.toBeNull();
  });
});

describe('api/ats.js for email accounts', () => {
  it('pastes contacts into their own lists only and never deletes', () => {
    const rows = [{ 'Email ID': 'a@b.com' }];
    expect(scopeAppend({ action: 'append', table: 'sl_construction', rows }, srikanth).rows).toEqual(rows);
    expect(() => scopeAppend({ action: 'append', table: 'email_universities', rows }, srikanth)).toThrow();
    expect(() => scopeAppend({ action: 'load', table: 'ats' }, rahul)).toThrow();
    expect(scopeAppend({ action: 'load', table: 'email_contacts' }, rahul).table).toBe('email_contacts');
    expect(() => scopeAppend({ action: 'append', table: 'email_contacts', rows }, rahul)).toThrow();
    expect(() => scopeAppend({ action: 'delete', table: 'email_universities', ids: [3] }, rahul)).toThrow();
    expect(scopeAppend({ action: 'tables' }, rahul).action).toBe('tables');
  });
});

describe('pasting a sheet whose header repeats a name', () => {
  it('maps by position when "F1"/"F2" appear twice', () => {
    const cols = ['Date', 'Full name', 'First Name', 'Last Name', 'Designation', 'Mailing Date', 'F', 'F1', 'F2', 'F3'];
    const table = [['Date', 'Full name ', 'F1', 'F2', 'Designation', 'Mailing Date', 'F', 'F1', 'F2', 'F3'], ['1/1', 'A B', 'A', 'B', 'Dean', '', '', '', '', '']];
    expect(defaultMapping(table, cols, true)).toEqual(cols);
  });
});
