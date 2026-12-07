import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlarmClock, Archive, ArrowLeft, BadgeCheck, CalendarOff, ArrowRight, Ban, BarChart3, CalendarCheck, Check, Copy, Download, Eye, History, Inbox, LayoutDashboard, ListChecks, LogOut,
  Mail, PencilLine, PhoneOff, Plus, RefreshCw, Search, Send, SlidersHorizontal, Stethoscope, Table2, ThumbsUp, UserCheck, UserRound, UsersRound, X
} from 'lucide-react';
import { addLeave, assignManyTasks, assignTask, getLeaves, reopenTask, removeLeave, editLeadCell, getEmailInfo, getEmailSettings, getLeadComments, getLeadRows, getPersonLeads, getSentEmails, getTasksSummary, getTracking, loadHeldLeads, loadTasks, logPhoneCopy, numberTask, openTask, releaseHeldLead, saveEmailSettings, saveTask, searchTaskContacts, sendLeadEmail, setHoliday, setTaskSettings } from '../lib/atsClient';
import { DEFAULT_TEMPLATES } from '../lib/salesEmail';
import { downloadCsv } from '../lib/download';
import { HeaderFilter, RF_STYLE, applyRowFilters, columnOptions } from './RowFilters';
import { downloadTasksWorkbook, numbersSheets, overviewSheets, personInsightsSheets, personLeadsSheet, queueSheet, trackingSheet, workedSheet } from '../lib/tasksXlsx';
import { trackingTotals } from '../lib/tracking';
import { personInsights } from '../lib/personInsights';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { commentGroupOf } from '../lib/atsInsights';
import { formatDuration, formatIstClock, formatIstTime } from '../lib/phoneCopy';
import { phoneCountry } from '../lib/localTime';
import LocalTime from './LocalTime';
import { CLOSED_REASONS, KINDS, MAX_FOLLOWUPS, NOTE_KINDS, OPTIONAL_NOTE_KINDS, PEOPLE, salesDayOf, salesDayStart, commentTextFor, daysOverdue, decide, keepsPositiveOpen, personOfMember, stepLabel, stripKindPrefix } from '../lib/taskRules';
import { ASSIGNMENT_TABS, QUEUE_DATES, countLeadArrivals, queueRange, queueTotals, taskQueues } from '../lib/taskQueues';
import { TASKS_CSS } from './tasksStyles';
import CustomersView from './CustomersView';
import LeadSort, { useLeadSort } from './LeadSort';
import { sortLeads } from '../lib/leadSort';
import MarketingReview from './MarketingReview';
import { AddRowsPanel, addedMessage } from './AtsSheetWorkspace';

