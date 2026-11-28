import { describe, expect, it } from 'vitest';
import { blockedPortals, restrictedScope } from './portalAccess';

describe('portal access of the three salespeople', () => {
  it('Vivek has no Migration ATS, Deeksha and Harry have no Marketing ATS', () => {
    expect(blockedPortals({ name: 'Vivek Singh', accessProfile: 'Vivek', role: 'ats' })).toEqual(['ats']);
    expect(blockedPortals({ name: 'Deeksha Divakar', accessProfile: 'Deeksha', role: 'ats' })).toEqual(['ats-marketing']);
    expect(blockedPortals({ name: 'Harry', accessProfile: 'Harry', role: 'ats' })).toEqual(['ats-marketing']);
    expect(restrictedScope({ name: 'Vivek Singh', accessProfile: 'Vivek', role: 'ats' })).toBe('marketing');
    expect(restrictedScope({ name: 'Harry', accessProfile: 'Harry', role: 'ats' })).toBe('migration');
  });
  it('nobody else is limited, and admins see everything', () => {
    expect(blockedPortals({ name: 'Sirisha Prasad', role: 'ats' })).toEqual([]);
    expect(restrictedScope({ name: 'Sirisha Prasad', role: 'ats' })).toBeNull();
    expect(blockedPortals({ name: 'Vivek Singh', role: 'admin' })).toEqual([]);
    expect(restrictedScope({ name: 'Executive Director (Admin HQ)', role: 'admin' })).toBeNull();
  });
});
