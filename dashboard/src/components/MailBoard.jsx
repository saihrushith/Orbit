import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, FileText, Inbox, LayoutDashboard, LogOut, Mail, MailOpen, Play, Search, SlidersHorizontal, Users, X } from 'lucide-react';
import { mailAddContacts, mailContacts, mailInbox, mailOverview, mailSaveTemplate, mailSetContact, mailSettings, mailTemplates } from '../lib/atsClient';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { CLASS_LABELS, MAX_EMAILS, STATUS_LABELS, parseContacts, renderTemplate, stepName, unknownFields } from '../lib/mailRules';
import { formatIstTime } from '../lib/phoneCopy';
import { downloadTasksWorkbook } from '../lib/tasksXlsx';
import { TASKS_CSS } from './tasksStyles';

// The Outlook-style mailbox (folders, threads, compose, analytics) is the same screen as the office one, pointed at Deeksha's tables.
const OutlookEmailWorkspace = lazy(() => import('./OutlookEmailWorkspace'));

// The automation pages are drawn in the Outlook look (blue accent, Segoe type, square corners) so the portal is one style.
const OUTLOOK_SKIN = `
.st.mail-embed{--st-bg:#faf9f8;--st-surface:#fff;--st-hover:#f3f2f1;--st-raised:#edebe9;--st-line:#e1dfdd;--st-line-2:#c8c6c4;--st-ink:#323130;--st-ink-2:#605e5c;--st-ink-3:#8a8886;
  --st-accent:#0078d4;--st-accent-ink:#106ebe;--st-accent-soft:rgba(0,120,212,.1);--st-green:#107c10;--st-blue:#0078d4;font-family:'Segoe UI',system-ui,sans-serif}
.st.mail-embed .st-btn,.st.mail-embed .st-nav,.st.mail-embed .st-input{border-radius:4px}
.st.mail-embed .st-hero{background:#0f3d6b}
`;

