import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, BadgeCheck, CalendarClock, ChevronLeft, ChevronRight, ContactRound, House, LogOut, Phone, RefreshCw, Search, TrendingUp, UserRoundCheck, UsersRound, X } from 'lucide-react';
import { CRM_STAGES } from '../lib/crmStage';
import { crmRequest } from '../lib/leadStatusClient';
import { todayInIst } from '../lib/leadAnalytics';
import { LeadDialog } from './AdminLeadStatuses';
import { LoadingBoard } from './LoadingProgress';
import './crmDashboard.css';

const METRICS = [
  ['all', 'Total leads', UsersRound], ['qualified', 'Qualified leads', BadgeCheck], ['contacted', 'Contacted leads', Phone],
  ['converted', 'Converted leads', UserRoundCheck], ['lost', 'Lost leads', ArrowDownRight]
];
const labels = Object.fromEntries(CRM_STAGES);
const count = new Intl.NumberFormat('en-IN');
const time = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const PAGE_SIZES = [25, 50, 100, 250, 500];
const SOURCE_COLORS = ['#7155e8', '#3678ed', '#13a58c', '#ef8e27', '#a5acc7'];
const EMPTY_FILTERS = { q: '', owner: '', source: '', from: '', to: '' };
const optionList = (rows, field, fallback) => [...new Set(rows.map(lead => lead[field] || fallback))].sort((a, b) => a.localeCompare(b));

