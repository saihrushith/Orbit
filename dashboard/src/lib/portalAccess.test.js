import { describe, expect, it } from 'vitest';
import { blockedPortals, restrictedScope, canUseOrbitOutreach, cleanAccess, OUTREACH_OWNER_ID, OUTREACH_OWNER_EMAIL } from './portalAccess';
import { canAccessPortal } from './teamAuth';

describe('portal access of the three salespeople', () => {
  it('Vivek has no Migration ATS, Deeksha and Harry have no Marketing ATS', () => {
    expect(blockedPortals({ name: 'Vivek Singh', role: 'ats' })).toEqual(['ats']);
    expect(blockedPortals({ name: 'Deeksha Divakar', role: 'ats' })).toEqual(['ats-marketing']);
    expect(blockedPortals({ name: 'Harry', role: 'ats' })).toEqual(['ats-marketing']);
    expect(restrictedScope({ name: 'Vivek Singh', role: 'ats' })).toBe('marketing');
    expect(restrictedScope({ name: 'Harry', role: 'ats' })).toBe('migration');
  });
  it('nobody else is limited, and admins see everything', () => {
    expect(blockedPortals({ name: 'Sirisha Prasad', role: 'ats' })).toEqual([]);
    expect(restrictedScope({ name: 'Sirisha Prasad', role: 'ats' })).toBeNull();
    expect(blockedPortals({ name: 'Vivek Singh', role: 'admin' })).toEqual([]);
    expect(restrictedScope({ name: 'Executive Director (Admin HQ)', role: 'admin' })).toBeNull();
  });
});

describe('private Orbit Outreach workspace', () => {
  const owner = { id: OUTREACH_OWNER_ID, email: OUTREACH_OWNER_EMAIL, role: 'admin', status: 'approved', is_active: true,
    access: { portals: ['outreach', 'analytics', 'email', 'ats'] } };

  it('grants the superadmin all admin workspaces plus Outreach', () => {
    expect(canAccessPortal(owner, 'outreach')).toBe(true);
    expect(canAccessPortal(owner, 'linkedin')).toBe(false);
    for (const portal of ['admin', 'crm', 'ats', 'ats-marketing', 'sales', 'mail', 'analytics', 'content', 'salesforce', 'email', 'email-sales']) {
      expect(canAccessPortal(owner, portal)).toBe(true);
      expect(canAccessPortal({ ...owner, id: 'an-admin' }, portal)).toBe(true);
    }
    expect(cleanAccess({ portals: ['outreach', 'content'] }).portals).toEqual(['content']);
  });

  it('rejects admins, mailbox accounts and other custom accounts', () => {
    const others = [
      { ...owner, id: 'an-admin', role: 'admin' },
      { ...owner, id: 'email-user', role: 'email_lead', name: 'Rahul' },
      { ...owner, id: 'another-custom-login', role: 'custom' },
      { ...owner, role: 'custom' },
      { ...owner, email: 'another@orbit.com' },
      { ...owner, status: 'pending' },
      { ...owner, is_active: false },
    ];
    for (const other of others) {
      expect(canAccessPortal(other, 'outreach')).toBe(false);
      expect(canUseOrbitOutreach(other)).toBe(false);
    }
  });
});
