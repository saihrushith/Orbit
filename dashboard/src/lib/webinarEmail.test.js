import { describe, expect, it } from 'vitest';
import { DEFAULT_WEBINAR, calendarLinks, configProblem, eligibleRows, normalizeConfig, renderWebinarEmail, webinarNumbers } from './webinarEmail.js';

const row = (o) => ({ 'Submitted At (Melbourne)': '2026-11-17 09:32', 'Full Name': 'Vishnu Raj', Email: 'vishnu@example.com', 'In Australia': 'Yes', 'Visa Status': 'Temporary Graduate Visa (485)', Course: 'Masters', ...o });

describe('webinar email', () => {
  it('goes only to In Australia = Yes with a valid email, each address once', () => {
    const rows = [row(), row({ Email: 'VISHNU@example.com ' }), row({ Email: 'out@example.com', 'In Australia': 'No' }), row({ Email: 'bad' }), row({ Email: 'b@example.com', 'In Australia': 'yes', 'Full Name': 'B' })];
    expect(eligibleRows(rows)).toEqual([{ email: 'vishnu@example.com', name: 'Vishnu Raj' }, { email: 'b@example.com', name: 'B' }]);
  });
  it('greets by first name and carries the Zoom details, the poster and the calendar links', () => {
    const m = renderWebinarEmail(DEFAULT_WEBINAR, 'VISHNU raj');
    expect(m.html).toContain('Hi Vishnu,');
    expect(m.html).toContain(DEFAULT_WEBINAR.meetingId);
    expect(m.html).toContain(DEFAULT_WEBINAR.posterUrl);
    expect(m.html).toContain('calendar.google.com');
    expect(m.text).toContain(DEFAULT_WEBINAR.zoomUrl);
    expect(renderWebinarEmail(DEFAULT_WEBINAR, '').html).toContain('Hi there,');
  });
  it('puts 5:30 PM AEDT in the calendars as 06:30 UTC for an hour', () => {
    expect(calendarLinks(DEFAULT_WEBINAR).google).toContain('dates=20261126T063000Z/20261126T073000Z');
  });
  it('checks the email before it can be saved or sent', () => {
    expect(configProblem(normalizeConfig({}))).toBe('');
    expect(configProblem(normalizeConfig({ zoomUrl: 'zoom.us' }))).toMatch(/Zoom/);
    expect(configProblem(normalizeConfig({ campaign: 'Bad Name' }))).toMatch(/campaign/);
  });
  it('counts registrations, who is in Australia and what was sent', () => {
    const rows = [row(), row({ Email: 'out@example.com', 'In Australia': 'No' }), row({ Email: 'c@example.com' })];
    const n = webinarNumbers(rows, { 'vishnu@example.com': { status: 'sent' } });
    expect(n).toMatchObject({ total: 3, inAustralia: 2, outside: 1, eligible: 2, sent: 1, notSent: 1 });
    expect(n.perDay).toEqual([{ day: '2026-11-17', n: 3 }]);
  });
});

describe('calendar invitation', () => {
  it('is an invitation for the webinar time, to the person, with the Zoom link', async () => {
    const { buildIcs } = await import('./webinarEmail.js');
    const ics = buildIcs(DEFAULT_WEBINAR, 'a@example.com', 'sales@orbitsi.com');
    expect(ics).toContain('METHOD:PUBLISH');
    expect(ics).toContain('DTSTART:20261126T063000Z');
    expect(ics).toContain('DTEND:20261126T073000Z');
    expect(ics).not.toContain('ATTENDEE');   // only the card, no Yes / No / Maybe
    expect(ics).toContain('ORGANIZER;CN=Orbit Migration Advisory:mailto:sales@orbitsi.com');
    expect(ics.split('\r\n').every(l => l.length <= 75)).toBe(true);
  });
});

describe('several emails per webinar', () => {
  it('reads an older single saved email as the first email, and keeps keys unique', async () => {
    const { normalizeSettings } = await import('./webinarEmail.js');
    expect(normalizeSettings({ subject: 'Old', campaign: 'graduates-2026-11-26' }).emails.map(e => [e.campaign, e.subject, e.name])).toEqual([['graduates-2026-11-26', 'Old', 'Confirmation']]);
    expect(normalizeSettings({ emails: [{ campaign: 'a-1' }, { campaign: 'a-1' }, { campaign: 'a-2', name: 'R' }] }).emails.map(e => e.campaign)).toEqual(['a-1', 'a-2']);
    expect(normalizeSettings(null).emails).toHaveLength(1);
  });
  it('a reminder copies an email with a new key and name, so it goes to everyone again', async () => {
    const { newReminder, normalizeSettings } = await import('./webinarEmail.js');
    const emails = normalizeSettings({ subject: 'Confirmation of the webinar' }).emails;
    const r1 = newReminder(emails, emails[0].campaign);
    expect(r1).toMatchObject({ campaign: 'graduates-2026-11-26-reminder-1', name: 'Reminder 1', subject: 'Reminder: Confirmation of the webinar', zoomUrl: emails[0].zoomUrl });
    const r2 = newReminder([...emails, r1], r1.campaign);
    expect(r2).toMatchObject({ campaign: 'graduates-2026-11-26-reminder-2', name: 'Reminder 2', subject: 'Reminder: Confirmation of the webinar' });
  });
});