// The email automation of one mailbox (Deeksha's). Overview, Contacts, Drafts, Replies and Settings. The sending itself is the n8n workflow.
// Same look as the Sales team portal (tasksStyles.js); the few extra styles are below.
const MAIL_CSS = `
.mail-drafts{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px;align-items:start}
.mail-list{display:grid;gap:2px}
.mail-editor{display:grid;gap:12px}
.mail-editor textarea.st-input{min-height:280px;font-family:var(--st-mono);font-size:13px}
.mail-preview{margin:0;padding:16px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);white-space:pre-wrap;font-size:14px;line-height:22px}
.mail-preview b{display:block;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid var(--st-line);font-weight:500}
.mail-scroll{overflow-x:auto}
.mail-add{display:grid;gap:8px;margin:0 0 16px;padding:16px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface)}
.mail-add textarea.st-input{min-height:120px;font-family:var(--st-mono);font-size:13px}
.mail-notice{margin:0 0 20px;padding:12px 16px;border:1px solid rgba(138,90,14,.3);border-radius:12px;background:rgba(210,154,46,.1);color:#6b4608}
@media (max-width:900px){.mail-drafts{grid-template-columns:1fr}}
`;
const nf = new Intl.NumberFormat('en-IN');
const dayShort = (day) => (day ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00+05:30`)) : '–');
const dayFull = (day) => (day ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00+05:30`)) : '–');
const tone = { queued: '', active: 'blue', replied: 'green', bounced: 'red', unsubscribed: 'amber', completed: '', invalid: 'red' };
const classTone = { hot: 'green', warm: 'blue', cold: '', auto: '', unsubscribe: 'amber', bounce: 'red' };
const SAMPLE = { name: 'Asha Rao', company: 'Acme Pty', role: 'Director' };
const initials = (v) => (String(v || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();

const Tag = ({ label, kind }) => <span className={`st-tag ${kind || ''}`}><i /><span>{label}</span></span>;
const Strip = ({ items }) => (
  <dl className="st-strip">
    {items.map(([label, value, note, dot]) => <div key={label}><dt>{dot && <i className={`st-dot ${dot}`} />}{label}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}
  </dl>
);
const Empty = ({ title, text }) => <div className="st-empty"><Mail size={26} /><b>{title}</b><p>{text}</p></div>;

// ---- Overview --------------------------------------------------------------------------------------------------------------------------
function Overview({ data, onGo }) {
  const { account, counts, daily, sentToday, cap, ready, hot, replyClasses } = data;
  const left = Math.max(0, cap - sentToday);
  const pct = cap ? Math.min(100, Math.round((sentToday / cap) * 100)) : 0;
  const days = Array.from({ length: 14 }, (_, i) => { const day = addDays(data.today, i - 13); return { day, sent: daily.find(d => d.day === day)?.sent || 0 }; });
  const top = Math.max(1, ...days.map(d => d.sent));
  const mainReady = ready.includes(0);
  const notice = !mainReady ? ['Write the main email in Drafts and switch it on', 'drafts'] : account.paused ? ['Sending is paused. Switch it on in Settings when the mailbox is connected', 'settings'] : !account.connected_at ? ['The mailbox is not connected yet. Add the SMTP and IMAP credentials in n8n', 'settings'] : null;
  return (
    <>
      {notice && <p className="mail-notice" role="status">{notice[0]}. <button type="button" className="st-btn sm" onClick={() => onGo(notice[1])}>Open</button></p>}
      <section className="st-hero" aria-label="Today">
        <div className="st-hero-main">
          <h2>Today</h2>
          <p>{account.paused ? 'Sending is paused' : `${nf.format(sentToday)} sent of ${nf.format(cap)} allowed today, next send at ${account.send_time} IST on the next working day`}</p>
          <div>
            <div className="st-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Sent today"><i style={{ width: `${pct}%` }} /></div>
            <div className="st-progress-meta"><span>{nf.format(sentToday)} sent</span><span>{nf.format(left)} left today</span></div>
          </div>
          <div className="st-row"><button type="button" className="st-btn primary" onClick={() => onGo('contacts')}><Play size={16} />Add contacts</button></div>
        </div>
        <div className="st-hero-chart">
          <h3>Emails sent in the last 14 days</h3>
          <div className="st-cols">{days.map(d => <div key={d.day} className={d.day === data.today ? 'today' : ''} title={`${dayFull(d.day)}: ${d.sent}`}><b>{d.sent || ''}</b><i style={{ height: `${Math.max(3, (d.sent / top) * 100)}%` }} /><em>{d.day.slice(8)}</em></div>)}</div>
        </div>
      </section>
      <Strip items={[['Waiting', nf.format(counts.queued), 'not mailed yet', 'taupe'], ['In sequence', nf.format(counts.active), null, 'blue'], ['Replied', nf.format(counts.replied), `${replyClasses.hot || 0} interested`, 'green'], ['Bounced', nf.format(counts.bounced + counts.invalid), null, 'red'], ['Unsubscribed', nf.format(counts.unsubscribed), null, 'amber']]} />
      <section className="st-panel">
        <header><h3>Interested replies</h3><p>Last 30 days</p></header>
        {hot.length ? hot.map((h, i) => (
          <div key={i} className="st-hol"><span style={{ padding: '0 16px' }}><b style={{ fontWeight: 500 }}>{h.contact?.name || h.contact?.email || 'Unknown'}</b> <span className="st-muted">{h.contact?.company || ''}</span><br /><span className="st-muted" style={{ fontSize: 12 }}>{h.subject}</span></span><span className="st-muted" style={{ padding: '0 16px', fontSize: 12 }}>{formatIstTime(h.at)}</span></div>
        )) : <p className="st-hint" style={{ padding: 16 }}>No interested replies yet</p>}
      </section>
    </>
  );
}

// ---- Contacts ---------------------------------------------------------------------------------------------------------------------------
function ContactDrawer({ contact, onClose, onSaved }) {
  const [status, setStatus] = useState(contact.status);
  const [notes, setNotes] = useState(contact.notes || '');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc); }, [onClose]);
  const save = async () => {
    setBusy(true); setMsg('');
    try { const r = await mailSetContact(contact.id, { status, notes }); onSaved(r.contact); onClose(); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="st-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="st-drawer" role="dialog" aria-modal="true" aria-label={contact.email}>
        <div className="st-d-head">
          <span className="st-avatar lg">{initials(contact.name || contact.email)}</span>
          <div style={{ minWidth: 0, flex: 1 }}><h2>{contact.name || contact.email}</h2><div className="st-phone">{contact.email}</div></div>
          <button type="button" className="st-btn icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="st-d-body">
          <dl className="st-facts">
            <div><dt>Company</dt><dd>{contact.company || '–'}</dd></div>
            <div><dt>Role</dt><dd>{contact.role || '–'}</dd></div>
            <div><dt>Emails sent</dt><dd>{contact.step} of {MAX_EMAILS}</dd></div>
            <div><dt>Next email</dt><dd>{contact.next_due ? dayFull(contact.next_due) : '–'}</dd></div>
            <div><dt>Last sent</dt><dd>{contact.last_sent_at ? formatIstTime(contact.last_sent_at) : '–'}</dd></div>
            <div><dt>Reply</dt><dd>{contact.reply_class ? CLASS_LABELS[contact.reply_class] : '–'}</dd></div>
          </dl>
          <section className="st-sec">
            <h3>Status</h3>
            <select className="st-input" value={status} onChange={e => setStatus(e.target.value)} aria-label="Status">
              {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {status === 'queued' && contact.status !== 'queued' && <p className="st-hint" style={{ marginTop: 8 }}>Waiting starts the sequence again from the main email</p>}
          </section>
          <section className="st-sec"><h3>Notes</h3><textarea className="st-input" rows={4} value={notes} onChange={e => setNotes(e.target.value)} aria-label="Notes" /></section>
          {msg && <p role="alert" className="st-alert">{msg}</p>}
        </div>
        <div className="st-d-foot"><button type="button" className="st-btn" onClick={onClose}>Close</button><button type="button" className="st-btn primary" disabled={busy} onClick={save}>Save</button></div>
      </aside>
    </div>
  );
}

function Contacts({ counts, onChanged }) {
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [paste, setPaste] = useState('');
  const [result, setResult] = useState('');
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    setError('');
    try { const r = await mailContacts(status, q); setRows(r.rows); setTotal(r.total); } catch (e) { setError(e.message); }
  }, [status, q]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  const preview = useMemo(() => parseContacts(paste), [paste]);
  const add = async () => {
    setResult('');
    try {
      const r = await mailAddContacts(paste);
      setResult(`${r.added} added${r.alreadyThere ? `, ${r.alreadyThere} already there` : ''}${r.invalid.length ? `, ${r.invalid.length} lines skipped` : ''}`);
      setPaste(''); load(); onChanged();
    } catch (e) { setResult(e.message); }
  };
  const chips = [['all', 'All', Object.values(counts).reduce((a, b) => a + b, 0)], ...Object.entries(STATUS_LABELS).map(([k, l]) => [k, l, counts[k] || 0])];
  const download = () => downloadTasksWorkbook(`email-contacts-${todayInIst()}`, [{ name: 'Contacts', title: `Email contacts · ${status === 'all' ? 'all' : STATUS_LABELS[status]} · ${todayInIst()} · India time`, header: ['Email', 'Name', 'Company', 'Role', 'Status', 'Emails sent', 'Last sent', 'Next email', 'Reply', 'Notes'], rows: (rows || []).map(r => [r.email, r.name || '', r.company || '', r.role || '', STATUS_LABELS[r.status] || r.status, r.step, r.last_sent_at ? formatIstTime(r.last_sent_at) : '', r.next_due || '', r.reply_class ? CLASS_LABELS[r.reply_class] : '', r.notes || '']) }]).catch(e => setError(e.message));
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 12px' }}>
        <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search email, name, company" aria-label="Search" /></label>
        <button type="button" className="st-btn" onClick={download} disabled={!rows?.length}><Download size={16} />Download Excel</button>
        <button type="button" className="st-btn primary" onClick={() => setAdding(a => !a)}>{adding ? 'Close' : 'Add contacts'}</button>
      </div>
      {adding && (
        <div className="mail-add">
          <label className="st-label" htmlFor="mail-paste">One contact per line: email, name, company, role</label>
          <textarea id="mail-paste" className="st-input" value={paste} onChange={e => setPaste(e.target.value)} placeholder={'asha@acme.com.au, Asha Rao, Acme Pty, Director'} />
          <div className="st-row">
            <button type="button" className="st-btn primary" onClick={add} disabled={!preview.rows.length}>Add {preview.rows.length ? nf.format(preview.rows.length) : ''} contact{preview.rows.length === 1 ? '' : 's'}</button>
            {preview.invalid.length > 0 && <span className="st-hint">{preview.invalid.length} line{preview.invalid.length === 1 ? '' : 's'} without a valid email will be skipped</span>}
            {result && <span role="status" className="st-hint">{result}</span>}
          </div>
        </div>
      )}
      <div className="st-chips" role="group" aria-label="Status">
        {chips.map(([k, l, n]) => <button key={k} type="button" className="st-chip" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}<small>{nf.format(n)}</small></button>)}
      </div>
      {error && <p role="alert" className="st-alert">{error}</p>}
      <div className="st-listwrap">
        {rows === null ? <div className="st-skel" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div> : !rows.length ? <Empty title={q ? 'No contact matches your search' : 'No contacts here'} text={q ? 'Try another name or email' : 'Add contacts to start the sequence'} /> : (
          <div className="mail-scroll">
            <table className="st-table">
              <thead><tr><th>Contact</th><th>Company</th><th>Status</th><th>Emails sent</th><th>Last sent</th><th>Next email</th><th>Reply</th></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.id} onClick={() => setOpen(r)}>
                  <td><div className="st-who"><span className="st-avatar sm">{initials(r.name || r.email)}</span><div><b>{r.name || r.email}</b><span>{r.name ? r.email : ''}</span></div></div></td>
                  <td><div className="st-two"><b>{r.company || '–'}</b><span>{r.role || ''}</span></div></td>
                  <td><Tag label={STATUS_LABELS[r.status] || r.status} kind={tone[r.status]} /></td>
                  <td>{r.step} of {MAX_EMAILS}</td>
                  <td className="st-muted">{r.last_sent_at ? formatIstTime(r.last_sent_at) : '–'}</td>
                  <td>{r.next_due ? dayShort(r.next_due) : <span className="st-muted">–</span>}</td>
                  <td>{r.reply_class ? <Tag label={CLASS_LABELS[r.reply_class]} kind={classTone[r.reply_class]} /> : <span className="st-muted">–</span>}</td>
                </tr>
              ))}</tbody>
            </table>
            {total > rows.length && <div className="st-more"><span className="st-hint">Showing {nf.format(rows.length)} of {nf.format(total)}. Search to narrow it down</span></div>}
          </div>
        )}
      </div>
      {open && <ContactDrawer key={open.id} contact={open} onClose={() => setOpen(null)} onSaved={(c) => { setRows(list => list.map(r => (r.id === c.id ? { ...r, ...c } : r))); onChanged(); }} />}
    </>
  );
}

