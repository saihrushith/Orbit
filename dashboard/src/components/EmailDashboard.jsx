import { LoadingBoard, LoadingProgress } from './LoadingProgress';
import EmailWritingEditor from './EmailWritingEditor';
import { CalendarClock } from 'lucide-react';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, Download, FileText, Inbox, LayoutDashboard, LogOut, Mail, Paperclip, PenLine, Search, Settings, Table2, Trash2, Users, X, Send } from 'lucide-react';
import {
  composeNewEmail, deleteEmailMessage, enrichEmailMessage, fetchEmailBodies, fetchEmailLeads, fetchEmailMessages, getAccountConfig, markEmailReadStatus, outreachCustom, sendEmailReply, setMailbox, updateMessageClassification
} from '../lib/emailClient';
import { computeDailyBatches, computeEmailKpis, isOutbound, outboundKind } from '../lib/emailAnalytics';
import { isFlatWrapper, readableText } from '../lib/emailText';
import { escapeHtml, sanitizeEmailHtml } from '../lib/security';
import { MAX_FILES, attachmentProblem, readAttachment, sizeText } from '../lib/attachments';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { formatIstTime } from '../lib/phoneCopy';
import { downloadTasksWorkbook } from '../lib/tasksXlsx';
import { TASKS_CSS } from './tasksStyles';
import { OUTREACH_MAILBOX, emailAddableTables } from '../lib/portalAccess';
import { outreachLists } from '../lib/outreachEmail';
import { getDb } from '../lib/dbClient';
import CampaignToday from './CampaignToday';
import { fromAutoMail, fromWorker } from '../lib/campaignToday';
import { autoMailToday } from '../lib/atsClient';

// The email dashboard. One screen for both mailboxes: Maria's (the office mailbox, email_* tables) and Deeksha's (dk_email_* tables, her own sender).
// Which one is open is set by the `mailbox` prop; the data, the sender and the signature follow it.
// Same look as the other team portals (tasksStyles.js) with a blue accent; the few extra styles are below.
const AtsSheetWorkspace = lazy(() => import('./AtsSheetWorkspace'));
const OutreachDrafts = lazy(() => import('./OutreachDrafts'));
const OutreachDeliveryHistory = lazy(() => import('./OutreachDeliveryHistory'));
const OutreachFollowupGaps = lazy(() => import('./OutreachFollowupGaps'));
const OutreachAutomation = lazy(() => import('./OutreachAutomation'));
const OutreachMailboxConnection = lazy(() => import('./OutreachMailboxConnection'));
const OutreachCustomEngine = lazy(() => import('./OutreachCustomEngine'));

