// The rules of the email automation (one mailbox at a time, first Deeksha's). Pure and in IST; the dashboard, api/mail.js and the n8n workflow share them.
// Sequence: a main email, then up to 4 follow-ups. A contact's `step` is how many emails were sent to them (0 to 5).
// Emails go out on Monday to Friday only (not on the admin's holidays); the gaps between emails are counted in those mail days.
import { addDays } from './leadAnalytics.js';

export const STEPS = [
  { step: 0, label: 'Main email' },
  { step: 1, label: 'Follow-up 1' },
  { step: 2, label: 'Follow-up 2' },
  { step: 3, label: 'Follow-up 3' },
  { step: 4, label: 'Follow-up 4' }
];
export const MAX_EMAILS = STEPS.length; // main + 4 follow-ups
export const DEFAULT_GAPS = [3, 3, 4, 7];
export const MERGE_FIELDS = ['first_name', 'name', 'company', 'role'];
export const STATUS_LABELS = { queued: 'Waiting', active: 'In sequence', replied: 'Replied', bounced: 'Bounced', unsubscribed: 'Unsubscribed', completed: 'Finished', invalid: 'Invalid email' };
export const CLASS_LABELS = { hot: 'Interested', warm: 'Replied', cold: 'Not interested', auto: 'Automatic reply', unsubscribe: 'Unsubscribe', bounce: 'Bounce' };
const EMAIL_RX = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']{2,}$/;

export const isEmail = (value) => { const v = String(value ?? '').trim(); return v.length <= 254 && EMAIL_RX.test(v); };

// Pasted contacts, one per line: email, name, company, role (comma, semicolon or tab between). Returns the good rows and the lines that were not usable.
export function parseContacts(text) {
  const rows = [];
  const invalid = [];
  const seen = new Set();
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/[,;\t]/).map(p => p.trim());
    const at = parts.findIndex(isEmail);
    if (at < 0) { invalid.push(line); continue; }
    const email = parts[at].toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    const rest = parts.filter((_, i) => i !== at);
    rows.push({ email, name: rest[0] || '', company: rest[1] || '', role: rest[2] || '' });
  }
  return { rows, invalid };
}

// "Hi {{first_name}}" -> "Hi Asha". A field the contact does not have becomes empty.
export function renderTemplate(text, contact) {
  const name = String(contact?.name ?? '').trim();
  const values = { first_name: name.split(/\s+/)[0] || '', name, company: String(contact?.company ?? '').trim(), role: String(contact?.role ?? '').trim() };
  return String(text ?? '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key) => values[key.toLowerCase()] ?? '');
}
// Merge fields used in a draft that do not exist (a typo would otherwise be sent as empty text).
export const unknownFields = (text) => [...new Set([...String(text ?? '').matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map(m => m[1].toLowerCase()).filter(k => !MERGE_FIELDS.includes(k)))];

export function parseGaps(value) {
  const nums = String(value ?? '').split(/[,\s]+/).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 30);
  return nums.length === 4 ? nums : DEFAULT_GAPS;
}

// How many emails the mailbox may send today: it warms up from ramp_start, growing by ramp_step on every day it has sent, up to daily_cap.
export const effectiveCap = (account, sendingDays) => Math.max(0, Math.min(Number(account?.daily_cap) || 0, (Number(account?.ramp_start) || 0) + (Number(account?.ramp_step) || 0) * Math.max(0, sendingDays)));

const weekdayOf = (day) => new Date(`${day}T12:00:00+05:30`).getUTCDay(); // noon IST is the same calendar day in every zone
export const isMailDay = (day, holidays = new Set()) => { const d = weekdayOf(day); return d !== 0 && d !== 6 && !holidays.has(day); };
export function nextMailDay(day, holidays = new Set()) { let d = day; for (let i = 0; i < 400 && !isMailDay(d, holidays); i += 1) d = addDays(d, 1); return d; }
// `n` mail days after `day`.
export function addMailDays(day, n, holidays = new Set()) { let d = day; for (let left = n; left > 0; left -= 1) d = nextMailDay(addDays(d, 1), holidays); return d; }

// When the next email is due for a contact that was just sent email number `sent` (1 = the main email) on `sentDay`; null after the last one.
export function nextDue(sent, sentDay, gaps, holidays) {
  if (sent >= MAX_EMAILS) return null;
  return addMailDays(sentDay, parseGaps(gaps.join ? gaps.join(',') : gaps)[sent - 1] ?? DEFAULT_GAPS[sent - 1], holidays);
}

// What a reply is: a bounce, an automatic reply, an unsubscribe, a no, an interested answer, or just a reply.
export function classifyReply({ from = '', subject = '', body = '' }) {
  const head = `${subject}`.toLowerCase();
  const text = `${subject}\n${body}`.toLowerCase();
  if (/mailer-daemon|postmaster/.test(String(from).toLowerCase()) || /undeliver|delivery status|failure notice|returned mail|delivery has failed/.test(head)) return 'bounce';
  if (/out of office|automatic reply|auto-?reply|away from (the )?office|on (annual )?leave|autoresponder/.test(text)) return 'auto';
  if (/unsubscribe|remove me|stop (emailing|sending|contacting)|do not (contact|email)|take me off|opt out/.test(text)) return 'unsubscribe';
  if (/not interested|no thanks|no thank you|not looking|not relevant|not for us|no longer interested/.test(text)) return 'cold';
  if (/interested|call me|let'?s (talk|chat|connect|catch up)|send (me )?(more )?(details|info|information)|pricing|quote|how much|book a|schedule|meeting|please contact|yes\b/.test(text)) return 'hot';
  return 'warm';
}

// What a reply does to the contact: a real reply or an unsubscribe stops the sequence, a bounce marks the address, an automatic reply changes nothing.
export function statusAfterReply(cls) {
  if (cls === 'bounce') return 'bounced';
  if (cls === 'unsubscribe') return 'unsubscribed';
  if (cls === 'auto') return null;
  return 'replied';
}

export const stepName = (step) => (STEPS[step]?.label || `Email ${step + 1}`);
