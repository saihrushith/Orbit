import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Send, SlidersHorizontal, Users, Video } from 'lucide-react';
import { autoMailContacts, autoMailOn, autoMailRetry, autoMailSaveTemplates, autoMailSettings, autoMailStats, autoMailTemplates, mailOverview } from '../lib/atsClient';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { formatIstTime } from '../lib/phoneCopy';
import { downloadTasksWorkbook } from '../lib/tasksXlsx';
import EmailDashboard from './EmailDashboard';
import AutoEmails from './AutoEmails';
import WebinarBoard from './WebinarBoard';

// Deeksha's email dashboard: the same screen as Maria's (EmailDashboard.jsx), pointed at her mailbox (dk_ tables) and shaped for what it really does:
// one automatic first email per Migration lead, written from the drafts of the sales team by Position (api/_lib/autoMail.js). So there are no follow-ups,
// no pasted contact lists and no warm-up settings here: First emails (numbers and switch), People emailed, Drafts (by Position) and Settings.
const MAIL_CSS = `
.mail-drafts{display:grid;grid-template-columns:240px minmax(0,1fr);gap:20px;align-items:start}
.mail-list{display:grid;gap:2px}
.mail-list .st-nav{height:auto;min-height:32px;padding:6px 8px;line-height:20px;white-space:normal}   /* a long draft name wraps inside its own row instead of running into the next one */
.mail-editor{display:grid;gap:12px}
.mail-editor textarea.st-input{min-height:280px;font-family:var(--st-mono);font-size:13px}
.mail-preview{margin:0;padding:16px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);white-space:pre-wrap;font-size:14px;line-height:22px}
.mail-preview b{display:block;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid var(--st-line);font-weight:500}
.mail-scroll{overflow-x:auto}
@media (max-width:900px){.mail-drafts{grid-template-columns:1fr}}
`;
const nf = new Intl.NumberFormat('en-IN');
const STATUS = { sent: 'Sent', queued: 'Waiting', sending: 'Sending', failed: 'Failed', skipped: 'Skipped' };
const FILTERS = [['all', 'All'], ['sent', 'Sent'], ['queued', 'Waiting'], ['failed', 'Failed'], ['skipped', 'Skipped']];
const REPLY = { inbox: 'Replied', bounced: 'Bounced', auto_reply: 'Automatic reply' };

// ---- People emailed ---------------------------------------------------------------------------------------------------------------------
function People() {
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => { autoMailContacts(status, q, 300).then(d => { if (live) { setData(d); setError(''); } }).catch(e => { if (live) setError(e.message); }); }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [status, q]);
  const download = () => downloadTasksWorkbook(`people-emailed-${todayInIst()}`, [{ name: 'People', title: `People emailed · ${status} · ${todayInIst()} · India time`, header: ['Lead', 'Email', 'Position', 'Reference', 'Draft', 'Status', 'When', 'Reply', 'Note'], rows: data.rows.map(r => [r.name, r.email, r.position || '', r.reference || '', r.template_id || '', STATUS[r.status] || r.status, r.at ? formatIstTime(r.at) : '', r.reply ? `${REPLY[r.reply.folder] || r.reply.folder} (${r.reply.cls})` : '', r.error || '']) }]);
  if (error) return <p role="alert" className="st-alert">{error}</p>;
  return (
    <>
      <style>{MAIL_CSS}</style>
      <div className="st-head-tools" style={{ margin: '0 0 12px' }}>
        <input type="search" className="st-input" style={{ width: 280 }} value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, position" aria-label="Search" />
        <button type="button" className="st-btn" onClick={download} disabled={!data?.rows.length}>Download Excel</button>
      </div>
      <div className="st-chips" role="group" aria-label="Status">
        {FILTERS.map(([k, l]) => <button key={k} type="button" className="st-chip" aria-pressed={status === k} onClick={() => setStatus(k)}>{l}{data && <small>{nf.format(data.counts[k] ?? 0)}</small>}</button>)}
      </div>
      {!data ? <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div></div> : (
        <section className="st-panel">
          <header><h3>{nf.format(data.total)} {data.total === 1 ? 'lead' : 'leads'}</h3><p>{data.rows.length < data.total ? `The first ${nf.format(data.rows.length)} are shown` : 'Migration leads with an email address'}</p></header>
          <div className="mail-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }}>
            <thead><tr>{['Lead', 'Email', 'Position', 'Draft', 'Status', 'When', 'Reply'].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {data.rows.map(r => (
                <tr key={r.lead_id}>
                  <td style={{ fontWeight: 500 }}>{r.name || `Lead ${r.lead_id}`}</td><td className="st-muted">{r.email}</td><td className="st-muted">{r.position || '–'}</td><td className="st-muted">{r.template_id || '–'}</td>
                  <td title={r.error || ''}>{STATUS[r.status] || r.status}{r.error ? `: ${r.error}` : ''}</td><td className="st-muted">{r.at ? formatIstTime(r.at) : '–'}</td>
                  <td>{r.reply ? `${REPLY[r.reply.folder] || r.reply.folder} · ${r.reply.cls}` : <span className="st-muted">–</span>}</td>
                </tr>
              ))}
              {!data.rows.length && <tr><td colSpan={7} className="st-muted">Nobody matches</td></tr>}
            </tbody>
          </table></div>
        </section>
      )}
    </>
  );
}

