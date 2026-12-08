// Phone-number copy buttons in the ATS grid, and the admin-only line that says what happened after a number was copied.

// A column that holds a phone number (PhoneNumber, Phone, Mobile NO, Contact Number ...), never an email column.
export const isPhoneColumn = (column) => /phone|mobile|contact\s*number|whatsapp/i.test(String(column)) && !/e-?mail/i.test(String(column));

// "61" matches 610477845012 and +61 4..., not 9161...: spaces, + and brackets are ignored on both sides.
export function phoneStartsWith(value, term) {
  const digits = (v) => String(v ?? '').replace(/\D/g, '');
  const wanted = digits(term);
  return wanted ? digits(value).startsWith(wanted) : String(value ?? '').toLowerCase().startsWith(String(term).toLowerCase().trim());
}

const IST = 'Asia/Kolkata';
// 04 Nov, 3:42 pm (India time)
export function formatIstTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: IST, day: '2-digit', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
  return `${date}, ${time}`;
}

// 3:42:10 pm (India time, with seconds: the sales board shows exact times)
export function formatIstClock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(d);
}

// 45s, 4m 30s, 2h 5m, 3d 4h
export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

// info = one entry of the server's summary ({ by, at, commentAt }) or undefined when nobody copied the number.
export function copyTipText(info, now = Date.now()) {
  if (!info) return 'Not copied';
  const when = formatIstTime(info.at);
  if (info.commentAt) return `Copied by ${info.by} at ${when}. Comment updated ${formatDuration(Date.parse(info.commentAt) - Date.parse(info.at))} later.`;
  return `Copied by ${info.by} at ${when}. Comment not updated yet (${formatDuration(now - Date.parse(info.at))} so far).`;
}

// The second line of the hover note: who updated the lead last. activity = { by, what, at } | null | undefined (not loaded yet).
export function activityTipText(activity) {
  if (activity === undefined) return 'Checking who updated this lead…';
  if (!activity) return 'No update recorded for this lead';
  return `Last updated by ${activity.by} (${activity.what}) on ${formatIstTime(activity.at)}`;
}
