// The Sales analytics board for one IST day: which leads were added, which got a Latest Comments update, how often,
// and what each person did. Only leads under the counted References reach this code (the server filters them).
import { istDayOf } from './leadAnalytics.js';

const IST_MS = 19_800_000;
const NO_NAME = 'Sheet or workflow';
const num = (v) => Number(v);
const clean = (v) => String(v ?? '').trim();
const gap = (from, to) => {
  if (!from || !to) return null;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isNaN(ms) || ms < 0 ? null : ms;
};
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const istHour = (iso) => Math.floor(((Date.parse(iso) + IST_MS) % 86_400_000) / 3_600_000);

// day = the server's answer ({ day, events, copies, edits, added, history }), atsById = the ATS rows by id.
// Result: { rows (leads added or updated that day, newest activity first), totals, people, hours, waiting, copiedNoComment, groups }
export function buildBoard(day, atsById) {
  const byRow = new Map();
  const slot = (id) => {
    if (!byRow.has(id)) byRow.set(id, { id, addedToday: false, commentTimes: [], by: new Set(), copies: 0, copyList: [] });
    return byRow.get(id);
  };
  const people = new Map();
  const person = (name) => {
    if (!people.has(name)) people.set(name, { name, comments: 0, leads: new Set(), copies: 0, edits: 0, statusChanges: 0, firstAt: null, lastAt: null, firstResponses: [], copyToComment: [] });
    return people.get(name);
  };
  const seen = (p, at) => {
    const t = Date.parse(at);
    if (!p.firstAt || t < Date.parse(p.firstAt)) p.firstAt = at;
    if (!p.lastAt || t > Date.parse(p.lastAt)) p.lastAt = at;
  };
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, comments: 0, copies: 0 }));

  for (const e of day.events || []) {
    const r = slot(num(e.row_id));
    if (e.kind === 'added') r.addedToday = true;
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
  for (const c of day.copies || []) {
    const r = slot(num(c.row_id));
    r.copies += 1;
    const who = clean(c.user_name) || clean(c.user_email) || 'Someone';
    r.copyList.push({ at: c.at, who });
    const p = person(who);
    p.copies += 1;
    seen(p, c.at);
    hours[istHour(c.at)].copies += 1;
  }
  for (const e of day.edits || []) {
    const p = person(clean(e.by) || NO_NAME);
    p.edits += 1;
    if (e.column === 'Status') p.statusChanges += 1;
    seen(p, e.at);
  }

  const rows = [...byRow.values()].map((r) => {
    const ats = atsById[r.id] || {};
    const added = (day.added || {})[r.id] || null;
    const history = (day.history || {})[r.id] || [];
    const last = r.commentTimes.length ? r.commentTimes[r.commentTimes.length - 1] : null;
    const first = history.length ? history[0] : null;
    if (first && istDayOf(Date.parse(first.at)) === day.day) {
      const ms = gap(added && added.at, first.at);
      if (ms !== null) person(clean(first.by) || NO_NAME).firstResponses.push(ms); // the person who made the lead's first comment, on this day
    }
    for (const copy of r.copyList) {
      const next = history.find(h => Date.parse(h.at) >= Date.parse(copy.at));
      const ms = next ? gap(copy.at, next.at) : null;
      if (ms !== null) person(copy.who).copyToComment.push(ms);
    }
    return {
      id: r.id, name: clean(ats['Full Name']), phone: clean(ats.PhoneNumber), reference: clean(ats.References), position: clean(ats.Position), status: clean(ats.Status),
      comment: clean(ats['Latest Comments']), addedAt: added ? added.at : null, addedEstimated: added ? added.estimated : false,
      addedToday: r.addedToday, lastCommentAt: last, updates: r.commentTimes.length, by: [...r.by], copies: r.copies,
      history, // every comment update of the row, ever: { at, by, text }
      firstCommentAt: first ? first.at : null,
      addedToFirstMs: gap(added && added.at, first ? first.at : null),   // lead added -> first comment ("called")
      addedToLastMs: gap(added && added.at, last),                        // lead added -> the latest update of this day
      sortAt: last || (added ? added.at : '')
    };
  }).sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)));

  // Leads added this day that nobody has commented on yet, oldest wait first; and leads whose number was copied but no comment followed.
  const waiting = rows.filter(r => r.addedToday && !r.history.length).sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt)));
  const copiedNoComment = rows.filter(r => r.copies > 0 && !r.updates);

  const groupBy = (key) => {
    const m = new Map();
    for (const r of rows) {
      const k = r[key] || '(blank)';
      const g = m.get(k) || { name: k, added: 0, touched: 0, comments: 0 };
      if (r.addedToday) g.added += 1;
      if (r.updates) g.touched += 1;
      g.comments += r.updates;
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.added - a.added || b.comments - a.comments || a.name.localeCompare(b.name));
  };

  const firstResponses = rows.filter(r => r.firstCommentAt && istDayOf(Date.parse(r.firstCommentAt)) === day.day && r.addedToFirstMs !== null).map(r => r.addedToFirstMs);
  return {
    rows,
    totals: {
      added: rows.filter(r => r.addedToday).length, comments: rows.reduce((s, r) => s + r.updates, 0),
      rowsUpdated: rows.filter(r => r.updates).length, copies: rows.reduce((s, r) => s + r.copies, 0),
      waiting: waiting.length, copiedNoComment: copiedNoComment.length, edits: (day.edits || []).length,
      avgFirstResponseMs: average(firstResponses)
    },
    people: [...people.values()].map(({ leads, firstResponses: fr, copyToComment, ...p }) => ({
      ...p, leads: leads.size, avgFirstResponseMs: average(fr), avgCopyToCommentMs: average(copyToComment)
    })).sort((a, b) => b.comments - a.comments || b.copies - a.copies || a.name.localeCompare(b.name)),
    hours,
    waiting,
    copiedNoComment,
    byReference: groupBy('reference'),
    byPosition: groupBy('position')
  };
}

// Average time from a phone copy to the next comment update, for the copies whose update fell on this IST day (copyInfo = the copy-status map).
export function averageCopyToComment(copyInfo, day) {
  const gaps = Object.values(copyInfo || {})
    .filter(c => c.commentAt && istDayOf(Date.parse(c.commentAt)) === day)
    .map(c => Date.parse(c.commentAt) - Date.parse(c.at))
    .filter(g => g >= 0);
  return average(gaps);
}
