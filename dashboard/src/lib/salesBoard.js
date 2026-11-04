// The Sales analytics board for one IST day: which leads were added, which got a Latest Comments update, and how often.
import { istDayOf } from './leadAnalytics.js';

const num = (v) => Number(v);
const clean = (v) => String(v ?? '').trim();
const gap = (from, to) => {
  if (!from || !to) return null;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isNaN(ms) || ms < 0 ? null : ms;
};

// day = the server's answer ({ events, copies, added, history }), atsById = the ATS rows by id.
// Result: { rows: [...board rows, newest activity first], totals, people }
export function buildBoard(day, atsById) {
  const byRow = new Map();
  const slot = (id) => {
    if (!byRow.has(id)) byRow.set(id, { id, addedToday: false, commentTimes: [], by: new Set(), copies: 0 });
    return byRow.get(id);
  };
  const people = new Map();
  const person = (name) => {
    if (!people.has(name)) people.set(name, { name, comments: 0, copies: 0 });
    return people.get(name);
  };
  for (const e of day.events || []) {
    const r = slot(num(e.row_id));
    if (e.kind === 'added') r.addedToday = true;
    else if (e.kind === 'comment') {
      r.commentTimes.push(e.at);
      const who = clean(e.by_name) || 'Sheet or workflow';
      r.by.add(who);
      person(who).comments += 1;
    }
  }
  for (const c of day.copies || []) {
    slot(num(c.row_id)).copies += 1;
    person(clean(c.user_name) || clean(c.user_email) || 'Someone').copies += 1;
  }
  const rows = [...byRow.values()].map((r) => {
    const ats = atsById[r.id] || {};
    const added = (day.added || {})[r.id] || null;
    const history = (day.history || {})[r.id] || [];
    const last = r.commentTimes.length ? r.commentTimes[r.commentTimes.length - 1] : null;
    return {
      id: r.id, name: clean(ats['Full Name']), phone: clean(ats.PhoneNumber), position: clean(ats.Position), status: clean(ats.Status),
      comment: clean(ats['Latest Comments']), addedAt: added ? added.at : null, addedEstimated: added ? added.estimated : false,
      addedToday: r.addedToday, lastCommentAt: last, updates: r.commentTimes.length, by: [...r.by], copies: r.copies,
      history, // every comment update of the row, ever: { at, by, text }
      firstCommentAt: history.length ? history[0].at : null,
      addedToFirstMs: gap(added && added.at, history.length ? history[0].at : null),   // lead added -> first comment ("called")
      addedToLastMs: gap(added && added.at, last),                                       // lead added -> the latest update of this day
      sortAt: last || (added ? added.at : '')
    };
  }).sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)));
  return {
    rows,
    totals: {
      added: rows.filter(r => r.addedToday).length, comments: rows.reduce((s, r) => s + r.updates, 0),
      rowsUpdated: rows.filter(r => r.updates).length, copies: rows.reduce((s, r) => s + r.copies, 0)
    },
    people: [...people.values()].sort((a, b) => b.comments - a.comments || b.copies - a.copies || a.name.localeCompare(b.name))
  };
}

// Average time from a phone copy to the next comment update, for the copies whose update fell on this IST day (copyInfo = the copy-status map).
export function averageCopyToComment(copyInfo, day) {
  const gaps = Object.values(copyInfo || {})
    .filter(c => c.commentAt && istDayOf(Date.parse(c.commentAt)) === day)
    .map(c => Date.parse(c.commentAt) - Date.parse(c.at))
    .filter(g => g >= 0);
  return gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
}
