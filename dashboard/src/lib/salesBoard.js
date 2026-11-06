// The Sales analytics board for a period of IST days: which leads were added, which got a Latest Comments update, how often,
// and what each person did. Only leads under the counted References reach this code (the server filters them).
import { addDays, istDayOf } from './leadAnalytics.js';
import { COUNTED_REFERENCES } from './salesReferences.js';

const IST_MS = 19_800_000;
const NO_NAME = 'Sheet or workflow';
const num = (v) => Number(v);
const clean = (v) => String(v ?? '').trim();
const gap = (from, to) => {
  if (!from || !to) return null;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isNaN(ms) || ms < 0 ? null : ms;
};
const istHour = (iso) => Math.floor(((Date.parse(iso) + IST_MS) % 86_400_000) / 3_600_000);

// data = the server's answer ({ day, to, events, edits, added, history }), atsById = the ATS rows by id.
// Result: { rows (leads added or updated in the period, newest activity first), totals, people, hours, waiting, byReference, byPosition }
export function buildBoard(data, atsById) {
  const first = data.day;
  const last = data.to || data.day;
  const inPeriod = (iso) => { const d = istDayOf(Date.parse(iso)); return d >= first && d <= last; };
  const byRow = new Map();
  const slot = (id) => {
    if (!byRow.has(id)) byRow.set(id, { id, added: false, commentTimes: [], by: new Set() });
    return byRow.get(id);
  };
  const people = new Map();
  const person = (name) => {
    if (!people.has(name)) people.set(name, { name, comments: 0, leads: new Set(), statusChanges: 0, firstAt: null, lastAt: null });
    return people.get(name);
  };
  const seen = (p, at) => {
    const t = Date.parse(at);
    if (!p.firstAt || t < Date.parse(p.firstAt)) p.firstAt = at;
    if (!p.lastAt || t > Date.parse(p.lastAt)) p.lastAt = at;
  };
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, comments: 0 }));

  for (const e of data.events || []) {
    const r = slot(num(e.row_id));
    if (e.kind === 'added') r.added = true;
    else if (e.kind === 'comment') {
      r.commentTimes.push(e.at);
      const who = clean(e.by_name) || NO_NAME;
      r.by.add(who);
      const p = person(who);
      p.comments += 1;
      p.leads.add(r.id);
      seen(p, e.at);
      hours[istHour(e.at)].comments += 1;
    }
  }
  for (const e of data.edits || []) {
    const p = person(clean(e.by) || NO_NAME);
    if (e.column === 'Status') p.statusChanges += 1;
    seen(p, e.at);
  }

  const rows = [...byRow.values()].map((r) => {
    const ats = atsById[r.id] || {};
    const added = (data.added || {})[r.id] || null;
    const history = (data.history || {})[r.id] || [];
    const last = r.commentTimes.length ? r.commentTimes[r.commentTimes.length - 1] : null;
    const firstComment = history.length ? history[0] : null;
    return {
      id: r.id, name: clean(ats['Full Name']), phone: clean(ats.PhoneNumber), reference: clean(ats.References), position: clean(ats.Position), status: clean(ats.Status),
      comment: clean(ats['Latest Comments']), category: clean(ats.Category), topPriority: clean(ats['Top Priority']) !== '', prioritySource: clean(ats['Top Priority']),
      addedAt: added ? added.at : null, addedEstimated: added ? added.estimated : false,
      added: r.added, lastCommentAt: last, updates: r.commentTimes.length, by: [...r.by],
      history, // every comment update of the row, ever: { at, by, text }
      firstCommentAt: firstComment ? firstComment.at : null,
      addedToFirstMs: gap(added && added.at, firstComment ? firstComment.at : null),   // lead added -> first comment ("called")
      addedToLastMs: gap(added && added.at, last),                                      // lead added -> the latest update of the period
      sortAt: last || (added ? added.at : '')
    };
  }).sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)));

  // Leads added in the period that nobody has commented on yet, oldest wait first.
  const waiting = rows.filter(r => r.added && !r.history.length).sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt)));

  const groupBy = (key) => {
    const m = new Map();
    for (const r of rows) {
      const k = r[key] || '(blank)';
      const g = m.get(k) || { name: k, added: 0, touched: 0, comments: 0 };
      if (r.added) g.added += 1;
      if (r.updates) g.touched += 1;
      g.comments += r.updates;
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.added - a.added || b.comments - a.comments || a.name.localeCompare(b.name));
  };

  return {
    rows,
    totals: {
      added: rows.filter(r => r.added).length, comments: rows.reduce((s, r) => s + r.updates, 0),
      rowsUpdated: rows.filter(r => r.updates).length, waiting: waiting.length
    },
    people: [...people.values()].map(({ leads, ...p }) => ({ ...p, leads: leads.size }))
      .sort((a, b) => b.comments - a.comments || b.statusChanges - a.statusChanges || a.name.localeCompare(b.name)),
    hours,
    waiting,
    byReference: groupBy('reference'),
    byPosition: groupBy('position')
  };
}

const counted = (r) => COUNTED_REFERENCES.includes(clean(r.References));

// Leads marked Top Priority now (the column holds where the priority came from: WhatsApp, a form, a feed ...), newest lead first.
export function priorityLeads(atsById) {
  return Object.entries(atsById || {})
    .filter(([, r]) => counted(r) && clean(r['Top Priority']) !== '')
    .map(([id, r]) => ({ id: Number(id), name: clean(r['Full Name']), phone: clean(r.PhoneNumber), reference: clean(r.References), position: clean(r.Position), status: clean(r.Status), category: clean(r.Category), comment: clean(r['Latest Comments']) }))
    .sort((a, b) => b.id - a.id);
}

// Hot / Warm / Cold split of the counted leads (the Category column); leads without a category are "Not set".
export function categoryCounts(atsById) {
  const out = { Hot: 0, Warm: 0, Cold: 0, 'Not set': 0 };
  for (const r of Object.values(atsById || {})) {
    if (!counted(r)) continue;
    const c = clean(r.Category);
    out[c in out && c !== 'Not set' ? c : 'Not set'] += 1;
  }
  return out;
}

// ---- the period shown on the board --------------------------------------------------------------------------------
export const SALES_PRESETS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['custom', 'Custom']];
export const MAX_SPAN_DAYS = 31;
const validDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

// { from, to } (IST days, inclusive) for a preset. A custom period is put right: reversed days are swapped, a future end becomes today
// and a period longer than MAX_SPAN_DAYS is cut to that length.
export function salesRange(preset, today, custom = {}) {
  if (preset === 'yesterday') { const y = addDays(today, -1); return { from: y, to: y }; }
  if (preset === 'last7') return { from: addDays(today, -6), to: today };
  if (preset === 'last30') return { from: addDays(today, -29), to: today };
  if (preset !== 'custom') return { from: today, to: today };
  let from = validDay(custom.from) ? custom.from : today;
  let to = validDay(custom.to) ? custom.to : from;
  if (to > today) to = today;
  if (from > today) from = today;
  if (from > to) [from, to] = [to, from];
  const last = addDays(from, MAX_SPAN_DAYS - 1);
  return { from, to: to > last ? last : to };
}