const MARIA_CSS = `
.st.maria{--st-accent:#2f6aa3;--st-accent-ink:#245482;--st-accent-soft:rgba(47,106,163,.1)}
.st.maria .st-hero{background:#173a5c}
.mm-mail{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:center;width:100%;padding:12px 16px;border:0;border-bottom:1px solid var(--st-line);background:transparent;text-align:left;cursor:pointer;color:inherit;font:inherit}
.mm-mail:hover{background:var(--st-hover)}
.mm-mail.unread b{font-weight:600}
.mm-mail .mm-sub{grid-column:2;color:var(--st-ink-3);font-size:12px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mm-mail .mm-when{grid-row:1;grid-column:3;color:var(--st-ink-3);font-size:12px}
.mm-body{padding:16px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow-wrap:anywhere;max-height:420px;overflow:auto}
.mm-thread{display:grid;gap:8px}
.mm-form{display:grid;gap:12px;max-width:720px}
.mm-form textarea.st-input{min-height:220px}
.mm-scroll{overflow-x:auto}
.mm-split{display:flex;gap:8px;flex-wrap:wrap}
.mm-files{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.mm-file{display:inline-flex;align-items:center;gap:6px;padding:4px 8px 4px 10px;border:1px solid var(--st-line);border-radius:999px;background:var(--st-surface);font-size:13px}
.mm-file button{border:0;background:transparent;cursor:pointer;color:var(--st-ink-3);display:inline-flex;padding:2px}
`;
const nf = new Intl.NumberFormat('en-IN');
const dayShort = (day) => (day ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00+05:30`)) : '–');
const initials = (v) => (String(v || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
const nameOf = () => (getAccountConfig().displayName || 'Maria').split(/[\s•]/)[0];
const CLASS_TONE = { Hot: 'green', Warm: 'blue', Cold: '' };

const signature = () => `<p style="margin:16px 0 2px 0;">Kind regards,<br><strong>${nameOf()}</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
<p style="margin:4px 0 16px 0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
<p style="font-size:11px;color:#777;line-height:1.4;border-top:1px solid #e1dfdd;padding-top:10px;margin-top:16px;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory.</p>`;
const letter = (text, richHtml) => `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;max-width:680px;">${richHtml ? sanitizeEmailHtml(richHtml) : `<p style="margin:0 0 14px 0;">${escapeHtml(text).replace(/\n/g, '<br/>')}</p>`}${signature()}</div>`;

// What a mail looks like on screen. Inbound mails come from strangers: HTML is cleaned, plain text is escaped.
function bodyHtml(m) {
  if (m.body_html && m.body_html.trim() && !(isFlatWrapper(m.body_html) && m.body_text && m.body_text.trim())) return sanitizeEmailHtml(m.body_html);
  const text = readableText(m.body_text || '');
  return text.trim() ? text.split(/\n\s*\n/).filter(Boolean).map(p => `<p style="margin:0 0 14px 0;line-height:1.6;">${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`).join('') : '<p style="color:#888">(No message text)</p>';
}

const Tag = ({ label, kind }) => <span className={`st-tag ${kind || ''}`}><i /><span>{label}</span></span>;
const Strip = ({ items }) => (
  <dl className="st-strip">
    {items.map(([label, value, note, dot]) => <div key={label}><dt>{dot && <i className={`st-dot ${dot}`} />}{label}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}
  </dl>
);
const Empty = ({ title, text }) => <div className="st-empty"><Mail size={26} /><b>{title}</b><p>{text}</p></div>;
const Loading = () => <LoadingBoard label="Loading email workspace" />;

// ---- Overview ---------------------------------------------------------------------------------------------------------------------------
function Overview({ messages, leads, onOpen, onGo, single }) {
  const today = todayInIst();
  const kpi = useMemo(() => computeEmailKpis({ messages, leads }), [messages, leads]);
  const daily = useMemo(() => computeDailyBatches({ messages, leads }), [messages, leads]);
  const days = Array.from({ length: 14 }, (_, i) => { const day = addDays(today, i - 13); return { day, sent: daily.find(d => d.summary_date === day)?.total_sent || 0 }; });
  const top = Math.max(1, ...days.map(d => d.sent));
  const sentToday = days[13].sent;
  const recent = useMemo(() => messages.filter(m => !isOutbound(m) && ['Hot', 'Warm', 'Cold'].includes(m.lead_class)).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6), [messages]);
  return (
    <>
      <section className="st-hero" aria-label="Today">
        <div className="st-hero-main">
          <h2>Today</h2>
          <p>{nf.format(sentToday)} email{sentToday === 1 ? '' : 's'} sent today · {nf.format(kpi.totalSent)} in total</p>
          <div className="st-row"><button type="button" className="st-btn primary" onClick={() => onGo('compose')}><PenLine size={16} />New email</button></div>
        </div>
        <div className="st-hero-chart">
          <h3>Emails sent in the last 14 days</h3>
          <div className="st-cols">{days.map(d => <div key={d.day} className={d.day === today ? 'today' : ''} title={`${dayShort(d.day)}: ${d.sent}`}><b>{d.sent || ''}</b><i style={{ height: `${Math.max(3, (d.sent / top) * 100)}%` }} /><em>{d.day.slice(8)}</em></div>)}</div>
        </div>
      </section>
      <Strip items={[['Sent', nf.format(kpi.totalSent), `${kpi.deliveryRate}% delivered`, 'blue'], ['Replied', nf.format(kpi.totalResponses), `${kpi.responseRate}% of sent`, 'green'], ['Interested', nf.format(kpi.totalHot), `${nf.format(kpi.totalWarm)} warm, ${nf.format(kpi.totalCold)} cold`, 'green'], ['Bounced', nf.format(kpi.totalBounced), `${kpi.bounceRate}% of sent`, 'red'], ['Automated replies', nf.format(kpi.totalAutoReply), null, 'taupe']]} />
      {!single && (
      <section className="st-panel">
        <header><h3>Sequence</h3><p>Emails sent by step</p></header>
        <div className="st-hol" style={{ display: 'flex', flexWrap: 'wrap', gap: 24, padding: 16 }}>
          {[['Main email', kpi.freshSent], ...kpi.followupSent.map((n, i) => [`Follow-up ${i + 1}`, n]), ['Replies by hand', kpi.directReplies]].map(([l, n]) => <div key={l}><div className="st-muted" style={{ fontSize: 12 }}>{l}</div><b style={{ fontSize: 20, fontWeight: 500 }}>{nf.format(n)}</b></div>)}
        </div>
      </section>
      )}
      <section className="st-panel">
        <header><h3>Latest replies</h3><p>Sorted as hot, warm or cold</p></header>
        {recent.length ? recent.map(m => (
          <button key={m.id} type="button" className="mm-mail" onClick={() => onOpen(m)}>
            <span className="st-avatar sm">{initials(m.sender_name || m.sender_email)}</span><span><b style={{ fontWeight: 500 }}>{m.sender_name || m.sender_email}</b> <span className="st-muted">{m.company || ''}</span></span><span className="mm-when">{formatIstTime(m.date)}</span>
            <span className="mm-sub">{m.subject}</span>
          </button>
        )) : <p className="st-hint" style={{ padding: 16 }}>No replies yet</p>}
      </section>
    </>
  );
}

// ---- Analytics --------------------------------------------------------------------------------------------------------------------------
// Every number is counted from the mails that really exist (lib/emailAnalytics.js), for the days picked (India time).
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SUM_KEYS = ['fresh_sent', 'total_followups', 'total_sent', 'bounced', 'automated_reply', 'hot', 'warm', 'cold'];
const followKeys = (depth) => Array.from({ length: depth }, (_, i) => `fu${i + 1}_sent`);
const sumRows = (rows, depth) => [...SUM_KEYS, ...followKeys(depth)].reduce((acc, k) => ({ ...acc, [k]: rows.reduce((n, r) => n + (r[k] || 0), 0) }), {});
const pct = (n, of) => (of > 0 ? `${((n / of) * 100).toFixed(1)}%` : '–');
const fullDay = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${day}T12:00:00+05:30`));
const stagesOf = (depth) => [['Main email', 'fresh_sent', 'The first email'], ...followKeys(depth).map((key, i) => [`Follow-up ${i + 1}`, key, 'Reminder'])];
const dayHead = (depth) => ['Main email', ...followKeys(depth).map((_, i) => `Follow-up ${i + 1}`), 'Follow-ups', 'Sent', 'Bounced', 'Auto reply', 'Hot', 'Warm', 'Cold', 'Delivered', 'Response'];
const cells = (b, depth) => {
  const delivered = Math.max(0, b.total_sent - b.bounced);
  return [b.fresh_sent, ...followKeys(depth).map(key => b[key] || 0), b.total_followups, b.total_sent, b.bounced, b.automated_reply, b.hot, b.warm, b.cold, pct(delivered, b.total_sent), pct(b.hot + b.warm + b.cold, b.total_sent)];
};

function AnalyticsView({ messages, leads, single, todayLoad }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState('both');
  const [month, setMonth] = useState('all');
  const range = useMemo(() => { const a = from || to; if (!a) return null; const b = to || from; return a <= b ? { from: a, to: b } : { from: b, to: a }; }, [from, to]);
  const kpi = useMemo(() => computeEmailKpis({ messages, leads, range }), [messages, leads, range]);
  const days = useMemo(() => computeDailyBatches({ messages, leads, range }), [messages, leads, range]);
  const depth = kpi.followupSent.length;
  // a mailbox without follow-ups has no main/follow-up columns, just Sent and what came back
  const skip = single ? depth + 2 : 0;
  const head = dayHead(depth).slice(skip);
  const cellsOf = (b) => cells(b, depth).slice(skip);
  const monthsList = useMemo(() => {
    const map = new Map();
    for (const d of days) { const k = d.summary_date.slice(0, 7); map.set(k, [...(map.get(k) || []), d]); }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([key, rows]) => ({ key, name: `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`, active: rows.length, ...sumRows(rows, depth) }));
  }, [days, depth]);
  const shownDays = month === 'all' ? days : days.filter(d => d.summary_date.startsWith(month));
  const stagesTotal = kpi.freshSent;
  const download = () => downloadTasksWorkbook(`maria-analytics-${todayInIst()}`, [
    { name: 'Months', title: `Month by month${range ? ` · ${range.from} to ${range.to}` : ''} · India time`, header: ['Month', 'Active days', ...head], rows: monthsList.map(m => [m.name, m.active, ...cellsOf({ ...m, total_followups: m.total_followups })]) },
    { name: 'Days', title: `Day by day${range ? ` · ${range.from} to ${range.to}` : ''} · India time`, header: ['Date', ...head, 'Notes'], rows: days.map(d => [d.summary_date, ...cellsOf(d), d.notes]) }
  ]);
  const table = (head, rows, foot) => (
    <div className="mm-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }}>
      <thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j === 0 ? '' : 'st-muted'} style={j === 0 ? { fontWeight: 500 } : undefined}>{c}</td>)}</tr>)}</tbody>
      {foot && <tfoot><tr>{foot.map((c, j) => <td key={j} style={{ fontWeight: 600, borderTop: '1px solid var(--st-line-2)' }}>{c}</td>)}</tr></tfoot>}
    </table></div>
  );
  const tot = sumRows(days, depth);
  const monthTot = sumRows(monthsList, depth);
  const dayTot = sumRows(shownDays, depth);
  return (
    <>
      {todayLoad && <CampaignToday load={todayLoad} />}
      <div className="st-head-tools" style={{ margin: '0 0 12px' }}>
        <label className="st-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>From <input type="date" className="st-input" value={from} onChange={e => setFrom(e.target.value)} aria-label="From date (leave To empty for one exact day)" /></label>
        <label className="st-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>To <input type="date" className="st-input" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} aria-label="To date" /></label>
        {range && <button type="button" className="st-btn" onClick={() => { setFrom(''); setTo(''); }}>Clear dates</button>}
        <button type="button" className="st-btn" onClick={download} disabled={!days.length}><Download size={16} />Download Excel</button>
      </div>
      <p className="st-hint" style={{ margin: '0 0 12px' }}>{range ? (range.from === range.to ? `Showing ${fullDay(range.from)}` : `Showing ${fullDay(range.from)} to ${fullDay(range.to)}`) : 'Showing all days'} · counted from the mails that really exist</p>
      <Strip items={[['Emails sent', nf.format(kpi.totalSent), single ? `${nf.format(kpi.totalSent)} first emails` : `${nf.format(kpi.freshSent)} main · ${nf.format(kpi.totalFollowups)} follow-ups`, 'blue'], ['Delivered', `${kpi.deliveryRate}%`, `${nf.format(kpi.totalDelivered)} reached the inbox`, 'green'], ['Bounced', nf.format(kpi.totalBounced), `${kpi.bounceRate}% of sent`, 'red'], ['Replied', `${kpi.responseRate}%`, `${nf.format(kpi.totalResponses)} people wrote back`, 'green']]} />
      <Strip items={[['Hot', nf.format(kpi.totalHot), 'visa or hiring intent now', 'green'], ['Warm', nf.format(kpi.totalWarm), 'brochure or price requests', 'blue'], ['Cold', nf.format(kpi.totalCold), 'not interested', 'taupe'], ['Automated replies', nf.format(kpi.totalAutoReply), 'out of office and the like', 'amber'], ['Replies by hand', nf.format(kpi.directReplies), 'sent from this dashboard', 'blue']]} />
      {!single && (
      <section className="st-panel">
        <header><h3>Sequence funnel</h3><p>{nf.format(kpi.freshSent + kpi.totalFollowups)} emails: {nf.format(kpi.freshSent)} main, {nf.format(kpi.totalFollowups)} follow-ups</p></header>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 1, background: 'var(--st-line)' }}>
          {stagesOf(depth).map(([label, key, note], i) => (
            <div key={key} style={{ background: 'var(--st-surface)', padding: 16 }}>
              <div className="st-muted" style={{ fontSize: 12 }}>Step {i + 1} · {note}</div>
              <div style={{ fontWeight: 500, margin: '4px 0' }}>{label}</div>
              <div style={{ fontSize: 24, lineHeight: '32px', fontWeight: 500 }}>{nf.format(tot[key])}</div>
              <div className="st-muted" style={{ fontSize: 12 }}>{i === 0 ? 'the first email to each contact' : `${pct(tot[key], stagesTotal)} of the main emails`}</div>
            </div>
          ))}
        </div>
      </section>
      )}
      <div className="st-chips" role="group" aria-label="Report">
        {[['both', 'Months and days'], ['month', 'Month by month'], ['day', 'Day by day']].map(([k, l]) => <button key={k} type="button" className="st-chip" aria-pressed={report === k} onClick={() => setReport(k)}>{l}</button>)}
        {report !== 'month' && <select className="st-input" style={{ width: 'auto' }} value={month} onChange={e => setMonth(e.target.value)} aria-label="Month">
          <option value="all">All months</option>{monthsList.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}
        </select>}
      </div>
      {(report === 'both' || report === 'month') && (
        <section className="st-panel">
          <header><h3>Month by month</h3><p>{monthsList.length} month{monthsList.length === 1 ? '' : 's'}</p></header>
          {!monthsList.length ? <p className="st-hint" style={{ padding: 16 }}>No emails in these days</p> : table(['Month', 'Active days', ...head, ''],
            monthsList.map(m => [m.name, m.active, ...cellsOf(m), <button key="d" type="button" className="st-btn sm" onClick={() => { setMonth(m.key); if (report === 'month') setReport('both'); }}>{month === m.key ? 'Showing days' : 'View days'}</button>]),
            ['Total', monthsList.reduce((n, m) => n + m.active, 0), ...cellsOf(monthTot), ''])}
        </section>
      )}
      {(report === 'both' || report === 'day') && (
        <section className="st-panel">
          <header><h3>Day by day</h3><p>{shownDays.length} day{shownDays.length === 1 ? '' : 's'}{month !== 'all' ? ` in ${monthsList.find(m => m.key === month)?.name || month}` : ''}</p></header>
          {!shownDays.length ? <p className="st-hint" style={{ padding: 16 }}>No emails on these days</p> : table(['Date', ...head, 'Notes'],
            shownDays.map(d => [fullDay(d.summary_date), ...cellsOf(d), d.notes]),
            ['Total', ...cellsOf(dayTot), ''])}
        </section>
      )}
    </>
  );
}

// ---- Inbox ------------------------------------------------------------------------------------------------------------------------------
const FOLDERS = [
  ['inbox', 'Inbox', m => !isOutbound(m) && m.folder !== 'bounced' && m.folder !== 'auto_reply' && m.folder !== 'deleted'],
  ['sent', 'Sent', m => isOutbound(m) && m.folder !== 'deleted'],
  ['hot', 'Hot', m => m.lead_class === 'Hot' && !isOutbound(m)],
  ['warm', 'Warm', m => m.lead_class === 'Warm' && !isOutbound(m)],
  ['cold', 'Cold', m => m.lead_class === 'Cold' && !isOutbound(m)],
  ['bounced', 'Bounced', m => m.folder === 'bounced'],
  ['auto_reply', 'Automated', m => m.folder === 'auto_reply']
];

// Attach files to the email being written: up to MAX_FILES files, 3 MB together, no programs or scripts. `files` = [{ name, type, size, data }].
function AttachFiles({ files, onChange, disabled }) {
  const [error, setError] = useState('');
  const pick = async (e) => {
    const chosen = [...e.target.files];
    e.target.value = '';
    if (!chosen.length) return;
    const next = [...files, ...chosen.map(f => ({ name: f.name, size: f.size }))];
    const problem = attachmentProblem(next);
    if (problem) { setError(problem); return; }
    try { const read = await Promise.all(chosen.map(readAttachment)); setError(''); onChange([...files, ...read]); } catch (err) { setError(err.message); }
  };
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="mm-files">
        <label className="st-btn" style={{ cursor: disabled ? 'default' : 'pointer' }}>
          <Paperclip size={16} />Attach files
          <input type="file" multiple hidden disabled={disabled || files.length >= MAX_FILES} onChange={pick} aria-label="Attach files" />
        </label>
        {files.map((f, i) => (
          <span key={`${f.name}-${i}`} className="mm-file">{f.name} <span className="st-muted">{sizeText(f.size)}</span>
            <button type="button" aria-label={`Remove ${f.name}`} disabled={disabled} onClick={() => onChange(files.filter((_, j) => j !== i))}><X size={14} /></button>
          </span>
        ))}
      </div>
      {error ? <p role="alert" className="st-alert" style={{ margin: 0 }}>{error}</p> : <p className="st-hint" style={{ margin: 0 }}>Up to {MAX_FILES} files, 3 MB together</p>}
    </div>
  );
}

// The files that went with a sent message (their names and sizes are kept; the files themselves are not).
const Attached = ({ mail }) => (Array.isArray(mail.headers?.attachments) && mail.headers.attachments.length > 0
  ? <p className="st-hint" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0 0' }}><Paperclip size={14} />{mail.headers.attachments.map(a => `${a.name}${a.size ? ` (${sizeText(a.size)})` : ''}`).join(', ')}</p>
  : null);

function MailDrawer({ mail, all, onClose, onChanged, onSent, deferBodies }) {
  const inbound = !isOutbound(mail);
  const thread = useMemo(() => all.filter(m => m.thread_id && m.thread_id === mail.thread_id && m.id !== mail.id).sort((a, b) => String(a.date).localeCompare(String(b.date))), [all, mail]);
  const missingBodyIds = useMemo(() => deferBodies ? [mail, ...thread].filter(message => !Object.hasOwn(message, 'body_html')).map(message => message.id).join(',') : '', [deferBodies, mail, thread]);
  const [bodies, setBodies] = useState({});
  const [bodyError, setBodyError] = useState('');
  const [bodyRetry, setBodyRetry] = useState(0);
  useEffect(() => {
    if (!missingBodyIds) return;
    let live = true;
    setBodyError('');
    fetchEmailBodies(missingBodyIds.split(','))
      .then(rows => { if (live) setBodies(Object.fromEntries(rows.map(row => [row.id, row]))); })
      .catch(() => { if (live) setBodyError('Could not load the full message.'); });
    return () => { live = false; };
  }, [missingBodyIds, bodyRetry]);
  const htmlOf = message => bodyHtml(bodies[message.id] ? enrichEmailMessage({ ...message, ...bodies[message.id] }) : message);
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState('');
  const [replyHtml, setReplyHtml] = useState('');
  const [files, setFiles] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc); }, [onClose]);
  const to = inbound ? mail.sender_email : mail.recipient_email;
  const toName = inbound ? mail.sender_name : mail.recipient_name;
  const run = async (fn, done) => { setBusy(true); setMsg(''); try { await fn(); if (done) done(); } catch (e) { setMsg(e.message); } setBusy(false); };
  const send = () => run(async () => {
    const subject = /^re:/i.test(mail.subject || '') ? mail.subject : `Re: ${mail.subject || ''}`;
    const sent = await sendEmailReply({ threadId: mail.thread_id, recipientEmail: String(to).toLowerCase(), recipientName: toName || to, subject, bodyHtml: letter(text, replyHtml), bodyText: text, leadClass: mail.lead_class || 'Neutral', company: mail.company || '', contactName: toName || '', inReplyTo: mail.message_id || mail.id, sequenceStage: 'Direct Reply', attachments: files });
    onSent(sent); setText(''); setReplyHtml(''); setFiles([]); setReplying(false); setMsg(`Sent to ${to}`);
  });
  const classify = (cls) => run(async () => { await updateMessageClassification(mail.id, cls, `Sorted as ${cls} by ${nameOf()}`); onChanged({ ...mail, lead_class: cls }); });
  const read = (isRead) => run(async () => { await markEmailReadStatus(mail.id, isRead, mail.thread_id); onChanged({ ...mail, is_read: isRead }); });
  const remove = () => run(async () => { await deleteEmailMessage(mail.id); onChanged({ ...mail, folder: 'deleted' }, true); }, onClose);
  return (
    <div className="st-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="st-drawer" role="dialog" aria-modal="true" aria-label={mail.subject || 'Email'} style={{ width: 'min(760px, 100vw)' }}>
        <div className="st-d-head">
          <span className="st-avatar lg">{initials(toName || to)}</span>
          <div style={{ minWidth: 0, flex: 1 }}><h2>{mail.subject || '(No subject)'}</h2><div className="st-phone">{inbound ? 'From' : 'To'} {toName ? `${toName} · ` : ''}{to} · {formatIstTime(mail.date)}</div></div>
          <button type="button" className="st-btn icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="st-d-body">
          {inbound && (
            <section className="st-sec"><h3>Sort this reply</h3>
              <div className="mm-split">{['Hot', 'Warm', 'Cold', 'Neutral'].map(c => <button key={c} type="button" className={`st-chip`} aria-pressed={(mail.lead_class || 'Neutral') === c} disabled={busy} onClick={() => classify(c)}>{c}</button>)}</div>
            </section>
          )}
          <section className="st-sec"><h3>Message</h3><div className="mm-body" dangerouslySetInnerHTML={{ __html: htmlOf(mail) }} /><Attached mail={mail} /></section>
          {missingBodyIds && !bodyError && !Object.keys(bodies).length && <p className="st-hint" role="status">Loading full messages…</p>}
          {bodyError && <p className="st-hint" role="alert">{bodyError} <button type="button" className="st-btn sm" onClick={() => setBodyRetry(n => n + 1)}>Retry</button></p>}
          {thread.length > 0 && (
            <section className="st-sec"><h3>Earlier in this conversation</h3>
              <div className="mm-thread">{thread.map(m => <div key={m.id} className="mm-body" style={{ maxHeight: 200 }}><div className="st-muted" style={{ fontSize: 12, marginBottom: 8 }}>{isOutbound(m) ? `${nameOf()} sent` : `${m.sender_name || m.sender_email} wrote`} · {formatIstTime(m.date)}</div><div dangerouslySetInnerHTML={{ __html: htmlOf(m) }} /></div>)}</div>
            </section>
          )}
          {replying && (
            <section className="st-sec"><h3>Reply to {to}</h3>
              <EmailWritingEditor label="Reply" html={replyHtml} disabled={busy} onChange={(html, value) => { setReplyHtml(html); setText(value); }} />
              <div style={{ marginTop: 8 }}><AttachFiles files={files} onChange={setFiles} disabled={busy} /></div>
            </section>
          )}
          {msg && <p role="status" className="st-hint">{msg}</p>}
        </div>
        <div className="st-d-foot">
          <button type="button" className="st-btn" disabled={busy} onClick={remove}><Trash2 size={16} />Delete</button>
          <button type="button" className="st-btn" disabled={busy} onClick={() => read(!mail.is_read)}>{mail.is_read ? 'Mark unread' : 'Mark read'}</button>
          {!replying ? <button type="button" className="st-btn primary" onClick={() => setReplying(true)}>Reply</button> : <button type="button" className="st-btn primary" disabled={busy || !text.trim()} onClick={send}>Send reply</button>}
        </div>
      </aside>
    </div>
  );
}

function InboxView({ messages, setMessages, open, setOpen, deferBodies }) {
  const [folder, setFolder] = useState('inbox');
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(false);
  const def = FOLDERS.find(f => f[0] === folder);
  const counts = useMemo(() => Object.fromEntries(FOLDERS.map(f => [f[0], messages.filter(f[2]).length])), [messages]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return messages.filter(def[2]).filter(m => !unread || !m.is_read)
      .filter(m => !needle || `${m.sender_email} ${m.sender_name || ''} ${m.recipient_email || ''} ${m.subject || ''} ${m.company || ''}`.toLowerCase().includes(needle))
      .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 300);
  }, [messages, def, q, unread]);
  const download = () => downloadTasksWorkbook(`maria-${folder}-${todayInIst()}`, [{ name: def[1], title: `${def[1]} · ${todayInIst()} · India time`, header: ['When', 'From', 'To', 'Subject', 'Class'], rows: rows.map(m => [formatIstTime(m.date), m.sender_email || '', m.recipient_email || '', m.subject || '', m.lead_class || '']) }]);
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 12px' }}>
        <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, subject" aria-label="Search" /></label>
        <button type="button" className="st-chip" aria-pressed={unread} onClick={() => setUnread(u => !u)}>Unread only</button>
        <button type="button" className="st-btn" onClick={download} disabled={!rows.length}><Download size={16} />Download Excel</button>
      </div>
      <div className="st-chips" role="group" aria-label="Folder">
        {FOLDERS.map(([k, l]) => <button key={k} type="button" className="st-chip" aria-pressed={folder === k} onClick={() => setFolder(k)}>{l}<small>{nf.format(counts[k])}</small></button>)}
      </div>
      <div className="st-listwrap">
        {!rows.length ? <Empty title={q ? 'Nothing matches your search' : 'Nothing here'} text={q ? 'Try another name or subject' : 'New mail shows up here by itself'} /> : rows.map(m => {
          const person = isOutbound(m) ? m.recipient_name || m.recipient_email : m.sender_name || m.sender_email;
          return (
            <button key={m.id} type="button" className={`mm-mail ${m.is_read ? '' : 'unread'}`} onClick={() => setOpen(m)}>
              <span className="st-avatar sm">{initials(person)}</span>
              <span><b style={{ fontWeight: m.is_read ? 400 : 600 }}>{person}</b> {m.lead_class && CLASS_TONE[m.lead_class] !== undefined && <Tag label={m.lead_class} kind={CLASS_TONE[m.lead_class]} />}</span>
              <span className="mm-when">{formatIstTime(m.date)}</span>
              <span className="mm-sub">{m.subject}</span>
            </button>
          );
        })}
      </div>
      {open && <MailDrawer key={open.id} mail={open} all={messages} deferBodies={deferBodies} onClose={() => setOpen(null)}
        onChanged={(m, gone) => { setMessages(list => list.map(x => (x.id === m.id ? { ...x, ...m } : x))); if (!gone) setOpen(m); }}
        onSent={(sent) => setMessages(list => [sent, ...list])} />}
    </>
  );
}

// ---- Contacts ---------------------------------------------------------------------------------------------------------------------------
const stepsSent = (l) => (l.main_sent_date ? 1 : 0) + (l.followups_sent ?? [l.followup_1_sent_date, l.followup_2_sent_date, l.followup_3_sent_date, l.followup_4_sent_date].filter(Boolean).length) || (l.followup_sent_date ? 1 : 0);
const leadState = (l) => (/bounc|invalid/i.test(l.status) ? 'Bounced' : /respond/i.test(l.status) || l.responded_date ? 'Replied' : l.completed ? 'Finished' : l.main_sent_date ? 'In sequence' : 'Waiting');
const STATE_TONE = { Bounced: 'red', Replied: 'green', Finished: '', 'In sequence': 'blue', Waiting: '' };

function ContactsView({ leads }) {
  const [state, setState] = useState('all');
  const [q, setQ] = useState('');
  const withState = useMemo(() => leads.map(l => ({ ...l, state: leadState(l), steps: stepsSent(l) })), [leads]);
  const states = ['Waiting', 'In sequence', 'Replied', 'Bounced', 'Finished'];
  const counts = Object.fromEntries(states.map(s => [s, withState.filter(l => l.state === s).length]));
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return withState.filter(l => state === 'all' || l.state === state).filter(l => !needle || `${l.email} ${l.contact_name} ${l.company}`.toLowerCase().includes(needle));
  }, [withState, state, q]);
  const download = () => downloadTasksWorkbook(`maria-contacts-${todayInIst()}`, [{ name: 'Contacts', title: `Contacts · ${state === 'all' ? 'all' : state} · ${todayInIst()} · India time`, header: ['Email', 'Name', 'Company', 'Role', 'State', 'Status', 'Emails sent', 'Main email', 'Reply type', 'Class'], rows: rows.map(l => [l.email, l.contact_name, l.company, l.role, l.state, l.status, l.steps, l.main_sent_date || '', l.reply_type || '', l.lead_class || '']) }]);
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 12px' }}>
        <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search email, name, company" aria-label="Search" /></label>
        <button type="button" className="st-btn" onClick={download} disabled={!rows.length}><Download size={16} />Download Excel</button>
      </div>
      <div className="st-chips" role="group" aria-label="State">
        {[['all', 'All', withState.length], ...states.map(s => [s, s, counts[s]])].map(([k, l, n]) => <button key={k} type="button" className="st-chip" aria-pressed={state === k} onClick={() => setState(k)}>{l}<small>{nf.format(n)}</small></button>)}
      </div>
      <div className="st-listwrap">
        {!rows.length ? <Empty title="No contacts here" text="Contacts come from the email sheet" /> : (
          <div className="mm-scroll">
            <table className="st-table">
              <thead><tr><th>Contact</th><th>Company</th><th>State</th><th>Emails sent</th><th>Main email</th><th>Reply</th></tr></thead>
              <tbody>{rows.slice(0, 500).map(l => (
                <tr key={l.id}>
                  <td><div className="st-who"><span className="st-avatar sm">{initials(l.contact_name || l.email)}</span><div><b>{l.contact_name || l.email}</b><span>{l.contact_name ? l.email : ''}</span></div></div></td>
                  <td><div className="st-two"><b>{l.company || '–'}</b><span>{l.role || ''}</span></div></td>
                  <td><Tag label={l.state} kind={STATE_TONE[l.state]} /></td>
                  <td>{l.steps}</td>
                  <td className="st-muted">{l.main_sent_date ? formatIstTime(l.main_sent_date) : '–'}</td>
                  <td>{l.lead_class && l.state === 'Replied' ? <Tag label={l.lead_class} kind={CLASS_TONE[l.lead_class]} /> : <span className="st-muted">–</span>}</td>
                </tr>
              ))}</tbody>
            </table>
            {rows.length > 500 && <div className="st-more"><span className="st-hint">Showing 500 of {nf.format(rows.length)}. Search to narrow it down</span></div>}
          </div>
        )}
      </div>
    </>
  );
}

// ---- Compose ----------------------------------------------------------------------------------------------------------------------------
function ComposeView({ onSent }) {
  const [form, setForm] = useState({ to: '', company: '', subject: '', body: '', bodyHtml: '' });
  const [files, setFiles] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const to = (form.to.match(/<([^>]+)>/) ? form.to.match(/<([^>]+)>/)[1] : form.to).trim().toLowerCase();
  const ok = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(to) && form.subject.trim() && form.body.trim() && !attachmentProblem(files);
  const send = async () => {
    setBusy(true); setMsg('');
    try {
      const sent = await composeNewEmail({ recipientEmail: to, recipientName: to.split('@')[0], subject: form.subject.trim(), bodyHtml: letter(form.body, form.bodyHtml), bodyText: form.body, company: form.company.trim(), attachments: files });
      onSent(sent); setForm({ to: '', company: '', subject: '', body: '', bodyHtml: '' }); setFiles([]); setMsg(`Sent to ${to}`);
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="mm-form">
      <label className="st-label">To <input className="st-input" type="email" value={form.to} onChange={set('to')} placeholder="name@company.com.au" /></label>
      <label className="st-label">Company <input className="st-input" value={form.company} onChange={set('company')} /></label>
      <label className="st-label">Subject <input className="st-input" value={form.subject} onChange={set('subject')} /></label>
      <EmailWritingEditor html={form.bodyHtml} disabled={busy} onChange={(bodyHtml, body) => setForm(previous => ({ ...previous, body, bodyHtml }))} />
      <AttachFiles files={files} onChange={setFiles} disabled={busy} />
      <div className="st-row"><button type="button" className="st-btn primary" disabled={!ok || busy} onClick={send}>Send email</button>{msg && <span role="status" className="st-hint">{msg}</span>}</div>
    </div>
  );
}

// ---- The screen -------------------------------------------------------------------------------------------------------------------------
const VIEWS = [['overview', 'Overview', LayoutDashboard], ['analytics', 'Analytics', BarChart3], ['inbox', 'Inbox', Inbox], ['contacts', 'Contacts', Users], ['compose', 'New email', PenLine], ['sheet', 'Sheet', Table2]];
const SUB = { gaps: 'Set the delay between automatic emails for each sector', custom: 'Send any first email or follow-up now or on a date, and set the follow-up gaps · India time', delivery: 'Delivery status, recipient checks and worker errors', connection: 'SMTP and IMAP settings for the Orbit worker', automation: 'Sending schedule and daily limits', drafts: 'Sectors, their emails and versions, the footer, and a preview', overview: 'Sends, replies and where the campaign stands · India time', analytics: 'Month by month and day by day · India time', inbox: 'Replies and sent mail', contacts: 'Everyone in the email campaign', compose: 'Write one email', sheet: 'The contact lists: paste rows copied from Excel or Google Sheets with Add rows' };

// The contact lists of a cold-email mailbox, with a tab for every sector added on the Drafts page.
function OutreachSheets({ mailbox, member, initialSheet, onBack, onLogout }) {
  const [found, setFound] = useState(null);
  useEffect(() => {
    let off = false;
    // a removed sector has no tab; restoring it on the Drafts page brings the tab back
    const read = (value) => {
      const lists = outreachLists(mailbox, value);
      return {
        sectors: lists.filter(l => l.custom && !l.archived).map(l => ({ table_name: l.table, label: l.label })),
        removed: lists.filter(l => l.archived).map(l => l.table)
      };
    };
    // Asked up to 3 times: one failed read used to show the sheet with no sector tabs.
    const attempt = (n) => Promise.resolve()
      .then(() => getDb().from('app_settings').select('value').eq('key', OUTREACH_MAILBOX[mailbox].draftsKey).maybeSingle())
      .then(({ data, error }) => { if (error) throw error; if (!off) setFound(read(data?.value ? JSON.parse(data.value) : null)); })
      .catch(() => {
        if (off) return;
        if (n < 3) setTimeout(() => attempt(n + 1), 1500 * n);
        else setFound({ sectors: [], removed: [], failed: true });
      });
    attempt(1);
    return () => { off = true; };
  }, [mailbox]);
  if (!found) return <Loading />;
  const { sectors, removed, failed } = found;
  const tables = sectors.map(s => s.table_name);
  return (
    <Suspense fallback={<Loading />}>
      {failed && <div role="alert" style={{ padding: '8px 12px', marginBottom: 8, borderRadius: 8, fontSize: 13, background: 'var(--wa-header-bg)', color: 'var(--wa-text-primary)' }}>Could not load the sectors added on the Drafts page, so their tabs are missing. Refresh the page to try again.</div>}
      <div style={{ height: 'calc(100vh - 140px)', minHeight: 400 }}>
        <AtsSheetWorkspace key={mailbox} outreach={mailbox} embedded member={member} allowedTables={[...OUTREACH_MAILBOX[mailbox].sheets, ...tables].filter(t => !removed.includes(t))} extraSheets={sectors} initialSheet={initialSheet}
          addableTables={[...emailAddableTables(member), ...(['email_lead', 'custom'].includes(member?.role) ? tables : [])]} onSwitchPortal={onBack} onLogout={onLogout} />
      </div>
    </Suspense>
  );
}

// outreach: the cold-email mailbox this screen belongs to ('maria' | 'sales'): adds the Drafts page and the list sheets.
export default function EmailDashboard({ member, onSwitchPortal, onLogout, mailbox = '', account = null, sheetUrl = '', extras = [], hide = [], single = false, outreach = '' }) {
  setMailbox(mailbox, account); // before any load below reads the mailbox's tables
  const openEmailContacts = outreach === 'maria' && new URLSearchParams(window.location.search).get('sheet') === 'email_contacts';
  const [view, setView] = useState(openEmailContacts ? 'sheet' : 'overview');
  const readOnly = Boolean(member?.recruiterDemo);
  const [messages, setMessages] = useState(null);
  const pendingSent = useRef([]);
  const [leads, setLeads] = useState(null);
  // Today's and all-time numbers per step: Maria and sales@ from their mail worker, Deeksha's first emails from the queue.
  const todayLoad = useCallback(() => (outreach ? outreachCustom(outreach, 'customToday').then(fromWorker) : autoMailToday().then(fromAutoMail)), [outreach]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const needsMessages = ['overview', 'analytics', 'inbox'].includes(view);
  const needsLeads = ['overview', 'analytics', 'contacts'].includes(view);
  const loaded = useRef({});
  useEffect(() => {
    const start = (key, needed, request, save) => {
      if (!needed || loaded.current[key]) return;
      loaded.current[key] = request().then(save).catch(e => setError(e.message));
    };
    start('messages', needsMessages, () => fetchEmailMessages('all', { deferBodies: Boolean(outreach) }), results => {
      const ids = new Set(results.map(row => row.id));
      const sent = pendingSent.current.filter(message => !ids.has(message.id));
      pendingSent.current = [];
      setMessages([...sent, ...results]);
    });
    start('leads', needsLeads, fetchEmailLeads, setLeads);
  }, [needsMessages, needsLeads, outreach]);
  const go = (v, m) => { setView(v); if (m) setOpen(m); };
  const unread = messages ? messages.filter(m => !isOutbound(m) && !m.is_read && m.folder !== 'deleted').length : 0;
  return (
    <div className="st maria">
      <style>{TASKS_CSS}{MARIA_CSS}</style>
      <nav className="st-side" aria-label="Email">
        <div className="st-brand"><span className="st-mark"><Mail size={20} /></span><div><b>Email</b><span>{nameOf()}</span></div></div>
        <div className="st-group">
          <div className="st-group-title">Campaign</div>
          {[...(outreach ? [['drafts', 'Drafts', FileText], ['delivery', 'Mail operations', BarChart3], ['automation', 'Automation settings', Settings], ['gaps', 'Follow-up gaps', CalendarClock], ['custom', 'Custom engine', Send], ...(!readOnly && member?.role === 'admin' ? [['connection', 'Mailbox connection', Settings]] : [])] : []), ...VIEWS.filter(v => !hide.includes(v[0]) && !(readOnly && v[0] === 'compose')), ...extras.map(x => [x.key, x.label, x.icon])].map(([key, label, Icon]) => <button key={key} type="button" className="st-nav" aria-current={view === key} onClick={() => setView(key)}><Icon size={16} />{label}{key === 'inbox' && unread > 0 && <small style={{ marginLeft: 'auto' }}>{nf.format(unread)}</small>}</button>)}
        </div>
        <div className="st-side-foot">
          <div className="st-me"><span className="st-avatar sm">{initials(member?.name || nameOf())}</span><div><b>{member?.name || nameOf()}</b><span>{member?.role === 'admin' ? 'Admin' : 'Email'}</span></div></div>
          {onSwitchPortal && <button type="button" className="st-nav" onClick={onSwitchPortal}><ArrowLeft size={16} />Portals</button>}
          {onLogout && <button type="button" className="st-nav" onClick={onLogout}><LogOut size={16} />Sign out</button>}
        </div>
      </nav>
      <main className="st-main">
        <header className="st-head"><div><h1>{(extras.find(x => x.key === view)?.title) || (view === 'gaps' ? 'Follow-up gaps' : view === 'drafts' ? 'Drafts' : view === 'automation' ? 'Automation settings' : view === 'connection' ? 'Mailbox connection' : view === 'custom' ? 'Custom engine' : view === 'delivery' ? 'Mail operations' : VIEWS.find(v => v[0] === view)?.[1])}</h1><p>{extras.find(x => x.key === view)?.sub || SUB[view]}</p></div></header>
        {error && <p role="alert" className="st-alert">{error}</p>}
        {extras.find(x => x.key === view) ? extras.find(x => x.key === view).node : view === 'drafts' && outreach ? (
          <Suspense fallback={<Loading />}><OutreachDrafts mailbox={outreach} /></Suspense>
        ) : view === 'delivery' && outreach ? (
          <Suspense fallback={<Loading />}><OutreachDeliveryHistory key={outreach} mailbox={outreach} admin={!readOnly && member?.role === 'admin'} /></Suspense>
        ) : view === 'gaps' && outreach ? (
          <Suspense fallback={<Loading />}><OutreachFollowupGaps key={outreach} mailbox={outreach} readOnly={readOnly} /></Suspense>
        ) : view === 'automation' && outreach ? (
          <Suspense fallback={<Loading />}><OutreachAutomation mailbox={outreach} readOnly={readOnly} /></Suspense>
        ) : view === 'custom' && outreach ? (
          <Suspense fallback={<Loading />}><OutreachCustomEngine key={outreach} mailbox={outreach} readOnly={readOnly} /></Suspense>
        ) : view === 'connection' && outreach && member?.role === 'admin' ? (
          <Suspense fallback={<Loading />}><OutreachMailboxConnection key={outreach} mailbox={outreach} /></Suspense>
        ) : view === 'sheet' && outreach ? (
          <OutreachSheets key={outreach} mailbox={outreach} member={member} initialSheet={openEmailContacts ? 'email_contacts' : undefined} onBack={() => setView('overview')} onLogout={onLogout} />
        ) : view === 'sheet' && mailbox ? (
          <div style={{ maxWidth: 640 }}>
            <p style={{ margin: '0 0 16px', color: 'var(--st-ink-2)', lineHeight: '24px' }}>The contacts of this mailbox live in a Google Sheet with the tabs Sheet6 (everyone, with the automation columns), Contact Pool (paste new contacts here), Completed Contact and Summary. New rows are picked up every few minutes, and the automation writes the status back into the same rows.</p>
            {sheetUrl && <a className="st-btn primary" href={sheetUrl} target="_blank" rel="noopener noreferrer"><Table2 size={16} />Open the Google Sheet</a>}
          </div>
        ) : view === 'sheet' ? (
          <Suspense fallback={<Loading />}><div style={{ height: 'calc(100vh - 140px)', minHeight: 400 }}><AtsSheetWorkspace embedded member={member} allowedTables={OUTREACH_MAILBOX.maria.sheets} addableTables={emailAddableTables(member)} onSwitchPortal={() => setView('overview')} onLogout={onLogout} /></div></Suspense>
        ) : (
          <LoadingProgress loading={Boolean((needsMessages && !messages) || (needsLeads && !leads))} failed={Boolean(error)} label="Loading mailbox">
            {view === 'overview' && messages && leads && <Overview messages={messages} leads={leads} onOpen={(m) => go('inbox', m)} onGo={setView} single={single} />}
            {view === 'analytics' && messages && leads && <AnalyticsView messages={messages} leads={leads} single={single} todayLoad={outreach || single ? todayLoad : null} />}
            {view === 'inbox' && messages && <InboxView deferBodies={Boolean(outreach)} messages={messages} setMessages={setMessages} open={open} setOpen={setOpen} />}
            {view === 'contacts' && leads && <ContactsView leads={leads} />}
            {view === 'compose' && <ComposeView onSent={(m) => { if (messages) setMessages(list => [m, ...list]); else pendingSent.current.unshift(m); }} />}
          </LoadingProgress>
        )}
      </main>
    </div>
  );
}
