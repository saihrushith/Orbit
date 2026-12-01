import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ListChecks, RefreshCw } from 'lucide-react';
import { LEAD_STATUSES } from '../lib/leadStage';
import { leadStatusRequest } from '../lib/leadStatusClient';
import { salesDayOf } from '../lib/taskRules';
import './adminLeadStatuses.css';

const day = at => salesDayOf(Date.parse(at));
const time = at => new Date(at).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const SECTIONS = [['status', 'Status changes'], ['ats', 'ATS changes'], ['activity', 'Sales activity'], ['chat', 'Chat transcript']];
const emptyFilters = { status: '', source: '', from: '', to: '', search: '' };
const PAGE = 40;

function ActivityText({ entry }) {
  let detail = entry.detail;
  if (detail?.startsWith('{')) {
    try {
      const parsed = JSON.parse(detail);
      detail = parsed.comment || parsed.subject || parsed.outcome || '';
    } catch { /* Preserve historical plain text. */ }
  }
  return <>{entry.kind}{detail ? ` · ${detail}` : ''}</>;
}

function LeadHistory({ lead, onBack }) {
  const [section, setSection] = useState('status');
  const [page, setPage] = useState({ rows: [], hasMore: false });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const fetchPage = useCallback((offset, signal) => leadStatusRequest('history', { rowId: Number(lead.id), section, offset }, signal), [lead.id, section]);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError('');
    fetchPage(0, controller.signal).then(setPage).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [fetchPage]);

  const more = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await fetchPage(page.rows.length);
      setPage({ rows: [...page.rows, ...data.rows], hasMore: data.hasMore });
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return <>
    <button className="als-button" onClick={onBack}><ArrowLeft size={16} /> Back to leads</button>
    <header className="als-page-header">
      <div><h1>{lead.name || 'Unnamed lead'}</h1><p>{[lead.status, lead.position, lead.source].filter(Boolean).join(' · ')}</p></div>
    </header>
    <nav className="als-sections" aria-label="History views">
      {SECTIONS.map(([id, label]) => <button type="button" className="als-button" aria-pressed={section === id} key={id} disabled={busy} onClick={() => { if (section !== id) { setPage({ rows: [], hasMore: false }); setSection(id); } }}>{label}</button>)}
    </nav>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading history…</p>}
    {!busy && !error && !page.rows.length && <p>No records found for this history view.</p>}
    <ol className="als-history">
      {page.rows.map(entry => <li key={entry.id}>
        <div className="als-muted">{time(entry.created_at || entry.at)} IST · {entry.user_name || entry.person || entry.sender_name || entry.sender_type || 'System'}{entry.line ? ` · ${entry.line}` : ''}</div>
        {section === 'status' && <strong>{entry.old_value || 'Unclassified'} → {entry.new_value}</strong>}
        {section === 'ats' && <><strong>{entry.column_name || entry.action}</strong><p>{entry.old_value || '–'} → {entry.new_value || '–'}</p></>}
        {section === 'chat' && <p>{entry.body || 'No message text'}</p>}
        {section === 'activity' && <p><ActivityText entry={entry} /></p>}
      </li>)}
    </ol>
    {page.hasMore && <button className="als-button" disabled={busy} onClick={more}>Load older records</button>}
  </>;
}

