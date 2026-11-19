import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SavedFilters from './SavedFilters';
import { Download, RefreshCw } from 'lucide-react';
import { getCopyStatus, getSalesDaily, getSalesDay, loadAts } from '../lib/atsClient';
import { downloadCsv, downloadSections } from '../lib/download';
import { todayInIst } from '../lib/leadAnalytics';
import { copyTipText, formatDuration, formatIstClock, formatIstTime } from '../lib/phoneCopy';
import { SALES_PRESETS, buildBoard, categoryCounts, priorityLeads, salesRange } from '../lib/salesBoard';

// Sales analytics (admins only): for a period of IST days, the leads that were added and the leads whose Latest Comments changed,
// with exact times, what each person did, the Top Priority leads waiting for an answer and the Hot / Warm / Cold split.
// Times come from a database trigger, so edits made in the Google Sheet and by workflows count too. Every table can be downloaded.

const REFRESH_MS = 30_000;
const HISTORY_SHOWN = 10; // the newest comment updates listed in the hover note
const box = { border: '1px solid var(--wa-border)', borderRadius: '10px', backgroundColor: 'var(--wa-sidebar-bg)' };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: '11.5px', fontWeight: 700, color: 'var(--wa-text-secondary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', position: 'sticky', top: 0, backgroundColor: 'var(--wa-header-bg)' };
const td = { padding: '7px 10px', fontSize: '12.5px', color: 'var(--wa-text-primary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' };
const rth = { ...th, textAlign: 'right' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const navButton = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '5px 8px', borderRadius: '8px', border: '1px solid var(--wa-border)',
  backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)', fontSize: '12.5px', cursor: 'pointer', gap: '6px'
};
const field = { ...navButton, padding: '5px 8px', fontWeight: 500, cursor: 'text' };
const dayTitle = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${day}T00:00:00Z`));
const dayShort = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short' }).format(new Date(`${day}T00:00:00Z`));
const dash = <span style={{ color: 'var(--wa-text-muted)' }}>–</span>;
const CATEGORY_COLOR = { Hot: '#ef4444', Warm: '#f59e0b', Cold: '#3b82f6' };

function Tile({ label, value, note }) {
  return (
    <div style={{ ...box, padding: '12px 14px', minWidth: 150, flex: '1 1 150px' }}>
      <div style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--wa-text-primary)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {note && <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>{note}</div>}
    </div>
  );
}

// A titled box. With csv = { name, header, rows } it has a Download button in its heading.
// Every Panel with a download adds its table here while it renders, so "Download everything" saves them all in one file.
const panelTables = new Map();
function Panel({ title, children, grow = false, maxHeight, csv }) {
  if (csv) panelTables.set(csv.name, { title, ...csv });
  return (
    <div style={{ ...box, marginBottom: grow ? 0 : '14px', flex: grow ? '1 1 320px' : undefined, minWidth: grow ? 280 : undefined, overflow: 'auto', maxHeight }}>
      <div style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
        <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>{title}</div>
        {csv && <button type="button" onClick={() => downloadCsv(csv.name, csv.header, csv.rows)} style={{ ...navButton, padding: '3px 9px', fontSize: '11.5px' }} aria-label={`Download ${csv.name}`} title={`Download ${csv.name}.csv`}><Download size={12} aria-hidden="true" />Download</button>}
      </div>
      {children}
    </div>
  );
}

function GroupTable({ rows }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr><th style={th}>Name</th><th style={rth}>Leads added</th><th style={rth}>Leads worked</th><th style={rth}>Comment updates</th></tr></thead>
      <tbody>
        {rows.map(g => <tr key={g.name}><td style={td}>{g.name}</td><td style={num}>{g.added}</td><td style={num}>{g.touched}</td><td style={num}>{g.comments}</td></tr>)}
        {!rows.length && <tr><td style={td} colSpan={4}>Nothing in this period.</td></tr>}
      </tbody>
    </table>
  );
}

function CategoryBadge({ category }) {
  if (!category) return dash;
  return <span style={{ color: CATEGORY_COLOR[category] || 'inherit', fontWeight: 700 }}>{category}</span>;
}

// Leads that nobody has commented on yet, with how long each has been waiting since it was added.
function WaitingList({ rows, now }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Position</th><th style={th}>Added</th><th style={rth}>Waiting</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id}>
            <td style={td}>{r.name || '–'}</td><td style={td}>{r.phone || '–'}</td><td style={td}>{r.position || '–'}</td>
            <td style={td}>{r.addedAt ? `${formatIstTime(r.addedAt)}` : '–'}</td>
            <td style={num}>{r.addedAt ? formatDuration(Math.max(0, now - Date.parse(r.addedAt))) : '–'}</td>
          </tr>
        ))}
        {!rows.length && <tr><td style={td} colSpan={5}>Every lead added in this period has a comment.</td></tr>}
      </tbody>
    </table>
  );
}

// Leads marked Top Priority: they messaged again after the last comment and are waiting for an answer.
function PriorityList({ rows }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Category</th><th style={th}>Reference</th><th style={th}>Position</th><th style={th}>Status</th><th style={th}>Latest comment</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id}>
            <td style={td}>{r.name || '–'}</td><td style={td}>{r.phone || '–'}</td><td style={td}><CategoryBadge category={r.category} /></td>
            <td style={td}>{r.reference || '–'}</td><td style={td}>{r.position || '–'}</td><td style={td}>{r.status || '–'}</td>
            <td style={{ ...td, maxWidth: 320 }} title={r.comment}>{r.comment || '–'}</td>
          </tr>
        ))}
        {!rows.length && <tr><td style={td} colSpan={7}>No lead is waiting for an answer.</td></tr>}
      </tbody>
    </table>
  );
}

// Comment updates per hour of the day, as bars.
function HourBars({ hours }) {
  const top = Math.max(1, ...hours.map(h => h.comments));
  return (
    <div style={{ padding: '4px 12px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120 }}>
        {hours.map(h => (
          <div key={h.hour} title={`${String(h.hour).padStart(2, '0')}:00 – ${h.comments} comment update${h.comments === 1 ? '' : 's'}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
            <div style={{ height: `${(h.comments / top) * 100}%`, backgroundColor: '#22c55e', borderRadius: '2px 2px 0 0' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 3, marginTop: 3 }}>
        {hours.map(h => <div key={h.hour} style={{ flex: 1, textAlign: 'center', fontSize: '9.5px', color: 'var(--wa-text-muted)' }}>{h.hour % 3 === 0 ? h.hour : ''}</div>)}
      </div>
      <div style={{ marginTop: 6, fontSize: '11px', color: 'var(--wa-text-muted)' }}><span style={{ color: '#22c55e' }}>■</span> comment updates in each hour (India time)</div>
    </div>
  );
}

