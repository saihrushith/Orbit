// The numbers of the Customers tab: leads that were converted into customers (the Converted comment in the Tasks screen). Pure, IST days.
// rows = [{ lead_id, name, reference, position, owner, converted_by, converted_at (ISO), note, came (IST day or null) }]
// leadsByPerson = { Vivek: n, ... } = the leads each person has worked on (their tasks, the Nurses list left out), the base of the conversion rate.
import { addDays, daysBetween } from './leadAnalytics.js';

import { salesDayOf } from './taskRules.js';

const dayOf = (iso) => salesDayOf(Date.parse(iso));
const median = (list) => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const tally = (rows, key) => {
  const map = new Map();
  for (const r of rows) { const label = String(r[key] || '').trim() || '(none)'; map.set(label, (map.get(label) || 0) + 1); }
  return [...map].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
};

export function summarizeCustomers(rows, leadsByPerson, today, { topPositions = 8 } = {}) {
  const list = (rows || []).map(r => ({ ...r, day: r.converted_at ? dayOf(r.converted_at) : null })).filter(r => r.day);
  const total = list.length;
  const inLast = (n) => list.filter(r => r.day > addDays(today, -n) && r.day <= today).length;
  const days = list.filter(r => r.came).map(r => daysBetween(r.came, r.day)).filter(n => n >= 0);
  const people = Object.keys(leadsByPerson || {});
  const leads = people.reduce((sum, p) => sum + (leadsByPerson[p] || 0), 0);
  const byPerson = people.map(person => {
    const customers = list.filter(r => r.owner === person).length;
    const base = leadsByPerson[person] || 0;
    return { person, customers, leads: base, rate: base ? customers / base : null };
  });
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${today.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - (5 - i)); return d.toISOString().slice(0, 7); });
  const daily = Array.from({ length: 14 }, (_, i) => { const day = addDays(today, i - 13); return { day, n: list.filter(r => r.day === day).length }; });
  return {
    total,
    last7: inLast(7),
    last30: inLast(30),
    leads,
    rate: leads ? total / leads : null,
    avgDays: days.length ? days.reduce((s, n) => s + n, 0) / days.length : null,
    medianDays: median(days),
    byPerson,
    byReference: tally(list, 'reference'),
    byPosition: tally(list, 'position').slice(0, topPositions),
    monthly: months.map(month => ({ month, n: list.filter(r => r.day.startsWith(month)).length })),
    daily
  };
}

export const rateText = (n, base) => (base ? `${(Math.round((n / base) * 1000) / 10).toLocaleString('en-IN')}%` : '–');