// ---- Drafts: the sales team's drafts, by Position ---------------------------------------------------------------------------------------
const blank = () => ({ id: `draft${Date.now().toString(36)}`, name: '', match: '', subject: '', body: '' });
function Drafts() {
  const [list, setList] = useState(null);
  const [index, setIndex] = useState(0);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { autoMailTemplates().then(r => setList(r.templates)).catch(e => setMsg(e.message)); }, []);
  if (!list) return msg ? <p role="alert" className="st-alert">{msg}</p> : <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div></div>;
  const draft = list[Math.min(index, list.length - 1)];
  const change = (k) => (e) => setList(l => l.map((d, i) => (i === index ? { ...d, [k]: e.target.value } : d)));
  const act = async (next, ok) => { setBusy(true); setMsg(''); try { const r = await autoMailSaveTemplates(next); setList(r.templates); setMsg(ok); } catch (e) { setMsg(e.message); } setBusy(false); };
  const isFallback = !String(draft.match || '').trim();
  return (
    <div className="mail-drafts">
      <style>{MAIL_CSS}</style>
      <div className="mail-list" role="tablist" aria-label="Drafts">
        {list.map((d, i) => <button key={d.id} role="tab" type="button" className="st-nav" aria-selected={index === i} onClick={() => { setIndex(i); setMsg(''); }}>{d.name || 'New draft'}</button>)}
        <button type="button" className="st-btn" style={{ marginTop: 8 }} disabled={list.length >= 40} onClick={() => { setList(l => [...l, blank()]); setIndex(list.length); setMsg(''); }}>Add a draft</button>
        <p className="st-hint" style={{ padding: '12px 8px 0' }}>One email is sent to each lead, with the first draft whose words are in the lead&apos;s Position or Reference. The draft with no words is used when nothing fits. The sales team&apos;s Email button uses the same drafts</p>
      </div>
      <div className="mail-editor">
        <label className="st-label">Name <input className="st-input" style={{ width: '100%' }} value={draft.name} onChange={change('name')} /></label>
        <label className="st-label">Positions it is for (words, separated by commas) <input className="st-input" style={{ width: '100%' }} value={draft.match} onChange={change('match')} placeholder={isFallback ? 'empty: used when nothing else fits' : 'visitor, subclass 600'} /></label>
        <label className="st-label">Subject <input className="st-input" style={{ width: '100%' }} value={draft.subject} onChange={change('subject')} /></label>
        <label className="st-label">Email <textarea className="st-input" value={draft.body} onChange={change('body')} placeholder="Write the email. A line starting with - is a bullet, a blank line starts a new paragraph" /></label>
        <div className="st-row">
          <button type="button" className="st-btn primary" disabled={busy} onClick={() => act(list, 'Saved')}>Save drafts</button>
          <button type="button" className="st-btn" disabled={busy || list.length <= 1} onClick={() => { const next = list.filter((_, i) => i !== index); setIndex(0); act(next, 'Draft removed'); }}>Remove this draft</button>
          {msg && <span role="status" className={msg === 'Saved' || msg === 'Draft removed' ? 'st-hint' : ''} style={msg === 'Saved' || msg === 'Draft removed' ? undefined : { color: 'var(--st-red)' }}>{msg}</span>}
        </div>
        <div><div className="st-label" style={{ margin: '4px 0 8px' }}>Preview</div><p className="mail-preview"><b>{draft.subject || 'No subject'}</b>{draft.body || 'Nothing written yet'}</p></div>
      </div>
    </div>
  );
}

