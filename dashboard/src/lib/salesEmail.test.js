import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATES, cleanTemplates, leadEmail, pickTemplate, renderEmail } from './salesEmail';

describe('leadEmail', () => {
  it('uses the Email cell and trims stray spaces', () => {
    expect(leadEmail({ Email: ' riya@gmail.com ' })).toBe('riya@gmail.com');
  });
  it('takes the first real address when a cell holds several', () => {
    expect(leadEmail({ Email: 'a@x.com; b@y.com' })).toBe('a@x.com');
    expect(leadEmail({ Email: 'a@x.com, b@y.com' })).toBe('a@x.com');
  });
  it('falls back to AlternateEmail when Email is empty or junk', () => {
    expect(leadEmail({ Email: '', AlternateEmail: 'alt@x.com' })).toBe('alt@x.com');
    expect(leadEmail({ Email: 'ddf', AlternateEmail: 'alt@x.com' })).toBe('alt@x.com');
  });
  it('is empty when there is no usable address', () => {
    expect(leadEmail({ Email: 'Amal Kumar.M.A' })).toBe('');
    expect(leadEmail({})).toBe('');
    expect(leadEmail(null)).toBe('');
  });
});

describe('pickTemplate', () => {
  const idOf = (position, reference = '') => pickTemplate(DEFAULT_TEMPLATES, { position, reference }).id;
  it('matches the positions found in the ATS', () => {
    expect(idOf('Nurse', 'Migration Leads')).toBe('health');
    expect(idOf('Skilled Migration Nurses')).toBe('health');
    expect(idOf('AHPRA Registered Nurse')).toBe('health');
    expect(idOf('Massage Therapist')).toBe('health');
    expect(idOf('Visitor Visa')).toBe('visitor');
    expect(idOf('subclass 600')).toBe('visitor');
    expect(idOf('Working Holiday visa')).toBe('whv');
    expect(idOf('417/462')).toBe('whv');
    expect(idOf('189 visa')).toBe('gsm');
    expect(idOf('189 or 190 visa')).toBe('gsm');
    expect(idOf('Australia skilled migration')).toBe('gsm');
    expect(idOf('Check Your Australia PR Eligibility Today!')).toBe('gsm');
    expect(idOf('Scania Heavy Vehicle / Diesel Technician', 'Scania Leads')).toBe('trades');
    expect(idOf('Toyota Technician')).toBe('trades');
    expect(idOf('Auto electrician')).toBe('trades');
    expect(idOf('Caregiver')).toBe('care');
    expect(idOf('Nurse Aide')).toBe('care');
    expect(idOf('Healthcare Assistant')).toBe('care');
    expect(idOf('Employer')).toBe('employer');
  });
  it('uses the generic pathway email when nothing fits', () => {
    expect(idOf('')).toBe('pathway');
    expect(idOf('Individual')).toBe('pathway');
    expect(idOf('work visa')).toBe('pathway');
  });
  it('looks at the Reference too', () => {
    expect(idOf('', 'Toyota Leads')).toBe('trades');
  });
});

describe('the default templates', () => {
  it('never use a first name and always have a subject and a body', () => {
    for (const t of DEFAULT_TEMPLATES) {
      expect(`${t.subject}${t.body}`).not.toMatch(/\{\{|first name/i);
      expect(t.body.startsWith('Hello,')).toBe(true);
      expect(t.subject.length).toBeGreaterThan(10);
    }
  });
  it('promise nothing', () => {
    for (const t of DEFAULT_TEMPLATES) expect(t.body).not.toMatch(/guarantee|will be approved|you are eligible/i);
  });
});

describe('renderEmail', () => {
  it('turns bullets into a list and links the website', () => {
    const out = renderEmail({ subject: 'S', body: 'Hello,\n\nPick one:\n- Yes\n- No\n\nRegards,\nTeam\nhttps://www.orbitmigrationadvisory.com' });
    expect(out.subject).toBe('S');
    expect(out.html).toContain('<li style="margin:0 0 4px">Yes</li>');
    expect(out.html).toContain('<a href="https://www.orbitmigrationadvisory.com"');
    expect(out.html).toContain('Regards,<br>Team');
    expect(out.text).toContain('• Yes');
  });
  it('escapes html', () => {
    expect(renderEmail({ subject: 'S', body: '<b>hi</b> & bye' }).html).toContain('&lt;b&gt;hi&lt;/b&gt; &amp; bye');
  });
});

describe('cleanTemplates', () => {
  it('keeps good templates and tidies the words', () => {
    const out = cleanTemplates([{ id: 'a b', name: 'A', match: ' Nurse , RN ,, ', subject: 'Hi\nthere', body: 'Hello,\r\nbye' }]);
    expect(out).toEqual([{ id: 'ab', name: 'A', match: 'nurse, rn', subject: 'Hi there', body: 'Hello,\nbye' }]);
  });
  it('refuses empty, duplicate and incomplete templates', () => {
    expect(() => cleanTemplates([])).toThrow();
    expect(() => cleanTemplates([{ id: 'a', name: 'A', subject: 'S', body: 'B' }, { id: 'a', name: 'B', subject: 'S', body: 'B' }])).toThrow(/same id/);
    expect(() => cleanTemplates([{ id: 'a', name: '', subject: 'S', body: 'B' }])).toThrow(/name/);
    expect(() => cleanTemplates([{ id: 'a', name: 'A', subject: '', body: 'B' }])).toThrow(/subject/);
    expect(() => cleanTemplates([{ id: 'a', name: 'A', subject: 'S', body: '' }])).toThrow(/message/);
  });
});