export default function AdminLeadStatuses() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState(emptyFilters);
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async (signal) => {
    setBusy(true);
    setError('');
    try { setRows((await leadStatusRequest('list', {}, signal)).rows); }
    catch (e) { if (!signal?.aborted) setError(e.message); }
    finally { if (!signal?.aborted) setBusy(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const sources = useMemo(() => [...new Set(rows.map(row => row.source).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(() => {
    const search = filter.search.trim().toLowerCase();
    return rows.filter(row =>
      (!filter.status || row.status === filter.status) && (!filter.source || row.source === filter.source) &&
      (!filter.from || day(row.at) >= filter.from) && (!filter.to || day(row.at) <= filter.to) &&
      (!search || [row.name, row.phone, row.position, row.by].some(value => String(value ?? '').toLowerCase().includes(search))));
  }, [rows, filter]);
  const counts = Object.fromEntries(LEAD_STATUSES.map(status => [status, filtered.filter(row => row.status === status).length]));
  const updates = new Map();
  for (const row of filtered) {
    for (const event of row.changes || []) {
      const on = day(event.at);
      if (!on || (filter.from && on < filter.from) || (filter.to && on > filter.to)) continue;
      const daily = updates.get(on) || Object.fromEntries(LEAD_STATUSES.map(status => [status, 0]));
      daily[event.status] += 1;
      updates.set(on, daily);
    }
  }
  const change = (field, value) => { setFilter(old => ({ ...old, [field]: value })); setShown(PAGE); };

  if (selected) return <main className="als-page"><LeadHistory key={selected.id} lead={selected} onBack={() => setSelected(null)} /></main>;
  return <main className="als-page">
    <header className="als-page-header">
      <div><h1><ListChecks size={24} /> Lead Status</h1><p>Leads and chats with a saved status.</p></div>
      <button className="als-button" onClick={() => refresh()} disabled={busy}><RefreshCw size={16} /> Refresh</button>
    </header>
    <div className="als-filters">
      <label>Search<input type="search" value={filter.search} placeholder="Name, phone, position" onChange={e => change('search', e.target.value)} /></label>
      <label>Status<select value={filter.status} onChange={e => change('status', e.target.value)}><option value="">All statuses</option>{LEAD_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Source<select value={filter.source} onChange={e => change('source', e.target.value)}><option value="">All sources</option>{sources.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Updated from<input type="date" value={filter.from} max={filter.to || undefined} onChange={e => change('from', e.target.value)} /></label>
      <label>Updated to<input type="date" value={filter.to} min={filter.from || undefined} onChange={e => change('to', e.target.value)} /></label>
      <button className="als-button" onClick={() => { setFilter(emptyFilters); setShown(PAGE); }}>Clear filters</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading leads…</p>}
    {(!error || rows.length > 0) && !busy && <>
      <dl className="als-metrics">
        <div><dt>Leads in view</dt><dd>{filtered.length}</dd></div>
        {LEAD_STATUSES.map(status => <div key={status}><dt>{status}</dt><dd>{counts[status]} <small>{filtered.length ? `${Math.round(100 * counts[status] / filtered.length)}%` : ''}</small></dd></div>)}
      </dl>
      <p className="als-muted">Status date filters use the Sales day beginning at 6:00 am IST.</p>
      {filtered.length ? <div className="als-table-wrap"><table className="als-table">
        <thead><tr><th>Lead</th><th>Status</th><th>Source</th><th>Last updated</th><th>Updated by</th><th>History</th></tr></thead>
        <tbody>{filtered.slice(0, shown).map(lead => <tr key={lead.id}>
          <td><strong>{lead.name || 'Unnamed lead'}</strong><div className="als-muted">{[lead.position, lead.phone].filter(Boolean).join(' · ')}</div></td>
          <td><span className="als-badge">{lead.status}</span></td><td>{lead.source || '–'}</td><td>{time(lead.at)}</td><td>{lead.by || '–'}</td>
          <td><button className="als-button" onClick={() => setSelected(lead)}>View history</button></td>
        </tr>)}</tbody>
      </table></div> : <p>{rows.length ? 'No leads match these filters.' : 'No leads have a saved Lead Status yet.'}</p>}
      {updates.size > 0 && <details className="als-activity">
        <summary>Status changes by day</summary>
        <div className="als-table-wrap"><table className="als-table">
          <thead><tr><th>Sales day</th>{LEAD_STATUSES.map(status => <th key={status}>{status}</th>)}</tr></thead>
          <tbody>{[...updates.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, entries]) =>
            <tr key={date}><td>{date}</td>{LEAD_STATUSES.map(status => <td key={status}>{entries[status]}</td>)}</tr>
          )}</tbody>
        </table></div>
      </details>}
      {shown < filtered.length && <button className="als-button" onClick={() => setShown(n => n + PAGE)}>Show more leads</button>}
    </>}
  </main>;
}