// ---- Drafts -----------------------------------------------------------------------------------------------------------------------------
function Drafts({ onChanged }) {
  const [templates, setTemplates] = useState(null);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ subject: '', body: '', active: false });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { mailTemplates().then(r => setTemplates(r.templates)).catch(e => setMsg(e.message)); }, []);
  useEffect(() => { const t = templates?.find(x => x.step === step); if (t) setForm({ subject: t.subject, body: t.body, active: t.active }); setMsg(''); }, [step, templates]);
  const unknown = unknownFields(`${form.subject}\n${form.body}`);
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await mailSaveTemplate(step, form.subject, form.body, form.active);
      setTemplates(list => list.map(t => (t.step === step ? { ...t, ...r.template } : t)));
      setMsg('Saved'); onChanged();
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  if (!templates) return msg ? <p role="alert" className="st-alert">{msg}</p> : <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div></div>;
  return (
    <div className="mail-drafts">
      <div className="mail-list" role="tablist" aria-label="Emails">
        {templates.map(t => <button key={t.step} role="tab" type="button" className="st-nav" aria-selected={step === t.step} onClick={() => setStep(t.step)}>{stepName(t.step)}<span className="st-nav-count">{t.active && t.subject && t.body ? 'on' : t.subject || t.body ? 'draft' : 'empty'}</span></button>)}
        <p className="st-hint" style={{ padding: '12px 8px 0' }}>Merge fields: {'{{first_name}} {{name}} {{company}} {{role}}'}. Follow-ups go out after the gaps set in Settings, until the contact replies</p>
      </div>
      <div className="mail-editor">
        <input className="st-input" style={{ width: '100%' }} value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} placeholder="Subject" aria-label="Subject" />
        <textarea className="st-input" value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} placeholder="Write the email" aria-label="Email" />
        {unknown.length > 0 && <p role="alert" className="st-alert">Unknown merge field: {`{{${unknown[0]}}}`}</p>}
        <div className="st-row">
          <label className="st-foot-opt"><input type="checkbox" checked={form.active} onChange={e => setForm(f => ({ ...f, active: e.target.checked }))} />Use this email in the sequence</label>
          <button type="button" className="st-btn primary" onClick={save} disabled={busy || unknown.length > 0}>Save</button>
          {msg && <span role="status" className={msg === 'Saved' ? 'st-hint' : ''} style={msg === 'Saved' ? undefined : { color: 'var(--st-red)' }}>{msg}</span>}
        </div>
        <div><div className="st-label" style={{ margin: '4px 0 8px' }}>Preview for {SAMPLE.name}, {SAMPLE.company}</div>
          <p className="mail-preview"><b>{renderTemplate(form.subject, SAMPLE) || 'No subject'}</b>{renderTemplate(form.body, SAMPLE) || 'Nothing written yet'}</p></div>
      </div>
    </div>
  );
}

