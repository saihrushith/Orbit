// The webinar email: who gets it (registrations with In Australia = Yes and a valid email), what it says, and the numbers of the
// Webinar page. Laid out like a Zoom registration email: greeting, the poster, a details card (date, meeting ID, passcode, what it covers),
// Add to calendar buttons and the ways to join. Pure functions, shared by the server (api/_lib/webinar.js) and the screen.

export const DEFAULT_WEBINAR = {
  campaign: 'graduates-2026-11-26',
  name: 'Confirmation',
  subject: '2 days to go: International Graduates in Australia - Live on Zoom',
  greeting: 'Hi {{first_name}},',
  intro: 'Thank you for registering for our free webinar for International Graduates in Australia. You can find everything you need to join below.',
  headline: '2 DAYS TO GO!',
  title: 'International Graduates in Australia: Explore Your Career and Visa Pathways',
  posterUrl: 'https://orbit-plum-sigma.vercel.app/webinar/poster-2026-11-26.jpg',
  startUtc: '2026-11-26T06:30:00Z', // 5:30 PM AEDT
  minutes: 60,
  dateText: '26 November 2026, 5:30 PM Australian Eastern Daylight Time (AEDT)',
  host: 'Shreya, Registered Migration Agent',
  zoomUrl: 'https://us06web.zoom.us/j/82720528136?pwd=100L1AjKFYNtpw3BySIcLWPtai1waS.1',
  meetingId: '827 2052 8136',
  passcode: '153280',
  description: 'Explore your career and visa pathways in Australia with a Registered Migration Agent.',
  points: ['Subclass 485 Temporary Graduate visa', 'Subclass 482 and 186 employer sponsored pathways', 'Subclass 189, 190 and 491 skilled visas', 'Your next steps towards building your future in Australia'],
  closing: 'Join us and explore your next step towards building your future in Australia!',
  questionsTo: '',
  signature: 'Orbit Migration Advisory'
};
export const WEBINAR_TEXT_FIELDS = ['campaign', 'name', 'subject', 'greeting', 'intro', 'headline', 'title', 'posterUrl', 'startUtc', 'dateText', 'host', 'zoomUrl', 'meetingId', 'passcode', 'description', 'closing', 'questionsTo', 'signature'];

const clean = (v) => String(v ?? '').trim();
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(v));
export const inAustralia = (row) => /^y(es)?$/i.test(clean(row?.['In Australia']));
export const emailOf = (row) => clean(row?.Email).toLowerCase();
export const firstName = (full) => { const w = clean(full).split(/\s+/)[0] || ''; return w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''; };

// The registrations that get the email: In Australia = Yes and a valid email, each address once (the first registration wins).
export function eligibleRows(rows) {
  const seen = new Set();
  const out = [];
  for (const r of rows || []) {
    const email = emailOf(r);
    if (!inAustralia(r) || !isEmail(email) || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, name: clean(r['Full Name']) });
  }
  return out;
}

// A saved config over the defaults, with only known fields and sane values.
export function normalizeConfig(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const out = { ...DEFAULT_WEBINAR };
  for (const k of WEBINAR_TEXT_FIELDS) if (typeof s[k] === 'string') out[k] = s[k].slice(0, 5000);
  if (Array.isArray(s.points)) out.points = s.points.map(clean).filter(Boolean).slice(0, 12);
  if (Number.isInteger(s.minutes) && s.minutes > 0 && s.minutes <= 600) out.minutes = s.minutes;
  return out;
}
export function configProblem(c) {
  if (!clean(c.subject)) return 'Write the subject';
  if (!/^https:\/\/\S+$/.test(clean(c.zoomUrl))) return 'The Zoom link must start with https://';
  if (clean(c.posterUrl) && !/^https:\/\/\S+$/.test(clean(c.posterUrl))) return 'The poster link must start with https://';
  if (Number.isNaN(Date.parse(c.startUtc))) return 'The start time is not a valid date';
  if (!clean(c.campaign) || !/^[a-z0-9-]{3,60}$/.test(clean(c.campaign))) return 'The campaign name may only use lowercase letters, numbers and dashes';
  return '';
}

const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export function calendarLinks(c) {
  const start = Date.parse(c.startUtc);
  const end = start + (c.minutes || 60) * 60_000;
  const details = `${c.description}\n\nJoin on Zoom: ${c.zoomUrl}\nMeeting ID: ${c.meetingId}\nPasscode: ${c.passcode}`;
  const e = encodeURIComponent;
  return {
    google: `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${e(c.title)}&dates=${stamp(start)}/${stamp(end)}&details=${e(details)}&location=${e(c.zoomUrl)}`,
    outlook: `https://outlook.live.com/calendar/0/deeplink/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&subject=${e(c.title)}&startdt=${e(new Date(start).toISOString())}&enddt=${e(new Date(end).toISOString())}&body=${e(details)}&location=${e(c.zoomUrl)}`,
    yahoo: `https://calendar.yahoo.com/?v=60&title=${e(c.title)}&st=${stamp(start)}&et=${stamp(end)}&desc=${e(details)}&in_loc=${e(c.zoomUrl)}`
  };
}

