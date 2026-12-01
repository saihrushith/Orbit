import { useEffect, useState } from 'react';
import { localClocks } from '../lib/localTime';

// "Dubai 8:30 am · good time to call", ticking every 30 s. info = phoneCountry(...) (or the server's copy of it).
export default function LocalTime({ info, compact = false, showCountry = true }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  const clocks = localClocks(info, now);
  if (!clocks.length) return compact ? null : <span style={{ color: 'var(--st-muted, #6b7280)' }}>Unknown (no country code)</span>;
  const label = (c) => `${c.place} ${c.time}${c.day ? ` (${c.day})` : ''}`;
  const anyCallable = clocks.some(c => c.callable);
  const dot = <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: anyCallable ? '#16a34a' : '#9ca3af', display: 'inline-block', flexShrink: 0 }} />;
  const title = `${info.country}: ${clocks.map(label).join(', ')}. ${anyCallable ? 'Within 8 am to 9 pm there' : 'Outside 8 am to 9 pm there'}`;
  if (compact) {
    return (
      <span title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
        {dot}{clocks.length === 1 ? label(clocks[0]) : `${clocks[0].time} ${info.country}`}
      </span>
    );
  }
  const locationNote = [showCountry && info.country, !anyCallable && 'Outside calling hours'].filter(Boolean).join(' · ');
  return (
    <span title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      {dot}
      <span>{clocks.map(label).join(' · ')}</span>
      {locationNote && <span style={{ color: 'var(--st-muted, #6b7280)' }}>{locationNote}</span>}
    </span>
  );
}
