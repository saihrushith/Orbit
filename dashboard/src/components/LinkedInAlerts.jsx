import React, { useEffect, useState } from 'react';
import { linkedin } from '../lib/atsClient';
import { canAccessPortal, getCachedMember } from '../lib/teamAuth';

const EVERY_MS = 30_000;
const onLinkedIn = () => new URLSearchParams(window.location.search).get('portal') === 'linkedin';
const open = () => { if (!onLinkedIn()) window.location.assign('/?portal=linkedin'); };
const ready = (n) => `${n} LinkedIn message${n === 1 ? ' is' : 's are'} ready to send`;

// On every Orbit page: tells the person who scheduled a LinkedIn message that its time has come. They send it themselves.
export default function LinkedInAlerts() {
  const [due, setDue] = useState([]);
  const [hidden, setHidden] = useState(() => new Set());
  useEffect(() => {
    const told = new Set();
    let stopped = false;
    const check = async () => {
      if (!canAccessPortal(getCachedMember(), 'linkedin')) return setDue([]);
      let list;
      try { list = (await linkedin('due')).due || []; } catch { return undefined; } // asked again shortly
      if (stopped) return undefined;
      setDue(list);
      const fresh = list.filter(m => !told.has(m.id));
      fresh.forEach(m => told.add(m.id));
      if (fresh.length && 'Notification' in window && Notification.permission === 'granted') {
        try {
          // The tag keeps several open Orbit tabs to one alert.
          const alert = new Notification(ready(list.length), { body: 'Click to open the list in Orbit.', tag: 'orbit-linkedin', icon: '/favicon.svg' });
          alert.onclick = () => { window.focus(); open(); alert.close(); };
        } catch { /* phones do not allow this; the bar below still shows */ }
      }
      return undefined;
    };
    check();
    const timer = setInterval(check, EVERY_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, []);

  const waiting = due.filter(m => !hidden.has(m.id));
  if (!waiting.length || onLinkedIn()) return null;
  const button = { font: 'inherit', fontWeight: 600, height: 32, padding: '0 12px', borderRadius: 8, cursor: 'pointer' };
  return (
    <div role="status" style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 300, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', maxWidth: 'calc(100vw - 32px)', padding: '12px 16px', borderRadius: 12, background: '#1f1b14', color: '#fff', fontSize: 14, fontFamily: 'inherit', boxShadow: '0 8px 24px rgba(0,0,0,.25)' }}>
      <span>{ready(waiting.length)}</span>
      <button type="button" style={{ ...button, border: 0, background: '#fff', color: '#1f1b14' }} onClick={open}>Open</button>
      <button type="button" style={{ ...button, border: '1px solid rgba(255,255,255,.4)', background: 'transparent', color: '#fff' }} onClick={() => setHidden(new Set(due.map(m => m.id)))}>Later</button>
    </div>
  );
}