// ---- Replies ----------------------------------------------------------------------------------------------------------------------------
function Replies() {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [kind, setKind] = useState('in');
  const load = useCallback(() => { mailInbox(200).then(r => setMessages(r.messages)).catch(e => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  const list = (messages || []).filter(m => m.direction === kind);
  const classify = async (m, cls) => {
    try { await mailSetContact(m.contact_id, { reply_class: cls, status: cls === 'bounce' ? 'bounced' : cls === 'unsubscribe' ? 'unsubscribed' : cls === 'auto' ? undefined : 'replied' }); setOpen(null); load(); } catch (e) { setError(e.message); }
  };
  const download = () => downloadTasksWorkbook(`email-${kind === 'in' ? 'replies' : 'sent'}-${todayInIst()}`, [{ name: kind === 'in' ? 'Replies' : 'Sent', title: `Email ${kind === 'in' ? 'replies' : 'sent'} · ${todayInIst()} · India time`, header: ['Time', 'Contact', 'Email', 'Company', 'Email number', 'Subject', 'Type'], rows: list.map(m => [formatIstTime(m.at), m.contact?.name || '', m.contact?.email || '', m.contact?.company || '', m.step === null || m.step === undefined ? '' : stepName(m.step), m.subject || '', m.class ? CLASS_LABELS[m.class] : '']) }]).catch(e => setError(e.message));
  return (
    <>
      <div className="st-head-tools" style={{ margin: '0 0 12px' }}>
        <div className="st-seg" role="group" aria-label="Show"><button type="button" aria-pressed={kind === 'in'} onClick={() => setKind('in')}>Replies</button><button type="button" aria-pressed={kind === 'out'} onClick={() => setKind('out')}>Sent</button></div>
        <button type="button" className="st-btn" onClick={download} disabled={!list.length}><Download size={16} />Download Excel</button>
      </div>
      {error && <p role="alert" className="st-alert">{error}</p>}
      <div className="st-listwrap">
        {messages === null ? <div className="st-skel" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div> : !list.length ? <Empty title={kind === 'in' ? 'No replies yet' : 'Nothing sent yet'} text={kind === 'in' ? 'Replies to the emails appear here, sorted into interested, not interested and automatic' : 'Every email the automation sends is listed here'} /> : (
          <div className="mail-scroll"><table className="st-table"><thead><tr><th>Contact</th><th>Subject</th><th>Type</th><th>Time</th></tr></thead>
            <tbody>{list.map(m => (
              <tr key={m.id} onClick={() => setOpen(m)}>
                <td><div className="st-who"><span className="st-avatar sm">{initials(m.contact?.name || m.contact?.email)}</span><div><b>{m.contact?.name || m.contact?.email || 'Unknown'}</b><span>{m.contact?.company || ''}</span></div></div></td>
                <td><div className="st-two"><b>{m.subject || '(no subject)'}</b><span>{String(m.body || '').replace(/\s+/g, ' ').slice(0, 90)}</span></div></td>
                <td>{m.class ? <Tag label={CLASS_LABELS[m.class]} kind={classTone[m.class]} /> : <span className="st-muted">{m.step !== null && m.step !== undefined ? stepName(m.step) : '–'}</span>}</td>
                <td className="st-muted">{formatIstTime(m.at)}</td>
              </tr>
            ))}</tbody></table></div>
        )}
      </div>
      {open && (
        <div className="st-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <aside className="st-drawer" role="dialog" aria-modal="true" aria-label="Email">
            <div className="st-d-head"><span className="st-avatar lg">{initials(open.contact?.name || open.contact?.email)}</span><div style={{ minWidth: 0, flex: 1 }}><h2>{open.contact?.name || open.contact?.email || 'Unknown'}</h2><div className="st-phone">{open.contact?.email}</div></div><button type="button" className="st-btn icon" onClick={() => setOpen(null)} aria-label="Close"><X size={16} /></button></div>
            <div className="st-d-body">
              <div><div className="st-label">{formatIstTime(open.at)} · {open.direction === 'in' ? 'Reply' : stepName(open.step ?? 0)}</div><h3 style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 500 }}>{open.subject || '(no subject)'}</h3></div>
              <p className="st-note">{open.body || 'No text'}</p>
              {open.direction === 'in' && open.contact_id && (
                <section className="st-sec"><h3>This reply is</h3>
                  <div className="st-row">{['hot', 'warm', 'cold', 'auto', 'unsubscribe', 'bounce'].map(c => <button key={c} type="button" className="st-btn sm" aria-pressed={open.class === c} style={open.class === c ? { borderColor: 'var(--st-accent)', color: 'var(--st-accent-ink)' } : undefined} onClick={() => classify(open, c)}>{CLASS_LABELS[c]}</button>)}</div></section>
              )}
            </div>
            <div className="st-d-foot"><button type="button" className="st-btn" onClick={() => setOpen(null)}>Close</button></div>
          </aside>
        </div>
      )}
    </>
  );
}

// ---- Settings ---------------------------------------------------------------------------------------------------------------------------
function Settings({ account, ready, onChanged }) {
  const [form, setForm] = useState({ daily_cap: String(account.daily_cap), ramp_start: String(account.ramp_start), ramp_step: String(account.ramp_step), send_time: account.send_time, gaps: account.gaps, from_name: account.from_name || '', from_email: account.from_email || '' });
  const [msg, setMsg] = useState('');
  const act = async (changes, ok) => { setMsg(''); try { await mailSettings(changes); setMsg(ok); onChanged(); } catch (e) { setMsg(e.message); } };
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  return (
    <div style={{ maxWidth: 640 }}>
      {msg && <p role="status" className="st-note" style={{ marginBottom: 16 }}>{msg}</p>}
      <section className="st-panel">
        <header><h3>Sending</h3><p>{account.paused ? 'Paused' : 'On'}</p></header>
        <div className="st-body">
          <label className="st-switch">
            <input type="checkbox" checked={!account.paused} onChange={e => act({ paused: !e.target.checked }, e.target.checked ? 'Sending is on' : 'Sending is paused')} />
            <span><b>Send emails</b><span className="st-hint" style={{ display: 'block' }}>{ready.includes(0) ? 'Emails go out on working days at the send time below' : 'Write the main email in Drafts first'}</span></span>
          </label>
          <p className="st-hint" style={{ marginTop: 12 }}>{account.connected_at ? `Mailbox connected, last checked ${formatIstTime(account.connected_at)}` : 'Mailbox not connected yet. The SMTP and IMAP credentials are added in n8n, then the first run connects it'}</p>
        </div>
      </section>
      <section className="st-panel">
        <header><h3>Pace</h3></header>
        <div className="st-body" style={{ display: 'grid', gap: 12 }}>
          <div className="st-row"><label className="st-label">Daily limit <input className="st-input" style={{ width: 90 }} type="number" min={1} max={500} value={form.daily_cap} onChange={set('daily_cap')} /></label>
            <label className="st-label">Warm-up start <input className="st-input" style={{ width: 90 }} type="number" min={1} max={500} value={form.ramp_start} onChange={set('ramp_start')} /></label>
            <label className="st-label">Grows by <input className="st-input" style={{ width: 90 }} type="number" min={0} max={100} value={form.ramp_step} onChange={set('ramp_step')} /></label></div>
          <p className="st-hint">A new mailbox starts at {form.ramp_start} emails and grows by {form.ramp_step} on every sending day until it reaches {form.daily_cap}. This keeps the mailbox out of spam folders</p>
          <div className="st-row"><label className="st-label">Send time (India) <input className="st-input" style={{ width: 90 }} value={form.send_time} onChange={set('send_time')} placeholder="05:30" /></label>
            <label className="st-label">Working days between emails <input className="st-input" style={{ width: 120 }} value={form.gaps} onChange={set('gaps')} placeholder="3,3,4,7" /></label></div>
          <div className="st-row"><label className="st-label">Sender name <input className="st-input" style={{ width: 220 }} value={form.from_name} onChange={set('from_name')} /></label>
            <label className="st-label">Sender email <input className="st-input" style={{ width: 260 }} type="email" value={form.from_email} onChange={set('from_email')} placeholder="the mailbox address" /></label></div>
          <div><button type="button" className="st-btn primary" onClick={() => act({ daily_cap: Number(form.daily_cap), ramp_start: Number(form.ramp_start), ramp_step: Number(form.ramp_step), send_time: form.send_time, gaps: form.gaps, from_name: form.from_name, from_email: form.from_email }, 'Saved')}>Save</button></div>
        </div>
      </section>
    </div>
  );
}

const VIEWS = [['overview', 'Overview', LayoutDashboard], ['contacts', 'Contacts', Users], ['drafts', 'Drafts', FileText], ['replies', 'Replies', Inbox], ['settings', 'Settings', SlidersHorizontal]];
const TITLES = { overview: 'Email overview', contacts: 'Contacts', drafts: 'Drafts', replies: 'Replies', settings: 'Email settings' };

export function MailAutomation({ initialView = 'overview' }) {
  const [view, setView] = useState(initialView);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { mailOverview().then(setData).catch(e => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  const download = () => data && downloadTasksWorkbook(`email-overview-${data.today}`, [
    { name: 'Summary', title: `Email overview · ${data.today} · India time`, header: ['Measure', 'Value'], rows: [['Sent today', data.sentToday], ['Allowed today', data.cap], ...Object.entries(data.counts).map(([k, n]) => [STATUS_LABELS[k], n]), ['Interested replies (30 days)', data.replyClasses.hot || 0], ['Replies (30 days)', data.replies30]] },
    { name: 'Emails sent each day', title: `Emails sent · last 14 days · India time`, header: ['Day', 'Sent', 'Replies', 'Bounces'], rows: data.daily.map(d => [d.day, d.sent, d.replies, d.bounces]) }
  ]).catch(e => setError(e.message));
  return (
    <div className="st mail-embed">
      <style>{TASKS_CSS}{MAIL_CSS}{OUTLOOK_SKIN}</style>
      <nav className="st-side" aria-label="Email">
        <div className="st-brand"><span className="st-mark"><Mail size={20} /></span><div><b>Automation</b><span>Pace, drafts and contacts</span></div></div>
        <div className="st-group">
          <div className="st-group-title">Automation</div>
          {VIEWS.map(([key, label, Icon]) => <button key={key} type="button" className="st-nav" aria-current={view === key} onClick={() => setView(key)}><Icon size={16} />{label}</button>)}
        </div>
      </nav>
      <main className="st-main">
        <header className="st-head">
          <div><h1>{TITLES[view]}</h1><p>{view === 'overview' ? 'Sends, replies and where every contact stands · India time' : view === 'contacts' ? 'Everyone in the sequence' : view === 'drafts' ? 'The main email and four follow-ups' : view === 'replies' ? 'Replies sorted by what they mean' : 'Pace, send time and the pause switch'}</p></div>
          {view === 'overview' && data && <div className="st-head-tools"><button type="button" className="st-btn" onClick={download}><Download size={16} />Download Excel</button></div>}
        </header>
        {error && <p role="alert" className="st-alert">{error}</p>}
        {!data && !error && <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div></div>}
        {data && view === 'overview' && <Overview data={data} onGo={setView} />}
        {data && view === 'contacts' && <Contacts counts={data.counts} onChanged={load} />}
        {data && view === 'drafts' && <Drafts onChanged={load} />}
        {data && view === 'replies' && <Replies />}
        {data && view === 'settings' && <Settings account={data.account} ready={data.ready} onChanged={load} />}
      </main>
    </div>
  );
}

// The portal: Deeksha's own Outlook screen (her address, her tables), with the automation pages as one more section of it.
export default function MailBoard({ onSwitchPortal, onLogout }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { mailOverview().then(setData).catch(e => setError(e.message)); }, []);
  if (error) return <p role="alert" className="st-alert" style={{ margin: 24 }}>{error}</p>;
  if (!data) return <div className="st"><style>{TASKS_CSS}</style><div className="st-listwrap"><div className="st-skel" aria-label="Loading"><i /><i /><i /></div></div></div>;
  const a = data.account || {};
  const account = { email: a.from_email || '', displayName: a.from_name || 'Deeksha', dailyQuota: data.cap || 0, dailySentCount: data.sentToday || 0, nextWave: `${a.send_time || ''} IST`, incoming: { user: a.from_email || 'Set the sender email in Settings' }, outgoing: { user: a.from_email || 'Set the sender email in Settings' } };
  return (
    <Suspense fallback={<div className="st"><style>{TASKS_CSS}</style><div className="st-listwrap"><div className="st-skel" aria-label="Loading"><i /><i /><i /></div></div></div>}>
      <OutlookEmailWorkspace mailbox="dk_" account={account} sheetUrl={data.sheetUrl || ''} isAdmin onSwitchPortal={onSwitchPortal} onLogout={onLogout} extraView={{ title: 'Automation: pace, drafts, contacts and replies', node: <MailAutomation /> }} />
    </Suspense>
  );
}