// { subject, html, text } for one person.
export function renderWebinarEmail(config, name = '') {
  const c = normalizeConfig(config);
  const first = firstName(name) || 'there';
  const fill = (s) => clean(s).replace(/\{\{\s*first_name\s*\}\}/g, first).replace(/\{\{\s*name\s*\}\}/g, clean(name) || first);
  const cal = calendarLinks(c);
  const NAVY = '#09214E';
  const row = (label, value) => (clean(value) ? `<tr><td style="padding:6px 0;width:130px;color:#666666;font-size:14px;vertical-align:top">${esc(label)}</td><td style="padding:6px 0;color:#1c1c1c;font-size:14px;vertical-align:top">${value}</td></tr>` : '');
  const calBtn = (href, label, color) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:8px 12px;border:1px solid ${color};border-radius:6px;color:${color};text-decoration:none;font-size:14px">${esc(label)}</a>`;
  const points = c.points.map(p => `<div style="margin:2px 0">&#9989; ${esc(p)}</div>`).join('');
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f2f4f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f4f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;background:#ffffff;border-radius:10px;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c">
<tr><td style="padding:28px 32px 8px;font-size:15px;line-height:22px">
<p style="margin:0 0 16px">${esc(fill(c.greeting))}</p>
<p style="margin:0 0 16px">${esc(fill(c.intro))}</p>
${c.headline ? `<p style="margin:0 0 16px;font-size:20px;font-weight:bold;color:${NAVY}">${esc(c.headline)}</p>` : ''}
</td></tr>
${c.posterUrl ? `<tr><td style="padding:0 32px 16px"><a href="${esc(c.zoomUrl)}"><img src="${esc(c.posterUrl)}" alt="${esc(c.title)}" width="576" style="display:block;width:100%;max-width:576px;height:auto;border:0;border-radius:8px"></a></td></tr>` : ''}
<tr><td style="padding:0 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f8;border-radius:8px"><tr><td style="padding:18px 20px">
<div style="font-size:16px;font-weight:bold;margin:0 0 10px;color:${NAVY}">${esc(c.title)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">
${row('Date & Time', esc(c.dateText))}
${row('Host', esc(c.host))}
${row('Meeting ID', esc(c.meetingId))}
${row('Passcode', esc(c.passcode))}
${row('Description', `${esc(c.description)}${points ? `<div style="margin-top:8px">${points}</div>` : ''}`)}
</table></td></tr></table>
</td></tr>
<tr><td style="padding:16px 32px 4px;font-size:14px"><b style="margin-right:6px">Add to:</b>${calBtn(cal.google, 'Google Calendar', '#1a73e8')}${calBtn(cal.outlook, 'Outlook Calendar', '#0f6cbd')}${calBtn(cal.yahoo, 'Yahoo Calendar', '#6001d2')}</td></tr>
<tr><td style="padding:16px 32px 0"><div style="border-top:1px dashed #d0d4da;padding-top:14px;font-size:12px;letter-spacing:.5px;color:#666666">WAYS TO JOIN THIS WEBINAR</div></td></tr>
<tr><td style="padding:14px 32px 0;font-size:15px;line-height:22px">
<div style="font-weight:bold;margin:0 0 10px">Join from PC, Mac, iPad or Android</div>
<a href="${esc(c.zoomUrl)}" style="display:inline-block;padding:10px 28px;background:#0b5cff;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-size:14px">Join Webinar</a>
<p style="margin:14px 0 4px;font-size:13px;color:#444444">If the button above does not work, paste this into your browser:</p>
<p style="margin:0 0 10px;font-size:13px;word-break:break-all"><a href="${esc(c.zoomUrl)}" style="color:#1c1c1c">${esc(c.zoomUrl)}</a></p>
<p style="margin:0 0 4px;font-size:13px">Meeting ID: <b>${esc(c.meetingId)}</b> &nbsp; Passcode: <b>${esc(c.passcode)}</b></p>
<p style="margin:8px 0 0;font-size:13px;font-weight:bold">To keep this webinar secure, please do not share this link publicly.</p>
</td></tr>
<tr><td style="padding:20px 32px 28px;font-size:15px;line-height:22px">
${c.questionsTo ? `<p style="margin:0 0 12px">Please send any questions to: ${esc(c.questionsTo)}</p>` : ''}
<p style="margin:0 0 12px">${esc(fill(c.closing))}</p>
<p style="margin:0">Thank you,<br>${esc(c.signature)}</p>
</td></tr>
</table></td></tr></table></body></html>`;
  const text = [fill(c.greeting), '', fill(c.intro), '', c.headline, c.title, '', `Date & Time: ${c.dateText}`, `Host: ${c.host}`, '', c.description, ...c.points.map(p => `- ${p}`), '',
    `Join on Zoom: ${c.zoomUrl}`, `Meeting ID: ${c.meetingId}`, `Passcode: ${c.passcode}`, '', `Add to Google Calendar: ${cal.google}`, '', fill(c.closing), '', 'Thank you,', c.signature].filter(l => l !== undefined).join('\n');
  return { subject: fill(c.subject), html, text };
}

// The numbers of the Webinar page. rows = the sheet rows; sent = { [email]: { status, at } } for this campaign.
export function webinarNumbers(rows, sent = {}) {
  const list = rows || [];
  const count = (f) => list.filter(f).length;
  const tally = (key) => {
    const m = new Map();
    for (const r of list) { const k = clean(r[key]) || '(blank)'; m.set(k, (m.get(k) || 0) + 1); }
    return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  };
  const days = new Map();
  for (const r of list) { const d = clean(r['Submitted At (Melbourne)']).slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) days.set(d, (days.get(d) || 0) + 1); }
  const eligible = eligibleRows(list);
  const st = (s) => eligible.filter(e => sent[e.email]?.status === s).length;
  return {
    total: list.length,
    inAustralia: count(inAustralia),
    outside: list.length - count(inAustralia),
    eligible: eligible.length,
    sent: st('sent'),
    queued: st('queued') + st('sending'),
    failed: st('failed'),
    notSent: eligible.filter(e => !sent[e.email]).length,
    perDay: [...days].sort((a, b) => a[0].localeCompare(b[0])).map(([day, n]) => ({ day, n })),
    byVisa: tally('Visa Status'),
    byCourse: tally('Course'),
    byInterest: tally('Visa Pathway Interest')
  };
}

// The calendar event sent with the email (text/calendar, METHOD:PUBLISH = an announcement, not a meeting request): Gmail and Outlook show it as an event card with
// "Add to calendar", like the Zoom confirmation emails. The person is NOT listed as an attendee, so no Yes / No / Maybe buttons appear:
// only the card (When, Where, Who = the organiser). One stable UID per campaign and address, so a resend updates the same event.
const icsText = (s) => clean(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line) => { const out = []; let rest = line; while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}`; } out.push(rest); return out.join('\r\n'); };
export function buildIcs(config, to, organizer, organizerName = 'Orbit Migration Advisory', name = '') {
  const c = normalizeConfig(config);
  const start = Date.parse(c.startUtc);
  const end = start + (c.minutes || 60) * 60_000;
  const uid = `${c.campaign}-card-${clean(to).toLowerCase().replace(/[^a-z0-9]/g, '')}@orbitmigrationadvisory.com`;
  const details = `${c.description}\n\nJoin on Zoom: ${c.zoomUrl}\nMeeting ID: ${c.meetingId}\nPasscode: ${c.passcode}\n\nHost: ${c.host}`;
  const lines = [
    'BEGIN:VCALENDAR', 'PRODID:-//Orbit Migration Advisory//Webinar//EN', 'VERSION:2.0', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${icsText(c.title)}`, `DESCRIPTION:${icsText(details)}`, `LOCATION:${icsText(c.zoomUrl)}`, `URL:${icsText(c.zoomUrl)}`,
    `ORGANIZER;CN=${icsText(organizerName)}:mailto:${clean(organizer)}`,
    'STATUS:CONFIRMED', 'SEQUENCE:0', 'TRANSP:OPAQUE',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Webinar starts in 30 minutes', 'TRIGGER:-PT30M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

// A webinar has several emails (the confirmation, then reminders), each with its own text and its own send log: each email is one campaign key.
// The saved settings are { emails: [config, ...] }; an older single saved email is read as the first one.
export function normalizeSettings(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const list = Array.isArray(s.emails) ? s.emails : [s];
  const out = [];
  for (const e of list) {
    const c = normalizeConfig(e);
    if (!out.some(o => o.campaign === c.campaign)) out.push(c);
  }
  return { emails: out.length ? out : [normalizeConfig({})] };
}
// A new reminder, copied from an existing email: same Zoom details, a new key and name, so it is sent to everyone again.
export function newReminder(emails, fromKey) {
  const base = emails.find(e => e.campaign === fromKey) || emails[emails.length - 1] || normalizeConfig({});
  const root = base.campaign.replace(/-reminder-\d+$/, '');
  const keyOf = (n) => `${root}-reminder-${n}`;
  let n = 1;
  while (emails.some(e => e.campaign === keyOf(n))) n += 1;
  return { ...base, campaign: keyOf(n), name: `Reminder ${n}`, subject: `Reminder: ${base.subject.replace(/^Reminder: /, '')}`, headline: '' };
}
