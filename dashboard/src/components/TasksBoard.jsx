import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, RefreshCw, X } from 'lucide-react';
import { assignTask, getTasksSummary, loadAts, loadTasks, logPhoneCopy, openTask, saveTask, setHoliday, setTaskSettings } from '../lib/atsClient';
import { downloadCsv } from '../lib/download';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { formatDuration, formatIstTime } from '../lib/phoneCopy';
import { PEOPLE, bucketOf, daysOverdue, decide, personOfMember, stepLabel } from '../lib/taskRules';

// The Tasks tab. Vivek, Deeksha and Harry see their own leads here; an admin picks any of the three, sees the numbers and sets the holidays.
// Tabs: New leads (came after go-live), Existing leads (older ones, fed in a few a day), Nurses (Deeksha's list), Upcoming (followups still to come),
// Positive and Closed. The Latest Comments shown are the ATS ones, so every screen shows the same comment.

const box = { border: '1px solid var(--wa-border)', borderRadius: '10px', backgroundColor: 'var(--wa-sidebar-bg)' };
const th = { textAlign: 'left', padding: '8px 10px', fontSize: '11.5px', fontWeight: 700, color: 'var(--wa-text-secondary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', position: 'sticky', top: 0, backgroundColor: 'var(--wa-sidebar-bg)' };
const td = { padding: '7px 10px', fontSize: '12.5px', color: 'var(--wa-text-primary)', borderBottom: '1px solid var(--wa-border)', whiteSpace: 'nowrap', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis' };
const rth = { ...th, textAlign: 'right' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const btn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)', fontSize: '12.5px', cursor: 'pointer' };
const primary = { ...btn, backgroundColor: 'var(--wa-green)', borderColor: 'var(--wa-green)', color: '#fff', fontWeight: 600 };
const input = { ...btn, cursor: 'text', fontWeight: 400 };
const REFRESH_MS = 60_000;
const SHOWN = 200;
const dayLabel = (day) => (day ? new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(`${day}T00:00:00Z`)) : '–');
const nf = new Intl.NumberFormat('en-IN');
const secs = (s) => (s === null || s === undefined ? '–' : formatDuration(Math.round(s) * 1000));

const OPTIONS = [
  { kind: 'dead', label: 'Dead lead', hint: 'No more followups' },
  { kind: 'not_responding', label: 'Not responding', hint: 'The next followup is scheduled for you' },
  { kind: 'positive', label: 'Positive', hint: 'No more followups; the lead moves to Positive' },
  { kind: 'other', label: 'Other (write your own)', hint: 'Write the comment and pick the followup date' }
];

function Tile({ label, value, note }) {
  return (
    <div style={{ ...box, padding: '10px 14px', minWidth: 130, flex: '1 1 130px' }}>
      <div style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--wa-text-primary)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {note && <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>{note}</div>}
    </div>
  );
}