function StageEditor({ lead, onClose, onSave }) {
  const dialog = useRef(null);
  const title = useId();
  const [stage, setStage] = useState(lead.stage);
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current.showModal();
    const controller = new AbortController();
    crmRequest('changes', { rowId: lead.id }, controller.signal).then(result => setHistory(result.history))
      .catch(err => { if (!controller.signal.aborted) setHistoryError(err.message); });
    return () => controller.abort();
  }, [lead.id]);
  async function save(event) {
    event.preventDefault();
    if (!reason.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { change } = await crmRequest('save', { rowId: lead.id, stage, reason, revision: lead.revision });
      onSave(change);
      dialog.current?.close();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return <dialog className="crm-editor" ref={dialog} aria-labelledby={title} onClose={onClose}>
    <header><div><h2 id={title}>Update CRM stage</h2><p>{lead.name || 'Unnamed lead'}</p></div>
      <button type="button" className="crm-icon-btn" onClick={() => dialog.current.close()} aria-label="Close stage editor"><X size={18} /></button></header>
    <form onSubmit={save}>
      <label>CRM stage<select value={stage} onChange={event => setStage(event.target.value)}>{CRM_STAGES.map(([id, label]) => <option key={id} value={id} disabled={id === 'qualified' && !lead.qualified}>{label}</option>)}</select></label>
      {!lead.qualified && <p className="crm-stage-help">Qualification comes from the Qualified Lead column in ATS.</p>}
      <label>Reason<textarea value={reason} onChange={event => setReason(event.target.value)} placeholder="Why is this the right stage for this lead?" rows={3} required maxLength={1000} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="crm-primary" disabled={busy || !reason.trim()}>{busy ? 'Saving…' : 'Save stage'}</button>
    </form>
    <section className="crm-history"><h3>Stage history</h3>
      {historyError ? <p role="alert">{historyError}</p> : history === null ? <p role="status">Loading stage history…</p> : history.length ? <ol>{history.map(entry =>
        <li key={entry.revision}><strong>{labels[entry.stage]}</strong><small>{entry.by} · {time.format(new Date(entry.at))}</small><p>{entry.reason}</p></li>
      )}</ol> : <p>Current reason: {lead.reason}</p>}
    </section>
  </dialog>;
}

export default function CrmDashboard({ member, onHome, onLogout, demoRows }) {
  const readOnly = demoRows !== undefined;
  const [rows, setRows] = useState(demoRows ?? null);
  const [busy, setBusy] = useState(!readOnly);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [stage, setStage] = useState('all');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [details, setDetails] = useState(null);
  const [editing, setEditing] = useState(null);
  const refresh = useCallback(async signal => {
    setBusy(true);
    setError('');
    try {
      const result = await crmRequest('list', {}, signal);
      if (!signal?.aborted) setRows(result.rows);
    } catch (err) { if (!signal?.aborted) setError(err.message); }
    finally { if (!signal?.aborted) setBusy(false); }
  }, []);
  useEffect(() => {
    if (readOnly) return;
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [refresh, readOnly]);
  const requestDemoLead = useCallback(async (operation, { rowId, section }) => {
    const row = demoRows.find(lead => lead.id === rowId);
    if (!row) throw new Error('Sample lead is unavailable.');
    if (operation === 'profile') return {
      lead: {
        Email: row.email, Position: row.position, References: row.source, Date: row.date,
        'Assigned To': row.owner, 'Qualified Lead': row.qualified ? 'Yes' : 'No',
        'Latest Comments': row.reason
      },
      task: { owner: row.owner, due_date: row.due },
      reason: row.reason
    };
    if (operation !== 'history') throw new Error('Recruiter access is read-only.');
    const entries = {
      chat: row.source === 'WhatsApp' && { sender_name: row.name, body: `Hi, can you share more information about ${row.position.toLowerCase()}?` },
      activity: row.stage !== 'new' && { kind: 'saved', detail: row.reason },
      calls: row.stage === 'contacted' && { direction: 'out', duration_sec: 115 },
      comments: { detail: row.reason },
      ats: { column_name: 'Assigned To', new_value: row.owner },
      status: row.stage !== 'new' && { old_value: 'New', new_value: labels[row.stage] }
    };
    const entry = entries[section];
    return { rows: entry ? [{ id: rowId, at: `${row.date}T09:30:00Z`, person: row.owner, ...entry }] : [], hasMore: false };
  }, [demoRows]);

  const base = useMemo(() => (rows || []).filter(lead => {
    const q = filters.q.trim().toLowerCase();
    return (!filters.owner || (lead.owner || 'Unassigned') === filters.owner)
      && (!filters.source || (lead.source || 'Unknown source') === filters.source)
      && (!filters.from || (lead.date && lead.date >= filters.from))
      && (!filters.to || (lead.date && lead.date <= filters.to))
      && (!q || [lead.name, lead.email, lead.phone, lead.position].some(value => String(value ?? '').toLowerCase().includes(q))
        || (/^[+\d\s().-]+$/.test(q) && q.replace(/\D/g, '').length >= 3 && String(lead.phone ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, ''))));
  }), [rows, filters]);
  const sources = useMemo(() => optionList(rows || [], 'source', 'Unknown source'), [rows]);
  const owners = useMemo(() => optionList(rows || [], 'owner', 'Unassigned'), [rows]);
  const totals = Object.fromEntries(CRM_STAGES.map(([id]) => [id, 0]));
  for (const lead of base) totals[lead.stage] += 1;
  const qualifiedTotal = base.filter(lead => lead.qualified).length;
  const visible = stage === 'all' ? base : base.filter(lead => stage === 'qualified' ? lead.qualified : lead.stage === stage);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const start = currentPage * pageSize;
  const today = todayInIst();
  const upcoming = base.filter(lead => lead.due >= today && !['converted', 'lost'].includes(lead.stage)).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5);
  const sourceCounts = new Map();
  for (const lead of base) {
    const source = lead.source || 'Unknown source';
    sourceCounts.set(source, (sourceCounts.get(source) || 0) + 1);
  }
  const rankedSources = [...sourceCounts].sort((a, b) => b[1] - a[1]);
  const topSources = rankedSources.slice(0, 4);
  if (rankedSources.length > 4) topSources.push(['Other sources', rankedSources.slice(4).reduce((sum, [, total]) => sum + total, 0)]);
  let angle = 0;
  const sourceSegments = topSources.map(([, total], index) => {
    const start = angle;
    angle += total / base.length * 100;
    return `${SOURCE_COLORS[index]} ${start}% ${angle}%`;
  });
  function pick(id) { setStage(id); setPage(0); }
  function change(key, value) { setFilters(current => ({ ...current, [key]: value })); setPage(0); }

  return <div className="crm-workspace">
    {(onHome || onLogout) && <aside className="crm-rail" aria-label="CRM navigation">
      <div className="crm-brand"><span><ContactRound size={21} /></span><strong>Orbit CRM</strong></div>
      {onHome && <button type="button" className="crm-rail-link" onClick={onHome}><House size={17} /> Home</button>}
      <button type="button" className="crm-rail-link" aria-current="page" onClick={() => { setFilters(EMPTY_FILTERS); pick('all'); }}><UsersRound size={17} /> Leads</button>
      <div className="crm-rail-account">
        <div className="crm-account-name">{member?.name || 'Orbit admin'}</div>
        <button type="button" className="crm-rail-link" onClick={onLogout}><LogOut size={17} /> Sign out</button>
      </div>
    </aside>}
    <main className="crm-page">
    <header className="crm-header">
      <div><div className="crm-eyebrow"><ContactRound size={16} /> CRM</div><h1>Lead management</h1><p>Track leads from first contact to conversion.</p></div>
      {readOnly ? <span className="crm-demo-label">Recruiter access · Sample data</span>
        : <button type="button" className="crm-button" onClick={() => refresh()} disabled={busy}><RefreshCw size={15} /> Refresh</button>}
    </header>
    {error && <p className="crm-alert" role="alert">{error}</p>}
    {notice && <p className="crm-notice" role="status">{notice}</p>}
    {busy && !rows && <LoadingBoard label="Loading CRM leads" />}
    {rows && <>
      <div className="crm-metrics" aria-label="Lead totals">
        {METRICS.map(([id, label, Icon]) => <button type="button" key={id} data-tone={id} className="crm-metric" aria-pressed={stage === id} onClick={() => pick(id)}>
          <span className="crm-metric-icon"><Icon size={19} /></span><span><span>{label}</span><strong>{count.format(id === 'all' ? base.length : id === 'qualified' ? qualifiedTotal : totals[id])}</strong></span>
        </button>)}
      </div>
      <div className="crm-layout">
        <section className="crm-panel crm-leads" aria-label="Lead list">
          <div className="crm-panel-title"><div><h2>{METRICS.find(([id]) => id === stage)?.[1] || labels[stage]}</h2>{stage === 'qualified' && <small>Based on the ATS Qualified Lead column</small>}</div>
            <button type="button" className="crm-text-btn" onClick={() => { setFilters(EMPTY_FILTERS); pick('all'); }}>Clear filters</button></div>
          <div className="crm-filters">
            <label className="crm-search"><Search size={16} /><input aria-label="Search leads" type="search" placeholder="Search name, email, phone or position" value={filters.q} onChange={event => change('q', event.target.value)} /></label>
            <label>Source<select value={filters.source} onChange={event => change('source', event.target.value)}><option value="">All sources</option>{sources.map(source => <option key={source}>{source}</option>)}</select></label>
            <label>Owner<select value={filters.owner} onChange={event => change('owner', event.target.value)}><option value="">All owners</option>{owners.map(owner => <option key={owner}>{owner}</option>)}</select></label>
            <label>Received from<input type="date" value={filters.from} max={filters.to || undefined} onChange={event => change('from', event.target.value)} /></label>
            <label>Received to<input type="date" value={filters.to} min={filters.from || undefined} onChange={event => change('to', event.target.value)} /></label>
          </div>
          <div className="crm-table-wrap"><table className="crm-table">
            <thead><tr><th>Lead</th><th>Stage</th><th>Source / owner</th><th>Reason</th><th>Received</th>{!readOnly && <th>Action</th>}</tr></thead>
            <tbody>{visible.slice(start, start + pageSize).map(lead => <tr key={lead.id}>
              <td><div className="crm-lead-cell"><span aria-hidden="true" className="crm-avatar" data-tone={lead.stage}>{lead.name?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || '–'}</span>
                <div><button type="button" className="crm-text-btn crm-name" onClick={() => setDetails(lead)}>{lead.name || 'Unnamed lead'}</button><small>{lead.email || lead.phone || lead.position}</small></div></div></td>
              <td><span className="crm-stage" data-tone={lead.stage}>{labels[lead.stage]}</span></td>
              <td>{lead.source || 'Unknown source'}<small>{lead.owner || 'Unassigned'}</small></td>
              <td className="crm-reason" title={lead.reason}>{lead.reason}</td><td>{lead.date || '—'}</td>
              {!readOnly && <td><button type="button" className="crm-button" onClick={() => setEditing(lead)}>Edit stage</button></td>}
            </tr>)}</tbody>
          </table></div>
          {!visible.length && <p className="crm-empty">No leads match this view.</p>}
          <footer className="crm-pagination"><span>{visible.length ? `${count.format(start + 1)}–${count.format(Math.min(start + pageSize, visible.length))} of ${count.format(visible.length)}` : '0 leads'}</span>
            <div><label className="crm-page-size">Rows per page<select value={pageSize} onChange={event => {
              const size = Number(event.target.value);
              setPageSize(size);
              setPage(Math.floor(start / size));
            }}>{PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}</select></label>
              <button type="button" className="crm-icon-btn" aria-label="Previous page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17} /></button><span>Page {currentPage + 1} of {pages}</span>
              <button type="button" className="crm-icon-btn" aria-label="Next page" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}><ChevronRight size={17} /></button></div>
          </footer>
        </section>
        <aside className="crm-insights" aria-label="CRM insights">
          <section className="crm-panel crm-side"><h2><TrendingUp size={17} /> Lead status</h2>
            {CRM_STAGES.map(([id, label]) => <button className="crm-pipeline-row" type="button" key={id} data-tone={id} aria-pressed={stage === id} onClick={() => pick(id)}>
              <span>{label}</span><span>{count.format(id === 'qualified' ? qualifiedTotal : totals[id])}</span><span className="crm-track"><i style={{ width: `${base.length ? (id === 'qualified' ? qualifiedTotal : totals[id]) * 100 / base.length : 0}%` }} /></span>
            </button>)}
          </section>
          <section className="crm-panel crm-side"><h2>Lead sources</h2>
            {topSources.length ? <>
              <div className="crm-donut" aria-hidden="true" style={{ '--crm-segments': sourceSegments.join(', ') }}>
                <div><strong>{count.format(base.length)}</strong><small>Total</small></div>
              </div>
              <ul className="crm-source-legend">{topSources.map(([source, total], index) =>
                <li key={index}><i style={{ background: SOURCE_COLORS[index] }} /><span title={source}>{source}</span><strong>{count.format(total)}</strong></li>)}</ul>
            </> : <p>No sources in this view.</p>}
          </section>
          <section className="crm-panel crm-side"><h2><CalendarClock size={17} /> Upcoming follow-ups</h2>
            {upcoming.length ? upcoming.map(lead => <button key={lead.id} type="button" className="crm-followup crm-text-btn" onClick={() => setDetails(lead)}><span>{lead.name || 'Unnamed lead'}</span><small>{lead.due}</small></button>) : <p>No upcoming follow-ups in this view.</p>}
          </section>
        </aside>
      </div>
    </>}
    {details && <LeadDialog className="crm-lead-dialog" lead={details} readOnly={readOnly} requestLead={readOnly ? requestDemoLead : crmRequest} onClose={() => setDetails(null)} onAssigned={task => setRows(current => current.map(row => row.id === details.id ? { ...row, owner: task.owner } : row))} />}
    {!readOnly && editing && <StageEditor lead={editing} onClose={() => setEditing(null)} onSave={updated => {
      setRows(current => current.map(lead => lead.id === editing.id ? { ...lead, stage: updated.stage, reason: updated.reason, revision: updated.revision } : lead));
      setNotice(`CRM stage saved for ${editing.name || 'this lead'}.`);
    }} />}
    </main>
  </div>;
}
