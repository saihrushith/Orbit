import { describe, expect, it } from 'vitest';
import { addMailDays, classifyReply, effectiveCap, isEmail, isMailDay, nextDue, parseContacts, parseGaps, renderTemplate, statusAfterReply, unknownFields } from './mailRules';

describe('contacts and drafts', () => {
  it('reads pasted contacts, skips bad lines and repeats', () => {
    const { rows, invalid } = parseContacts('Asha@Example.com, Asha Rao, Acme Pty, Director\nnot an email\nbob@corp.com.au;Bob;;\nasha@example.com,Again');
    expect(rows).toEqual([{ email: 'asha@example.com', name: 'Asha Rao', company: 'Acme Pty', role: 'Director' }, { email: 'bob@corp.com.au', name: 'Bob', company: '', role: '' }]);
    expect(invalid).toEqual(['not an email']);
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail('a@b')).toBe(false);
  });
  it('fills the merge fields and flags unknown ones', () => {
    expect(renderTemplate('Hi {{first_name}} at {{ company }}', { name: 'Asha Rao', company: 'Acme' })).toBe('Hi Asha at Acme');
    expect(renderTemplate('Hi {{first_name}}!', {})).toBe('Hi !');
    expect(unknownFields('Hi {{first_name}} {{frist_name}} {{Company}}')).toEqual(['frist_name']);
  });
});

describe('sending days, gaps and the daily cap', () => {
  it('sends Monday to Friday only', () => {
    expect(isMailDay('2026-11-13')).toBe(true);   // Friday
    expect(isMailDay('2026-11-14')).toBe(false);  // Saturday
    expect(isMailDay('2026-11-16', new Set(['2026-11-16']))).toBe(false);
    expect(addMailDays('2026-11-13', 3)).toBe('2026-11-18'); // Fri + 3 mail days = Wed
  });
  it('schedules the next email after the gap for that step', () => {
    expect(nextDue(1, '2026-11-13', [3, 3, 4, 7], new Set())).toBe('2026-11-18');
    expect(nextDue(4, '2026-11-13', '3,3,4,7', new Set())).toBe('2026-11-24'); // 7 mail days
    expect(nextDue(5, '2026-11-13', [3, 3, 4, 7], new Set())).toBeNull();
    expect(parseGaps('2, 2, 2')).toEqual([3, 3, 4, 7]);
  });
  it('warms up: 20 on the first day, then 10 more each day, up to the cap', () => {
    const a = { daily_cap: 100, ramp_start: 20, ramp_step: 10 };
    expect([0, 1, 5, 8, 20].map(d => effectiveCap(a, d))).toEqual([20, 30, 70, 100, 100]);
  });
});

describe('replies', () => {
  it('tells a bounce, an automatic reply, an unsubscribe, a no and an interested answer apart', () => {
    expect(classifyReply({ from: 'MAILER-DAEMON@x.com', subject: 'Undelivered mail' })).toBe('bounce');
    expect(classifyReply({ subject: 'Automatic reply: out of office' })).toBe('auto');
    expect(classifyReply({ body: 'Please unsubscribe me' })).toBe('unsubscribe');
    expect(classifyReply({ body: 'Thanks but we are not interested' })).toBe('cold');
    expect(classifyReply({ body: 'Yes, call me tomorrow' })).toBe('hot');
    expect(classifyReply({ body: 'Who is this?' })).toBe('warm');
  });
  it('a real reply stops the sequence, an automatic reply does not', () => {
    expect(statusAfterReply('hot')).toBe('replied');
    expect(statusAfterReply('bounce')).toBe('bounced');
    expect(statusAfterReply('unsubscribe')).toBe('unsubscribed');
    expect(statusAfterReply('auto')).toBeNull();
  });
});
