import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { getCopyStatus, getSalesDaily, getSalesDay, loadAts } from '../lib/atsClient';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { copyTipText, formatDuration, formatIstClock, formatIstTime } from '../lib/phoneCopy';
import { averageCopyToComment, buildBoard } from '../lib/salesBoard';

// Sales analytics (admins only): for one IST day, the leads that were added and the leads whose Latest Comments changed,
// with exact times, how often the comment changed that day, and the copy-to-comment hover note of the ATS grid.
// Times come from a database trigger, so edits made in the Google Sheet and by workflows count too.

const REFRESH_MS = 30_000;
const HISTORY_SHOWN = 10; // the newest comment updates listed in the hover note
const box = { border: '1px solid var(--wa-border)', borderRadius: '10px', backgroundColor: 'var(--wa-sidebar-bg)' };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: '11.5px', fontWeight: 700, color: 'var(--wa-text-secondary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', position: 'sticky', top: 0, backgroundColor: 'var(--wa-header-bg)' };
const td = { padding: '7px 10px', fontSize: '12.5px', color: 'var(--wa-text-primary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' };
const dayTitle = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${day}T00:00:00Z`));

function Tile({ label, value, note }) {
  return (
    <div style={{ ...box, padding: '12px 14px', minWidth: 140, flex: '1 1 140px' }}>
      <div style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--wa-text-primary)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {note && <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>{note}</div>}
    </div>
  );
}

const rth = { ...th, textAlign: 'right' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

function Panel({ title, children, grow = false, maxHeight }) {
  return (
    <div style={{ ...box, marginBottom: grow ? 0 : '14px', flex: grow ? '1 1 320px' : undefined, minWidth: grow ? 280 : undefined, overflow: 'auto', maxHeight }}>
      <div style={{ padding: '10px 12px', fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>{title}</div>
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
        {!rows.length && <tr><td style={td} colSpan={4}>Nothing this day.</td></tr>}
      </tbody>
    </table>
  );
}

// Leads as a short table; `wait` shows how long each has been waiting since it was added.
function LeadList({ rows, now, empty, wait = false }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Position</th><th style={th}>{wait ? 'Added' : 'Copied'}</th>{wait && <th style={rth}>Waiting</th>}</tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id}>
            <td style={td}>{r.name || '–'}</td><td style={td}>{r.phone || '–'}</td><td style={td}>{r.position || '–'}</td>
            <td style={td}>{wait ? (r.addedAt ? formatIstClock(r.addedAt) : '–') : r.copies}</td>
            {wait && <td style={num}>{r.addedAt ? formatDuration(Math.max(0, now - Date.parse(r.addedAt))) : '–'}</td>}
          </tr>
        ))}
        {!rows.length && <tr><td style={td} colSpan={wait ? 5 : 4}>{empty}</td></tr>}
      </tbody>
    </table>
  );
}

// Comment updates and copies per hour of the day, as bars.
function HourBars({ hours }) {
  const top = Math.max(1, ...hours.map(h => h.comments + h.copies));
  return (
    <div style={{ padding: '4px 12px 12px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120 }}>
        {hours.map(h => (
          <div key={h.hour} title={`${String(h.hour).padStart(2, '0')}:00 – ${h.comments} comment update${h.comments === 1 ? '' : 's'}, ${h.copies} number${h.copies === 1 ? '' : 's'} copied`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
            <div style={{ height: `${(h.copies / top) * 100}%`, backgroundColor: '#94a3b8', borderRadius: '2px 2px 0 0' }} />
            <div style={{ height: `${(h.comments / top) * 100}%`, backgroundColor: '#22c55e' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 3, marginTop: 3 }}>
        {hours.map(h => <div key={h.hour} style={{ flex: 1, textAlign: 'center', fontSize: '9.5px', color: 'var(--wa-text-muted)' }}>{h.hour % 3 === 0 ? h.hour : ''}</div>)}
      </div>
      <div style={{ marginTop: 6, fontSize: '11px', color: 'var(--wa-text-muted)' }}>
        <span style={{ color: '#22c55e' }}>■</span> comment updates <span style={{ color: '#94a3b8', marginLeft: 10 }}>■</span> numbers copied
      </div>
    </div>
  );
}

export default function SalesBoard() {
  const today = todayInIst();
  const [day, setDay] = useState(today);
  const [atsById, setAtsById] = useState({});
  const [dayData, setDayData] = useState(null);
  const [daily, setDaily] = useState([]);
  const [copyInfo, setCopyInfo] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tip, setTip] = useState(null); // { id, x, y }
  const [now, setNow] = useState(() => Date.now());
  const seq = useRef(0); // only the newest request may update the screen (quick day changes, slow answers)

  const load = useCallback(async (quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const [ats, dayRes, dailyRes, copies] = await Promise.all([loadAts('ats'), getSalesDay(day), getSalesDaily(30), getCopyStatus('ats').catch(() => ({ rows: {} }))]);
      if (mine !== seq.current) return;
      const [pk, ...columns] = ats.columns || [];
      const byId = {};
      for (const r of ats.rows || []) byId[Number(r[pk])] = Object.fromEntries(columns.map(c => [c, r[c]]));
      setAtsById(byId);
      setDayData(dayRes);
      setDaily(dailyRes.days || []);
      setCopyInfo(copies.rows || {});
      setError('');
    } catch (err) {
      if (mine === seq.current) setError(err.message || 'Could not load the sales analytics.');
    } finally {
      if (mine === seq.current) { setLoading(false); setNow(Date.now()); }
    }
  }, [day]);

  useEffect(() => { setDayData(null); setTip(null); load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) load(true); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const board = useMemo(() => (dayData ? buildBoard(dayData, atsById) : null), [dayData, atsById]);
  const avgGap = useMemo(() => averageCopyToComment(copyInfo, day), [copyInfo, day]);
  const tipRow = tip && board ? board.rows.find(r => r.id === tip.id) : null;

  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '14px 16px', backgroundColor: 'var(--wa-app-bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--wa-text-primary)', marginRight: '8px' }}>Sales analytics</div>
        <button type="button" aria-label="Previous day" onClick={() => setDay(addDays(day, -1))} style={navButton}><ChevronLeft size={15} /></button>
        <input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ ...navButton, padding: '5px 8px', fontWeight: 600 }} />
        <button type="button" aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDays(day, 1))} style={{ ...navButton, opacity: day >= today ? 0.4 : 1 }}><ChevronRight size={15} /></button>
        {day !== today && <button type="button" onClick={() => setDay(today)} style={{ ...navButton, padding: '5px 10px' }}>Today</button>}
        <span style={{ fontSize: '13px', color: 'var(--wa-text-secondary)' }}>{dayTitle(day)} (India time)</span>
        <button type="button" onClick={() => load()} style={{ ...navButton, marginLeft: 'auto', padding: '5px 10px', gap: '6px' }} title="Refresh"><RefreshCw size={13} />Refresh</button>
      </div>

      {error && <div role="alert" style={{ ...box, padding: '10px 12px', marginBottom: '12px', color: '#b91c1c', fontSize: '13px' }}>{error}</div>}
      {loading && !board && <div style={{ color: 'var(--wa-text-secondary)', fontSize: '13px' }}>Loading…</div>}

      {board && (
        <>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <Tile label="New leads added" value={board.totals.added} />
            <Tile label="Latest comment updates" value={board.totals.comments} note={`on ${board.totals.rowsUpdated} lead${board.totals.rowsUpdated === 1 ? '' : 's'}`} />
            <Tile label="Not called yet" value={board.totals.waiting} note="added this day, no comment" />
            <Tile label="Average first call" value={board.totals.avgFirstResponseMs === null ? '–' : formatDuration(board.totals.avgFirstResponseMs)} note="added to first comment" />
            <Tile label="Phone numbers copied" value={board.totals.copies} note={`${board.totals.copiedNoComment} without a comment after`} />
            <Tile label="Average copy to comment" value={avgGap === null ? '–' : formatDuration(avgGap)} note="updates made this day" />
            <Tile label="Dashboard edits" value={board.totals.edits} note="any column, by the team" />
          </div>

          <Panel title={`Team, ${dayTitle(day)}`} maxHeight={320}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Person</th><th style={rth}>Comment updates</th><th style={rth}>Leads worked</th><th style={rth}>Numbers copied</th>
                  <th style={rth}>Edits</th><th style={rth}>Status changes</th><th style={rth} title="For leads whose first comment this person wrote on this day">Average first call</th>
                  <th style={rth}>Average copy to comment</th><th style={th}>First activity</th><th style={th}>Last activity</th>
                </tr>
              </thead>
              <tbody>
                {board.people.map(p => (
                  <tr key={p.name}>
                    <td style={td}>{p.name}</td>
                    <td style={num}>{p.comments}</td><td style={num}>{p.leads}</td><td style={num}>{p.copies}</td><td style={num}>{p.edits}</td><td style={num}>{p.statusChanges}</td>
                    <td style={num}>{p.avgFirstResponseMs === null ? '–' : formatDuration(p.avgFirstResponseMs)}</td>
                    <td style={num}>{p.avgCopyToCommentMs === null ? '–' : formatDuration(p.avgCopyToCommentMs)}</td>
                    <td style={td}>{p.firstAt ? formatIstClock(p.firstAt) : '–'}</td><td style={td}>{p.lastAt ? formatIstClock(p.lastAt) : '–'}</td>
                  </tr>
                ))}
                {!board.people.length && <tr><td style={td} colSpan={10}>No activity this day.</td></tr>}
              </tbody>
            </table>
          </Panel>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'flex-start' }}>
            <Panel title="Activity by hour (India time)" grow>
              <HourBars hours={board.hours} />
            </Panel>
            <Panel title="Every day" grow maxHeight={260}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={th}>Day</th><th style={rth}>Leads added</th><th style={rth}>Comment updates</th><th style={rth}>Leads worked</th><th style={rth}>Numbers copied</th></tr></thead>
                <tbody>
                  {daily.map(d => (
                    <tr key={d.day} onClick={() => setDay(d.day)} style={{ cursor: 'pointer', backgroundColor: d.day === day ? 'var(--wa-active-bg)' : 'transparent' }}>
                      <td style={td}>{dayTitle(d.day)}</td><td style={num}>{d.added}</td><td style={num}>{d.comments}</td><td style={num}>{d.leads}</td><td style={num}>{d.copies}</td>
                    </tr>
                  ))}
                  {!daily.length && <tr><td style={td} colSpan={5}>Nothing recorded yet.</td></tr>}
                </tbody>
              </table>
            </Panel>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'flex-start' }}>
            <Panel title={`Not called yet (${board.waiting.length})`} grow maxHeight={260}>
              <LeadList rows={board.waiting} now={now} empty="Every lead added this day has a comment." wait />
            </Panel>
            <Panel title={`Number copied, no comment after (${board.copiedNoComment.length})`} grow maxHeight={260}>
              <LeadList rows={board.copiedNoComment} now={now} empty="Every copied number was followed by a comment." />
            </Panel>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '14px', alignItems: 'flex-start' }}>
            <Panel title="By reference" grow maxHeight={240}><GroupTable rows={board.byReference} /></Panel>
            <Panel title="By position" grow maxHeight={240}><GroupTable rows={board.byPosition} /></Panel>
          </div>

          <div style={{ ...box, overflow: 'auto', maxHeight: '60vh' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Lead added</th><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Reference</th><th style={th}>Position</th><th style={th}>Status</th>
                  <th style={th}>Latest comment</th><th style={th}>Comment updated</th><th style={th} title="Time from the lead being added to its first comment">Added to first comment</th><th style={th} title="Time from the lead being added to its latest comment update of this day">Added to latest update</th><th style={{ ...th, textAlign: 'right' }}>Updates this day</th>
                </tr>
              </thead>
              <tbody>
                {board.rows.map(r => (
                  <tr
                    key={r.id}
                    onMouseMove={(e) => setTip({ id: r.id, x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setTip(prev => (prev && prev.id === r.id ? null : prev))}
                    style={r.addedToday ? { backgroundColor: 'rgba(34, 197, 94, 0.08)' } : undefined}
                  >
                    <td style={td}>
                      {r.addedAt ? <>{formatIstTime(r.addedAt)}{' '}<strong>{formatIstClock(r.addedAt)}</strong>{r.addedEstimated ? <span title="Estimated from the lead's first WhatsApp message" style={{ color: 'var(--wa-text-muted)' }}> ~</span> : null}</> : <span style={{ color: 'var(--wa-text-muted)' }}>time not recorded</span>}
                    </td>
                    <td style={td}>{r.name || '–'}</td>
                    <td style={td}>{r.phone || '–'}</td>
                    <td style={td}>{r.reference || '–'}</td>
                    <td style={td}>{r.position || '–'}</td>
                    <td style={td}>{r.status || '–'}</td>
                    <td style={{ ...td, maxWidth: 320 }} title={r.comment}>{r.comment || '–'}</td>
                    <td style={td}>{r.lastCommentAt ? <strong>{formatIstClock(r.lastCommentAt)}</strong> : <span style={{ color: 'var(--wa-text-muted)' }}>–</span>}</td>
                    <td style={td}>{r.addedToFirstMs === null ? <span style={{ color: 'var(--wa-text-muted)' }}>–</span> : <strong>{formatDuration(r.addedToFirstMs)}</strong>}</td>
                    <td style={td}>{r.addedToLastMs === null ? <span style={{ color: 'var(--wa-text-muted)' }}>–</span> : formatDuration(r.addedToLastMs)}</td>
                    <td style={{ ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.updates}</td>
                  </tr>
                ))}
                {!board.rows.length && <tr><td style={td} colSpan={11}>No new leads and no comment updates on this day.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: '8px', fontSize: '11.5px', color: 'var(--wa-text-muted)', lineHeight: 1.5 }}>
            A “~” after a time means it was worked out from the lead's first WhatsApp message (leads from before this board started recording).
            Hover a row to see who copied the number and every comment update. Changes made directly in the Google Sheet are counted as “Sheet or workflow”. Only leads under Migration Leads, Marketing Leads, Website Leads, Scania Leads, Toyota Leads and Organic Leads Migration are counted; hand-entered lists such as Sales team or AU University are left out.
          </div>
        </>
      )}

      {tipRow && (
        <div style={{ position: 'fixed', zIndex: 60, left: Math.max(8, Math.min(tip.x + 14, window.innerWidth - 400)), top: tip.y + 18, maxWidth: 380, padding: '7px 10px', borderRadius: '8px', pointerEvents: 'none', backgroundColor: '#1f2937', color: '#ffffff', fontSize: '12px', lineHeight: 1.45, boxShadow: '0 6px 18px rgba(0,0,0,0.25)' }}>
          <div>{copyTipText(copyInfo[String(tipRow.id)], now)}</div>
          <div style={{ opacity: 0.85 }}>Comment updated {tipRow.updates} time{tipRow.updates === 1 ? '' : 's'} this day{tipRow.by.length ? ` (${tipRow.by.join(', ')})` : ''}.</div>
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

const navButton = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '5px 7px', borderRadius: '8px', border: '1px solid var(--wa-border)',
  backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)', fontSize: '12.5px', cursor: 'pointer'
};
