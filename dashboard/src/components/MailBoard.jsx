import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Send, SlidersHorizontal, UserPlus } from 'lucide-react';
import { mailAddContacts, mailOverview, mailSaveTemplate, mailSettings, mailTemplates } from '../lib/atsClient';
import { parseContacts, renderTemplate, stepName, unknownFields } from '../lib/mailRules';
import { formatIstTime } from '../lib/phoneCopy';
import EmailDashboard from './EmailDashboard';
import AutoEmails from './AutoEmails';

// Deeksha's email dashboard: the same screen as Maria's (EmailDashboard.jsx), pointed at her mailbox (dk_ tables, her sender and her sheet),
// plus the three pages her automation needs: Add contacts, Drafts (the main email and four follow-ups) and Settings (pace, send time, pause switch).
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
const SAMPLE = { name: 'Asha Rao', company: 'Acme Pty', role: 'Director' };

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

// ---- Add contacts -----------------------------------------------------------------------------------------------------------------------
function AddContacts({ onChanged }) {
  const [paste, setPaste] = useState('');
  const [result, setResult] = useState('');
  const preview = useMemo(() => parseContacts(paste), [paste]);
  const add = async () => {
    setResult('');
    try {
      const r = await mailAddContacts(paste);
      setResult(`${r.added} added${r.alreadyThere ? `, ${r.alreadyThere} already there` : ''}${r.invalid.length ? `, ${r.invalid.length} lines skipped` : ''}`);
      setPaste(''); onChanged();
    } catch (e) { setResult(e.message); }
  };
  return (
    <div className="mail-add" style={{ maxWidth: 720 }}>
      <style>{MAIL_CSS}</style>
      <label className="st-label" htmlFor="mail-paste">One contact per line: email, name, company, role. They go to the Google Sheet too</label>
      <textarea id="mail-paste" className="st-input" value={paste} onChange={e => setPaste(e.target.value)} placeholder={'asha@acme.com.au, Asha Rao, Acme Pty, Director'} />
      <div className="st-row">
        <button type="button" className="st-btn primary" onClick={add} disabled={!preview.rows.length}>Add {preview.rows.length ? nf.format(preview.rows.length) : ''} contact{preview.rows.length === 1 ? '' : 's'}</button>
        {preview.invalid.length > 0 && <span className="st-hint">{preview.invalid.length} line{preview.invalid.length === 1 ? '' : 's'} without a valid email will be skipped</span>}
        {result && <span role="status" className="st-hint">{result}</span>}
      </div>
    </div>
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

export default function MailBoard({ member, onSwitchPortal, onLogout }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { mailOverview().then(setData).catch(e => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  if (error) return <p role="alert" className="st-alert" style={{ margin: 24 }}>{error}</p>;
  if (!data) return <div className="st" style={{ padding: 24 }}>Loading</div>;
  const a = data.account || {};
  const account = { email: a.from_email || '', displayName: a.from_name || 'Deeksha', dailyQuota: data.cap || 0, dailySentCount: data.sentToday || 0, nextWave: `${a.send_time || ''} IST`, incoming: { user: a.from_email || 'Set the sender email in Settings' }, outgoing: { user: a.from_email || 'Set the sender email in Settings' } };
  const extras = [
    { key: 'first', label: 'First emails', icon: Send, title: 'First emails', sub: 'The automatic email to every Migration lead with an email address', node: <AutoEmails canControl /> },
    { key: 'add', label: 'Add contacts', icon: UserPlus, title: 'Add contacts', sub: 'Paste people to email. They also go to the Google Sheet', node: <AddContacts onChanged={load} /> },
    { key: 'drafts', label: 'Drafts', icon: FileText, title: 'Drafts', sub: 'The main email and four follow-ups', node: <><style>{MAIL_CSS}</style><Drafts onChanged={load} /></> },
    { key: 'settings', label: 'Settings', icon: SlidersHorizontal, title: 'Email settings', sub: 'Pace, send time and the pause switch', node: <><style>{MAIL_CSS}</style><Settings account={data.account} ready={data.ready} onChanged={load} /></> }
  ];
  return <EmailDashboard member={member} onSwitchPortal={onSwitchPortal} onLogout={onLogout} mailbox="dk_" account={account} sheetUrl={data.sheetUrl || ''} extras={extras} />;
}
