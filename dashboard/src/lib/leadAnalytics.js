// Calculations behind the Lead Analytics page. Pure functions: ATS rows in, counts out.
//
// "Today" and "yesterday" are Melbourne dates (the team's business day). The ATS Date column is written as
// dd/mm/yyyy by the lead workflows and as yyyy-mm-dd by hand and by some forms, so both are read day-first.

export const MELBOURNE_TZ = 'Australia/Melbourne';
export const MAX_DAILY_BUCKETS = 92; // longer ranges are grouped by week so the chart stays readable

const pad = (n) => String(n).padStart(2, '0');
const clean = (v) => (v === null || v === undefined ? '' : String(v).trim());

export function todayInMelbourne(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: MELBOURNE_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// The lead's day is the IST day of the lead's first WhatsApp message (the chat's created_at), whatever the viewer's time zone.
export const IST_TZ = 'Asia/Kolkata';
const istDay = new Intl.DateTimeFormat('en-CA', { timeZone: IST_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const todayInIst = (now = new Date()) => istDay.format(now);
export const istDayOf = (ms) => (ms ? istDay.format(new Date(ms)) : null);
export const istTimeOf = (ms) => new Intl.DateTimeFormat('en-AU', { timeZone: IST_TZ, hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(ms));
const phoneKey = (v) => { const d = clean(v).replace(/\D/g, ''); return d.length > 9 ? d.slice(-9) : d; };

const isoOf = (y, m, d) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null; // rejects 31/02
};

// "29/09/2026", "9-9-2026", "2026-09-29", "2026-09-29T04:05:00Z" -> "2026-09-29"; anything else -> null
export function parseLeadDate(value) {
  const s = clean(value);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/);
  if (m) return isoOf(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})(?!\d)/);
  if (m) return isoOf(+m[3], +m[2], +m[1]);
  return null;
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
export const weekdayOf = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay(); // 0 = Sunday

export const PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'last30', label: 'Last 30 days' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'all', label: 'All time' },
  { id: 'date', label: 'Pick a date' },
  { id: 'custom', label: 'Custom' }
];

// { from, to } (inclusive ISO dates) for a preset. earliest = first date in the data, used by "all".
export function rangeFor(preset, today, { custom = {}, earliest = null } = {}) {
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = addDays(today, -1); return { from: y, to: y }; }
    case 'last7': return { from: addDays(today, -6), to: today };
    case 'last30': return { from: addDays(today, -29), to: today };
    case 'thisMonth': return { from: today.slice(0, 8) + '01', to: today };
    case 'lastMonth': {
      const first = today.slice(0, 8) + '01';
      const to = addDays(first, -1);
      return { from: to.slice(0, 8) + '01', to };
    }
    case 'all': return { from: earliest && earliest < today ? earliest : today, to: today };
    case 'date': { const d = parseLeadDate(custom.from) || today; return { from: d, to: d }; }   // one exact day
    case 'custom': {
      const a = parseLeadDate(custom.from) || today;
      const b = parseLeadDate(custom.to) || today;
      return a <= b ? { from: a, to: b } : { from: b, to: a };
    }
    default: return { from: today, to: today };
  }
}

// The period of the same length immediately before a range (for "vs previous period").
export function previousRange({ from, to }) {
  const len = daysBetween(from, to) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}

// Chart buckets for a range: one per day, or one per week (Monday start) when the range is long.
export function bucketsFor({ from, to }) {
  const days = daysBetween(from, to) + 1;
  const out = [];
  if (days <= MAX_DAILY_BUCKETS) {
    for (let i = 0; i < days; i++) { const d = addDays(from, i); out.push({ key: d, from: d, to: d }); }
    return out;
  }
  let start = from;
  while (start <= to) {
    const weekStart = addDays(start, -((weekdayOf(start) + 6) % 7));
    const bFrom = weekStart < from ? from : weekStart;
    const bTo = addDays(weekStart, 6) > to ? to : addDays(weekStart, 6);
    out.push({ key: bFrom, from: bFrom, to: bTo });
    start = addDays(bTo, 1);
  }
  return out;
}

// ---- reading the sheet's free-text columns ----------------------------------------------------------------------

export const REFERENCES = ['Marketing Leads', 'Migration Leads', 'Organic Leads Migration', 'Organic Leads', 'Toyota Leads', 'Scania Leads', 'LinkedIn Leads'];
const REFERENCE_BY_LOWER = new Map(REFERENCES.map(r => [r.toLowerCase(), r]));

// Spelling and capital letters differ in the sheet ("Marketing leads"); unknown text is kept under "Other".
export function normalizeReference(raw) {
  const s = clean(raw).replace(/\s+/g, ' ');
  if (!s) return 'No reference';
  return REFERENCE_BY_LOWER.get(s.toLowerCase()) || 'Other';
}

// The four chart colours: Marketing, Migration, Organic and everything else (Toyota, Scania, LinkedIn, other).
export const REFERENCE_GROUPS = ['Marketing Leads', 'Migration Leads', 'Organic', 'Other sources'];
export function referenceGroup(reference) {
  if (reference === 'Marketing Leads' || reference === 'Migration Leads') return reference;
  if (reference === 'Organic Leads Migration' || reference === 'Organic Leads') return 'Organic';
  return 'Other sources';
}

export const PIPELINE_STAGES = [
  'Sourced', 'Application in Progress', 'Screening (Melbourne Call)', 'Technical Interview', 'Hospital Sponsorship',
  'Submitted to Employer', 'Skills Assessment Completed', 'Visa Lodged', 'Placed / Hired', 'Not Eligible'
];
const STAGE_BY_LOWER = new Map(PIPELINE_STAGES.map(s => [s.toLowerCase(), s]));