// The Sales team portal. Vivek, Deeksha and Harry see their own leads; an admin picks any of the three, sees the numbers and sets the holidays.
const REFRESH_MS = 60_000;
const SHOWN = 100;
const nf = new Intl.NumberFormat('en-IN');
const dayLabel = (day) => (day ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00+05:30`)) : '–');
const longDay = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${day}T12:00:00+05:30`));
const secs = (s) => (s === null || s === undefined ? '–' : formatDuration(Math.round(s) * 1000));
// One colour per person in the charts: ink, a mid grey and the accent. Everywhere else people are neutral.
const PERSON_COLORS = { Vivek: '#1f6b52', Deeksha: '#c2663a', Harry: '#3d6fa8' };
const hueOf = (person) => PERSON_COLORS[person] || '#8a806c';
// Soft tints for the initials, picked from the name so a person keeps the same one.
const TINTS = [['#dfeadf', '#2d5a45'], ['#f3dfd2', '#8a4524'], ['#e3e9f2', '#34567f'], ['#efe6c9', '#7a5a12'], ['#eadfee', '#5e3d72'], ['#dcebe8', '#2a6560']];
const tintOf = (name) => TINTS[[...String(name || '?')].reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length];
const initials = (name) => (String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
const LINE_OF = { Vivek: 'Marketing leads', Deeksha: 'Migration leads and nurses', Harry: 'Migration leads' };

const OPTIONS = [
  { kind: 'dead', label: 'Dead lead', hint: 'No more followups', Icon: Ban },
  { kind: 'not_responding', label: 'Followup - Not Responding', hint: 'The next followup is scheduled for you', Icon: PhoneOff },
  { kind: 'positive', label: 'Positive', hint: 'The lead moves to Customers Showing Interest', Icon: ThumbsUp },
  { kind: 'meeting', label: 'Meeting scheduled with Shreya', hint: 'Add this lead to Meeting with Shreya', Icon: CalendarCheck },
  { kind: 'converted', label: 'Converted', hint: 'The lead became a customer; it moves to the Customers tab', Icon: BadgeCheck },
  { kind: 'other', label: 'Other (write your own)', hint: 'Write the comment and pick the followup date', Icon: PencilLine },
  { kind: 'closed', label: 'Close this lead', hint: 'Do not contact this lead again', Icon: Archive }
];
// Every field of the ATS row, in the order of the sheet.
const ATS_FIELDS = [['Full Name', 'Name'], ['PhoneNumber', 'Phone'], ['Email', 'Email'], ['AlternateEmail', 'Alternate email'], ['Date', 'Date'], ['Region', 'Region'], ['Position', 'Position'], ['References', 'Reference'], ['Status', 'Status'], ['Qualified Lead', 'Qualified lead'], ['Sales Qualified Lead', 'Sales qualified lead'], ['Lead Relevancy', 'Lead relevancy'], ['Category', 'Category'], ['Screening Date', 'Screening date'], ['Candidate Follow-up Date', 'Candidate follow-up date'], ['Assigned To', 'Assigned to (initiator)']];

const QUEUES = [
  ['new', 'New Leads Received', Inbox],
  ['due', 'Due Leads', AlarmClock],
  ['first', 'First Call Made', Check],
  ['followups', 'Follow Up Calls', AlarmClock],
  ['followupMade', 'Follow Up Calls Made', History],
  ['positive', 'Customers Showing Interest', ThumbsUp],
  ['dead', 'Dead Leads', Ban],
  ['closed', 'Closed Leads', Archive],
  ['meeting', 'Meeting with Shreya', CalendarCheck],
  ['assigned', 'Assigned Leads', UserCheck],
  ['nurses', 'Nurses', Stethoscope]
];
const QUEUE_LABELS = Object.fromEntries(QUEUES.map(([id, label]) => [id, label]));

const Avatar = ({ name, size = '' }) => { const [bg, fg] = tintOf(name); return <span className={`st-avatar ${size}`} style={{ background: bg, color: fg }} aria-hidden="true">{initials(name)}</span>; };

function commentPill(text) {
  const t = String(text || '').trim();
  if (!t) return <span className="st-tag st-muted"><i /><span>No comment yet</span></span>;
  const g = commentGroupOf(t);
  const tone = /^Not responding|Waiting/.test(g) ? 'amber' : /^Dead|Not interested|Not eligible/.test(g) ? 'red' : /^Interested|^Converted/.test(g) ? 'green' : 'blue';
  return <span className={`st-tag ${tone}`} title={t}><i /><span>{t}</span></span>;
}

function dueCell(task, today, holidays) {
  if (task.state === 'closed') return <span>{task.closed_reason === 'positive' ? 'Positive' : task.closed_reason === 'dead' ? 'Dead' : task.closed_reason === 'closed' ? 'Closed' : 'Finished'}</span>;
  if (!task.due_date) return <span className="st-muted">Any day</span>;
  const late = daysOverdue(task, today, holidays);
  if (late) return <><span className="st-late" title="Working days late. Sundays and holidays do not count">{late}d late</span> <span className="st-muted" style={{ marginLeft: 8 }}>{dayLabel(task.due_date)}</span></>;
  if (task.due_date === today) return <span className="st-today">Today</span>;
  return <span className="st-muted">{dayLabel(task.due_date)}</span>;
}

const Steps = ({ task }) => (
  <span className="st-steps">
    {task.pool !== 'nurses' && <span className="st-dots" aria-hidden="true">{Array.from({ length: MAX_FOLLOWUPS }, (_, i) => <i key={i} className={i < Math.min(task.step || 0, MAX_FOLLOWUPS) ? 'on' : ''} />)}</span>}
    <span>{stepLabel(task)}</span>
  </span>
);

// The number is never in the lists or the lead: Preview number shows it, Copy puts it on the clipboard. Both go through the server, which tracks them.
async function copyNumber(leadId) {
  const r = await numberTask(leadId, 'copy');
  if (!r.phone) throw new Error('This lead has no phone number');
  await navigator.clipboard.writeText(String(r.phone));
  logPhoneCopy('ats', leadId, String(r.phone)).catch(() => {});
}

// ---- One lead: its details, the comment history and the form ----------------------------------------------------------------------
function LeadDrawer({ task, lead, today, holidays, canEdit, adminActing, isAdmin, autoNext, onAutoNext, onClose, onSaved, onAssigned, onReopened }) {
  const [history, setHistory] = useState([]);
  const [newComments, setNewComments] = useState('');
  const [row, setRow] = useState(null);
  const [times, setTimes] = useState(null); // admin only: when the lead came and when its latest comment last changed
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [assignTo, setAssignTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [phone, setPhone] = useState(null); // null = hidden until Preview number
  const [country, setCountry] = useState(null); // only the country of the number (the server never sends the number here): the lead's local time
  const [copied, setCopied] = useState(false);
  const opened = useRef(null);
  useEffect(() => {
    if (opened.current === task.lead_id) return;
    opened.current = task.lead_id;
    openTask(task.lead_id).then(r => { setHistory(r.history || []); setNewComments(r.newComments || ''); setRow(r.lead || null); setTimes(r.times || null); setCountry(r.phoneCountry || null); }).catch(e => setMsg(e.message));
  }, [task.lead_id]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  const holidaySet = useMemo(() => new Set(holidays), [holidays]);
  const canSchedule = kind === 'other' || kind === 'not_responding' || keepsPositiveOpen(task, kind);
  let preview = '';
  if (kind) {
    try {
      const d = decide(task, { kind, date: canSchedule ? date || undefined : undefined }, { today, holidays: holidaySet });
      if (keepsPositiveOpen(task, kind)) preview = `The lead stays in Deeksha’s Customers Showing Interest tab. Follow-up: ${d.due_date === today ? 'today' : dayLabel(d.due_date)}.`;
      else if (kind === 'meeting') preview = 'This lead will appear in Meeting with Shreya.';
      else preview = d.closed_reason === 'converted' ? 'The lead becomes a customer and moves to the Customers tab' : d.state === 'closed' ? (d.closed_reason === 'finished' ? 'This was the last followup. The lead stops here' : `The lead moves to ${d.closed_reason === 'positive' ? 'Customers Showing Interest' : d.closed_reason === 'dead' ? 'Dead Leads' : 'Closed'}`)
        : d.due_date ? `Next followup: ${dayLabel(d.due_date)}` : 'No followup date.';
    } catch (e) { preview = ''; }
  }
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await saveTask(task.lead_id, kind, sent, canSchedule ? date || undefined : undefined, lead?.['Latest Comments'] || '');
      onSaved(task.lead_id, r?.task, commentTextFor(kind, sent), r?.event);
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const reopen = async () => {
    setBusy(true); setMsg('');
    try { const r = await reopenTask(task.lead_id); onReopened(task.lead_id, r?.task); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const assign = async () => {
    setBusy(true); setMsg('');
    try { const r = await assignTask(task.lead_id, assignTo); onAssigned(task.lead_id, r?.task); onClose(); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const showNumber = async () => {
    setMsg('');
    try { const r = await numberTask(task.lead_id, 'preview'); setPhone(r.phone || ''); } catch (e) { setMsg(e.message); }
  };
  const copy = async () => {
    setMsg('');
    try { await copyNumber(task.lead_id); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { setMsg(e.message); }
  };
  // Dead lead, Not responding and Positive are written "<Kind> - <note>": the box opens with the start of it and the note is asked for. Other needs its text; the followup date is optional.
  const hasNote = NOTE_KINDS.includes(kind);
  const reason = hasNote ? stripKindPrefix(kind, text) : '';
  const sent = hasNote ? reason : text;
  const canSave = canEdit && kind && (kind === 'other' ? Boolean(text.trim()) : hasNote && !OPTIONAL_NOTE_KINDS.includes(kind) ? Boolean(reason) : true);
  const pickKind = (k) => {
    setKind(k);
    if (NOTE_KINDS.includes(k)) setText(t => `${KINDS[k]} - ${NOTE_KINDS.includes(kind) ? stripKindPrefix(kind, t) : ''}`);   // a note already typed stays when you switch between the three
    else if (NOTE_KINDS.includes(kind)) setText('');
  };
  const name = lead?.['Full Name'] || 'No name';
  const [mail, setMail] = useState(null); // { to, template, sent, sameAddress } once known
  const [mailBusy, setMailBusy] = useState(false);
  useEffect(() => {
    if (!canEdit) return;
    getEmailInfo(task.lead_id).then(setMail).catch(() => setMail({ failed: true }));
  }, [task.lead_id, canEdit]);
  const sendMail = async () => {
    setMailBusy(true); setMsg('');
    try {
      const r = await sendLeadEmail(task.lead_id);
      setMail(m => ({ ...m, sent: r.sent, sameAddress: null }));
    } catch (e) { setMsg(e.message); }
    setMailBusy(false);
  };
  const who = (p) => String(p || '').split(' ')[0];

  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="st-modal" role="dialog" aria-modal="true" aria-label={`Lead ${name}`}>
        <div className="st-d-head">
          <Avatar name={name} size="lg" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2>{name}</h2>
            <p className="st-d-sub">{[lead?.References, lead?.Position].filter(Boolean).join(' · ') || 'No reference'}</p>
          </div>
          <button type="button" className="st-btn icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="st-m-body">
          <div className="st-d-main">
            <dl className="st-facts">
              <div className="wide"><dt>Their local time</dt><dd><LocalTime info={country || phoneCountry(phone)} /></dd></div>
              <div><dt>Step</dt><dd><Steps task={task} /></dd></div>
              <div><dt>Due</dt><dd>{task.state === 'closed' ? 'Closed' : task.due_date ? dayLabel(task.due_date) : 'Any day'}</dd></div>
              <div><dt>Assigned by</dt><dd className={task.assigned_by ? '' : 'st-muted'}>{task.assigned_by || '–'}</dd></div>
              {isAdmin && <div><dt>Lead came</dt><dd>{cameText(times)}</dd></div>}
              {isAdmin && <div><dt>Comment updated</dt><dd>{commentedText(times)}{times?.commentedBy ? ` \u00b7 ${String(times.commentedBy).split(' ')[0]}` : ''}</dd></div>}
              <div className="wide"><dt>Latest comment</dt><dd>{commentPill(lead?.['Latest Comments'])}</dd></div>
            </dl>
            <section className="st-sec">
              <h3>ATS row</h3>
              <dl className="st-facts">
                {ATS_FIELDS.map(([key, label]) => {
                  if (key === 'PhoneNumber') {
                    return (
                      <div key={key}><dt>{label}</dt>
                        <dd className="st-numrow">
                          <span className={phone === '' ? 'st-muted' : 'st-mono'}>{phone === null ? '\u2022\u2022\u2022\u2022 \u2022\u2022\u2022 \u2022\u2022\u2022\u2022' : phone || 'No phone'}</span>
                          {phone === null && <button type="button" className="st-btn sm ghost icon" onClick={showNumber} aria-label="Preview number" title="Preview number"><Eye size={16} /></button>}
                          {phone !== '' && <button type="button" className="st-btn sm ghost icon" onClick={copy} aria-label="Copy phone number" title="Copy number">{copied ? <Check size={16} /> : <Copy size={16} />}</button>}
                        </dd>
                      </div>
                    );
                  }
                  const value = String((row ? row[key] : lead?.[key]) ?? '').trim();
                  return <div key={key}><dt>{label}</dt><dd className={value ? '' : 'st-muted'} style={{ overflowWrap: 'anywhere' }}>{value || '–'}</dd></div>;
                })}
              </dl>
            </section>
            {newComments && <details className="st-details"><summary>How the lead came in</summary><p className="st-note" style={{ marginTop: 8 }}>{newComments}</p></details>}
            <section className="st-sec">
              <h3>Comment history</h3>
              {history.length ? (
                <ol className="st-timeline">{history.map((h, i) => <li key={i}><time>{formatIstTime(h.at)}{h.by ? ` \u00b7 ${h.by}` : ''}</time>{h.text}</li>)}</ol>
              ) : <p className="st-hint">No comments yet.</p>}
            </section>
          </div>
          <div className="st-d-side">
            {adminActing && <p className="st-note">You are working on {task.owner}'s lead as admin. Your changes are saved exactly like theirs.</p>}
            {canEdit && task.state === 'closed' && (
              <section className="st-sec">
                <h3>Closed lead</h3>
                <p className="st-hint" style={{ marginBottom: 10 }}>{CLOSED_REASONS[task.closed_reason] || 'Closed'}. Open it again to work on it: it comes back to Follow Up Calls.</p>
                <button type="button" className="st-btn primary" onClick={reopen} disabled={busy}>Open this lead again</button>
              </section>
            )}
            {canEdit && task.state === 'active' && (
              <div className="st-options" role="radiogroup" aria-label="Latest comment">
                <div className="st-sec"><h3>Latest comment</h3></div>
                {OPTIONS.map(({ kind: k, label, hint, Icon }) => (
                  <label key={k} className="st-opt" data-kind={k}>
                    <input type="radio" name="kind" checked={kind === k} onChange={() => pickKind(k)} />
                    <span className="st-opt-ico"><Icon size={16} /></span>
                    <span><b>{label}</b><span className="h">{hint}</span></span>
                  </label>
                ))}
                {(kind === 'other' || hasNote) && (
                  <div className="st-other">
                    <textarea className="st-input" value={text} onChange={e => setText(e.target.value)} rows={3} placeholder={hasNote ? `${KINDS[kind]} - add the note${OPTIONAL_NOTE_KINDS.includes(kind) ? ' (optional)' : ''}` : 'Write the comment'} aria-label={hasNote ? 'Note' : 'Comment'} />
                    {canSchedule && <label className="st-row st-label">Followup date (optional) <input type="date" className="st-input" min={today} value={date} onChange={e => setDate(e.target.value)} /></label>}
                    {canSchedule && kind !== 'other' && <p className="st-hint">{kind === 'not_responding' ? 'Leave the date empty for the automatic followup (2 working days later).' : 'Pick a date for Deeksha to follow up.'}</p>}
                  </div>
                )}
                {preview && <p className="st-preview"><CalendarCheck size={16} />{preview}</p>}
              </div>
            )}
            {canEdit && (
              <section className="st-sec st-mail">
                <h3>Email</h3>
                {!mail && <p className="st-hint">Checking the email address</p>}
                {mail?.failed && <p className="st-hint">The email details could not be loaded.</p>}
                {mail && !mail.failed && mail.sent && <p className="st-mail-done"><Check size={16} />Email sent {formatIstTime(mail.sent.at)} to {mail.sent.to || mail.to} by {who(mail.sent.person)}</p>}
                {mail && !mail.failed && !mail.sent && !mail.to && <p className="st-hint">This lead has no email address, so there is nothing to send.</p>}
                {mail && !mail.failed && !mail.sent && mail.to && mail.sameAddress && <p className="st-hint">{mail.to} was already emailed by {who(mail.sameAddress.person)} on {formatIstTime(mail.sameAddress.at).split(',')[0]} for another lead. It is not sent twice.</p>}
                {mail && !mail.failed && !mail.sent && mail.to && !mail.sameAddress && (
                  <>
                    <p className="st-hint">{mail.template.name}<br /><span className="st-mono">{mail.to}</span></p>
                    <button type="button" className="st-btn primary" onClick={sendMail} disabled={mailBusy}><Send size={16} />{mailBusy ? 'Sending' : 'Send email'}</button>
                  </>
                )}
              </section>
            )}
            <section className="st-sec">
              <h3>Assign to</h3>
              <div className="st-row">
                <select className="st-input" value={assignTo} onChange={e => setAssignTo(e.target.value)} aria-label="Assign to">
                  <option value="">Pick a person</option>
                  {PEOPLE.filter(p => p !== task.owner).map(p => <option key={p} value={p}>{p}</option>)}
                </select>
                <button type="button" className="st-btn" disabled={!assignTo || busy} onClick={assign}>Assign</button>
              </div>
            </section>
            {msg && <p role="alert" className="st-alert">{msg}</p>}
          </div>
        </div>
        <div className="st-d-foot">
          <button type="button" className="st-btn" onClick={onClose}>Close</button>
          {canEdit && task.state === 'active' && (
            <>
              <label className="st-foot-opt"><input type="checkbox" checked={autoNext} onChange={e => onAutoNext(e.target.checked)} />Open the next lead after saving</label>
              <button type="button" className="st-btn primary" disabled={!canSave || busy} onClick={save}>Save comment</button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

// ---- The list of one queue ---------------------------------------------------------------------------------------------------------
function TaskTable({ rows, today, holidays, onOpen, q, queue, loading, isAdmin, times, selected, onToggle, onToggleAll }) {
  const [shown, setShown] = useState(SHOWN);
  useEffect(() => setShown(SHOWN), [q, rows.length]);
  if (loading) return <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div></div>;
  if (!rows.length) {
    const [title, text] = q ? ['No lead matches your search', 'Try another name, phone number, email or comment.'] : queue === 'due' ? ['No due leads for these dates', 'First calls and overdue follow-ups appear here.'] : ['No leads for these dates', 'Choose a different date range.'];
    return <div className="st-listwrap"><div className="st-empty"><ListChecks size={26} /><b>{title}</b><p>{text}</p></div></div>;
  }
  return (
    <div className="st-listwrap">
      <div className="st-scroll">
        <table className="st-table">
          <thead><tr><th className="sel"><input type="checkbox" className="st-check" aria-label="Select all leads in this list" checked={rows.length > 0 && rows.every(r => selected.has(r.task.lead_id))} onChange={() => onToggleAll(rows.map(r => r.task.lead_id))} /></th><th>Lead</th><th className="st-col-ref">Reference</th><th>Comments</th>{isAdmin && <th>Lead came</th>}{isAdmin && <th>Comment updated</th>}<th>Step</th><th>{queue === 'followups' ? 'Scheduled for' : 'Due'}</th><th className="r"><span className="sr-only" style={{ position: 'absolute', left: -9999 }}>Open</span></th></tr></thead>
          <tbody>
            {rows.slice(0, shown).map(r => (
              <tr key={r.task.lead_id} onClick={() => onOpen(r.task.lead_id)}>
                <td className="sel" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="st-check" aria-label={`Select ${r.lead?.['Full Name'] || 'lead'}`} checked={selected.has(r.task.lead_id)} onChange={() => onToggle(r.task.lead_id)} /></td>
                <td className="c-lead"><div className="st-who"><Avatar name={r.lead?.['Full Name']} size="sm" /><div><b>{r.lead?.['Full Name'] || '–'}</b><span>{queue === 'assigned' && r.task.assigned_by ? `From ${String(r.task.assigned_by).split(' ')[0]} · ${dayLabel(r.queueDay)}` : dayLabel(r.queueDay)}</span></div></div></td>
                <td className="st-col-ref"><div className="st-two"><b>{r.lead?.References || '–'}</b><span>{r.lead?.Position || '–'}</span></div></td>
                <td className="c-comment" onClick={(e) => e.stopPropagation()}>
                  {r.queueCalls.length ? (
                    <details className="st-queue-comments">
                      <summary>{r.queueCalls.length} {r.queueCalls.length === 1 ? 'call' : 'calls'} in range</summary>
                      <ul>{[...r.queueCalls].reverse().map((call, i) => <li key={call.id ?? i}><small>{exactText(call.at)} · {call.person}</small><span>{call.comment || KINDS[call.outcome] || 'Comment saved'}</span></li>)}</ul>
                    </details>
                  ) : <><small className="st-muted">No calls in range</small>{r.lead?.['Latest Comments'] && <div>{commentPill(r.lead['Latest Comments'])}</div>}</>}
                </td>
                {isAdmin && <td className="st-muted c-extra">{cameText(times?.[r.task.lead_id])}</td>}
                {isAdmin && <td className="st-muted c-extra">{commentedText(times?.[r.task.lead_id])}</td>}
                <td className="c-step"><Steps task={r.task} /></td>
                <td className="c-due">{r.followupDays ? r.followupDays.map(dayLabel).join(", ") : dueCell(queue === 'due' ? { ...r.task, due_date: r.queueDay } : r.task, today, holidays)}</td>
                <td className="r c-act"><span className="st-row" style={{ justifyContent: 'flex-end' }}><button type="button" className="st-btn sm ghost" onClick={(e) => { e.stopPropagation(); copyNumber(r.task.lead_id).catch(() => {}); }} aria-label={`Copy number of ${r.lead?.['Full Name'] || 'lead'}`}><Copy size={16} />Copy</button><button type="button" className="st-btn sm primary" onClick={(e) => { e.stopPropagation(); onOpen(r.task.lead_id); }}>Open<ArrowRight size={16} /></button></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && <div className="st-more"><button type="button" className="st-btn" onClick={() => setShown(n => n + SHOWN)}>Show {Math.min(SHOWN, rows.length - shown)} more ({nf.format(rows.length - shown)} left)</button></div>}
    </div>
  );
}

// Transfer the selected leads to another person (someone is on leave). Two clicks: pick the person, then confirm.
function TransferBar({ count, total, targets, busy, onTransfer, onSelectAll, onClear }) {
  const [to, setTo] = useState('');
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); }, [to, count]);
  return (
    <div className="st-selbar" role="region" aria-label="Transfer leads">
      <b>{nf.format(count)} selected</b>
      {count < total && <button type="button" className="st-btn sm ghost" onClick={onSelectAll}>Select all {nf.format(total)}</button>}
      <button type="button" className="st-btn sm ghost" onClick={onClear}>Clear</button>
      <span style={{ flex: 1 }} />
      <select className="st-input" aria-label="Transfer to" value={to} onChange={e => setTo(e.target.value)}>
        <option value="">Transfer to…</option>
        {targets.map(p => <option key={p} value={p}>{p}</option>)}
      </select>
      {!sure
        ? <button type="button" className="st-btn primary" disabled={!to || busy} onClick={() => setSure(true)}>Transfer</button>
        : <><span>Move {nf.format(count)} lead{count === 1 ? '' : 's'} to {to}?</span><button type="button" className="st-btn primary" disabled={busy} onClick={() => onTransfer(to)}>Yes, transfer</button><button type="button" className="st-btn ghost" onClick={() => setSure(false)}>Cancel</button></>}
    </div>
  );
}

const Strip = ({ items }) => (
  <dl className="st-strip">
    {items.map(([label, value, note, tone, dot]) => <div key={label} className={tone ? `is-${tone}` : ''}><dt>{dot && <i className={`st-dot ${dot}`} />}{label}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}
  </dl>
);

// ---- Admin: one row per person; a click opens that person's detailed numbers --------------------------------------------------------------
function PeopleTable({ summary, from, to, onPick }) {
  const rows = [...PEOPLE, 'All'].map(p => summary[p]);
  const personCell = (o) => (o.person === 'All' ? <b>Everyone</b> : <div className="st-who" style={{ minWidth: 0 }}><Avatar name={o.person} size="sm" /><b>{o.person}</b></div>);
  return (
    <section className="st-panel">
      <header><h3>Activity in the period</h3><p>{from} to {to}</p></header>
      <div className="st-scroll" style={{ maxHeight: 'none' }}>
        <table className="st-table">
          <thead><tr><th>Person</th><th className="r">Comments saved</th><th>What they chose</th><th className="r">Opened</th><th className="r">Not saved</th><th className="r">Avg time to save</th><th className="r">Median</th><th className="r">First touch (h)</th></tr></thead>
          <tbody>{rows.map(o => {
            const total = Math.max(1, o.outcomes.dead + o.outcomes.not_responding + o.outcomes.positive + o.outcomes.other + (o.outcomes.closed || 0));
            const pct = (n) => `${(n / total) * 100}%`;
            return (
              <tr key={o.person} style={{ cursor: o.person === 'All' ? 'default' : 'pointer' }} onClick={o.person === 'All' ? undefined : () => onPick(o.person)}>
                <td>{personCell(o)}</td><td className="r">{nf.format(o.saves)}</td>
                <td><div className="st-bar" title={`Dead ${o.outcomes.dead} · Followup - Not Responding ${o.outcomes.not_responding} · Positive ${o.outcomes.positive} · Converted ${o.outcomes.converted || 0} · Other ${o.outcomes.other} · Closed ${o.outcomes.closed || 0}`}><i className="c1" style={{ width: pct(o.outcomes.dead) }} /><i className="c2" style={{ width: pct(o.outcomes.not_responding) }} /><i className="c3" style={{ width: pct(o.outcomes.positive) }} /><i className="c6" style={{ width: pct(o.outcomes.converted || 0) }} /><i className="c4" style={{ width: pct(o.outcomes.other) }} /><i className="c5" style={{ width: pct(o.outcomes.closed || 0) }} /></div></td>
                <td className="r">{nf.format(o.opened)}</td><td className="r">{nf.format(o.openedNoSave)}</td>
                <td className="r">{secs(o.avgSecondsToSave)}</td><td className="r">{secs(o.medianSecondsToSave)}</td><td className="r">{o.avgFirstTouchHours === null ? '–' : o.avgFirstTouchHours.toFixed(1)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div className="st-body" style={{ padding: '10px 16px 14px', display: 'grid', gap: 6 }}>
        <div className="st-legend"><span><i style={{ background: '#6f6957' }} />Dead lead</span><span><i style={{ background: '#d29a2e' }} />Followup - Not Responding</span><span><i style={{ background: '#1f6b52' }} />Positive</span><span><i style={{ background: '#0f7a4f' }} />Converted</span><span><i style={{ background: '#5b8fc2' }} />Other</span><span><i style={{ background: '#b8ad94' }} />Closed lead</span></div>
        <p className="st-hint">Click a person to open their detailed report. Time to save runs from the moment the person opened the lead to the moment the comment was saved. First touch runs from the lead becoming a task to its first saved comment. All times are India time.</p>
      </div>
    </section>
  );
}

// Comments saved per day, one stacked column a day, one colour a person.
function DailyChart({ daily, people = PEOPLE, title = 'Comments saved each day' }) {
  const top = Math.max(1, ...daily.map(d => people.reduce((n, p) => n + (d[p] || 0), 0)));
  const step = Math.max(1, Math.ceil(daily.length / 10));
  return (
    <section className="st-panel">
      <header><h3>{title}</h3><p>{people.map(p => <span key={p} style={{ marginRight: 12 }}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: hueOf(p), marginRight: 8 }} />{p}</span>)}</p></header>
      <div className="st-body">
        <div className="st-daily" role="img" aria-label="Comments saved each day">
          {daily.map(d => (
            <div key={d.day} title={`${dayLabel(d.day)}: ${people.map(p => `${p} ${d[p] || 0}`).join(', ')}`}>
              {people.map(p => <i key={p} style={{ height: `${((d[p] || 0) / top) * 100}%`, background: hueOf(p) }} />)}
            </div>
          ))}
        </div>
        <div className="st-daily-x">{daily.map((d, i) => <span key={d.day}>{i % step === 0 ? d.day.slice(8) : ''}</span>)}</div>
      </div>
    </section>
  );
}

// ---- One person's new leads: when each came, the first and the latest comment ------------------------------------------------------------
const whenText = (iso) => (iso ? formatIstTime(iso) : '–');
const gapText = (later, earlier) => formatDuration(Math.max(0, Date.parse(later) - Date.parse(earlier)));
const statusText = (r, today) => (r.state === 'closed' ? (CLOSED_REASONS[r.closed_reason] || 'Closed')
  : !r.first ? (r.due_date && r.due_date > today ? `Waiting for ${dayLabel(r.due_date)}` : 'Not contacted')
    : r.due_date ? (r.due_date > today ? `Followup ${dayLabel(r.due_date)}` : r.due_date === today ? 'Followup today' : 'Followup overdue') : 'Open');
function LeadComments({ leadId }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; getLeadComments(leadId).then(r => { if (live) setRows(r.history); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [leadId]);
  if (error) return <p role="alert" className="st-alert">{error}</p>;
  if (!rows) return <p className="st-hint">Loading the comments</p>;
  if (!rows.length) return <p className="st-hint">No comments have been saved on this lead</p>;
  return <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>{rows.map((h, i) => <li key={i}><span className="st-muted" style={{ fontSize: 12 }}>{formatIstTime(h.at)}{h.by ? ` · ${h.by}` : ''}</span><div>{h.text || '–'}</div></li>)}</ol>;
}
function PersonLeads({ rows, error: loadError, from, to, person, today }) {
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  useEffect(() => { setOpen(null); setError(''); }, [from, to, person]);
  const leadSort = useLeadSort(person);
  const sorted = sortLeads(rows || [], leadSort.sort, {
    now: leadSort.now, locationOf: row => row.location, nameOf: row => row.name, dateOf: row => row.came
  });
  const text = { when: whenText, gap: gapText, status: (r) => statusText(r, today) };
  const touched = (rows || []).filter(r => r.first);
  const avg = touched.length ? formatDuration(touched.reduce((n, r) => n + Math.max(0, Date.parse(r.first) - Date.parse(r.came)), 0) / touched.length) : '–';
  return (
    <section className="st-panel">
      <header><h3>New leads that came {from === to ? dayLabel(from) : `${dayLabel(from)} to ${dayLabel(to)}`}</h3><p>{rows ? `${nf.format(rows.length)} lead${rows.length === 1 ? '' : 's'} · ${nf.format(touched.length)} contacted · average first touch ${avg}` : 'Loading'} · India time</p></header>
      {(error || loadError) && <p role="alert" className="st-alert" style={{ margin: 16 }}>{error || loadError}</p>}
      {rows && rows.length > 0 && <div className="st-row" style={{ padding: '0 16px 12px' }}><LeadSort {...leadSort} /><button type="button" className="st-btn" onClick={() => downloadTasksWorkbook(`${person}-new-leads_${from}_to_${to}`, personLeadsSheet(sorted, person, from, to, text)).catch(e => setError(e.message))}><Download size={16} />Download Excel</button></div>}
      {rows && !rows.length && <p className="st-hint" style={{ padding: 16 }}>No new leads came in this period</p>}
      {rows && rows.length > 0 && (
        <div className="st-scroll">
          <table className="st-table">
            <thead><tr><th>Lead</th><th>Came</th><th>First comment</th><th>First touch</th><th>Latest comment</th><th>Last updated</th><th className="r">Comments</th><th>Status</th></tr></thead>
            <tbody>{sorted.slice(0, 300).map(r => (
              <React.Fragment key={r.lead_id}>
                <tr onClick={() => setOpen(open === r.lead_id ? null : r.lead_id)} aria-expanded={open === r.lead_id}>
                  <td><div className="st-who"><Avatar name={r.name} size="sm" /><div><b>{r.name || '–'}</b><span>{r.reference || '–'}</span></div></div></td>
                  <td className="st-muted">{whenText(r.came)}</td>
                  <td className="st-muted">{r.first ? whenText(r.first) : 'Not contacted'}</td>
                  <td>{r.first ? gapText(r.first, r.came) : '–'}</td>
                  <td>{commentPill(r.comment)}</td>
                  <td className="st-muted">{whenText(r.last)}</td>
                  <td className="r">{nf.format(r.comments)}</td>
                  <td>{statusText(r, today)}</td>
                </tr>
                {open === r.lead_id && <tr><td colSpan={8} style={{ background: 'var(--st-hover)', cursor: 'default' }}><LeadComments leadId={r.lead_id} /></td></tr>}
              </React.Fragment>
            ))}</tbody>
          </table>
          {rows.length > 300 && <div className="st-more"><span className="st-hint">Showing 300 of {nf.format(rows.length)}. Pick fewer days to see the rest</span></div>}
        </div>
      )}
    </section>
  );
}

const hoursText = (h) => (h === null || h === undefined ? '–' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${h.toFixed(1)} h`);
const pctText = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '–');
const STATUS_COLORS = { 'Not contacted': '#c9c3b3', 'In followups': '#d29a2e', Positive: '#1f6b52', 'Dead lead': '#6f6957', Closed: '#b8ad94', Finished: '#8a806c' };
const WEEKDAYS = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];

function Bars({ items, color = '#9cc3b0' }) {
  const top = Math.max(1, ...items.map(i => i.n));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {items.map(i => (
        <div key={i.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px,170px) minmax(0,1fr) 64px', gap: 12, alignItems: 'center' }}>
          <span className="st-muted" style={{ fontSize: 13 }}>{i.label}</span>
          <div className="st-bar" style={{ height: 10 }}><i style={{ width: `${(i.n / top) * 100}%`, background: i.color || color, minWidth: i.n ? 3 : 0 }} /></div>
          <span style={{ textAlign: 'right' }}>{nf.format(i.n)}{i.note ? <small className="st-muted" style={{ marginLeft: 6 }}>{i.note}</small> : null}</span>
        </div>
      ))}
    </div>
  );
}

function TallyTable({ title, note, rows, keyName, label }) {
  if (!rows.length) return null;
  return (
    <section className="st-panel">
      <header><h3>{title}</h3><p>{note}</p></header>
      <div className="st-scroll" style={{ maxHeight: 'none' }}>
        <table className="st-table">
          <thead><tr><th>{label}</th><th className="r">Leads</th><th className="r">Contacted</th><th className="r">Contact rate</th><th className="r">Positive</th><th className="r">Dead lead</th><th className="r">Closed</th></tr></thead>
          <tbody>{rows.map(t => <tr key={t[keyName]} style={{ cursor: 'default' }}><td>{t[keyName]}</td><td className="r">{nf.format(t.leads)}</td><td className="r">{nf.format(t.contacted)}</td><td className="r">{pctText(t.contacted, t.leads)}</td><td className="r">{nf.format(t.positive)}</td><td className="r">{nf.format(t.dead)}</td><td className="r">{nf.format(t.closed)}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

// The detailed numbers of one person: how they work (from the comments they saved) and what happened to the new leads that came.
function PersonInsights({ o, ins, from, to }) {
  const wd = o.weekdays || Array(7).fill(0);
  const top = Math.max(1, ...wd);
  return (
    <>
      <Strip items={[['Active days', nf.format(o.activeDays || 0), o.avgPerActiveDay == null ? null : `${o.avgPerActiveDay.toFixed(1)} comments a day`, '', 'green'], ['Opened, saved', pctText(o.saves, o.opened), `${nf.format(o.opened)} opened, ${nf.format(o.openedNoSave)} not saved`, '', 'blue'], ['Fastest and slowest save', `${secs(o.fastestSeconds)} / ${secs(o.slowestSeconds)}`, null, '', 'amber'], ['Median first touch', hoursText(o.medianFirstTouchHours), `average ${hoursText(o.avgFirstTouchHours)}`, '', 'green']]} />
      <section className="st-panel">
        <header><h3>Comments by weekday</h3><p>India time</p></header>
        <div className="st-body">
          <div className="st-daily" role="img" aria-label="Comments saved by weekday" style={{ height: 110 }}>
            {WEEKDAYS.map(([label, i]) => <div key={label} title={`${label}: ${wd[i]}`}><i style={{ height: `${(wd[i] / top) * 100}%`, background: 'var(--st-accent)', minHeight: wd[i] ? 2 : 0 }} /></div>)}
          </div>
          <div className="st-daily-x">{WEEKDAYS.map(([label]) => <span key={label}>{label}</span>)}</div>
        </div>
      </section>
      {ins && ins.total > 0 && (
        <>
          <Strip items={[['New leads came', nf.format(ins.total), `${from} to ${to}`, '', 'blue'], ['Contacted', nf.format(ins.contacted), `${pctText(ins.contacted, ins.total)} of them`, '', 'green'], ['Not contacted', nf.format(ins.notContacted), null, ins.notContacted ? 'red' : '', 'red'], ['Positive', nf.format(ins.status[2].n), pctText(ins.status[2].n, ins.total), '', 'green'], ['Average first touch', ins.avgFirstTouchMs === null ? '–' : formatDuration(ins.avgFirstTouchMs), `median ${ins.medianFirstTouchMs === null ? '–' : formatDuration(ins.medianFirstTouchMs)}`, '', 'amber']]} />
          <section className="st-panel">
            <header><h3>Where the new leads stand</h3><p>{nf.format(ins.total)} lead{ins.total === 1 ? '' : 's'}</p></header>
            <div className="st-body"><Bars items={ins.status.map(s => ({ ...s, color: STATUS_COLORS[s.label], note: pctText(s.n, ins.total) }))} /></div>
          </section>
          <section className="st-panel">
            <header><h3>New leads day by day</h3><p>India time</p></header>
            <div className="st-scroll" style={{ maxHeight: 'none' }}>
              <table className="st-table">
                <thead><tr><th>Day</th><th className="r">Came</th><th className="r">Contacted</th><th className="r">Contact rate</th><th className="r">Average first touch</th><th className="r">Comments</th><th className="r">Positive</th></tr></thead>
                <tbody>{ins.byDay.map(d => <tr key={d.day} style={{ cursor: 'default' }}><td>{dayLabel(d.day)}</td><td className="r">{nf.format(d.came)}</td><td className="r">{nf.format(d.contacted)}</td><td className="r">{pctText(d.contacted, d.came)}</td><td className="r">{d.avgFirstTouchMs === null ? '–' : formatDuration(d.avgFirstTouchMs)}</td><td className="r">{nf.format(d.comments)}</td><td className="r">{nf.format(d.positive)}</td></tr>)}</tbody>
              </table>
            </div>
          </section>
          <TallyTable title="By reference" note="Where the new leads came from" rows={ins.byReference} keyName="reference" label="Reference" />
          <TallyTable title="By position" note="The 15 positions with the most leads" rows={ins.byPosition} keyName="position" label="Position" />
          {ins.waiting.length > 0 && (
            <section className="st-panel">
              <header><h3>Waiting the longest</h3><p>{nf.format(ins.waitingTotal)} lead{ins.waitingTotal === 1 ? '' : 's'} not contacted{ins.waitingTotal > ins.waiting.length ? `, the ${ins.waiting.length} oldest` : ''}</p></header>
              <div className="st-scroll" style={{ maxHeight: 'none' }}>
                <table className="st-table">
                  <thead><tr><th>Lead</th><th>Reference</th><th>Came</th><th className="r">Waiting</th></tr></thead>
                  <tbody>{ins.waiting.map(w => <tr key={w.lead_id} style={{ cursor: 'default' }}><td><div className="st-who"><Avatar name={w.name} size="sm" /><div><b>{w.name || '–'}</b></div></div></td><td>{w.reference || '–'}</td><td className="st-muted">{whenText(w.came)}</td><td className="r">{formatDuration(w.waitingMs)}</td></tr>)}</tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

// ---- One person's numbers: what they did, how fast, when they work best and what is waiting ------------------------------------------
const OUTCOME_ROWS = [['dead', 'Dead lead', '#6f6957'], ['not_responding', 'Followup - Not Responding', '#d29a2e'], ['positive', 'Positive', '#1f6b52'], ['converted', 'Converted', '#0f7a4f'], ['other', 'Other', '#5b8fc2'], ['closed', 'Closed lead', '#b8ad94']];
// The period buttons and the two dates, shared by the numbers and the tracker.
function PeriodTools({ today, from, to, setFrom, setTo }) {
  const preset = (a, b) => from === a && to === b;
  return (
    <>
      <div className="st-seg" role="group" aria-label="Period">
        <button type="button" aria-pressed={preset(today, today)} onClick={() => { setFrom(today); setTo(today); }}>Today</button>
        <button type="button" aria-pressed={preset(addDays(today, -6), today)} onClick={() => { setFrom(addDays(today, -6)); setTo(today); }}>Last 7 days</button>
        <button type="button" aria-pressed={preset(addDays(today, -29), today)} onClick={() => { setFrom(addDays(today, -29)); setTo(today); }}>Last 30 days</button>
      </div>
      <label className="st-label">Pick a date <input type="date" className="st-input" aria-label="Pick a date" value={from === to ? from : ''} max={today} onChange={e => { if (e.target.value) { setFrom(e.target.value); setTo(e.target.value); } }} /></label>
      <label className="st-label">From <input type="date" className="st-input" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} /></label>
      <label className="st-label">To <input type="date" className="st-input" value={to} min={from} max={today} onChange={e => e.target.value && setTo(e.target.value)} /></label>
    </>
  );
}

// person is Vivek, Deeksha or Harry, or 'All' for the whole team (the admin Overview, whose rows open one person).
function MyNumbers({ today, person, onPick, counts = false }) { // counts: a sales person sees how many, never how fast or when
  const everyone = person === 'All';
  const label = everyone ? 'Everyone' : person;
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null); setError('');
    getTasksSummary(from, to, everyone ? undefined : person).then(r => { if (live) setData(r); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [from, to, person, everyone]);
  const [leadRows, setLeadRows] = useState(null);
  const [leadError, setLeadError] = useState('');
  useEffect(() => {
    let live = true;
    setLeadRows(null); setLeadError('');
    if (counts) return undefined;
    getPersonLeads(from, to, person).then(r => { if (live) setLeadRows(r.rows); }).catch(e => { if (live) setLeadError(e.message); });
    return () => { live = false; };
  }, [from, to, person, counts]);
  const ins = useMemo(() => (leadRows ? personInsights(leadRows) : null), [leadRows]);
  const o = data?.summary?.[person];
  const chosen = o ? o.outcomes.dead + o.outcomes.not_responding + o.outcomes.positive + o.outcomes.other + (o.outcomes.closed || 0) : 0;
  const top = o?.hours ? Math.max(1, ...o.hours) : 1;
  const best = o?.hours && o.saves ? o.hours.indexOf(Math.max(...o.hours)) : -1;
  const hh = (h) => `${String(h % 24).padStart(2, '0')}:00`;
  const rate = o && o.saves ? `${Math.round((o.outcomes.positive / o.saves) * 100)}%` : '–';
  const newLeads = !counts && <PersonLeads rows={leadRows} error={leadError} from={from} to={to} person={label} today={today} />;
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 14px' }}>
        <PeriodTools today={today} from={from} to={to} setFrom={setFrom} setTo={setTo} />
        {o && <button type="button" className="st-btn" onClick={() => downloadTasksWorkbook(`${label}-reports_${from}_to_${to}`, [...numbersSheets(o, data.summary.daily, person, from, to, counts), ...(everyone ? overviewSheets(data.summary, from, to).filter(x => x.name === 'Activity') : []), ...(data.worked ? [workedSheet(data.worked, label, from, to, workedColumns(whenText))] : []), ...(leadRows && ins ? [...personInsightsSheets(ins, label, from, to, { when: whenText, duration: formatDuration }), ...personLeadsSheet(leadRows, label, from, to, { when: whenText, gap: gapText, status: (r) => statusText(r, today) })] : [])]).catch(e => setError(e.message))}><Download size={16} />Download Excel</button>}
      </div>
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!o && !error && <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div></div>}
      {o && (
        <>
          <Strip items={[['Comments saved', nf.format(o.saves), `${from} to ${to}`, '', 'green'], ['Leads worked', nf.format(o.leadsWorked), null, '', 'blue'], ['Assigned', nf.format(o.assigned || 0), 'open leads handed over', '', 'blue'], ['Positive rate', rate, `${o.outcomes.positive} positive`, '', 'green'], ...(counts ? [] : [['Average time to save', secs(o.avgSecondsToSave), `median ${secs(o.medianSecondsToSave)}`, '', 'amber']])]} />
          {everyone && newLeads}
          {everyone && <PeopleTable summary={data.summary} from={from} to={to} onPick={onPick} />}
          <DailyChart daily={data.summary.daily} people={everyone ? PEOPLE : [person]} title="Comments saved each day" />
          <section className="st-panel">
            <header><h3>What was chosen</h3><p>{nf.format(chosen)} comment{chosen === 1 ? '' : 's'}</p></header>
            <div className="st-body" style={{ display: 'grid', gap: 10 }}>
              <div className="st-bar" style={{ height: 14 }}>{OUTCOME_ROWS.map(([k, , c]) => <i key={k} style={{ width: `${chosen ? ((o.outcomes[k] || 0) / chosen) * 100 : 0}%`, background: c }} />)}</div>
              <div className="st-legend">{OUTCOME_ROWS.map(([k, label, c]) => <span key={k}><i style={{ background: c }} />{label} <b style={{ color: 'var(--st-ink)' }}>{o.outcomes[k] || 0}</b>{chosen ? ` (${Math.round(((o.outcomes[k] || 0) / chosen) * 100)}%)` : ''}</span>)}</div>
            </div>
          </section>
          {data.worked && (
            <section className="st-panel" data-testid="worked">
              <header><h3>Leads worked</h3><p>{nf.format(data.worked.length)} lead{data.worked.length === 1 ? '' : 's'} · {from} to {to}</p></header>
              {!data.worked.length && <p className="st-hint" style={{ padding: 16 }}>No comments were saved in this period</p>}
              {data.worked.length > 0 && (
                <div className="st-gridwrap">
                  <table className="st-grid">
                    <thead><tr>{workedColumns(whenText).map((c, i) => <th key={c.label} className={i === 0 ? 'stick' : undefined}>{c.label}</th>)}</tr></thead>
                    <tbody>{data.worked.map(r => (
                      <tr key={r.lead_id}>
                        {workedColumns(whenText).map((c, i) => {
                          const text = c.get(r);
                          if (i === 0) return <td key={c.label} className="stick"><b>{text}</b></td>;
                          if (c.log) return <td key={c.label} className="st-log" title={text}>{text ? <div className="st-clamp">{text}</div> : <span className="st-muted">–</span>}</td>;
                          return <td key={c.label} className="st-muted" title={text}>{text || '–'}</td>;
                        })}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}
          {!counts && <section className="st-panel">
            <header><h3>When comments get saved</h3><p>India time{best >= 0 ? ` · busiest ${hh(best)}-${hh(best + 1)}` : ''}</p></header>
            <div className="st-body">
              <div className="st-daily" role="img" aria-label="Comments saved by hour of the day" style={{ height: 110 }}>
                {o.hours.map((n, h) => <div key={h} title={`${hh(h)}: ${n}`}><i style={{ height: `${(n / top) * 100}%`, background: h === best ? 'var(--st-accent)' : '#b9d4c6', minHeight: n ? 2 : 0 }} /></div>)}
              </div>
              <div className="st-daily-x">{o.hours.map((_, h) => <span key={h}>{h % 3 === 0 ? h : ''}</span>)}</div>
            </div>
          </section>}
          {!counts && <PersonInsights o={o} ins={ins} from={from} to={to} />}
          {!everyone && newLeads}
        </>
      )}
    </>
  );
}

// ---- Admin only: the tracker. Per visit to a lead: opened, number previewed, number copied, comment saved ---------------------------------
const CHOICE_LABELS = { dead: 'Dead lead', not_responding: 'Followup - Not Responding', positive: 'Positive', converted: 'Converted', other: 'Other', closed: 'Closed lead', meeting: KINDS.meeting };
const cameText = (t) => (t?.came ? `${exactText(t.came)}${t.cameEstimated ? ' (est.)' : ''}` : '–');
const commentedText = (t) => (t?.commented ? exactText(t.commented) : '–');
const exactText = (iso) => (iso ? `${formatIstTime(iso).split(',')[0]}, ${formatIstClock(iso)}` : '–');
function Tracking({ today }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setRows(null); setError('');
    getTracking(from, to, who || undefined).then(r => { if (live) setRows(r.rows); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [from, to, who]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows || []).filter(r => !needle || `${r.name} ${r.reference} ${r.person}`.toLowerCase().includes(needle));
  }, [rows, q]);
  const t = useMemo(() => trackingTotals(shown), [shown]);
  const text = { when: exactText, gap: gapText };
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 14px' }}>
        <PeriodTools today={today} from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <label className="st-label">Person <select className="st-input" value={who} onChange={e => setWho(e.target.value)} aria-label="Person"><option value="">Everyone</option>{PEOPLE.map(p => <option key={p} value={p}>{p}</option>)}<option value="Admin">Admin</option></select></label>
        <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search lead, reference" aria-label="Search" /></label>
        {rows && rows.length > 0 && <button type="button" className="st-btn" onClick={() => downloadTasksWorkbook(`tracking_${from}_to_${to}`, trackingSheet(shown, from, to, text)).catch(e => setError(e.message))}><Download size={16} />Download Excel</button>}
      </div>
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!rows && !error && <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div></div>}
      {rows && (
        <>
          <Strip items={[['Leads opened', nf.format(t.visits), `${from} to ${to}`, '', 'blue'], ['Comments saved', nf.format(t.saved), null, '', 'green'], ['Opened, not saved', nf.format(t.notSaved), null, t.notSaved ? 'red' : '', 'amber'], ['Numbers previewed', nf.format(t.previewed), null, '', 'blue'], ['Numbers copied', nf.format(t.copied), null, '', 'green'], ['Average open to save', t.avgOpenToSaveMs === null ? '–' : formatDuration(t.avgOpenToSaveMs), null, '', 'amber']]} />
          <section className="st-panel">
            <header><h3>Every visit to a lead</h3><p>Newest first · exact India time{rows.length >= 3000 ? ' · the latest 3,000 visits' : ''}</p></header>
            {!shown.length && <p className="st-hint" style={{ padding: 16 }}>Nothing was opened in this period</p>}
            {shown.length > 0 && (
              <div className="st-scroll">
                <table className="st-table">
                  <thead><tr><th>Person</th><th>Lead</th><th>Opened</th><th>Number previewed</th><th>Number copied</th><th>Comment saved</th><th>Choice</th><th className="r">Open to save</th></tr></thead>
                  <tbody>{shown.slice(0, 500).map((r, i) => (
                    <tr key={`${r.person}-${r.lead_id}-${r.opened || r.saved}-${i}`} style={{ cursor: 'default' }}>
                      <td>{r.person}</td>
                      <td><div className="st-who"><Avatar name={r.name} size="sm" /><div><b>{r.name || '–'}</b><span>{r.reference || '–'}</span></div></div></td>
                      <td className="st-muted">{exactText(r.opened)}</td><td className="st-muted">{exactText(r.previewed)}</td><td className="st-muted">{exactText(r.copied)}</td><td>{exactText(r.saved)}</td>
                      <td>{r.choice ? (CHOICE_LABELS[r.choice] || r.choice) : '–'}</td>
                      <td className="r">{r.opened && r.saved ? gapText(r.saved, r.opened) : '–'}</td>
                    </tr>
                  ))}</tbody>
                </table>
                {shown.length > 500 && <div className="st-more"><span className="st-hint">Showing 500 of {nf.format(shown.length)}. Pick fewer days or one person, or download the Excel for all of them</span></div>}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}

// ---- Leave: Harry and Deeksha cover each other; while one is away the other works their open leads --------------------------------------------
const COVER = { Harry: 'Deeksha', Deeksha: 'Harry' };
function LeavePage({ isAdmin, me, today }) {
  const [leaves, setLeaves] = useState(null);
  const [error, setError] = useState('');
  const [person, setPerson] = useState(me && COVER[me] ? me : 'Harry');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getLeaves().then(r => setLeaves(r.leaves)).catch(e => setError(e.message)); }, []);
  const act = async (fn) => { setBusy(true); setError(''); try { const r = await fn(); setLeaves(r.leaves); } catch (e) { setError(e.message); } setBusy(false); };
  const canUse = isAdmin || Boolean(me && COVER[me]);
  const status = (l) => (l.to < today ? 'Ended' : l.from <= today ? 'On leave now' : 'Coming up');
  return (
    <div style={{ maxWidth: 900 }}>
      {error && <p role="alert" className="st-alert">{error}</p>}
      <section className="st-panel">
        <header><h3>Add leave</h3><p>Harry and Deeksha cover each other</p></header>
        <div className="st-body">
          {canUse ? (
            <>
              <p className="st-hint" style={{ marginBottom: 10 }}>While you are on leave your open leads are worked by {COVER[person]}, new leads for you go to {COVER[person]} too, and the ones still open come back to you when the leave is over. Only the leads in New, Due and Existing move; Top priority, Assigned, Upcoming, Nurses, Positive and closed leads stay with you.</p>
              <div className="st-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                {isAdmin
                  ? <select className="st-input" aria-label="Person" value={person} onChange={e => setPerson(e.target.value)}>{Object.keys(COVER).map(p => <option key={p} value={p}>{p}</option>)}</select>
                  : <b>{person}</b>}
                <label className="st-row" style={{ gap: 6 }}>From<input type="date" className="st-input" value={from} onChange={e => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} /></label>
                <label className="st-row" style={{ gap: 6 }}>To<input type="date" className="st-input" value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
                <button type="button" className="st-btn primary" disabled={busy || !from || !to} onClick={() => act(() => addLeave(person, from, to))}>Add leave</button>
              </div>
            </>
          ) : <p className="st-hint">Leave moves leads between Harry and Deeksha. {me ? `${me} has no cover person yet.` : ''}</p>}
        </div>
      </section>
      <section className="st-panel" style={{ marginTop: 14 }}>
        <header><h3>Leave</h3><p>India time</p></header>
        {!leaves && !error && <p className="st-hint" style={{ padding: 16 }}>Loading</p>}
        {leaves && !leaves.length && <p className="st-hint" style={{ padding: 16 }}>No leave is planned</p>}
        {leaves && leaves.length > 0 && (
          <div className="st-scroll" style={{ maxHeight: 'none' }}>
            <table className="st-table">
              <thead><tr><th>Person</th><th>From</th><th>To</th><th>Status</th><th>Covered by</th><th /></tr></thead>
              <tbody>{leaves.map(l => (
                <tr key={l.id} style={{ cursor: 'default' }}>
                  <td><div className="st-who"><Avatar name={l.person} size="sm" /><b>{l.person}</b></div></td>
                  <td>{dayLabel(l.from)}</td><td>{dayLabel(l.to)}</td><td>{status(l)}</td><td>{COVER[l.person]}</td>
                  <td className="r">{(isAdmin || l.person === me) && <button type="button" className="st-btn sm ghost" disabled={busy} onClick={() => act(() => removeLeave(l.id))} aria-label={`Remove the leave of ${l.person} from ${l.from}`}>Remove</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// ---- Leads: the person's own leads with every ATS column, editable; an admin also sees the tracking times ---------------------------------
// [ATS column, label, editable here]. Latest comment goes through the lead window (it moves the task); the rest are fixed or filled in by the system.
const LEAD_COLS = [['Full Name', 'Name', true], ['Email', 'Email', true], ['AlternateEmail', 'Alternate email', true], ['Date', 'Date', false], ['Region', 'Region', true], ['Position', 'Position', true], ['References', 'Reference', false], ['Status', 'Status', true], ['Latest Comments', 'Latest comment', false], ['Qualified Lead', 'Qualified lead', true], ['Sales Qualified Lead', 'Sales qualified lead', true], ['Lead Relevancy', 'Lead relevancy', true], ['Top Priority', 'Top priority', false], ['Category', 'Category', false], ['Screening Date', 'Screening date', true], ['Candidate Follow-up Date', 'Candidate follow-up date', true]];
const TRACK_COLS = [['opened', 'Last opened'], ['previewed', 'Number previewed'], ['copied', 'Number copied'], ['saved', 'Comment saved'], ['emailed', 'Email sent']];

// One editable cell: click, type, Enter or click away to save, Escape to cancel. The save goes to the ATS, so the sheet and the ATS dashboard follow.
function EditCell({ value, label, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  const skip = useRef(false);
  const commit = async () => {
    setEditing(false);
    if (skip.current || draft === value) { skip.current = false; return; }
    try { await onSave(draft); setErr(''); } catch (e) { setErr(e.message); }
  };
  if (editing) {
    return (
      <td className="edit">
        <input autoFocus className="st-input" value={draft} aria-label={label} onChange={e => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { skip.current = true; e.currentTarget.blur(); } }} />
      </td>
    );
  }
  return <td className={`edit${err ? ' bad' : ''}`} title={err || value} tabIndex={0} onClick={() => { setDraft(value); setEditing(true); }} onKeyDown={(e) => { if (e.key === 'Enter') { setDraft(value); setEditing(true); } }}>{err ? <span className="st-late">{err}</span> : value || <span className="st-muted">–</span>}</td>;
}

// The comment saved at the first contact and at each followup (table lead_followups), one column for each.
const LOG_COLS = [['first_contact', 'First contact'], ['followup1', 'Followup 1'], ['followup2', 'Followup 2'], ['followup3', 'Followup 3'], ['followup4', 'Followup 4']];
// The filter popups are shared with the analytics reports, which name their colours differently.
const LEADS_VARS = { '--la-surface': 'var(--st-surface)', '--la-border': 'var(--st-line-2)', '--la-ink': 'var(--st-ink)', '--la-muted': 'var(--st-ink-3)', '--la-grid': 'var(--st-hover)', '--la-accent': 'var(--st-accent)' };
// Each followup has its comment column and, next to it, its date column. Only the next followup has a date: Followup 1 after a first contact comment,
// otherwise the step the lead is waiting at. A lead nobody has commented on yet has no next followup.
// The next followup is the first one from the lead's step on that has no comment yet (a followup that already has a comment is done).
const nextFollowupIndex = (r) => {
  for (let i = Math.max(Number(r.task?.step) || 0, 1); i < LOG_COLS.length; i += 1) if (!String(r.log?.[LOG_COLS[i][0]] ?? '')) return i;
  return LOG_COLS.length - 1;
};
const nextFollowupDate = (r, i) => {
  const t = r.task;
  const worked = LOG_COLS.some(([k]) => String(r.log?.[k] ?? '') !== '');
  return t && t.state === 'active' && t.due_date && worked && nextFollowupIndex(r) === i ? dayLabel(t.due_date) : '';
};
const LOG_COLUMNS = LOG_COLS.flatMap(([k, l], i) => [
  { label: l, log: true, get: r => String(r.log?.[k] ?? '') },
  ...(i > 0 ? [{ label: `${l} date`, log: true, get: r => nextFollowupDate(r, i) }] : [])
]);
const stageOf = (t) => (t.state === 'closed' ? (CLOSED_REASONS[t.closed_reason] || 'Closed') : stepLabel(t));
// Every column of the page: its name, how to read it from a row, and how it is drawn (admin = a tracking column).
const leadsColumns = (isAdmin) => [
  { label: 'Lead', get: r => r.lead['Full Name'] || 'No name' },
  { label: 'Stage', get: r => stageOf(r.task) },
  { label: 'Assigned by', get: r => (r.task.assigned_by ? String(r.task.assigned_by).split(' ')[0] : '') },
  ...LEAD_COLS.filter(([k]) => k !== 'Full Name').map(([k, l]) => ({ label: l, get: r => String(r.lead[k] ?? '') })),
  ...LOG_COLUMNS,
  ...(isAdmin ? [{ label: 'Lead came', adm: true, get: r => (r.times?.came ? cameText(r.times) : '') }, { label: 'Comment updated', adm: true, get: r => (r.times?.commented ? commentedText(r.times) : '') },
    ...TRACK_COLS.map(([k, l]) => ({ label: l, adm: true, get: r => (r.track?.[k] ? exactText(r.track[k]) : '') }))] : [])
];

// The Numbers page lists the leads a person saved a comment on with the same columns as the Leads tab, after the lead's name: when it was saved and what was chosen.
const workedColumns = (when) => { const [lead, ...rest] = leadsColumns(false); return [lead, { label: 'Saved', get: r => when(r.at) }, { label: 'Choice', get: r => CHOICE_LABELS[r.choice] || r.choice || '' }, ...rest]; };

function LeadsPage({ person, isAdmin, rev, onOpen, onAssigned, nursesVisible }) {
  const [picked, setPicked] = useState(() => new Set());
  const [assignee, setAssignee] = useState('');
  const [targetTab, setTargetTab] = useState('assigned');
  const [assigning, setAssigning] = useState(false);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState({});
  const [shown, setShown] = useState(SHOWN);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0); // bumps when a lead was added, so the list loads again
  const [addedNote, setAddedNote] = useState('');
  useEffect(() => {
    let live = true;
    setRows(null); setError('');
    getLeadRows(isAdmin ? person : undefined).then(r => { if (live) setRows(r.rows); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [person, isAdmin, rev, added]);
  const columns = useMemo(() => leadsColumns(isAdmin), [isAdmin]);
  // One array of cell texts per lead: the column filters and the search work on these, the same way as on the sheets.
  const table = useMemo(() => (rows || []).map((r, i) => Object.assign(columns.map(c => c.get(r)), { i })), [rows, columns]);
  const leadSort = useLeadSort(person);
  const { sort, now } = leadSort;
  const list = useMemo(() => sortLeads(applyRowFilters(table, sel, q).map(c => rows[c.i]), sort, {
    now, locationOf: row => row.location,
    nameOf: row => row.lead['Full Name'], dateOf: row => row.task.created_at
  }), [table, sel, q, rows, sort, now]);
  useEffect(() => setShown(SHOWN), [sel, q, rows, sort]);
  const visibleIds = list.slice(0, shown).map(row => row.task.lead_id);
  const selectedIds = list.map(row => row.task.lead_id).filter(id => picked.has(id));
  const allVisiblePicked = visibleIds.length > 0 && visibleIds.every(id => picked.has(id));
  const togglePicked = ids => setPicked(previous => {
    const next = new Set(previous);
    const remove = ids.every(id => next.has(id));
    for (const id of ids) remove ? next.delete(id) : next.add(id);
    return next;
  });
  async function assignSelected() {
    if (!assignee || !selectedIds.length || selectedIds.length > 2000 || assigning) return;
    setAssigning(true); setError(''); setAddedNote('');
    try {
      const result = await assignManyTasks(selectedIds, assignee, targetTab);
      const note = `${result.moved} assigned to ${assignee} · ${QUEUE_LABELS[targetTab]}${result.skipped ? ` · ${result.skipped} skipped` : ''}`;
      setPicked(new Set());
      if (result.moved) onAssigned(assignee, targetTab, note);
      else setAddedNote(note);
    } catch (problem) { setError(problem.message); }
    finally { setAssigning(false); }
  }
  const active = Object.values(sel).filter(v => v && v.length).length;
  const save = async (leadId, column, value) => {
    const before = String(rows.find(r => r.task.lead_id === leadId)?.lead[column] ?? '');
    await editLeadCell(leadId, column, value, before);
    setRows(rs => rs.map(r => (r.task.lead_id === leadId ? { ...r, lead: { ...r.lead, [column]: value } } : r)));
  };
  const plain = (text) => <td className="st-muted" title={text}>{text || '–'}</td>;
  return (
    <div style={LEADS_VARS}>
      <style>{RF_STYLE}</style>
      {adding && <AddRowsPanel sheet="ats" scope={person === 'Vivek' ? 'marketing' : 'migration'} sheetLabel="ATS" columns={ADD_COLUMNS} initialPaste="" onClose={() => setAdding(false)} onAdded={(result) => { setAdding(false); setAddedNote(addedMessage(result, 'ATS')); setAdded(n => n + 1); }} />}
      <div className="st-head-tools" style={{ margin: '0 0 14px' }}>
        {PEOPLE.includes(person) && <button type="button" className="st-btn primary sm" onClick={() => { setAddedNote(''); setAdding(true); }}><Plus size={16} />Add leads</button>}
        <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search any column" aria-label="Search leads" /></label>
        <LeadSort {...leadSort} />
        {(active > 0 || q) && <button type="button" className="st-btn sm" onClick={() => { setSel({}); setQ(''); }}><X size={16} />Clear filters{active ? ` (${active})` : ''}</button>}
        {rows && rows.length > 0 && <button type="button" className="st-btn sm" onClick={() => downloadCsv(`leads${isAdmin && person ? `-${person}` : ''}`, columns.map(c => c.label), list.map(r => columns.map(c => c.get(r))))}><Download size={16} />Download CSV</button>}
        <span className="st-hint">{rows ? `${nf.format(list.length)} of ${nf.format(rows.length)} lead${rows.length === 1 ? '' : 's'} · click a cell to change it. A change is saved to the ATS dashboard and sheet` : ''}</span>
      </div>
      {isAdmin && rows?.length > 0 && <div className="st-head-tools" style={{ margin: '0 0 14px' }}>
        <span className="st-hint">{selectedIds.length} selected</span>
        <label>Assign to <select className="st-input" value={assignee} disabled={assigning} onChange={event => {
          setAssignee(event.target.value);
          if (event.target.value !== 'Deeksha' && targetTab === 'nurses') setTargetTab('assigned');
        }}><option value="">Choose person</option>{PEOPLE.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Assign tab <select className="st-input" value={targetTab} disabled={assigning} onChange={event => setTargetTab(event.target.value)}>
          {ASSIGNMENT_TABS.filter(id => id !== 'nurses' || (assignee === 'Deeksha' && nursesVisible)).map(id => <option key={id} value={id}>{QUEUE_LABELS[id]}</option>)}
        </select></label>
        <button type="button" className="st-btn primary sm" disabled={!assignee || !selectedIds.length || selectedIds.length > 2000 || assigning} onClick={assignSelected}>
          {assigning ? 'Assigning…' : 'Assign'}
        </button>
        {selectedIds.length > 2000 && <span role="alert">Select at most 2,000 leads per assignment.</span>}
      </div>}
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!rows && !error && <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div></div>}
      {addedNote && <p className="st-note" role="status" style={{ marginBottom: 10 }}>{addedNote}</p>}
      {rows && !rows.length && <div className="st-listwrap"><div className="st-empty"><Table2 size={26} /><b>No leads yet</b><p>Every lead that becomes your task is listed here with all its ATS columns.</p></div></div>}
      {rows && rows.length > 0 && (
        <section className="st-panel">
          <div className="st-gridwrap">
            <table className="st-grid">
              <thead><tr>{isAdmin && <th><input type="checkbox" aria-label="Select displayed leads" checked={allVisiblePicked} disabled={!visibleIds.length || assigning} onChange={() => togglePicked(visibleIds)} /></th>}{columns.map((c, i) => (
                <th key={c.label} className={i === 0 ? 'stick' : c.adm ? 'adm' : undefined}>
                  <span className="rf-h">{c.label}<HeaderFilter label={c.label} getOptions={() => columnOptions(table, sel, q, i)} selected={sel[i]} onChange={(v) => setSel(s => ({ ...s, [i]: v }))} /></span>
                </th>))}</tr></thead>
              <tbody>
                {list.slice(0, shown).map(r => (
                  <tr key={r.task.lead_id}>
                    {isAdmin && <td><input type="checkbox" aria-label={`Select ${r.lead['Full Name'] || 'lead'} ${r.task.lead_id}`} checked={picked.has(r.task.lead_id)} disabled={assigning} onChange={() => togglePicked([r.task.lead_id])} /></td>}
                    <td className="stick"><button type="button" className="st-link" onClick={() => onOpen(r.task.lead_id)}>{r.lead['Full Name'] || 'No name'}</button></td>
                    {plain(stageOf(r.task))}
                    {plain(r.task.assigned_by ? String(r.task.assigned_by).split(' ')[0] : '')}
                    {LEAD_COLS.filter(([k]) => k !== 'Full Name').map(([k, l, editable]) => (editable
                      ? <EditCell key={k} value={String(r.lead[k] ?? '')} label={`${l} of ${r.lead['Full Name'] || 'lead'}`} onSave={(v) => save(r.task.lead_id, k, v)} />
                      : <td key={k} className="st-muted" title={String(r.lead[k] ?? '')}>{String(r.lead[k] ?? '') || '–'}</td>))}
                    {LOG_COLUMNS.map(c => <td key={c.label} className="st-log" title={c.get(r)}>{c.get(r) ? <div className="st-clamp">{c.get(r)}</div> : <span className="st-muted">–</span>}</td>)}
                    {isAdmin && <td className="adm">{cameText(r.times)}</td>}
                    {isAdmin && <td className="adm">{commentedText(r.times)}</td>}
                    {isAdmin && TRACK_COLS.map(([k]) => <td key={k} className="adm">{exactText(r.track?.[k])}</td>)}
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={columns.length + Number(isAdmin)} className="st-muted">No lead matches the filters</td></tr>}
              </tbody>
            </table>
          </div>
          {list.length > shown && <div className="st-more"><button type="button" className="st-btn" onClick={() => setShown(n => n + SHOWN)}>Show {Math.min(SHOWN, list.length - shown)} more ({nf.format(list.length - shown)} left)</button></div>}
        </section>
      )}
      <p className="st-hint" style={{ marginTop: 12 }}>First contact and Followup 1 to 4 show the comments saved at each step, from the day this was switched on. The date column next to a followup shows when that followup is due (only the next one).{isAdmin ? ' The shaded columns are tracking and are only visible to admins. Times are India time.' : ''}</p>
    </div>
  );
}

// ---- Emails: what was sent, per person -------------------------------------------------------------------------------------------------
function EmailsPage({ today, person, isAdmin }) {
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // the sent email being read
  useEffect(() => {
    let live = true;
    setRows(null); setError('');
    getSentEmails(from, to, isAdmin ? person : undefined).then(r => { if (live) setRows(r.rows); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [from, to, person, isAdmin]);
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 14px' }}><PeriodTools today={today} from={from} to={to} setFrom={setFrom} setTo={setTo} /></div>
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!rows && !error && <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div></div>}
      {rows && (
        <section className="st-panel">
          <header><h3>Emails sent</h3><p>{nf.format(rows.length)} in the period · newest first · India time</p></header>
          {!rows.length && <p className="st-hint" style={{ padding: 16 }}>No email was sent in this period. Open a lead and press Send email.</p>}
          {rows.length > 0 && (
            <div className="st-gridwrap">
              <table className="st-grid">
                <thead><tr><th>Sent</th><th>Lead</th><th>Sent to</th><th>Email</th><th>Subject</th>{isAdmin && <th>Sent by</th>}</tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={`${r.lead_id}-${r.at}-${i}`} className="st-click" tabIndex={0} onClick={() => setOpen(r)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(r); }} aria-label={`Read the email sent to ${r.to}`}>
                    <td className="st-muted">{exactText(r.at)}</td>
                    <td><div className="st-who"><Avatar name={r.name} size="sm" /><div><b>{r.name || '–'}</b><span>{r.position || r.reference || '–'}</span></div></div></td>
                    <td className="st-mono">{r.to}</td><td>{r.template}</td><td className="st-muted" title={r.subject}>{r.subject}</td>
                    {isAdmin && <td>{r.person}</td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {open && (
        <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <section className="st-modal" role="dialog" aria-modal="true" aria-label="Email sent" style={{ width: 'min(680px,100%)', height: 'auto', maxHeight: '100%' }}>
            <div className="st-d-head">
              <div style={{ minWidth: 0, flex: 1 }}>
                <h2>{open.subject || 'Email'}</h2>
                <p className="st-d-sub">To {open.to}{open.name ? ` \u00b7 ${open.name}` : ''}</p>
              </div>
              <button type="button" className="st-btn icon" onClick={() => setOpen(null)} aria-label="Close"><X size={16} /></button>
            </div>
            <div className="st-mail-body">
              <dl className="st-facts">
                <div><dt>Sent</dt><dd>{exactText(open.at)}</dd></div>
                <div><dt>Sent by</dt><dd>{open.person || '–'}</dd></div>
                <div><dt>Email</dt><dd>{open.template || '–'}</dd></div>
              </dl>
              <pre className="st-mailbody">{open.body || 'The text of this email was not kept.'}</pre>
              {open.body && open.bodyIsCurrent && <p className="st-hint">Sent before the text was kept with each email, so this is the template it used, as it reads now.</p>}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

// ---- Admin: the mailbox the emails go out from, and the email templates ------------------------------------------------------------------
function EmailSettings() {
  const [smtp, setSmtp] = useState(null);
  const [templates, setTemplates] = useState(null);
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState('');
  const apply = (r) => { setSmtp(r.smtp); setTemplates(r.templates); setPassword(''); };
  useEffect(() => { getEmailSettings().then(apply).catch(e => setMsg(e.message)); }, []);
  const run = async (fn, done) => { setMsg(''); setOk(''); try { apply(await fn()); setOk(done); } catch (e) { setMsg(e.message); } };
  if (!smtp || !templates) return <section className="st-panel"><header><h3>Emails</h3></header><div className="st-body">{msg ? <p role="alert" className="st-alert">{msg}</p> : <p className="st-hint">Loading</p>}</div></section>;
  const setT = (i, patch) => setTemplates(ts => ts.map((t, n) => (n === i ? { ...t, ...patch } : t)));
  const move = (i) => setTemplates(ts => { const c = [...ts]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; });
  return (
    <>
      {msg && <p role="alert" className="st-alert">{msg}</p>}
      {ok && <p className="st-note" role="status" style={{ marginBottom: 12 }}>{ok}</p>}
      <section className="st-panel">
        <header><h3>Mailbox</h3><p>Where the sales emails are sent from</p></header>
        <div className="st-body st-setting">
          <div className="st-form">
            <label className="st-label">Mail server<input className="st-input" value={smtp.host} onChange={e => setSmtp({ ...smtp, host: e.target.value })} aria-label="Mail server" /></label>
            <label className="st-label">Port<input className="st-input" value={smtp.port} onChange={e => setSmtp({ ...smtp, port: e.target.value })} aria-label="Mail server port" /></label>
            <label className="st-label">Mailbox<input className="st-input" value={smtp.user} onChange={e => setSmtp({ ...smtp, user: e.target.value })} aria-label="Mailbox" /></label>
            <label className="st-label">Sender name<input className="st-input" value={smtp.fromName} onChange={e => setSmtp({ ...smtp, fromName: e.target.value })} aria-label="Sender name" /></label>
            <label className="st-label">Password<input type="password" autoComplete="new-password" className="st-input" value={password} placeholder={smtp.hasPassword ? 'Saved. Type a new one to change it' : 'Not saved yet'} onChange={e => setPassword(e.target.value)} aria-label="Mailbox password" /></label>
          </div>
          <p className="st-hint">{smtp.hasPassword ? 'The password is stored encrypted and is never shown again.' : 'Until a password is saved here, the emails go out through the Deeksha mailbox that is already connected.'}</p>
          <div className="st-row"><button type="button" className="st-btn primary" onClick={() => run(() => saveEmailSettings({ smtp: { host: smtp.host, port: smtp.port, user: smtp.user, fromName: smtp.fromName, password } }), 'Mailbox saved')}>Save mailbox</button></div>
        </div>
      </section>
      <section className="st-panel">
        <header><h3>Email templates</h3><p>{templates.length} templates</p></header>
        <div className="st-body st-setting">
          <p className="st-hint">A lead gets the first template, from the top, that has one of its words in the lead's Position or Reference. The template with no words is used when nothing fits. In a message a line starting with "- " is a bullet. The emails never use the lead's name.</p>
          {templates.map((t, i) => (
            <div key={t.id} className="st-tpl">
              <div className="st-form">
                <label className="st-label">Name<input className="st-input" value={t.name} onChange={e => setT(i, { name: e.target.value })} aria-label={`Template ${i + 1} name`} /></label>
                <label className="st-label">Words that pick it<input className="st-input" value={t.match} placeholder="nurse, midwife" onChange={e => setT(i, { match: e.target.value })} aria-label={`Template ${i + 1} words`} /></label>
                <label className="st-label wide">Subject<input className="st-input" value={t.subject} onChange={e => setT(i, { subject: e.target.value })} aria-label={`Template ${i + 1} subject`} /></label>
                <label className="st-label wide">Message<textarea className="st-input" rows={10} value={t.body} onChange={e => setT(i, { body: e.target.value })} aria-label={`Template ${i + 1} message`} /></label>
              </div>
              <div className="st-row">
                <button type="button" className="st-btn sm" disabled={i === 0} onClick={() => move(i)}>Move up</button>
                <button type="button" className="st-btn sm" disabled={templates.length === 1} onClick={() => setTemplates(ts => ts.filter((_, n) => n !== i))}>Remove</button>
              </div>
            </div>
          ))}
          <div className="st-row">
            <button type="button" className="st-btn" onClick={() => setTemplates(ts => [...ts.slice(0, -1), { id: `custom-${Date.now()}`, name: 'New template', match: '', subject: '', body: 'Hello,\n\n' }, ...ts.slice(-1)])}>Add a template</button>
            <button type="button" className="st-btn" onClick={() => setTemplates(DEFAULT_TEMPLATES)}>Restore the original drafts</button>
            <button type="button" className="st-btn primary" onClick={() => run(() => saveEmailSettings({ templates }), 'Templates saved')}>Save templates</button>
          </div>
        </div>
      </section>
    </>
  );
}

// ---- Admin: days off and Nurses visibility ----------------------------------------------------------------------------
function Settings({ holidayRows, nursesVisible, onChanged }) {
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const act = async (fn) => { setMsg(''); try { await fn(); onChanged(); } catch (e) { setMsg(e.message); } };
  return (
    <div style={{ maxWidth: 900 }}>
      {msg && <p role="alert" className="st-alert">{msg}</p>}
      <section className="st-panel">
        <header><h3>Days off</h3><p>Sunday is always off</p></header>
        <div className="st-body">
          <p className="st-hint" style={{ marginBottom: 10 }}>Add any other holiday. Followups that fall on it move to the next working day.</p>
          <div className="st-row">
            <input type="date" className="st-input" value={day} onChange={e => setDay(e.target.value)} aria-label="Holiday date" />
            <input type="text" className="st-input" value={name} placeholder="Name (optional)" onChange={e => setName(e.target.value)} aria-label="Holiday name" />
            <button type="button" className="st-btn primary" disabled={!day} onClick={() => act(async () => { await setHoliday('add', day, name); setDay(''); setName(''); })}>Add holiday</button>
          </div>
          <div style={{ marginTop: 10 }}>
            {(holidayRows || []).map(h => (
              <div key={h.day} className="st-hol"><span>{dayLabel(h.day)} {h.day.slice(0, 4)}{h.name ? ` · ${h.name}` : ''}</span><button type="button" className="st-btn sm" onClick={() => act(() => setHoliday('remove', h.day))}>Remove</button></div>
            ))}
            {!holidayRows?.length && <p className="st-hint">No holidays added.</p>}
          </div>
        </div>
      </section>
      <section className="st-panel">
        <header><h3>Nurses list</h3><p>Temporary</p></header>
        <div className="st-body">
          <label className="st-switch">
            <input type="checkbox" checked={nursesVisible} onChange={e => act(() => setTaskSettings({ nursesVisible: e.target.checked }))} />
            <span><b>Show the Nurses list to Deeksha</b><span className="st-hint" style={{ display: 'block' }}>It is a work list for now, not daily work. Switch it off when it is finished. Nurse leads are never counted in the reports.</span></span>
          </label>
        </div>
      </section>
      <EmailSettings />
    </div>
  );
}

const AUTO_NEXT_KEY = 'orbit_tasks_auto_next';
// Kept while the page is open, so coming back to the tab shows the lists at once and refreshes them behind the scenes.
const cache = { tasks: {} };
export const resetTasksCache = () => { cache.tasks = {}; }; // for the tests
// The ATS columns, in the order of the sheet: what a pasted row is matched to.
const ADD_COLUMNS = ['Date', 'Full Name', 'Email', 'AlternateEmail', 'PhoneNumber', 'Region', 'Position', 'References', 'Status', 'New Comments', 'Latest Comments', 'Screening Date', 'Candidate Follow-up Date', 'Qualified Lead', 'Sales Qualified Lead', 'Lead Relevancy', 'Top Priority', 'Category', 'Assigned To'];
const CHIPS = [['all', 'All'], ['none', 'No comment'], ['nr', 'Followup - Not Responding'], ['dead', 'Dead'], ['pos', 'Interested'], ['other', 'Other']];
function chipOf(lead) {
  const text = String(lead?.['Latest Comments'] || '').trim();
  if (!text) return 'none';
  const g = commentGroupOf(text);
  if (/^Not responding|Waiting/.test(g)) return 'nr';
  if (/^Dead|Not interested|Not eligible/.test(g)) return 'dead';
  if (/^Interested|^Converted/.test(g)) return 'pos';
  return 'other';
}

function HeldLeads() {
  const [rows, setRows] = useState(null);
  const leadSort = useLeadSort();
  const sorted = sortLeads(rows || [], leadSort.sort, {
    now: leadSort.now, locationOf: row => row.location, nameOf: row => row.name, dateOf: row => row.at
  });
  const [choices, setChoices] = useState({});
  const [assigning, setAssigning] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openRow, setOpenRow] = useState(null); // the lead on hold being looked at (read only until it is assigned)
  const load = useCallback(async () => {
    setError('');
    try { setRows((await loadHeldLeads()).rows); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const assign = async (row, to) => {
    setAssigning(row.id);
    setError('');
    setNotice('');
    try {
      await releaseHeldLead(row.id, to);
      setRows(previous => previous.filter(r => r.id !== row.id));
      setNotice(`Lead assigned to ${to}.`);
    } catch (e) {
      if (e.status === 409) setRows(previous => previous.filter(r => r.id !== row.id));
      setError(e.message);
    } finally {
      setAssigning(null);
    }
  };

  return (
    <section className="st-panel" aria-label="Leads held for assignment">
      <header><h3>Waiting for assignment{rows ? ` (${nf.format(rows.length)})` : ''}</h3>
        <div className="st-row"><LeadSort {...leadSort} /><button type="button" className="st-btn" onClick={load} disabled={assigning !== null}><RefreshCw size={16} />Refresh</button></div>
      </header>
      {error && <p className="st-alert" role="alert">{error}</p>}
      {notice && <p className="st-note" role="status">{notice}</p>}
      {rows === null && !error && <p className="st-body" role="status">Loading hold leads…</p>}
      {rows?.length === 0 && <p className="st-body">No leads are waiting for assignment.</p>}
      {rows?.length > 0 && <div className="st-scroll"><table className="st-table">
        <thead><tr><th>Lead</th><th>Source</th><th>Received (IST)</th><th>Assign to</th><th className="r"><span className="sr-only" style={{ position: 'absolute', left: -9999 }}>Open</span></th></tr></thead>
        <tbody>{sorted.map(row => {
          const assignee = choices[row.id] || row.suggested;
          return <tr key={row.id}>
            <td>{row.name || 'Unnamed lead'}</td>
            <td>{row.reference || '–'}</td>
            <td>{exactText(row.at)}</td>
            <td><div className="st-row">
              <select className="st-input" aria-label={`Assign ${row.name || 'lead'} to`} value={assignee} disabled={assigning !== null} onChange={e => setChoices(previous => ({ ...previous, [row.id]: e.target.value }))}>
                {PEOPLE.map(person => <option key={person}>{person}</option>)}
              </select>
              <button type="button" className="st-btn primary" disabled={assigning !== null} onClick={() => assign(row, assignee)}>{assigning === row.id ? 'Assigning…' : 'Assign'}</button>
            </div></td>
            <td className="r"><button type="button" className="st-btn sm ghost" onClick={() => setOpenRow(row)} aria-label={`Open ${row.name || 'lead'}`}>Open<ArrowRight size={16} /></button></td>
          </tr>;
        })}</tbody>
      </table></div>}
      {openRow && (
        <LeadDrawer key={openRow.id} task={{ lead_id: openRow.id, owner: '', state: 'held', step: 0, due_date: null }}
          lead={{ 'Full Name': openRow.name, References: openRow.reference }} today={salesDayOf()} holidays={[]} canEdit={false} adminActing={false} isAdmin
          autoNext={false} onAutoNext={() => {}} onClose={() => setOpenRow(null)} onSaved={() => {}} onAssigned={() => {}} onReopened={() => {}} />
      )}
    </section>
  );
}

export default function TasksBoard({ member, onSwitchPortal, onLogout }) {
  const isAdmin = member?.role === 'admin';
  const me = personOfMember(member);
  const [view, setView] = useState(isAdmin ? 'overview' : 'tasks'); // tasks | leads | emails | numbers (one person); admin also: overview | tracking | settings
  const [rev, setRev] = useState(0); // bumps when a comment is saved, so the Leads page reloads
  const [person, setPerson] = useState(me || 'Vivek');
  const key = isAdmin ? person : me;
  const [data, setData] = useState(() => cache.tasks[key] || null);
  const atsById = data?.leads;
  const [tab, setTab] = useState('new');
  const leadSort = useLeadSort(tab);
  const { sort, now } = leadSort;
  const locations = data?.locations;
  const [chip, setChip] = useState('all');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [selected, setSelected] = useState(() => new Set()); // ids ticked in the list, to transfer to another person
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveNote, setMoveNote] = useState('');
  const [autoNext, setAutoNext] = useState(() => { try { return localStorage.getItem(AUTO_NEXT_KEY) !== '0'; } catch { return true; } });
  const changeAutoNext = (on) => { setAutoNext(on); try { localStorage.setItem(AUTO_NEXT_KEY, on ? '1' : '0'); } catch { /* private mode */ } };

  const [regularPreset, setRegularPreset] = useState('today');
  const [duePreset, setDuePreset] = useState('all');
  const [dates, setDates] = useState(() => ({ from: salesDayOf(), to: salesDayOf() }));
  const [dueDates, setDueDates] = useState(() => ({ from: salesDayOf(), to: salesDayOf() }));
  const [positivePreset, setPositivePreset] = useState('all');
  const [positiveDates, setPositiveDates] = useState(() => ({ from: salesDayOf(), to: salesDayOf() }));
  const showDue = tab === 'due';
  const showPositive = tab === 'positive';
  const [preset, setPreset, filterDates, setFilterDates] = showDue
    ? [duePreset, setDuePreset, dueDates, setDueDates]
    : showPositive
      ? [positivePreset, setPositivePreset, positiveDates, setPositiveDates]
      : [regularPreset, setRegularPreset, dates, setDates];
  const updateDate = (field, value) => setFilterDates(prev => ({ ...prev, [field]: value }));
  const withNurses = key === 'Deeksha';
  const loadVersion = useRef(0);
  const load = useCallback(async (quiet) => {
    const version = ++loadVersion.current;
    if (!quiet) setBusy(true);
    setError('');
    try {
      const t = await loadTasks(isAdmin ? person : undefined, withNurses);
      if (version === loadVersion.current) {
        cache.tasks[key] = t;
        setData(t);
      }
    } catch (e) {
      if (version === loadVersion.current) setError(e.message);
    } finally {
      if (version === loadVersion.current) setBusy(false);
    }
  }, [isAdmin, person, key, withNurses]);
  useEffect(() => { setData(cache.tasks[key] || null); }, [key]);
  useEffect(() => { if (['tasks', 'settings', 'leads'].includes(view)) load(); }, [load, view]);
  useEffect(() => {
    if (view !== 'tasks') return undefined;
    const t = setInterval(() => load(true), REFRESH_MS);
    const midnight = Date.parse(salesDayStart(addDays(salesDayOf(), 1)));
    const midnightRefresh = setTimeout(() => load(true), Math.max(0, midnight - Date.now()));
    return () => { clearInterval(t); clearTimeout(midnightRefresh); };
  }, [load, view]);

  const today = data?.today || salesDayOf();
  const holidays = useMemo(() => new Set(data?.holidays || []), [data]);
  const rows = useMemo(() => (data?.tasks || []).map(task => ({ task, lead: atsById?.[task.lead_id] })), [data, atsById]);
  const regularRange = useMemo(() => queueRange(regularPreset, today, dates), [regularPreset, today, dates]);
  const dueRange = useMemo(() => queueRange(duePreset, today, dueDates), [duePreset, today, dueDates]);
  const positiveRange = useMemo(() => queueRange(positivePreset, today, positiveDates), [positivePreset, today, positiveDates]);
  const range = showDue ? dueRange : showPositive ? positiveRange : regularRange;
  const inTab = useMemo(() => taskQueues(rows, data?.queueEvents || [], regularRange, today, dueRange, positiveRange), [rows, data, regularRange, today, dueRange, positiveRange]);
  const arrivals = useMemo(() => countLeadArrivals(rows, regularRange), [rows, regularRange]);
  const nursesOn = key === 'Deeksha' && data?.nursesVisible !== false;
  const queues = QUEUES.filter(([id]) => id !== 'nurses' || nursesOn);
  const needle = q.trim().toLowerCase();
  const [contactSearch, setContactSearch] = useState(null);
  const contactQuery = needle.length >= 3 && needle.length <= 254 && (needle.includes('@') || /^\+?[\d(). -]+$/.test(needle));
  useEffect(() => {
    if (view !== 'tasks' || !contactQuery) return undefined;
    let canceled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await searchTaskContacts(key, withNurses, needle);
        if (!canceled) setContactSearch({ key, needle, ids: new Set(result.ids.map(String)) });
      } catch (problem) {
        if (!canceled) setContactSearch({ key, needle, error: problem.message });
      }
    }, 250);
    return () => { canceled = true; clearTimeout(timer); };
  }, [view, contactQuery, key, withNurses, needle]);
  const currentContactSearch = contactQuery && contactSearch?.key === key && contactSearch.needle === needle ? contactSearch : null;
  const searched = useMemo(() => {
    const matches = needle ? inTab[tab].filter(r => currentContactSearch?.ids?.has(String(r.task.lead_id)) || [r.lead?.['Full Name'], r.lead?.['Latest Comments'], r.lead?.References, r.lead?.Position, ...r.queueCalls.map(call => call.comment)].join(' ').toLowerCase().includes(needle)) : inTab[tab];
    const oldestFirst = tab === 'followups' || tab === 'due';
    return sortLeads(matches, sort, {
      now, locationOf: row => locations?.[row.task.lead_id],
      nameOf: row => row.lead?.['Full Name'], dateOf: row => row.queueDay,
      fallback: (a, b) => (oldestFirst ? a.queueDay.localeCompare(b.queueDay) : b.queueDay.localeCompare(a.queueDay)) || b.task.lead_id - a.task.lead_id
    });
  }, [inTab, tab, needle, currentContactSearch, sort, now, locations]);
  const chipCounts = useMemo(() => { const c = { all: searched.length, none: 0, nr: 0, dead: 0, pos: 0, other: 0 }; for (const r of searched) c[chipOf(r.lead)] += 1; return c; }, [searched]);
  const list = useMemo(() => (chip === 'all' ? searched : searched.filter(r => chipOf(r.lead) === chip)), [searched, chip]);
  const totals = useMemo(() => queueTotals(list), [list]);
  useEffect(() => { setChip('all'); }, [tab, person, view]);
  useEffect(() => { setSelected(new Set()); setMoveNote(''); }, [tab, person, view, range, q, chip]);
  useEffect(() => { if (tab === 'nurses' && !nursesOn) setTab('new'); }, [tab, nursesOn]);

  const toggleOne = (id) => setSelected(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const toggleAll = (ids) => setSelected(prev => (ids.every(id => prev.has(id)) ? new Set([...prev].filter(id => !ids.includes(id))) : new Set([...prev, ...ids])));
  const transferTargets = PEOPLE.filter(p => p !== (data?.person || me));
  const transfer = async (to) => {
    const ids = [...selected].filter(id => list.some(r => r.task.lead_id === id));
    if (!ids.length) return;
    setMoveBusy(true); setError(''); setMoveNote('');
    try {
      const r = await assignManyTasks(ids, to);
      setMoveNote(`${nf.format(r.moved)} lead${r.moved === 1 ? '' : 's'} moved to ${to}${r.skipped ? `, ${nf.format(r.skipped)} skipped (not yours, already with ${to}, or changed meanwhile)` : ''}.`);
      setSelected(new Set());
      await load(true);
      setRev(n => n + 1);
    } catch (e) { setError(e.message); }
    setMoveBusy(false);
  };

  const openTaskRow = rows.find(r => r.task.lead_id === openId);
  const canEdit = Boolean(openTaskRow) && (isAdmin || openTaskRow.task.owner === me);
  const adminActing = isAdmin && Boolean(openTaskRow) && openTaskRow.task.owner !== me;
  const shownPerson = isAdmin ? person : me;
  const queueLabel = QUEUE_LABELS[tab];
  const closeDrawer = useCallback(() => setOpenId(null), []);
  // A save or an assign changes the screen at once; the server answer only fills in the details, and the next refresh confirms.
  const patchTask = (leadId, task) => {
    if (!data) return;
    const tasks = task && task.owner && task.owner !== data.person ? data.tasks.filter(t => t.lead_id !== leadId) : data.tasks.map(t => (t.lead_id === leadId ? { ...t, ...(task || {}) } : t));
    return tasks;
  };
  const afterSave = (leadId, task, commentText, event) => {
    const becameCustomer = task?.closed_reason === 'converted';
    const i = list.findIndex(r => r.task.lead_id === leadId);
    const next = autoNext && i >= 0 ? list.slice(i + 1).find(r => r.task.state === 'active' && !r.queueCalls.length) : null;
    if (data) {
      const leads = data.leads?.[leadId] ? { ...data.leads, [leadId]: { ...data.leads[leadId], 'Latest Comments': commentText } } : data.leads;
      ++loadVersion.current;
      setBusy(false);
      const updated = { ...data, leads, tasks: patchTask(leadId, task), queueEvents: [...(data.queueEvents || []), ...(event ? [event] : [])] };
      cache.tasks[key] = updated;
      setData(updated);
    }
    setOpenId(!becameCustomer && next ? next.task.lead_id : null);
    setRev(n => n + 1);
    if (!event) load(true);
    if (becameCustomer) setView('customers'); // Converted: straight to the Customers tab
  };
  const afterReopen = (leadId, task) => {
    if (!data || !task) return;
    const updated = { ...data, tasks: data.tasks.map(t => (t.lead_id === leadId ? { ...t, ...task } : t)) };
    cache.tasks[key] = updated;
    setData(updated);
    setRev(n => n + 1);
    load(true);
  };
  const afterAssign = (leadId, task) => {
    if (!data) return;
    const updated = { ...data, tasks: patchTask(leadId, task) };
    cache.tasks[key] = updated;
    setData(updated);
    setRev(n => n + 1);
    load(true);
  };
  const noun = { numbers: 'reports', leads: 'leads', emails: 'emails', leave: 'leave', customers: 'customers', tasks: 'tasks' }[view] || 'tasks';
  const title = !isAdmin ? `My ${noun}${me ? ` – ${me}` : ''}` : view === 'marketing' ? 'Marketing' : view === 'customers' ? 'Customers' : view === 'held' ? 'Hold Leads' : view === 'overview' ? 'Team overview' : view === 'tracking' ? 'Tracking' : view === 'settings' ? 'Holidays & settings' : `${person}'s ${noun}`;
  const subtitle = view === 'marketing' ? 'Migration Leads only · Verify dead, closed, and unanswered leads' : view === 'held' ? 'New arrivals awaiting an admin assignment' : view === 'customers' ? 'Leads that were converted into customers, and how well the leads convert' : view === 'leave' ? 'Harry and Deeksha cover each other while one of them is away' : view === 'leads' ? 'Every ATS column of the leads that are yours. A change here is a change in the ATS dashboard and sheet' : view === 'emails' ? 'The first-contact emails sent from the leads · India time' : view === 'numbers' ? `${LINE_OF[shownPerson] || 'Leads'} · India time` : view === 'tasks' ? `${longDay(today)} · ${LINE_OF[shownPerson] || 'Leads'} · India time` : view === 'overview' ? 'How the three of them are working' : view === 'tracking' ? 'When each lead was opened, its number previewed and copied, and the comment saved · India time' : 'Days off and the Nurses list';

  return (
    <div className="st">
      <style>{TASKS_CSS}</style>
      <nav className="st-side" aria-label="Sales team">
        <div className="st-brand"><span className="st-mark"><ListChecks size={20} /></span><div><b>Sales team</b><span>Orbit AU</span></div></div>
        {isAdmin && (
          <div className="st-group">
            <div className="st-group-title">Team</div>
            <button type="button" className="st-nav" aria-current={view === 'overview'} onClick={() => setView('overview')}><LayoutDashboard size={16} />Overview</button>
            <button type="button" className="st-nav" aria-current={view === 'held'} onClick={() => setView('held')}><Inbox size={16} />Hold Leads</button>
            <button type="button" className="st-nav" aria-current={view === 'marketing'} onClick={() => setView('marketing')}><BadgeCheck size={16} />Marketing</button>
            {PEOPLE.map(p => <button key={p} type="button" className="st-nav" aria-current={['tasks', 'numbers', 'leads', 'emails'].includes(view) && person === p} onClick={() => { setPerson(p); setView(['numbers', 'leads', 'emails'].includes(view) ? view : 'tasks'); }}><UserRound size={16} />{p}</button>)}
            <button type="button" className="st-nav" aria-current={view === 'customers'} onClick={() => setView('customers')}><UsersRound size={16} />Customers</button>
            <button type="button" className="st-nav" aria-current={view === 'tracking'} onClick={() => setView('tracking')}><Activity size={16} />Tracking</button>
            <button type="button" className="st-nav" aria-current={view === 'settings'} onClick={() => setView('settings')}><SlidersHorizontal size={16} />Holidays &amp; settings</button>
          </div>
        )}
        {!isAdmin && (
          <div className="st-group">
            <div className="st-group-title">Sales</div>
            <button type="button" className="st-nav" aria-current={view !== 'customers'} onClick={() => setView('tasks')}><ListChecks size={16} />My work</button>
            <button type="button" className="st-nav" aria-current={view === 'customers'} onClick={() => setView('customers')}><UsersRound size={16} />Customers</button>
          </div>
        )}
        {view === 'tasks' && (
          <div className="st-group" role="tablist" aria-label="Queues">
            <div className="st-group-title">Queues</div>
            {queues.map(([key, label, Icon]) => (
              <button key={key} role="tab" type="button" className="st-nav" aria-selected={tab === key} onClick={() => setTab(key)}>
                <Icon size={16} />{label}<span className="st-nav-count">{data ? nf.format(key === 'new' ? arrivals : inTab[key].length) : '–'}</span>
              </button>
            ))}
          </div>
        )}
        <div className="st-side-foot">
          <div className="st-me"><Avatar name={member?.name} size="sm" /><div><b>{member?.name}</b><span>{isAdmin ? 'Admin' : 'Sales team'}</span></div></div>
          {onSwitchPortal && <button type="button" className="st-nav" onClick={onSwitchPortal}><ArrowLeft size={16} />Portals</button>}
          {onLogout && <button type="button" className="st-nav" onClick={onLogout}><LogOut size={16} />Sign out</button>}
        </div>
      </nav>

      <main className="st-main">
        <header className="st-head">
          <div><h1>{title}</h1><p>{subtitle}</p></div>
          {['tasks', 'leads', 'emails', 'numbers', 'leave'].includes(view) && (
            <div className="st-seg" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'tasks'} onClick={() => setView('tasks')}>Tasks</button>
              <button type="button" aria-pressed={view === 'leads'} onClick={() => setView('leads')}><Table2 size={16} />Leads</button>
              <button type="button" aria-pressed={view === 'emails'} onClick={() => setView('emails')}><Mail size={16} />Emails</button>
              <button type="button" aria-pressed={view === 'numbers'} onClick={() => setView('numbers')}><BarChart3 size={16} />Reports</button>
              <button type="button" aria-pressed={view === 'leave'} onClick={() => setView('leave')}><CalendarOff size={16} />Leave</button>
            </div>
          )}
          {view === 'tasks' && (
            <div className="st-head-tools">
              <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, phone, email, comment" aria-label="Search name, phone, email or comment" /></label>
              <button type="button" className="st-btn" onClick={() => downloadTasksWorkbook(`${shownPerson}-${queueLabel}-${range.from || 'all'}-${range.to}`, queueSheet(list, today, queueLabel, shownPerson, holidays, range)).catch(e => setError(e.message))} disabled={!data || !list.length}><Download size={16} />Download Excel</button>
              <button type="button" className="st-btn" onClick={() => load()} disabled={busy}><RefreshCw size={16} className={busy ? 'st-spin' : ''} />Refresh</button>
            </div>
          )}
        </header>
        {error && <p role="alert" className="st-alert">{error}</p>}

        {view === 'held' && isAdmin && <HeldLeads />}
        {view === 'marketing' && isAdmin && <MarketingReview today={salesDayOf()} onChanged={() => setRev(value => value + 1)} />}
        {view === 'overview' && <MyNumbers key="All" today={salesDayOf()} person="All" onPick={(p) => { setPerson(p); setView('numbers'); }} />}
        {view === 'numbers' && shownPerson && <MyNumbers key={shownPerson} today={salesDayOf()} person={shownPerson} counts={!isAdmin} />}
        {view === 'tracking' && isAdmin && <Tracking today={salesDayOf()} />}
        {view === 'leads' && shownPerson && <LeadsPage key={shownPerson} person={shownPerson} isAdmin={isAdmin} rev={rev} onOpen={setOpenId} nursesVisible={data?.nursesVisible !== false} onAssigned={(to, queue, note) => {
          delete cache.tasks[to]; delete cache.tasks[shownPerson];
          setPerson(to); setTab(queue); setRegularPreset('today'); setDuePreset('all'); setQ(''); setView('tasks');
          setRev(n => n + 1);
          setTimeout(() => setMoveNote(note), 0);
        }} />}
        {view === 'emails' && shownPerson && <EmailsPage key={shownPerson} today={salesDayOf()} person={shownPerson} isAdmin={isAdmin} />}
        {view === 'leave' && <LeavePage isAdmin={isAdmin} me={me} today={todayInIst()} />}
        {view === 'customers' && <CustomersView rev={rev} split={isAdmin} />}
        {view === 'settings' && data && <Settings holidayRows={data.holidayRows} nursesVisible={data.nursesVisible !== false} onChanged={() => load(true)} />}
        {view === 'tasks' && (
          <>
            {data && !data.live && <p className="st-note" style={{ marginBottom: 12 }}>The tasks are not switched on yet.</p>}
            <div className="st-row st-queue-filters">
              <label className="st-label">Date filter <select className="st-input" value={preset} onChange={e => setPreset(e.target.value)}>{(showDue || showPositive) && <option value="all">{showDue ? 'All' : 'All dates'}</option>}{QUEUE_DATES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
              {preset === 'date' && <label className="st-label">Date <input className="st-input" type="date" value={filterDates.from} onChange={e => updateDate('from', e.target.value)} /></label>}
              {preset === 'custom' && <>
                <label className="st-label">Start date <input className="st-input" type="date" value={filterDates.from} onChange={e => updateDate('from', e.target.value)} /></label>
                <label className="st-label">End date <input className="st-input" type="date" value={filterDates.to} onChange={e => updateDate('to', e.target.value)} /></label>
              </>}
              <LeadSort {...leadSort} />
              <span className="st-muted">{range.from ? `${dayLabel(range.from)}${range.from !== range.to ? ` to ${dayLabel(range.to)}` : ''}` : showDue ? 'All due dates' : 'All dates'} · Midnight to midnight IST</span>
            </div>
            {data && <section aria-label={`${queueLabel} analytics`}>
              <Strip items={[
                ['Leads in this tab', nf.format(list.length), null, '', 'blue'],
                ['Leads received', nf.format(tab === 'new' ? arrivals : totals.received), null, '', 'blue'],
                ['Leads called', nf.format(totals.worked), null, '', 'green'],
                ['Comments saved', nf.format(totals.saves), null, '', 'green']
              ]} />
              {totals.saves > 0 && <ul className="st-queue-outcomes" aria-label="Call outcomes">{Object.entries(totals.outcomes).map(([outcome, count]) => <li key={outcome}>{KINDS[outcome] || 'Other'} <b>{nf.format(count)}</b></li>)}</ul>}
            </section>}
            {data && (
              <div className="st-chips" role="group" aria-label="Latest comment">
                {CHIPS.map(([key, label]) => <button key={key} type="button" className="st-chip" aria-pressed={chip === key} onClick={() => setChip(key)}>{label}<small>{nf.format(chipCounts[key])}</small></button>)}
              </div>
            )}
            {moveNote && <p className="st-note" role="status" style={{ marginBottom: 10 }}>{moveNote}</p>}
            {data && selected.size > 0 && <TransferBar count={selected.size} total={list.length} targets={transferTargets} busy={moveBusy} onTransfer={transfer} onSelectAll={() => setSelected(new Set(list.map(r => r.task.lead_id)))} onClear={() => setSelected(new Set())} />}
            {currentContactSearch?.error && <p role="alert">Contact search failed. {currentContactSearch.error}</p>}
            {(data || !error) && <TaskTable selected={selected} onToggle={toggleOne} onToggleAll={toggleAll} rows={list} today={today} holidays={holidays} onOpen={setOpenId} q={needle || (chip !== 'all' ? chip : '')} queue={tab} isAdmin={isAdmin} times={data?.times} loading={!data || (contactQuery && !currentContactSearch)} />}
          </>
        )}
      </main>

      {openTaskRow && (
        <LeadDrawer key={openId} task={openTaskRow.task} lead={openTaskRow.lead} today={today} holidays={data.holidays} canEdit={canEdit} adminActing={adminActing} isAdmin={isAdmin}
          autoNext={autoNext} onAutoNext={changeAutoNext} onClose={closeDrawer} onSaved={afterSave} onAssigned={afterAssign} onReopened={afterReopen} />
      )}
    </div>
  );
}
