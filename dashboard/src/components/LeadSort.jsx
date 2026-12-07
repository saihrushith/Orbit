import { useEffect, useState } from 'react';
import { CALLING_HOURS_FIRST } from '../lib/leadSort';

export function useLeadSort(scope = '') {
  const [choices, setChoices] = useState({});
  const [now, setNow] = useState(() => new Date());
  const sort = choices[scope] || CALLING_HOURS_FIRST;
  useEffect(() => {
    if (sort !== CALLING_HOURS_FIRST) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, [sort]);
  return { sort, now, onSort: value => setChoices(current => ({ ...current, [scope]: value })) };
}

export default function LeadSort({ sort, onSort }) {
  return <label className="st-label" title="Calling hours are 8 am to 9 pm in the lead’s local time zone.">
    Sort by <select className="st-input" value={sort} onChange={event => onSort(event.target.value)}>
      <option value={CALLING_HOURS_FIRST}>Calling hours first</option>
      <option value="newest">Newest first</option>
      <option value="oldest">Oldest first</option>
      <option value="name">Name A–Z</option>
    </select>
  </label>;
}
