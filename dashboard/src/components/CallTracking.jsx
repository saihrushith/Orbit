import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { getTrackReport, listTrackDevices, loadAts, registerTrackDevice, revokeTrackDevice } from '../lib/atsClient';
import { marketingPhones, phoneAllowed, scopeRows } from '../lib/atsScope';
import { downloadCsv } from '../lib/download';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { byLead, byPerson, contactSplit, minutes, replyStats } from '../lib/callTracking';
import { formatIstTime } from '../lib/phoneCopy';
import SavedFilters from './SavedFilters';

// Call tracking (admins only): per salesperson and per lead, from the Chrome extension on WhatsApp Web (messages sent and received).
// No message text is ever stored.

const box = { border: '1px solid var(--wa-border)', borderRadius: '10px', backgroundColor: 'var(--wa-sidebar-bg)', marginBottom: '14px', overflow: 'auto' };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: '11.5px', fontWeight: 700, color: 'var(--wa-text-secondary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', backgroundColor: 'var(--wa-header-bg)' };
const td = { padding: '7px 10px', fontSize: '12.5px', color: 'var(--wa-text-primary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap' };
const btn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 9px', borderRadius: 8, border: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)', fontSize: '12.5px', cursor: 'pointer' };

function Tile({ label, value }) {
  return (
    <div style={{ ...box, padding: '12px 14px', minWidth: 150, flex: '1 1 150px', marginBottom: 0 }}>
      <div style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--wa-text-primary)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  );
}

function Panel({ title, csv, children }) {
  return (
    <div style={box}>
      <div style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>{title}</div>
        {csv && <button type="button" style={{ ...btn, padding: '3px 9px', fontSize: '11.5px' }} onClick={() => downloadCsv(csv.name, csv.header, csv.rows)} aria-label={`Download ${csv.name}`}><Download size={12} aria-hidden="true" />Download</button>}
      </div>
      {children}
    </div>
  );
}

