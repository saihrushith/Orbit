import { describe, expect, it } from 'vitest';
import { sortNewestFirst } from './emailSort.js';

describe('sortNewestFirst', () => {
  it('puts the newest mail on top and the oldest at the bottom', () => {
    const list = [
      { id: 'a', date: '2026-10-17T06:31:00Z' },
      { id: 'b', date: '2026-10-22T04:05:00Z' },
      { id: 'c', date: '2026-10-20T02:15:00Z' },
      { id: 'd', date: '2026-10-17T09:00:00Z' }
    ];
    expect(sortNewestFirst(list).map(m => m.id)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('compares real times, not text, across time zones and formats', () => {
    const list = [
      { id: 'a', date: '2026-10-22T09:00:00+11:00' }, // 22:00 on the 21st in UTC
      { id: 'b', date: '2026-10-21T23:00:00Z' },
      { id: 'c', date: 'Thu, 22 Oct 2026 01:00:00 GMT' }
    ];
    expect(sortNewestFirst(list).map(m => m.id)).toEqual(['c', 'b', 'a']);
  });

  it('keeps messages with no usable date at the bottom, and falls back to created_at', () => {
    const list = [{ id: 'none' }, { id: 'bad', date: 'soon' }, { id: 'old', date: '2026-10-01T00:00:00Z' }, { id: 'viaCreated', created_at: '2026-10-05T00:00:00Z' }];
    expect(sortNewestFirst(list).map(m => m.id)).toEqual(['viaCreated', 'old', 'none', 'bad']);
  });

  it('does not change the list it was given and keeps equal times in their order', () => {
    const list = [{ id: 'x', date: '2026-10-01T00:00:00Z' }, { id: 'y', date: '2026-10-01T00:00:00Z' }];
    const sorted = sortNewestFirst(list);
    expect(sorted.map(m => m.id)).toEqual(['x', 'y']);
    expect(sorted).not.toBe(list);
  });
});
