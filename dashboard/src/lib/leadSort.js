import { localClocks } from './localTime.js';

export const CALLING_HOURS_FIRST = 'calling';

export function sortLeads(rows, sort, { now, locationOf, nameOf, dateOf, fallback = () => 0 }) {
  if (sort === CALLING_HOURS_FIRST) {
    const ranks = new Map();
    const ranked = rows.map(row => {
      const location = locationOf(row);
      const key = location?.zones?.map(zone => zone.tz).join('|');
      if (!key) return { row, rank: 2 };
      if (!ranks.has(key)) {
        const clocks = localClocks(location, now);
        ranks.set(key, clocks.some(clock => clock.callable) ? 0 : clocks.length ? 1 : 2);
      }
      return { row, rank: ranks.get(key) };
    });
    return ranked.sort((a, b) => a.rank - b.rank || fallback(a.row, b.row)).map(({ row }) => row);
  }

  const field = sort === 'name' ? nameOf : dateOf;
  const direction = sort === 'newest' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const left = field(a);
    const right = field(b);
    if (!left || !right) return Number(!left) - Number(!right) || fallback(a, b);
    return direction * left.localeCompare(right) || fallback(a, b);
  });
}