// ---- One lead: its details, the comment history and the form ----------------------------------------------------------------------
function LeadDrawer({ task, lead, today, holidays, mine, onClose, onChanged, setError }) {
  const [history, setHistory] = useState([]);
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [assignTo, setAssignTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const opened = useRef(null);
  useEffect(() => {
    if (opened.current === task.lead_id) return;
    opened.current = task.lead_id;
    openTask(task.lead_id).then(r => setHistory(r.history || [])).catch(e => setMsg(e.message));
  }, [task.lead_id]);

  const holidaySet = useMemo(() => new Set(holidays), [holidays]);
  let preview = '';
  if (kind) {
    try {
      const d = decide(task, { kind, date: date || undefined }, { today, holidays: holidaySet });
      preview = d.state === 'closed' ? (d.closed_reason === 'finished' ? 'This was the last followup. The lead stops here.' : `The lead moves to ${d.closed_reason === 'dead' ? 'Closed' : 'Positive'}.`)
        : d.due_date ? `Next followup: ${dayLabel(d.due_date)}` : 'No followup date.';
    } catch (e) { preview = ''; }
  }
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      await saveTask(task.lead_id, kind, text, date || undefined, lead?.['Latest Comments'] || '');
      onChanged();
      onClose();
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const assign = async () => {
    setBusy(true); setMsg('');
    try { await assignTask(task.lead_id, assignTo); onChanged(); onClose(); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const copy = () => {
    const phone = lead?.PhoneNumber;
    if (!phone) return;
    navigator.clipboard?.writeText(String(phone)).catch(() => {});
    logPhoneCopy('ats', task.lead_id, String(phone)).catch(() => {});
  };
  const canSave = mine && kind && (kind !== 'other' || (text.trim() && (date || task.pool === 'nurses')));

  return (
    <div role="dialog" aria-label="Lead" style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.35)' }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ ...box, width: 'min(520px, 100%)', height: '100%', overflow: 'auto', padding: 16, borderRadius: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 800 }}>{lead?.['Full Name'] || 'No name'}</div>
            <div style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)' }}>
              {lead?.PhoneNumber || 'No phone'} {lead?.PhoneNumber && <button type="button" style={{ ...btn, padding: '2px 6px', marginLeft: 4 }} onClick={copy} aria-label="Copy phone number"><Copy size={12} /></button>}
            </div>
          </div>
          <button type="button" style={btn} onClick={onClose} aria-label="Close"><X size={14} /></button>
        </div>
        <div style={{ margin: '10px 0', fontSize: '12.5px', lineHeight: 1.7 }}>
          <div><b>Reference:</b> {lead?.References || '–'} &nbsp; <b>Position:</b> {lead?.Position || '–'}</div>
          <div><b>Step:</b> {stepLabel(task)} &nbsp; <b>Due:</b> {task.state === 'closed' ? 'Closed' : task.due_date ? dayLabel(task.due_date) : 'Any day'}</div>
          <div><b>Latest comment:</b> {lead?.['Latest Comments'] || '–'}</div>
          {lead?.['New Comments'] && <details><summary style={{ cursor: 'pointer' }}>How the lead came in</summary><div style={{ whiteSpace: 'pre-wrap', color: 'var(--wa-text-secondary)' }}>{lead['New Comments']}</div></details>}
        </div>
        <div style={{ fontSize: '12.5px', fontWeight: 700, marginBottom: 4 }}>Comment history</div>
        <div style={{ maxHeight: 150, overflow: 'auto', fontSize: '12px', marginBottom: 12 }}>
          {history.map((h, i) => <div key={i} style={{ padding: '3px 0', borderBottom: '1px solid var(--wa-border)' }}><span style={{ color: 'var(--wa-text-muted)' }}>{formatIstTime(h.at)}{h.by ? ` · ${h.by}` : ''}</span><br />{h.text}</div>)}
          {!history.length && <span style={{ color: 'var(--wa-text-muted)' }}>No comments yet.</span>}
        </div>
        {!mine && <p style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>You are looking at {task.owner}'s lead. Use Assign to take it over.</p>}
        {mine && task.state === 'active' && (
          <fieldset style={{ border: '1px solid var(--wa-border)', borderRadius: 8, padding: '8px 12px', margin: '0 0 10px' }}>
            <legend style={{ fontSize: '12px', fontWeight: 700, padding: '0 4px' }}>Latest comment</legend>
            {OPTIONS.map(o => (
              <label key={o.kind} style={{ display: 'block', padding: '4px 0', fontSize: '13px', cursor: 'pointer' }}>
                <input type="radio" name="kind" checked={kind === o.kind} onChange={() => setKind(o.kind)} /> <b>{o.label}</b> <span style={{ color: 'var(--wa-text-muted)', fontSize: '11.5px' }}>{o.hint}</span>
              </label>
            ))}
            {kind === 'other' && (
              <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                <textarea value={text} onChange={e => setText(e.target.value)} rows={3} placeholder="Write the comment" style={{ ...input, width: '100%', fontFamily: 'inherit' }} aria-label="Comment" />
                <label style={{ fontSize: '12.5px' }}>Followup date{task.pool === 'nurses' ? ' (optional)' : ''}: <input type="date" min={today} value={date} onChange={e => setDate(e.target.value)} style={input} /></label>
              </div>
            )}
            {preview && <p style={{ margin: '8px 0 0', fontSize: '12.5px', color: 'var(--wa-green)', fontWeight: 600 }}>{preview}</p>}
            <div style={{ marginTop: 10 }}><button type="button" style={{ ...primary, opacity: canSave && !busy ? 1 : 0.5 }} disabled={!canSave || busy} onClick={save}>Save comment</button></div>
          </fieldset>
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12.5px', fontWeight: 700 }}>Assign to</span>
          <select value={assignTo} onChange={e => setAssignTo(e.target.value)} style={input} aria-label="Assign to">
            <option value="">Pick a person</option>
            {PEOPLE.filter(p => p !== task.owner).map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <button type="button" style={{ ...btn, opacity: assignTo && !busy ? 1 : 0.5 }} disabled={!assignTo || busy} onClick={assign}>Assign</button>
        </div>
        {msg && <p role="alert" style={{ color: '#ef4444', fontSize: '12.5px' }}>{msg}</p>}
      </div>
    </div>
  );
}

// ---- The list of one tab -------------------------------------------------------------------------------------------------------------
function TaskTable({ rows, today, onOpen, q }) {
  const [shown, setShown] = useState(SHOWN);
  useEffect(() => setShown(SHOWN), [q, rows.length]);
  return (
    <div style={{ ...box, overflow: 'auto', maxHeight: '62vh' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Reference</th><th style={th}>Position</th><th style={th}>Latest comment</th><th style={th}>Step</th><th style={th}>Due</th><th style={th} /></tr></thead>
        <tbody>
          {rows.slice(0, shown).map(r => {
            const late = daysOverdue(r.task, today);
            return (
              <tr key={r.task.lead_id}>
                <td style={td}>{r.lead?.['Full Name'] || '–'}</td><td style={td}>{r.lead?.PhoneNumber || '–'}</td>
                <td style={td}>{r.lead?.References || '–'}</td><td style={td}>{r.lead?.Position || '–'}</td>
                <td style={{ ...td, maxWidth: 260 }} title={r.lead?.['Latest Comments']}>{r.lead?.['Latest Comments'] || '–'}</td>
                <td style={td}>{stepLabel(r.task)}</td>
                <td style={{ ...td, color: late ? '#ef4444' : undefined, fontWeight: late ? 700 : 400 }}>{r.task.state === 'closed' ? (r.task.closed_reason === 'positive' ? 'Positive' : r.task.closed_reason === 'dead' ? 'Dead' : 'Finished') : r.task.due_date ? `${dayLabel(r.task.due_date)}${late ? ` · ${late}d late` : ''}` : 'Any day'}</td>
                <td style={td}><button type="button" style={primary} onClick={() => onOpen(r.task.lead_id)}>Open</button></td>
              </tr>
            );
          })}
          {!rows.length && <tr><td style={td} colSpan={8}>Nothing here.</td></tr>}
        </tbody>
      </table>
      {rows.length > shown && <div style={{ padding: 10 }}><button type="button" style={btn} onClick={() => setShown(n => n + SHOWN)}>Show {Math.min(SHOWN, rows.length - shown)} more ({nf.format(rows.length - shown)} left)</button></div>}
    </div>
  );
}

// ---- Admin: numbers per person ---------------------------------------------------------------------------------------------------------
function Overview({ today }) {
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null); setError('');
    getTasksSummary(from, to).then(r => { if (live) setData(r.summary); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [from, to]);
  const rows = data ? [...PEOPLE, 'All'].map(p => data[p]) : [];
  const header = ['Person', 'Leads owned', 'Due today', 'Overdue', 'Upcoming', 'Older leads waiting', 'Positive', 'Dead', 'Finished', 'Comments saved', 'Opened', 'Opened, not saved', 'Average time to save', 'Median time to save', 'Average first touch (hours)'];
  const body = rows.map(o => [o.person, o.total, o.today, o.overdue, o.upcoming, o.queued, o.positive, o.dead, o.finished, o.saves, o.opened, o.openedNoSave, secs(o.avgSecondsToSave), secs(o.medianSecondsToSave), o.avgFirstTouchHours === null ? '–' : o.avgFirstTouchHours.toFixed(1)]);
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <label style={{ fontSize: '12.5px' }}>From <input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} style={input} /></label>
        <label style={{ fontSize: '12.5px' }}>To <input type="date" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)} style={input} /></label>
        <button type="button" style={btn} onClick={() => { setFrom(today); setTo(today); }}>Today</button>
        <button type="button" style={btn} onClick={() => { setFrom(addDays(today, -6)); setTo(today); }}>Last 7 days</button>
        <button type="button" style={btn} onClick={() => { setFrom(addDays(today, -29)); setTo(today); }}>Last 30 days</button>
        {data && <button type="button" style={btn} onClick={() => downloadCsv(`task-numbers-${from}_to_${to}`, header, body)}><Download size={13} /> Download</button>}
      </div>
      {error && <p role="alert" style={{ color: '#ef4444' }}>{error}</p>}
      {!data && !error && <p className="la-note">Loading the numbers…</p>}
      {data && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <Tile label="Comments saved" value={nf.format(data.All.saves)} note={`${from} to ${to}`} />
            <Tile label="Due today" value={nf.format(data.All.today)} />
            <Tile label="Overdue" value={nf.format(data.All.overdue)} note="Stay until updated" />
            <Tile label="Upcoming followups" value={nf.format(data.All.upcoming)} />
            <Tile label="Older leads waiting" value={nf.format(data.All.queued)} note="Fed in a few a day" />
          </div>
          <div style={{ ...box, overflow: 'auto', marginBottom: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{header.map((h, i) => <th key={h} style={i ? rth : th}>{h}</th>)}</tr></thead>
              <tbody>{body.map(r => <tr key={r[0]} style={r[0] === 'All' ? { fontWeight: 700 } : undefined}>{r.map((c, i) => <td key={i} style={i ? num : td}>{typeof c === 'number' ? nf.format(c) : c}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <div style={{ ...box, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Person</th><th style={rth}>Dead lead</th><th style={rth}>Not responding</th><th style={rth}>Positive</th><th style={rth}>Other</th><th style={rth}>New leads</th><th style={rth}>Older leads</th><th style={rth}>Nurses</th><th style={rth}>Assigned to them</th></tr></thead>
              <tbody>{rows.map(o => <tr key={o.person} style={o.person === 'All' ? { fontWeight: 700 } : undefined}><td style={td}>{o.person}</td><td style={num}>{o.outcomes.dead}</td><td style={num}>{o.outcomes.not_responding}</td><td style={num}>{o.outcomes.positive}</td><td style={num}>{o.outcomes.other}</td><td style={num}>{nf.format(o.byPool.new || 0)}</td><td style={num}>{nf.format(o.byPool.existing || 0)}</td><td style={num}>{nf.format(o.byPool.nurses || 0)}</td><td style={num}>{o.assignedIn}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="la-note" style={{ marginTop: 8 }}>Time to save = from the moment the person opened the lead to the moment the comment was saved. First touch = from the lead becoming a task to its first saved comment. All times are India time.</p>
        </>
      )}
    </div>
  );
}

// ---- Admin: days off and how many older leads are fed in ----------------------------------------------------------------------------
function Settings({ holidayRows, dripPerDay, onChanged }) {
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const [drip, setDrip] = useState(String(dripPerDay));
  const [msg, setMsg] = useState('');
  const act = async (fn) => { setMsg(''); try { await fn(); onChanged(); } catch (e) { setMsg(e.message); } };
  return (
    <div style={{ display: 'grid', gap: 14, maxWidth: 560 }}>
      <div style={{ ...box, padding: 14 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Days off</div>
        <p className="la-note">Sunday is always off. Add any other holiday; followups that fall on it move to the next working day.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
          <input type="date" value={day} onChange={e => setDay(e.target.value)} style={input} aria-label="Holiday date" />
          <input type="text" value={name} placeholder="Name (optional)" onChange={e => setName(e.target.value)} style={input} aria-label="Holiday name" />
          <button type="button" style={primary} disabled={!day} onClick={() => act(async () => { await setHoliday('add', day, name); setDay(''); setName(''); })}>Add holiday</button>
        </div>
        {(holidayRows || []).map(h => (
          <div key={h.day} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--wa-border)', fontSize: '12.5px' }}>
            <span>{dayLabel(h.day)} {h.day.slice(0, 4)}{h.name ? ` · ${h.name}` : ''}</span>
            <button type="button" style={{ ...btn, padding: '2px 8px' }} onClick={() => act(() => setHoliday('remove', h.day))}>Remove</button>
          </div>
        ))}
        {!holidayRows?.length && <p className="la-note">No holidays added.</p>}
      </div>
      <div style={{ ...box, padding: 14 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Older leads fed in</div>
        <p className="la-note">How many older leads each person gets as new tasks on every working day.</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input type="number" min={0} max={100} value={drip} onChange={e => setDrip(e.target.value)} style={{ ...input, width: 90 }} aria-label="Older leads per day" />
          <button type="button" style={primary} onClick={() => act(() => setTaskSettings(Number(drip)))}>Save</button>
        </div>
      </div>
      {msg && <p role="alert" style={{ color: '#ef4444' }}>{msg}</p>}
    </div>
  );
}

export default function TasksBoard({ member }) {
  const isAdmin = member?.role === 'admin';
  const me = personOfMember(member);
  const [view, setView] = useState(isAdmin ? 'overview' : 'tasks'); // admin: overview | tasks | settings
  const [person, setPerson] = useState(me || 'Vivek');
  const [data, setData] = useState(null);
  const [atsById, setAtsById] = useState({});
  const [tab, setTab] = useState('new');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async (quiet) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      const [t, ats] = await Promise.all([loadTasks(isAdmin ? person : undefined), loadAts('ats')]);
      setData(t);
      setAtsById(Object.fromEntries((ats.rows || []).map(r => [r.id, r])));
    } catch (e) { setError(e.message); }
    setBusy(false);
  }, [isAdmin, person]);
  useEffect(() => { if (view === 'tasks' || view === 'settings') load(); }, [load, view]);
  useEffect(() => {
    if (view !== 'tasks') return undefined;
    const t = setInterval(() => load(true), REFRESH_MS);
    return () => clearInterval(t);
  }, [load, view]);

  const today = data?.today || todayInIst();
  const rows = useMemo(() => (data?.tasks || []).map(t => ({ task: t, lead: atsById[t.lead_id], bucket: bucketOf(t, today) })), [data, atsById, today]);
  const inTab = useMemo(() => ({
    new: rows.filter(r => r.task.pool !== 'existing' && r.task.pool !== 'nurses' && (r.bucket === 'today' || r.bucket === 'overdue')),
    existing: rows.filter(r => r.task.pool === 'existing' && (r.bucket === 'today' || r.bucket === 'overdue')),
    nurses: rows.filter(r => r.task.pool === 'nurses' && r.task.state === 'active'),
    upcoming: rows.filter(r => r.bucket === 'upcoming'),
    positive: rows.filter(r => r.task.state === 'closed' && r.task.closed_reason === 'positive'),
    closed: rows.filter(r => r.task.state === 'closed' && r.task.closed_reason !== 'positive')
  }), [rows]);
  const byDue = (a, b) => (a.task.due_date || '').localeCompare(b.task.due_date || '') || a.task.lead_id - b.task.lead_id;
  const tabs = [['new', 'New leads'], ['existing', 'Existing leads'], ...(data?.person === 'Deeksha' ? [['nurses', 'Nurses']] : []), ['upcoming', 'Upcoming'], ['positive', 'Positive'], ['closed', 'Closed']];
  const needle = q.trim().toLowerCase();
  const list = useMemo(() => {
    const base = [...(inTab[tab] || [])].sort(byDue);
    if (!needle) return base;
    return base.filter(r => `${r.lead?.['Full Name'] || ''} ${r.lead?.PhoneNumber || ''} ${r.lead?.['Latest Comments'] || ''} ${r.lead?.References || ''} ${r.lead?.Position || ''}`.toLowerCase().includes(needle));
  }, [inTab, tab, needle]);
  useEffect(() => { if (tab === 'nurses' && data && data.person !== 'Deeksha') setTab('new'); }, [tab, data]);

  const openTaskRow = rows.find(r => r.task.lead_id === openId);
  const mine = Boolean(openTaskRow) && openTaskRow.task.owner === me;
  const dueNow = (key) => inTab[key].length;

  return (
    <div className="la-root" style={{ flex: 1, minWidth: 0, padding: 14, overflow: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: '18px' }}>{isAdmin ? 'Tasks' : `My tasks${me ? ` – ${me}` : ''}`}</h2>
        {isAdmin && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button type="button" style={{ ...btn, fontWeight: view === 'overview' ? 700 : 400 }} onClick={() => setView('overview')}>Overview</button>
            {PEOPLE.map(p => <button key={p} type="button" style={{ ...btn, fontWeight: view === 'tasks' && person === p ? 700 : 400, backgroundColor: view === 'tasks' && person === p ? 'var(--wa-green)' : undefined, color: view === 'tasks' && person === p ? '#fff' : undefined }} onClick={() => { setPerson(p); setView('tasks'); }}>{p}</button>)}
            <button type="button" style={{ ...btn, fontWeight: view === 'settings' ? 700 : 400 }} onClick={() => setView('settings')}>Holidays & settings</button>
          </div>
        )}
        {view === 'tasks' && <button type="button" style={btn} onClick={() => load()} disabled={busy}><RefreshCw size={13} /> Refresh</button>}
      </div>
      {error && <p role="alert" style={{ color: '#ef4444' }}>{error}</p>}

      {view === 'overview' && <Overview today={todayInIst()} />}
      {view === 'settings' && data && <Settings holidayRows={data.holidayRows} dripPerDay={data.dripPerDay} onChanged={() => load(true)} />}
      {view === 'tasks' && !data && !error && <p className="la-note">Loading the tasks…</p>}
      {view === 'tasks' && data && (
        <>
          {!data.live && <p className="la-note">The tasks are not switched on yet.</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <Tile label="Due today" value={nf.format(rows.filter(r => r.bucket === 'today').length)} />
            <Tile label="Overdue" value={nf.format(rows.filter(r => r.bucket === 'overdue').length)} note="Stay until you update them" />
            <Tile label="Upcoming followups" value={nf.format(inTab.upcoming.length)} />
            <Tile label="Older leads waiting" value={nf.format(data.queued)} note={`${data.dripPerDay} added each working day`} />
          </div>
          <div role="tablist" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
            {tabs.map(([key, label]) => (
              <button key={key} role="tab" aria-selected={tab === key} type="button" onClick={() => setTab(key)} style={{ ...btn, fontWeight: tab === key ? 700 : 400, backgroundColor: tab === key ? 'var(--wa-green)' : undefined, color: tab === key ? '#fff' : undefined }}>
                {label} ({nf.format(dueNow(key))})
              </button>
            ))}
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, phone, comment" aria-label="Search" style={{ ...input, marginLeft: 'auto', minWidth: 220 }} />
          </div>
          <TaskTable rows={list} today={today} onOpen={setOpenId} q={needle} />
        </>
      )}
      {openTaskRow && (
        <LeadDrawer task={openTaskRow.task} lead={openTaskRow.lead} today={today} holidays={data.holidays} mine={mine}
          onClose={() => setOpenId(null)} onChanged={() => load(true)} setError={setError} />
      )}
    </div>
  );
}
