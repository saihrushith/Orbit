// Detailed numbers of one person's new leads (the rows of the "personLeads" action): how fast they were reached, where they stand,
// how the days went and which references or positions answer. Pure and in India time; the screen and the Excel file both use it.
import { istDayOf } from './leadAnalytics.js';

const ms = (iso) => Date.parse(iso);
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const MIN = 60_000;
const HOUR = 3_600_000;
export const FIRST_TOUCH_BUCKETS = [['Within 15 min', 15 * MIN], ['15 to 60 min', HOUR], ['1 to 4 hours', 4 * HOUR], ['4 to 24 hours', 24 * HOUR], ['More than a day', Infinity]];
export const STATUS_ORDER = ['Not contacted', 'In followups', 'Positive', 'Dead lead', 'Closed', 'Finished'];

export function statusOf(r) {
  if (r.state === 'closed') return r.closed_reason === 'positive' ? 'Positive' : r.closed_reason === 'dead' ? 'Dead lead' : r.closed_reason === 'closed' ? 'Closed' : 'Finished';
  return r.first ? 'In followups' : 'Not contacted';
}

const tally = (rows, keyOf, label) => {
  const map = new Map();
  for (const r of rows) {
    const k = keyOf(r) || 'Not set';
    const t = map.get(k) || { [label]: k, leads: 0, contacted: 0, positive: 0, dead: 0, closed: 0 };
    t.leads += 1;
    if (r.first) t.contacted += 1;
    const s = statusOf(r);
    if (s === 'Positive') t.positive += 1; else if (s === 'Dead lead') t.dead += 1; else if (s === 'Closed' || s === 'Finished') t.closed += 1;
    map.set(k, t);
  }
  return [...map.values()].sort((a, b) => b.leads - a.leads || String(a[label]).localeCompare(String(b[label])));
};

export function personInsights(rows, now = Date.now()) {
  const gaps = rows.filter(r => r.first).map(r => Math.max(0, ms(r.first) - ms(r.came)));
  const buckets = FIRST_TOUCH_BUCKETS.map(([label]) => ({ label, n: 0 }));
  for (const g of gaps) buckets[FIRST_TOUCH_BUCKETS.findIndex(([, max]) => g < max)].n += 1;
  const status = STATUS_ORDER.map(label => ({ label, n: rows.filter(r => statusOf(r) === label).length }));
  const days = new Map();
  for (const r of rows) {
    const day = istDayOf(ms(r.came));
    const d = days.get(day) || { day, came: 0, contacted: 0, gaps: [], comments: 0, positive: 0 };
    d.came += 1; d.comments += r.comments || 0;
    if (r.first) { d.contacted += 1; d.gaps.push(Math.max(0, ms(r.first) - ms(r.came))); }
    if (statusOf(r) === 'Positive') d.positive += 1;
    days.set(day, d);
  }
  const byDay = [...days.values()].sort((a, b) => b.day.localeCompare(a.day)).map(d => ({ day: d.day, came: d.came, contacted: d.contacted, comments: d.comments, positive: d.positive, avgFirstTouchMs: avg(d.gaps) }));
  const waiting = rows.filter(r => !r.first && r.state !== 'closed').map(r => ({ lead_id: r.lead_id, name: r.name, phone: r.phone, reference: r.reference, came: r.came, waitingMs: Math.max(0, now - ms(r.came)) }))
    .sort((a, b) => b.waitingMs - a.waitingMs);
  const commentsTotal = rows.reduce((n, r) => n + (r.comments || 0), 0);
  const withComments = rows.filter(r => r.comments > 0);
  return {
    total: rows.length,
    contacted: gaps.length,
    notContacted: rows.length - gaps.length,
    contactRate: rows.length ? gaps.length / rows.length : null,
    positiveRate: rows.length ? status[2].n / rows.length : null,
    avgFirstTouchMs: avg(gaps), medianFirstTouchMs: median(gaps),
    fastestMs: gaps.length ? Math.min(...gaps) : null, slowestMs: gaps.length ? Math.max(...gaps) : null,
    commentsTotal, avgCommentsPerContacted: withComments.length ? commentsTotal / withComments.length : null,
    buckets, status, byDay,
    byReference: tally(rows, r => r.reference, 'reference'),
    byPosition: tally(rows, r => r.position, 'position').slice(0, 15),
    waiting: waiting.slice(0, 15), waitingTotal: waiting.length
  };
}