// A real pipeline stage, or "Other (free text)": people also type links and notes into this column.
export function normalizeStage(raw) {
  const s = clean(raw).replace(/\s+/g, ' ');
  if (!s) return 'No status';
  return STAGE_BY_LOWER.get(s.toLowerCase()) || 'Other (free text)';
}

export function normalizePosition(raw) {
  const s = clean(raw).replace(/\s+/g, ' ');
  if (!s) return 'No position';
  return s.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
}

// "Lead Source: Meta/WhatsApp Ads" inside the New Comments text; otherwise "Not recorded".
export function leadSourceOf(newComments) {
  const m = clean(newComments).match(/Lead Source:\s*([^\n\r]+)/i);
  if (!m) return 'Not recorded';
  const v = m[1].split(/\s{2,}/)[0].replace(/\s+/g, ' ').trim();
  if (!v || /^(yes|no)$/i.test(v)) return 'Not recorded';
  if (/^facebook lead ad/i.test(v)) return 'Facebook Lead Ad';
  return v.slice(0, 40);
}

// One record per ATS row, with every value the page counts already worked out.
export function toLeadRecords(rows) {
  return (rows || []).map((r) => {
    const reference = normalizeReference(r.References);
    return {
      date: parseLeadDate(r.Date),
      reference,
      group: referenceGroup(reference),
      position: normalizePosition(r.Position),
      stage: normalizeStage(r.Status),
      source: leadSourceOf(r['New Comments']),
      hasScreening: clean(r['Screening Date']) !== '',
      hasFollowUp: clean(r['Candidate Follow-up Date']) !== '',
      hasEmail: clean(r.Email) !== ''
    };
  });
}

// One record per WhatsApp chat (the lead), dated by the IST day of its first message. Source, position, stage and the
// like come from the chat's ATS row (matched on the last 9 digits of the phone; the newest row wins).
export function toChatLeadRecords(conversations, atsRows, parseTime) {
  const byPhone = new Map();
  for (const r of atsRows || []) { const k = phoneKey(r.PhoneNumber); if (k) byPhone.set(k, r); }
  return toLeadRecords((conversations || []).map((c) => {
    const a = byPhone.get(phoneKey(c.phone)) || {};
    return {
      Date: istDayOf(parseTime(c.created_at)) || '',
      References: a.References,
      Position: a.Position || c.position || c.profession,
      Status: a.Status,
      'New Comments': a['New Comments'],
      'Screening Date': a['Screening Date'] || c.screening_date || c.meeting_time_melbourne,
      'Candidate Follow-up Date': a['Candidate Follow-up Date'] || c.candidate_followup_date,
      Email: a.Email || c.email
    };
  }));
}

// ---- counting ---------------------------------------------------------------------------------------------------

export const inRange = (records, { from, to }) => records.filter(r => r.date && r.date >= from && r.date <= to);

export function countBy(records, keyOf) {
  const m = new Map();
  for (const r of records) { const k = keyOf(r); m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

// The biggest n keys, the rest folded into one "Other" row (so a long tail never becomes 100 bars).
export function topWithOther(counts, n, otherLabel = 'Everything else') {
  if (counts.length <= n) return counts;
  const rest = counts.slice(n).reduce((s, c) => s + c.count, 0);
  return [...counts.slice(0, n), { key: otherLabel, count: rest }];
}

// One row per bucket: { bucket, total, by: { group: count } }
export function bucketedSeries(records, buckets, groupOf, groups) {
  const bucketOfDate = new Map();
  buckets.forEach((b, i) => { for (let d = b.from; d <= b.to; d = addDays(d, 1)) bucketOfDate.set(d, i); });
  const rows = buckets.map(bucket => ({ bucket, total: 0, by: Object.fromEntries(groups.map(g => [g, 0])) }));
  for (const r of records) {
    const i = r.date ? bucketOfDate.get(r.date) : undefined;
    if (i === undefined) continue;
    const g = groupOf(r);
    rows[i].total += 1;
    if (g in rows[i].by) rows[i].by[g] += 1;
  }
  return rows;
}

export function summarize(records) {
  const n = records.length;
  const countIf = (f) => records.reduce((s, r) => s + (f(r) ? 1 : 0), 0);
  return {
    total: n,
    marketing: countIf(r => r.reference === 'Marketing Leads'),
    migration: countIf(r => r.reference === 'Migration Leads'),
    organic: countIf(r => r.group === 'Organic'),
    otherSources: countIf(r => r.group === 'Other sources'),
    screenings: countIf(r => r.hasScreening),
    followUps: countIf(r => r.hasFollowUp),
    withEmail: countIf(r => r.hasEmail)
  };
}

// Change against the previous period: { pct, direction } (pct is null when there was nothing to compare with).
export function change(current, previous) {
  if (previous === 0) return { pct: null, direction: current === 0 ? 'flat' : 'new' };
  const pct = Math.round(((current - previous) / previous) * 100);
  return { pct, direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

// Rows that cannot be placed on a date, and other gaps worth telling the team about.
export function dataQuality(records) {
  const n = records.length;
  const countIf = (f) => records.reduce((s, r) => s + (f(r) ? 1 : 0), 0);
  return {
    total: n,
    noDate: countIf(r => !r.date),
    noPosition: countIf(r => r.position === 'No position'),
    noStatus: countIf(r => r.stage === 'No status'),
    freeTextStatus: countIf(r => r.stage === 'Other (free text)'),
    noReference: countIf(r => r.reference === 'No reference' || r.reference === 'Other')
  };
}

// Spreadsheet programs run text that starts with = + - @ as a formula; a leading apostrophe keeps it plain text.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export const toCsv = (header, rows) => [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