export default function SalesBoard({ scope }) {
  const today = todayInIst();
  const [preset, setPreset] = useState('today');
  const [custom, setCustom] = useState({ from: today, to: today });
  const [atsById, setAtsById] = useState({});
  const [data, setData] = useState(null);
  const [daily, setDaily] = useState([]);
  const [copyInfo, setCopyInfo] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tip, setTip] = useState(null); // { id, x, y }
  const [now, setNow] = useState(() => Date.now());
  const [filters, setFilters] = useState({ q: '', person: '', reference: '', category: '', priorityOnly: false });
  const seq = useRef(0); // only the newest request may update the screen (quick changes, slow answers)
  const range = useMemo(() => salesRange(preset, today, custom), [preset, today, custom]);

  const load = useCallback(async (quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const [ats, dayRes, dailyRes, copies] = await Promise.all([loadAts('ats', scope), getSalesDay(range.from, range.to, scope), getSalesDaily(30, scope), getCopyStatus('ats').catch(() => ({ rows: {} }))]);
      if (mine !== seq.current) return;
      const [pk, ...columns] = ats.columns || [];
      const byId = {};
      for (const r of ats.rows || []) byId[Number(r[pk])] = Object.fromEntries(columns.map(c => [c, r[c]]));
      setAtsById(byId);
      setData(dayRes); // the server already counted only this dashboard's leads (scope)
      setDaily(dailyRes.days || []);
      setCopyInfo(copies.rows || {});
      setError('');
    } catch (err) {
      if (mine === seq.current) setError(err.message || 'Could not load the sales analytics.');
    } finally {
      if (mine === seq.current) { setLoading(false); setNow(Date.now()); }
    }
  }, [range.from, range.to, scope]);

  useEffect(() => { setData(null); setTip(null); load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) load(true); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const board = useMemo(() => (data ? buildBoard(data, atsById) : null), [data, atsById]);
  const priority = useMemo(() => priorityLeads(atsById), [atsById]);
  const categories = useMemo(() => categoryCounts(atsById), [atsById]);
  const references = useMemo(() => (board ? [...new Set(board.rows.map(r => r.reference).filter(Boolean))].sort() : []), [board]);
  const shownRows = useMemo(() => {
    if (!board) return [];
    const q = filters.q.trim().toLowerCase();
    return board.rows.filter(r => (!q || `${r.name} ${r.phone} ${r.comment} ${r.position}`.toLowerCase().includes(q))
      && (!filters.person || r.by.includes(filters.person))
      && (!filters.reference || r.reference === filters.reference)
      && (!filters.category || r.category === filters.category)
      && (!filters.priorityOnly || r.topPriority));
  }, [board, filters]);
  const tipRow = tip && board ? board.rows.find(r => r.id === tip.id) : null;
  const one = range.from === range.to;
  const period = one ? range.from : `${range.from}_to_${range.to}`;
  const periodTitle = one ? dayTitle(range.from) : `${dayShort(range.from)} – ${dayTitle(range.to)}`;
  const stamp = (iso) => (iso ? `${one ? '' : `${formatIstTime(iso).split(',')[0]}, `}${formatIstClock(iso)}` : '–');
  const setFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }));
  const filtered = Boolean(filters.q || filters.person || filters.reference || filters.category || filters.priorityOnly);

  const leadCsv = (rows) => ({
    name: `sales-leads-${period}`,
    header: ['Lead added (IST)', 'Name', 'Phone', 'Reference', 'Position', 'Status', 'Category', 'Top priority', 'Latest comment', 'Comment updated (IST)', 'Added to first comment', 'Added to latest update', 'Updates in period', 'Updated by'],
    rows: rows.map(r => [r.addedAt ? `${formatIstTime(r.addedAt)} ${formatIstClock(r.addedAt)}` : '', r.name, r.phone, r.reference, r.position, r.status, r.category, r.topPriority ? 'Yes' : 'No', r.comment,
      r.lastCommentAt ? `${formatIstTime(r.lastCommentAt)} ${formatIstClock(r.lastCommentAt)}` : '', r.addedToFirstMs === null ? '' : formatDuration(r.addedToFirstMs), r.addedToLastMs === null ? '' : formatDuration(r.addedToLastMs), r.updates, r.by.join('; ')])
  });

  panelTables.clear();
  const downloadAll = () => downloadSections(`sales-everything-${period}`, [...panelTables.values(), { title: 'Leads in the list', ...leadCsv(shownRows) }].map(t => ({ title: t.title, header: t.header, rows: t.rows })));

  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '14px 16px', backgroundColor: 'var(--wa-app-bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--wa-text-primary)', marginRight: '8px' }}>Sales analytics</div>
        {SALES_PRESETS.map(([id, label]) => (
          <button type="button" key={id} aria-pressed={preset === id} onClick={() => setPreset(id)}
            style={{ ...navButton, padding: '5px 11px', borderRadius: 999, ...(preset === id ? { backgroundColor: 'var(--wa-text-primary)', color: 'var(--wa-sidebar-bg)', borderColor: 'var(--wa-text-primary)' } : null) }}>{label}</button>
        ))}
        {preset === 'custom' && (
          <>
            <label style={field}>From <input type="date" value={range.from} max={today} onChange={(e) => e.target.value && setCustom({ from: e.target.value, to: range.to < e.target.value ? e.target.value : range.to })} style={{ border: 0, background: 'transparent', color: 'inherit', font: 'inherit' }} /></label>
            <label style={field}>To <input type="date" value={range.to} max={today} onChange={(e) => e.target.value && setCustom({ from: range.from, to: e.target.value })} style={{ border: 0, background: 'transparent', color: 'inherit', font: 'inherit' }} /></label>
          </>
        )}
        <span style={{ fontSize: '13px', color: 'var(--wa-text-secondary)' }}>{periodTitle} (India time)</span>
        <button type="button" onClick={downloadAll} disabled={!board} style={{ ...navButton, marginLeft: 'auto', padding: '5px 10px' }} aria-label="Download everything"><Download size={13} />Download everything</button>
        <button type="button" onClick={() => load()} style={{ ...navButton, padding: '5px 10px' }} title="Refresh"><RefreshCw size={13} />Refresh</button>
      </div>

      {error && <div role="alert" style={{ ...box, padding: '10px 12px', marginBottom: '12px', color: '#b91c1c', fontSize: '13px' }}>{error}</div>}
      {data?.truncated && <div role="status" style={{ ...box, padding: '10px 12px', marginBottom: '12px', fontSize: '12.5px', color: 'var(--wa-text-secondary)' }}>This period has more activity than one request can carry, so the oldest part may be missing. Pick fewer days for exact numbers.</div>}
      {loading && !board && <div style={{ color: 'var(--wa-text-secondary)', fontSize: '13px' }}>Loading…</div>}

      {board && (
        <>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <Tile label="New leads added" value={board.totals.added} />
            <Tile label="Latest comment updates" value={board.totals.comments} note={`on ${board.totals.rowsUpdated} lead${board.totals.rowsUpdated === 1 ? '' : 's'}`} />
            <Tile label="Not called yet" value={board.totals.waiting} note="added in this period, no comment" />
            <Tile label="Top priority now" value={priority.length} note="messaged after the last comment" />
            <Tile label="Hot · Warm · Cold" value={`${categories.Hot} · ${categories.Warm} · ${categories.Cold}`} note={`all counted leads${categories['Not set'] ? `, ${categories['Not set']} not set` : ''}`} />
          </div>

          <Panel title={`Top priority leads (${priority.length})`} maxHeight={300}
            csv={{ name: 'top-priority-leads', header: ['Name', 'Phone', 'Category', 'Reference', 'Position', 'Status', 'Latest comment'], rows: priority.map(r => [r.name, r.phone, r.category, r.reference, r.position, r.status, r.comment]) }}>
            <PriorityList rows={priority} />
          </Panel>

          <Panel title={`Team, ${periodTitle}`} maxHeight={320}
            csv={{ name: `sales-team-${period}`, header: ['Person', 'Comment updates', 'Leads worked', 'Status changes', 'First activity (IST)', 'Last activity (IST)'], rows: board.people.map(p => [p.name, p.comments, p.leads, p.statusChanges, p.firstAt ? `${formatIstTime(p.firstAt)} ${formatIstClock(p.firstAt)}` : '', p.lastAt ? `${formatIstTime(p.lastAt)} ${formatIstClock(p.lastAt)}` : '']) }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr><th style={th}>Person</th><th style={rth}>Comment updates</th><th style={rth}>Leads worked</th><th style={rth}>Status changes</th><th style={th}>First activity</th><th style={th}>Last activity</th></tr>
              </thead>
              <tbody>
                {board.people.map(p => (
                  <tr key={p.name}>
                    <td style={td}>{p.name}</td><td style={num}>{p.comments}</td><td style={num}>{p.leads}</td><td style={num}>{p.statusChanges}</td>
                    <td style={td}>{stamp(p.firstAt)}</td><td style={td}>{stamp(p.lastAt)}</td>
                  </tr>
                ))}
                {!board.people.length && <tr><td style={td} colSpan={6}>No activity in this period.</td></tr>}
              </tbody>
            </table>
          </Panel>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'flex-start' }}>
            <Panel title="Activity by hour (India time)" grow csv={{ name: `sales-activity-by-hour-${period}`, header: ['Hour (IST)', 'Comment updates'], rows: board.hours.map(h => [`${String(h.hour).padStart(2, '0')}:00`, h.comments]) }}>
              <HourBars hours={board.hours} />
            </Panel>
            <Panel title="Every day (last 30 days)" grow maxHeight={260} csv={{ name: 'sales-every-day-last-30-days', header: ['Day', 'Leads added', 'Comment updates', 'Leads worked'], rows: daily.map(d => [d.day, d.added, d.comments, d.leads]) }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Day</th><th style={rth}>Leads added</th><th style={rth}>Comment updates</th><th style={rth}>Leads worked</th></tr></thead>
                <tbody>
                  {daily.map(d => (
                    <tr key={d.day} onClick={() => { setCustom({ from: d.day, to: d.day }); setPreset('custom'); }} style={{ cursor: 'pointer', backgroundColor: one && d.day === range.from ? 'var(--wa-active-bg)' : 'transparent' }}>
                      <td style={td}>{dayTitle(d.day)}</td><td style={num}>{d.added}</td><td style={num}>{d.comments}</td><td style={num}>{d.leads}</td>
                    </tr>
                  ))}
                  {!daily.length && <tr><td style={td} colSpan={4}>Nothing recorded yet.</td></tr>}
                </tbody>
              </table>
            </Panel>
          </div>

          <Panel title={`Not called yet (${board.waiting.length})`} maxHeight={260}
            csv={{ name: `sales-not-called-${period}`, header: ['Name', 'Phone', 'Reference', 'Position', 'Added (IST)', 'Waiting'], rows: board.waiting.map(r => [r.name, r.phone, r.reference, r.position, r.addedAt ? `${formatIstTime(r.addedAt)} ${formatIstClock(r.addedAt)}` : '', r.addedAt ? formatDuration(Math.max(0, now - Date.parse(r.addedAt))) : '']) }}>
            <WaitingList rows={board.waiting} now={now} />
          </Panel>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'flex-start' }}>
            <Panel title="By reference" grow maxHeight={240} csv={{ name: `sales-by-reference-${period}`, header: ['Reference', 'Leads added', 'Leads worked', 'Comment updates'], rows: board.byReference.map(g => [g.name, g.added, g.touched, g.comments]) }}><GroupTable rows={board.byReference} /></Panel>
            <Panel title="By position" grow maxHeight={240} csv={{ name: `sales-by-position-${period}`, header: ['Position', 'Leads added', 'Leads worked', 'Comment updates'], rows: board.byPosition.map(g => [g.name, g.added, g.touched, g.comments]) }}><GroupTable rows={board.byPosition} /></Panel>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '8px' }}>
            <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)', marginRight: 6 }}>Leads in this period ({shownRows.length}{filtered ? ` of ${board.rows.length}` : ''})</div>
            <input type="search" placeholder="Search name, phone, comment" aria-label="Search leads" value={filters.q} onChange={(e) => setFilter('q', e.target.value)} style={{ ...field, minWidth: 200 }} />
            <select aria-label="Person" value={filters.person} onChange={(e) => setFilter('person', e.target.value)} style={field}><option value="">Everyone</option>{board.people.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}</select>
            <select aria-label="Reference" value={filters.reference} onChange={(e) => setFilter('reference', e.target.value)} style={field}><option value="">All references</option>{references.map(r => <option key={r} value={r}>{r}</option>)}</select>
            <select aria-label="Category" value={filters.category} onChange={(e) => setFilter('category', e.target.value)} style={field}><option value="">Any category</option><option>Hot</option><option>Warm</option><option>Cold</option></select>
            <label style={{ ...field, cursor: 'pointer' }}><input type="checkbox" checked={filters.priorityOnly} onChange={(e) => setFilter('priorityOnly', e.target.checked)} />Top priority only</label>
            {filtered && <button type="button" onClick={() => setFilters({ q: '', person: '', reference: '', category: '', priorityOnly: false })} style={navButton}>Clear</button>}
            <SavedFilters scope={`sales-board:${scope || "all"}`} canSave={filtered} value={filters} onApply={(v) => setFilters({ q: '', person: '', reference: '', category: '', priorityOnly: false, ...v })} />
            <button type="button" onClick={() => { const c = leadCsv(shownRows); downloadCsv(c.name, c.header, c.rows); }} style={{ ...navButton, marginLeft: 'auto' }} aria-label="Download these leads"><Download size={13} aria-hidden="true" />Download these leads</button>
          </div>
          <div style={{ ...box, overflow: 'auto', maxHeight: '60vh' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Lead added</th><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Reference</th><th style={th}>Position</th><th style={th}>Status</th><th style={th}>Category</th><th style={th}>Priority</th>
                  <th style={th}>Latest comment</th><th style={th}>Comment updated</th><th style={th} title="Time from the lead being added to its first comment">Added to first comment</th><th style={th} title="Time from the lead being added to its latest comment update of this period">Added to latest update</th><th style={rth}>Updates</th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map(r => (
                  <tr
                    key={r.id}
                    onMouseMove={(e) => setTip({ id: r.id, x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setTip(prev => (prev && prev.id === r.id ? null : prev))}
                    style={r.added ? { backgroundColor: 'rgba(34, 197, 94, 0.08)' } : undefined}
                  >
                    <td style={td}>
                      {r.addedAt ? <>{formatIstTime(r.addedAt)}{' '}<strong>{formatIstClock(r.addedAt)}</strong>{r.addedEstimated ? <span title="Estimated from the lead's first WhatsApp message" style={{ color: 'var(--wa-text-muted)' }}> ~</span> : null}</> : <span style={{ color: 'var(--wa-text-muted)' }}>time not recorded</span>}
                    </td>
                    <td style={td}>{r.name || '–'}</td>
                    <td style={td}>{r.phone || '–'}</td>
                    <td style={td}>{r.reference || '–'}</td>
                    <td style={td}>{r.position || '–'}</td>
                    <td style={td}>{r.status || '–'}</td>
                    <td style={td}><CategoryBadge category={r.category} /></td>
                    <td style={td}>{r.topPriority ? <strong style={{ color: '#ef4444' }}>Top priority · {r.prioritySource}</strong> : dash}</td>
                    <td style={{ ...td, maxWidth: 320 }} title={r.comment}>{r.comment || '–'}</td>
                    <td style={td}>{r.lastCommentAt ? <strong>{stamp(r.lastCommentAt)}</strong> : dash}</td>
                    <td style={td}>{r.addedToFirstMs === null ? dash : <strong>{formatDuration(r.addedToFirstMs)}</strong>}</td>
                    <td style={td}>{r.addedToLastMs === null ? dash : formatDuration(r.addedToLastMs)}</td>
                    <td style={num}>{r.updates}</td>
                  </tr>
                ))}
                {!shownRows.length && <tr><td style={td} colSpan={13}>{filtered ? 'No lead matches these filters.' : 'No new leads and no comment updates in this period.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: '8px', fontSize: '11.5px', color: 'var(--wa-text-muted)', lineHeight: 1.5 }}>
            A “~” after a time means it was worked out from the lead's first WhatsApp message (leads from before this board started recording).
            Hover a row to see who copied the number and every comment update. Changes made directly in the Google Sheet are counted as “Sheet or workflow”. Only leads under Migration Leads, Marketing Leads, Website Leads, Scania Leads, Toyota Leads, Organic Leads Migration, Marketing Organic Leads and Orbit AU Website are counted; hand-entered lists such as Sales team or AU University are left out.
            Top priority and Category are the ATS columns of the same name: a lead becomes top priority when it messages after the last comment, and clears when the comment is updated.
          </div>
        </>
      )}

      {tipRow && (
        <div style={{ position: 'fixed', zIndex: 60, left: Math.max(8, Math.min(tip.x + 14, window.innerWidth - 400)), top: tip.y + 18, maxWidth: 380, padding: '7px 10px', borderRadius: '8px', pointerEvents: 'none', backgroundColor: '#1f2937', color: '#ffffff', fontSize: '12px', lineHeight: 1.45, boxShadow: '0 6px 18px rgba(0,0,0,0.25)' }}>
          <div>{copyTipText(copyInfo[String(tipRow.id)], now)}</div>
          <div style={{ opacity: 0.85 }}>Comment updated {tipRow.updates} time{tipRow.updates === 1 ? '' : 's'} in this period{tipRow.by.length ? ` (${tipRow.by.join(', ')})` : ''}.</div>
          {tipRow.history.length > 0 && (
            <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.25)' }}>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>All comment updates ({tipRow.history.length})</div>
              {tipRow.history.slice(-HISTORY_SHOWN).map((h, i) => (
                <div key={`${h.at}-${i}`} style={{ marginBottom: 4 }}>
                  <span style={{ opacity: 0.8 }}>{formatIstTime(h.at)}, {formatIstClock(h.at)}{tipRow.addedAt ? ` (${formatDuration(Math.max(0, Date.parse(h.at) - Date.parse(tipRow.addedAt)))} after added)` : ''}{h.by ? `, ${h.by}` : ''}</span>
                  <div>{h.text ? (h.text.length > 160 ? `${h.text.slice(0, 160)}…` : h.text) : '(text not recorded)'}</div>
                </div>
              ))}
              {tipRow.history.length > HISTORY_SHOWN && <div style={{ opacity: 0.8 }}>+ {tipRow.history.length - HISTORY_SHOWN} earlier</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
