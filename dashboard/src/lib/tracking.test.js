import { describe, expect, it } from 'vitest';
import { trackingTotals, trackingVisits } from './tracking';

const ev = (kind, at, over = {}) => ({ kind, at: `2026-11-13T${at}+05:30`, lead_id: 7, person: 'Vivek', detail: null, opened_at: null, ...over });

describe('trackingVisits', () => {
  it('follows one visit: opened, number previewed, number copied, comment saved', () => {
    const v = trackingVisits([ev('opened', '10:00:00'), ev('previewed', '10:00:20'), ev('copied', '10:00:25'), ev('saved', '10:05:00', { detail: 'positive' })]);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ person: 'Vivek', lead_id: 7, opened: '2026-11-13T10:00:00+05:30', previewed: '2026-11-13T10:00:20+05:30', copied: '2026-11-13T10:00:25+05:30', saved: '2026-11-13T10:05:00+05:30', choice: 'positive' });
  });
  it('keeps a visit that was opened and left alone, and starts a new visit at the next opening', () => {
    const v = trackingVisits([ev('opened', '10:00:00'), ev('opened', '11:00:00'), ev('saved', '11:02:00', { detail: 'dead' })]);
    expect(v).toHaveLength(2);
    expect(v.map(x => x.saved)).toEqual(['2026-11-13T11:02:00+05:30', null]); // newest first
  });
  it('keeps people and leads apart, and remembers the opening of a lead opened before the period', () => {
    const v = trackingVisits([ev('opened', '10:00:00'), ev('opened', '10:01:00', { person: 'Harry' }), ev('saved', '10:03:00', { lead_id: 9, opened_at: '2026-11-12T16:00:00+05:30', detail: 'other' })]);
    expect(v).toHaveLength(3);
    expect(v.find(x => x.lead_id === 9)).toMatchObject({ opened: '2026-11-12T16:00:00+05:30', choice: 'other' });
  });
  it('counts the totals', () => {
    const t = trackingTotals(trackingVisits([ev('opened', '10:00:00'), ev('previewed', '10:00:10'), ev('saved', '10:02:00', { detail: 'dead' }), ev('opened', '11:00:00', { lead_id: 8 })]));
    expect(t).toMatchObject({ visits: 2, saved: 1, notSaved: 1, previewed: 1, copied: 0, avgOpenToSaveMs: 120000 });
  });
});