function Devices({ onChange }) {
  const [devices, setDevices] = useState([]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('android');
  const [token, setToken] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => listTrackDevices().then(r => setDevices(r.devices)).catch(e => setError(e.message)), []);
  useEffect(() => { refresh(); }, [refresh]);
  const add = async () => {
    setError('');
    try { const r = await registerTrackDevice(name, kind); setToken({ name, token: r.token }); setName(''); await refresh(); onChange?.(); } catch (e) { setError(e.message); }
  };
  const revoke = async (id) => { try { await revokeTrackDevice(id); await refresh(); } catch (e) { setError(e.message); } };
  return (
    <Panel title="Phones and browsers">
      <div style={{ padding: '0 12px 12px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input aria-label="Salesperson name" placeholder="Salesperson name" value={name} onChange={e => setName(e.target.value)} style={{ ...btn, cursor: 'text' }} />
        <select aria-label="Device type" value={kind} onChange={e => setKind(e.target.value)} style={btn}>
          <option value="android">Android app</option>
          <option value="extension">Chrome extension</option>
        </select>
        <button type="button" style={btn} onClick={add}>Add</button>
        {error && <span role="alert" style={{ color: '#ef4444', fontSize: 12 }}>{error}</span>}
      </div>
      {token && (
        <div role="status" style={{ margin: '0 12px 12px', padding: 10, borderRadius: 8, border: '1px solid var(--wa-border)', fontSize: 12.5, color: 'var(--wa-text-primary)' }}>
          Setup code for {token.name}. Paste it into the app once. It is shown only now: <strong style={{ userSelect: 'all', wordBreak: 'break-all' }}>{token.token}</strong>
        </div>
      )}
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={th}>Person</th><th style={th}>Type</th><th style={th}>Work SIM</th><th style={th}>Work WhatsApp</th><th style={th}>Last seen (IST)</th><th style={th} /></tr></thead>
        <tbody>
          {devices.map(d => (
            <tr key={d.id}>
              <td style={td}>{d.person_name}</td><td style={td}>{d.kind === 'android' ? 'Android app' : 'Chrome extension'}</td>
              <td style={td}>{d.work_sim || '–'}</td><td style={td}>{d.work_whatsapp || '–'}</td>
              <td style={td}>{d.last_seen_at ? formatIstTime(d.last_seen_at) : 'Never'}</td>
              <td style={td}>{d.revoked ? 'Removed' : <button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => revoke(d.id)}>Remove</button>}</td>
            </tr>
          ))}
          {!devices.length && <tr><td style={td} colSpan={6}>No phones or browsers added yet.</td></tr>}
        </tbody>
      </table>
    </Panel>
  );
}

export default function CallTracking({ scope }) {
  const today = todayInIst();
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [events, setEvents] = useState([]);
  const [truncated, setTruncated] = useState(false);
  const [ats, setAts] = useState([]);
  const [person, setPerson] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [report, sheet] = await Promise.all([getTrackReport(from, to), loadAts('ats')]);
      // In a split dashboard only the chats with this dashboard's leads count: a phone follows its ATS row's Reference,
      // and a number that is in no ATS row counts as migration.
      const marketing = marketingPhones(sheet.rows);
      setEvents(scope ? report.events.filter(e => phoneAllowed(String(e.phone9 ?? ''), scope, marketing)) : report.events);
      setTruncated(report.truncated);
      setAts(scopeRows(sheet.rows, scope));
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [from, to, scope]);
  useEffect(() => { load(); }, [load]);

  const people = useMemo(() => byPerson(events), [events]);
  const shown = useMemo(() => (person ? events.filter(e => e.person_name === person) : events), [events, person]);
  const leads = useMemo(() => byLead(shown), [shown]);
  const reply = useMemo(() => replyStats(shown), [shown]);
  const split = useMemo(() => contactSplit(ats, leads, from, to), [ats, leads, from, to]);
  const atsByPhone = useMemo(() => new Map(ats.map(r => [String(r.PhoneNumber ?? '').replace(/\D/g, '').slice(-9), r])), [ats]);
  const total = (key) => people.filter(p => !person || p.person === person).reduce((n, p) => n + p[key], 0);

  const personHeader = ['Person', 'Messages sent', 'Messages received', 'Leads'];
  const personRows = people.map(p => [p.person, p.msgsOut, p.msgsIn, p.leads]);
  const leadHeader = ['Phone', 'Name', 'Position', 'Handled by', 'Messages sent', 'Messages received', 'Last message (IST)', 'Last message text'];
  const leadRows = leads.map(l => { const a = atsByPhone.get(l.phone9); return [l.phone, a?.['Full Name'] || '', a?.Position || '', l.people.join(', '), l.msgsOut, l.msgsIn, formatIstTime(l.last), (l.lastDirection === 'out' ? 'You: ' : l.lastDirection === 'in' ? 'Lead: ' : '') + l.lastBody]; });

  const waitingRows = reply.waiting.map(w => [w.phone, atsByPhone.get(w.phone9)?.['Full Name'] || '', formatIstTime(w.since), w.person, w.text]);

  return (
    <div style={{ padding: 16, overflow: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <label style={{ fontSize: 12.5 }}>From <input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} style={btn} /></label>
        <label style={{ fontSize: 12.5 }}>To <input type="date" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)} style={btn} /></label>
        <select aria-label="Person" value={person} onChange={e => setPerson(e.target.value)} style={btn}>
          <option value="">Everyone</option>
          {people.map(p => <option key={p.person} value={p.person}>{p.person}</option>)}
        </select>
        {/* The days are saved as "the last N days up to today", so a saved filter stays useful tomorrow. */}
        <SavedFilters scope={`call-tracking:${scope || 'all'}`} value={{ person, span: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) }}
          onApply={(v) => { setPerson(v.person || ''); if (Number.isInteger(v.span) && v.span >= 0 && v.span <= 366) { setTo(today); setFrom(addDays(today, -v.span)); } }} />
        <button type="button" style={btn} onClick={load} disabled={loading}><RefreshCw size={13} aria-hidden="true" />Refresh</button>
        <span style={{ fontSize: 11.5, color: 'var(--wa-text-muted)' }}>All times in IST</span>
      </div>
      {error && <div role="alert" style={{ color: '#ef4444', marginBottom: 12 }}>{error}</div>}
      {truncated && <div role="alert" style={{ color: '#f59e0b', marginBottom: 12 }}>Too many events for this period; the list is cut off. Pick fewer days.</div>}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <Tile label="Messages sent" value={total('msgsOut')} />
        <Tile label="Messages received" value={total('msgsIn')} />
        <Tile label="Leads messaged" value={leads.length} />
        <Tile label="Avg first reply time" value={reply.replied ? minutes(reply.avgReplySec) : '–'} />
        <Tile label="Leads waiting for a reply" value={reply.waiting.length} />
        <Tile label="ATS leads contacted" value={split.contacted} />
        <Tile label="ATS leads not contacted" value={split.notContacted.length} />
      </div>

      <Panel title="By salesperson" csv={{ name: 'call-tracking-by-person', header: personHeader, rows: personRows }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{personHeader.map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {personRows.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i} style={td}>{c}</td>)}</tr>)}
            {!personRows.length && <tr><td style={td} colSpan={personHeader.length}>{loading ? 'Loading…' : 'No activity in this period.'}</td></tr>}
          </tbody>
        </table>
      </Panel>

      <Panel title="By lead" csv={{ name: 'call-tracking-by-lead', header: leadHeader, rows: leadRows }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{leadHeader.map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {leadRows.slice(0, 500).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)}
            {!leadRows.length && <tr><td style={td} colSpan={leadHeader.length}>{loading ? 'Loading…' : 'No leads contacted in this period.'}</td></tr>}
          </tbody>
        </table>
        {leadRows.length > 500 && <div style={{ padding: 10, fontSize: 12 }}>Showing 500 of {leadRows.length}. Download for all.</div>}
      </Panel>

      <Panel title="Leads waiting for a reply (their last message is unanswered)" csv={{ name: 'call-tracking-waiting', header: ['Phone', 'Name', 'Waiting since (IST)', 'Person', 'Their message'], rows: waitingRows }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Phone</th><th style={th}>Name</th><th style={th}>Waiting since (IST)</th><th style={th}>Person</th><th style={th}>Their message</th></tr></thead>
          <tbody>
            {waitingRows.slice(0, 300).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)}
            {!waitingRows.length && <tr><td style={td} colSpan={5}>Every lead who wrote has been answered.</td></tr>}
          </tbody>
        </table>
      </Panel>

      <Panel title="ATS leads added in this period but not contacted" csv={{ name: 'call-tracking-not-contacted', header: ['Date', 'Name', 'Phone', 'Position'], rows: split.notContacted.map(r => [r.Date, r['Full Name'] || '', r.PhoneNumber, r.Position || '']) }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>Date</th><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Position</th></tr></thead>
          <tbody>
            {split.notContacted.slice(0, 300).map(r => <tr key={r.id}><td style={td}>{r.Date}</td><td style={td}>{r['Full Name']}</td><td style={td}>{r.PhoneNumber}</td><td style={td}>{r.Position}</td></tr>)}
            {!split.notContacted.length && <tr><td style={td} colSpan={4}>Every lead added in this period was contacted.</td></tr>}
          </tbody>
        </table>
      </Panel>

      <Devices onChange={load} />
    </div>
  );
}