// ---- Settings ---------------------------------------------------------------------------------------------------------------------------
function Settings() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ perDay: '', from: '', to: '' });
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const d = await autoMailStats(addDays(todayInIst(), -1), todayInIst());
    setData(d); setForm({ perDay: String(d.config.perDay), from: d.config.from, to: d.config.to });
  }, []);
  useEffect(() => { load().catch(e => setMsg(e.message)); }, [load]);
  if (!data) return msg ? <p role="alert" className="st-alert">{msg}</p> : <div className="st-listwrap"><div className="st-skel" aria-label="Loading">{Array.from({ length: 3 }, (_, i) => <i key={i} />)}</div></div>;
  const cfg = data.config;
  const act = async (fn, ok) => { setMsg(''); try { await fn(); await load(); setMsg(ok); } catch (e) { setMsg(e.message); } };
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  return (
    <div style={{ maxWidth: 640 }}>
      {msg && <p role="status" className="st-note" style={{ marginBottom: 16 }}>{msg}</p>}
      <section className="st-panel">
        <header><h3>Sending</h3><p>{!cfg.setUp ? 'Not set up' : cfg.on ? 'On' : 'Paused'}</p></header>
        <div className="st-body">
          <label className="st-switch">
            <input type="checkbox" checked={cfg.on} disabled={!cfg.setUp} onChange={e => act(() => autoMailOn(e.target.checked), e.target.checked ? 'Sending is on' : 'Sending is paused')} />
            <span><b>Send the first emails</b><span className="st-hint" style={{ display: 'block' }}>One email every 1 to 2 minutes. New leads go out at once, at any hour</span></span>
          </label>
          <p className="st-hint" style={{ marginTop: 12 }}>Sent from {cfg.sender?.fromName ? `${cfg.sender.fromName} ` : ''}&lt;{cfg.sender?.user}&gt;, the same mailbox as the sales team&apos;s Email button. The mailbox login is changed in the Sales team portal (Holidays &amp; settings)</p>
        </div>
      </section>
      <section className="st-panel">
        <header><h3>Leads that are already in the ATS</h3></header>
        <div className="st-body" style={{ display: 'grid', gap: 12 }}>
          <p className="st-hint">New leads are never held back. The leads that were already in the ATS when this started go out newest first, only inside these hours</p>
          <div className="st-row">
            <label className="st-label">Emails a day <input className="st-input" style={{ width: 100 }} type="number" min={1} max={1000} value={form.perDay} onChange={set('perDay')} /></label>
            <label className="st-label">From (India) <input className="st-input" style={{ width: 100 }} value={form.from} onChange={set('from')} placeholder="09:00" /></label>
            <label className="st-label">Until <input className="st-input" style={{ width: 100 }} value={form.to} onChange={set('to')} placeholder="18:00" /></label>
          </div>
          <p className="st-hint">{nf.format(data.totals.queuedBacklog)} waiting · at {form.perDay || '…'} a day that is about {Math.ceil(data.totals.queuedBacklog / Math.max(1, Number(form.perDay) || 1))} day{Math.ceil(data.totals.queuedBacklog / Math.max(1, Number(form.perDay) || 1)) === 1 ? '' : 's'}</p>
          <div><button type="button" className="st-btn primary" onClick={() => act(() => autoMailSettings({ perDay: Number(form.perDay), from: form.from, to: form.to }), 'Saved')}>Save</button></div>
        </div>
      </section>
      <section className="st-panel">
        <header><h3>Failed emails</h3><p>{nf.format(data.totals.failed)}</p></header>
        <div className="st-body"><button type="button" className="st-btn" disabled={!data.totals.failed} onClick={() => act(autoMailRetry, 'The failed ones are back in the queue')}>Try the failed ones again</button></div>
      </section>
    </div>
  );
}

export default function MailBoard({ member, onSwitchPortal, onLogout }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { mailOverview().then(setData).catch(e => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  const extras = useMemo(() => [
    { key: 'first', label: 'First emails', icon: Send, title: 'First emails', sub: 'The automatic email to every Migration lead with an email address', node: <AutoEmails canControl /> },
    { key: 'people', label: 'People emailed', icon: Users, title: 'People emailed', sub: 'Every lead that was, or will be, sent the first email', node: <People /> },
    { key: 'drafts', label: 'Drafts', icon: FileText, title: 'Drafts', sub: 'One email for each kind of lead, chosen by Position', node: <Drafts /> },
    { key: 'webinar', label: 'Webinar', icon: Video, title: 'Webinar emails', sub: 'Registrations from the webinar sheet; the email goes only to In Australia = Yes, one every 60 to 64 seconds', node: <WebinarBoard /> },
    { key: 'settings', label: 'Settings', icon: SlidersHorizontal, title: 'Email settings', sub: 'The switch, the leads already in the ATS and failed emails', node: <Settings /> }
  ], []);
  if (error) return <p role="alert" className="st-alert" style={{ margin: 24 }}>{error}</p>;
  if (!data) return <div className="st" style={{ padding: 24 }}>Loading</div>;
  const a = data.account || {};
  const account = { email: a.from_email || '', displayName: a.from_name || 'Deeksha', dailyQuota: data.cap || 0, dailySentCount: data.sentToday || 0, nextWave: '', incoming: { user: a.from_email || '' }, outgoing: { user: a.from_email || '' } };
  return <EmailDashboard member={member} onSwitchPortal={onSwitchPortal} onLogout={onLogout} mailbox="dk_" account={account} sheetUrl="" extras={extras} hide={['contacts', 'sheet']} single />;
}
