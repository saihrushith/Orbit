import { decodeCall } from './taskRules.js';
// The admin tracker of the Sales team: one row per visit to a lead. A visit starts when the person opens the lead, then (in this order)
// the number is previewed, the number is copied, and the comment is saved. Pure; the events come from task_events, oldest first.
// Sales people never see any of this, only the admin does.
const KINDS = new Set(['opened', 'previewed', 'copied', 'saved']);
const ms = (iso) => (iso ? Date.parse(iso) : 0);

export function trackingVisits(events) {
  const open = new Map();
  const out = [];
  for (const e of events) {
    if (!KINDS.has(e.kind)) continue;
    const key = `${e.person}|${e.lead_id}`;
    let visit = open.get(key);
    if (e.kind === 'opened') {
      if (visit) out.push(visit);
      open.set(key, { person: e.person, lead_id: e.lead_id, opened: e.at, previewed: null, copied: null, saved: null, choice: null });
      continue;
    }
    if (!visit) { // the lead was opened before the period began: a saved event still remembers when
      visit = { person: e.person, lead_id: e.lead_id, opened: e.kind === 'saved' ? e.opened_at || null : null, previewed: null, copied: null, saved: null, choice: null };
      open.set(key, visit);
    }
    if (e.kind === 'previewed') { if (!visit.previewed) visit.previewed = e.at; }
    else if (e.kind === 'copied') visit.copied = e.at;
    else { visit.saved = e.at; visit.choice = e.detail ? decodeCall(e.detail).outcome : null; out.push(visit); open.delete(key); }
  }
  out.push(...open.values());
  const last = (v) => Math.max(ms(v.opened), ms(v.previewed), ms(v.copied), ms(v.saved));
  return out.sort((a, b) => last(b) - last(a));
}

// Totals of a list of visits, for the strip on top of the tracker.
export function trackingTotals(visits) {
  const gaps = visits.filter(v => v.opened && v.saved).map(v => Math.max(0, ms(v.saved) - ms(v.opened)));
  return {
    visits: visits.length,
    saved: visits.filter(v => v.saved).length,
    notSaved: visits.filter(v => !v.saved).length,
    previewed: visits.filter(v => v.previewed).length,
    copied: visits.filter(v => v.copied).length,
    avgOpenToSaveMs: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null
  };
}
