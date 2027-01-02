import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, Check, Copy, LogOut, MessageSquareReply, MessageSquareShare, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { TASKS_CSS } from './tasksStyles';
import { linkedin } from '../lib/atsClient';
import { istSendAt, istToday } from '../lib/outreachCustom';
import { FILTERS, FOLLOWUP_DAYS, MAX_FOLLOWUPS, MAX_MESSAGE, inFilter, isDue, istInputs, istWhen, messageStatus, profileLabel, readLinks, stepLabel, readLeadCsv, leadColumns } from '../lib/linkedin';

const CSS = `
.li-form{display:grid;gap:14px;max-width:760px}
.li-form .st-label{display:grid;gap:4px}
.li-form .st-row{gap:12px;align-items:end;flex-wrap:wrap}
.li-due{display:grid;margin:0;padding:0;list-style:none}
.li-due li{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid var(--st-line)}
.li-due li:last-child{border-bottom:0}
.li-due .what{flex:1;min-width:220px}
.li-due .what b{font-weight:500}
.li-due .what p{margin:4px 0 0;color:var(--st-ink-2);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}
.li-steps{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.li-steps b{font-weight:500;font-size:13px}
.li-steps p{margin:2px 0 0;color:var(--st-ink-2);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}
.li-step{display:grid;gap:8px;margin:0;padding:0;border:0;min-width:0}
.li-step+.li-step{padding-top:14px;border-top:1px solid var(--st-line)}
.li-step legend{float:left;padding:0;font-weight:500}
.li-step .st-row{align-items:center}
.li-alerts{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}
.li-leads{max-height:340px;overflow:auto}
.li-table td{height:auto;padding-top:10px;padding-bottom:10px;vertical-align:top}
.li-table tbody tr{cursor:default}
.li-table td.msg{white-space:normal;min-width:240px;max-width:420px;overflow-wrap:anywhere}
`;

// plan: a saved set's id, '' to write one message now, null until someone chooses (the first saved set is used).
const emptyForm = () => ({ links: '', plan: null, body: '', date: istToday(), time: '' });
const stepTitle = (step, i) => (i ? `Follow-up ${i}, ${step.days} day${step.days === 1 ? '' : 's'} later` : 'First message');
const leadLabel = m => m.full_name || profileLabel(m.profile_url);
const alertState = () => ('Notification' in window ? Notification.permission : 'unsupported');

function Dialog({ title, error, onClose, children, actions }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="st-modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} style={{ width: 'min(620px,100%)', height: 'auto' }}>
        <header className="st-d-head"><h2>{title}</h2><button type="button" className="st-btn ghost icon" style={{ marginLeft: 'auto' }} aria-label="Close" onClick={onClose}><X size={16} /></button></header>
        <div className="st-d-body li-form">
          {error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{error}</p>}
          {children}
        </div>
        <footer className="st-d-foot"><button type="button" className="st-btn" onClick={onClose}>Close</button>{actions}</footer>
      </div>
    </div>
  );
}

function EditDialog({ item, busy, error, onClose, onSave }) {
  const [form, setForm] = useState(() => ({ body: item.body, ...istInputs(item.send_at) }));
  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));
  return (
    <Dialog title={`Message to ${profileLabel(item.profile_url)}`} error={error} onClose={onClose}
      actions={<button type="button" className="st-btn primary" disabled={busy || !form.body.trim()} onClick={() => onSave(form)}>Save</button>}>
      <label className="st-label">Message<textarea className="st-input" rows={8} maxLength={MAX_MESSAGE} value={form.body} onChange={set('body')} /></label>
      <div className="st-row">
        <label className="st-label">Date<input className="st-input" type="date" min={istToday()} value={form.date} onChange={set('date')} /></label>
        <label className="st-label">Time (IST)<input className="st-input" type="time" value={form.time} onChange={set('time')} /></label>
      </div>
    </Dialog>
  );
}

function PlanDialog({ plan, busy, error, onClose, onSave }) {
  const [name, setName] = useState(plan.name || '');
  const [steps, setSteps] = useState(() => plan.steps || [{ body: '', days: 0 }, { body: '', days: FOLLOWUP_DAYS }]);
  const setStep = (i, change) => setSteps(list => list.map((s, n) => (n === i ? { ...s, ...change } : s)));
  const ready = name.trim() && steps.every((s, i) => s.body.trim() && (!i || (s.days >= 1 && s.days <= 60)));
  return (
    <Dialog title={plan.id ? 'Edit saved messages' : 'New saved messages'} error={error} onClose={onClose}
      actions={<button type="button" className="st-btn primary" disabled={busy || !ready} onClick={() => onSave({ id: plan.id, name, steps })}>Save</button>}>
      <label className="st-label">Name<input className="st-input" maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Nurses" /></label>
      {steps.map((s, i) => (
        <fieldset key={i} className="li-step">
          <legend>{i ? `Follow-up ${i}` : 'First message'}</legend>
          {i > 0 && <div className="st-row">
            <input className="st-input" style={{ width: 72 }} type="number" min={1} max={60} aria-label={`Days before follow-up ${i}`} value={s.days || ''} onChange={e => setStep(i, { days: Math.trunc(Number(e.target.value)) })} />
            <span className="st-muted">days after the message before it</span>
            <button type="button" className="st-btn sm icon" style={{ marginLeft: 'auto' }} aria-label={`Remove follow-up ${i}`} title="Remove" onClick={() => setSteps(list => list.filter((_, n) => n !== i))}><Trash2 size={14} /></button>
          </div>}
          <textarea className="st-input" rows={4} maxLength={MAX_MESSAGE} aria-label={i ? `Follow-up ${i} message` : 'First message'} value={s.body} onChange={e => setStep(i, { body: e.target.value })} />
        </fieldset>
      ))}
      {steps.length <= MAX_FOLLOWUPS && <div><button type="button" className="st-btn" onClick={() => setSteps(list => [...list, { body: '', days: FOLLOWUP_DAYS }])}><Plus size={14} />Add a follow-up</button></div>}
      <p className="st-hint">Sundays and your sales holidays are skipped. People already started keep the messages they started with.</p>
    </Dialog>
  );
}

// Orbit keeps the message and the time; the person sends it from their own LinkedIn.
export default function LinkedInPortal({ member, onSwitchPortal, onLogout }) {
  const [messages, setMessages] = useState(null);
  const [plans, setPlans] = useState([]);
  const [planEdit, setPlanEdit] = useState(null); // the saved set in the window; {} for a new one
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [opened, setOpened] = useState(() => new Set()); // profiles opened from here, waiting for "I sent it"
  const [alerts, setAlerts] = useState(alertState);
  const [leads,setLeads] = useState([]);
  const [selected,setSelected] = useState([]);
  const [search,setSearch] = useState('');
  const [lead,setLead] = useState({});
  const [settings,setSettings] = useState(null);
  const [settingsDraft,setSettingsDraft] = useState(null);
  const [activity,setActivity] = useState([]);
  const [reply,setReply] = useState(null);
  const [replyNote,setReplyNote] = useState('');

  const load = useCallback(async () => {
    try {
      const out = await linkedin('list');
      setMessages(out.messages || []);
      setPlans(out.plans || []);
      setLeads(out.leads || []);
      setSettings(out.settings || null);
      setActivity(out.activity || []);
      setError('');
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 20_000);
    return () => clearInterval(timer);
  }, [load]);

  const act = async (work, done) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const out = await work();
      setNotice(typeof done === 'function' ? done(out) : done);
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally { setBusy(false); }
  };
  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));

  const all = messages || [];
  const due = settings?.paused ? [] : all.filter(m => isDue(m));
  const shown = all.filter(m => inFilter(m, filter));
  const { links, wrong } = readLinks(form.links);
  const plan = form.plan === '' ? null : plans.find(p => p.id === form.plan) || plans[0] || null;
  const answered = new Set(all.filter(m => m.replied_at).map(m => m.thread));
  const ready = (selected.length > 0 || links.length > 0 && !wrong.length) && (plan || form.body.trim() !== '') && form.date && form.time;

  const schedule = async () => {
    const sendAt = istSendAt(form.date, form.time);
    if (!sendAt) return setError('Pick a date and time.');
    const targets=selected.length?{leadIds:selected}:{links};
    const total=selected.length||links.length;
    const ok = await act(() => linkedin('schedule', { ...targets, ...(plan ? { planId: plan.id } : { body: form.body }), sendAt }), ({ added }) => `${added} message${added === 1 ? '' : 's'} scheduled for ${istWhen(sendAt)}.${added < total ? ` ${total - added} already had a message waiting.` : ''}`);
    if (ok) { setForm(f => ({ ...f, links: '' })); setSelected([]); }
    return undefined;
  };
  const copyAndOpen = async (m) => {
    setError(''); setNotice('');
    try {
      await navigator.clipboard.writeText(m.body);
      setNotice('Message copied. In LinkedIn, press Message, paste it with Ctrl+V and send it. Then come back and press "I sent it".');
    } catch { setError('The message could not be copied. Copy it from the list below, then paste it in LinkedIn.'); }
    window.open(m.profile_url, '_blank', 'noopener');
    setOpened(s => new Set(s).add(m.id));
  };
  const closeEdit = useCallback(() => setEditing(null), []);
  const closePlan = useCallback(() => setPlanEdit(null), []);
  const savePlan = async (p) => {
    if (await act(() => linkedin('savePlan', p), 'Messages saved.')) setPlanEdit(null);
  };
  const removePlan = (p) => {
    if (window.confirm(`Delete the saved messages "${p.name}"? People already started still get their follow-ups.`)) act(() => linkedin('deletePlan', { id: p.id }), 'Saved messages deleted.');
  };
  const saveEdit = async (f) => {
    const sendAt = istSendAt(f.date, f.time);
    if (!sendAt) return setError('Pick a date and time.');
    if (await act(() => linkedin('edit', { id: editing.id, body: f.body, sendAt }), 'Message updated.')) setEditing(null);
    return undefined;
  };
  const cancel = (m) => {
    if (window.confirm(`Cancel the message to ${profileLabel(m.profile_url)}?${m.step < m.followups ? ' The follow-ups after it stop too.' : ''}`)) act(() => linkedin('cancel', { id: m.id }), 'Message cancelled.');
  };
  const markSent = (m) => act(() => linkedin('sent', { id: m.id }), ({ next }) => `Marked as sent to ${profileLabel(m.profile_url)}.${next ? ` Next follow-up: ${istWhen(next)}.` : ''}`);
  const markReplied = m => {setReply(m);setReplyNote('');setError('')};
  const closeReply = useCallback(() => setReply(null), []);
  const recordReply = async () => {
    if (await act(() => linkedin('replied',{id:reply.id,note:replyNote}),`Reply recorded for ${leadLabel(reply)}. Follow-ups stopped.`)) closeReply();
  };
  const timing=settingsDraft||settings;
  const saveSettings=async paused=>{
    if(await act(()=>linkedin('reviewSettings',{...timing,dailyLimit:Number(timing.daily_limit),paused}),paused?'Review queue paused.':'Review queue settings saved.'))setSettingsDraft(null)
  };
  const saveLead=async e=>{
    e.preventDefault();
    if(await act(()=>linkedin('importLeads',{leads:[lead]}),out=>out.added?'Lead added.':'This profile is already in your list.'))setLead({});
  };
  const csvImport=async file=>{
    if(!file)return;
    await act(async()=>{
      if(file.size>2_000_000)throw Error('Use a CSV smaller than 2 MB per upload.');
      const {leads,invalid}=readLeadCsv(await file.text());
      let added=0,skipped=0;
      for(let i=0;i<leads.length;i+=100){
        try{
          const out=await linkedin('importLeads',{leads:leads.slice(i,i+100)});
          added+=out.added;skipped+=out.skipped
        }catch(error){throw Error(`Imported ${added} before stopping at batch ${1+i/100}. ${error.message}`)}
      }
      return {added,skipped,invalid}
    },({added,skipped,invalid})=>`${added} added · ${skipped} duplicates · ${invalid.length} invalid${invalid.length?' (rows '+invalid.slice(0,8).join(', ')+')':''}`);
  };
  const filteredLeads=leads.filter(l=>[l.full_name,l.company,l.role,l.profile_url].join(' ').toLowerCase().includes(search.trim().toLowerCase()));


  return (
    <div className="st">
      <style>{TASKS_CSS}{CSS}</style>
      <nav className="st-side" aria-label="LinkedIn">
        <div className="st-brand"><span className="st-mark"><MessageSquareShare size={20} /></span><div><b>LinkedIn Outreach</b><span>Review queue</span></div></div>
        <div className="st-group">
          <div className="st-group-title">Show</div>
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" className="st-nav" aria-current={filter === key} onClick={() => setFilter(key)}>
              {label}<small className="st-nav-count">{all.filter(m => inFilter(m, key)).length}</small>
            </button>
          ))}
        </div>
        <div className="st-side-foot">
          <div className="st-me"><div><b>{member?.name || 'Admin'}</b></div></div>
          {onSwitchPortal && <button type="button" className="st-nav" onClick={onSwitchPortal}><ArrowLeft size={16} />Portals</button>}
          {onLogout && <button type="button" className="st-nav" onClick={onLogout}><LogOut size={16} />Sign out</button>}
        </div>
      </nav>
      <main className="st-main">
        <header className="st-head">
          <div><h1>LinkedIn Outreach</h1><p>Manage leads, drafts and follow-ups in India time. Send reviewed messages from your LinkedIn tab.</p></div>
          <div className="st-head-tools"><button type="button" className="st-btn" disabled={busy} onClick={load}><RefreshCw size={14} />Refresh</button></div>
        </header>
        {error && !editing && !planEdit && !reply && <p role="alert" className="st-alert">{error}</p>}
        {notice && <p role="status" className="st-preview" style={{ marginBottom: 16 }}>{notice}</p>}

        {alerts === 'default' && <div className="li-alerts"><button type="button" className="st-btn" onClick={async () => setAlerts(await Notification.requestPermission())}><Bell size={14} />Turn on alerts</button><p className="st-hint">So you are told even when another tab is in front. Orbit must be open in a tab.</p></div>}
        {alerts === 'denied' && <p className="st-hint" style={{ marginBottom: 20 }}>Alerts are blocked for this site in your browser. Allow notifications in the site settings beside the address. Until then, the reminder shows only inside Orbit.</p>}

        {timing&&<section className="st-panel">
          <header><h3>Daily review queue</h3><span className="st-muted">{settings?.paused?'Paused':'Running'} · Mon–Sat · IST</span></header>
          <div className="st-body li-form">
            <div className="st-row">
              <label className="st-label">Opens (IST)<input className="st-input" type="time" value={timing.opens} onChange={e=>setSettingsDraft({...timing,opens:e.target.value})}/></label>
              <label className="st-label">Closes (IST)<input className="st-input" type="time" value={timing.closes} onChange={e=>setSettingsDraft({...timing,closes:e.target.value})}/></label>
              <label className="st-label">Daily review limit<input className="st-input" type="number" min={1} max={30} value={timing.daily_limit} onChange={e=>setSettingsDraft({...timing,daily_limit:e.target.value})}/></label>
              <button className="st-btn" disabled={busy||!settingsDraft} onClick={()=>saveSettings(settings.paused)}>Save hours and limit</button>
              <button className="st-btn primary" disabled={busy} onClick={()=>saveSettings(!settings.paused)}>{settings.paused?'Start or resume queue':'Pause queue'}</button>
            </div>
            <p className="st-hint">n8n releases due drafts during this window and skips Orbit holidays. Open and send each message yourself in LinkedIn.</p>
          </div>
        </section>}

        {due.length > 0 && (
          <section className="st-panel">
            <header><h3>Ready to send</h3></header>
            <ul className="li-due">{due.map(m => {
              const who = leadLabel(m);
              const went = opened.has(m.id);
              return (
                <li key={m.id}>
                  <div className="what"><b>{who}</b> <span className="st-muted">{stepLabel(m)} · {istWhen(m.send_at)}</span><p>{m.body}</p></div>
                  <button type="button" className={`st-btn ${went ? '' : 'primary'}`} aria-label={`Copy the message and open ${who}`} onClick={() => copyAndOpen(m)}><Copy size={14} />{went ? 'Copy and open again' : 'Copy and open profile'}</button>
                  <button type="button" className={`st-btn ${went ? 'primary' : ''}`} aria-label={`I sent the message to ${who}`} disabled={busy} onClick={() => markSent(m)}><Check size={14} />I sent it</button>
                  {m.step > 0 && <button type="button" className="st-btn" aria-label={`${who} replied, stop the follow-ups`} disabled={busy} onClick={() => markReplied(m)}><MessageSquareReply size={14} />They replied</button>}
                </li>
              );
            })}</ul>
          </section>
        )}

        <section className="st-panel">
          <header><h3>Leads</h3><span className="st-muted">{leads.length} recent · {selected.length} selected</span></header>
          <div className="st-body li-form">
            <div className="st-row">
              <label className="st-label">Import CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>{const file=e.target.files[0];e.target.value='';csvImport(file)}}/></label>
              <a download="orbit-linkedin-leads.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(leadColumns.map(([,label])=>label).join(',')+'\n')}>Download CSV headers</a>
            </div>
            <details><summary>Add one lead</summary>
              <form className="st-row" onSubmit={saveLead}>
                {leadColumns.map(([key,label],i)=><label className="st-label" key={key}>{label}<input className="st-input" required={i<2} maxLength={key==='custom_variable_1'?500:200} value={lead[key]||''} onChange={e=>setLead({...lead,[key]:e.target.value})}/></label>)}
                <button className="st-btn" disabled={busy}>Add lead</button>
              </form>
            </details>
            {leads.length>0&&<label className="st-label">Search recent leads<input className="st-input" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
          </div>
          {filteredLeads.length>0&&<div className="st-scroll li-leads"><table className="st-table"><thead><tr><th>Select</th><th>Name</th><th>Company</th><th>Role</th><th>Status</th></tr></thead><tbody>
            {filteredLeads.map(l=><tr key={l.id}><td><input type="checkbox" aria-label={`Select ${l.full_name}`} checked={selected.includes(l.id)} disabled={selected.length>=25&&!selected.includes(l.id)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,l.id]:prev.filter(id=>id!==l.id))}/></td>
              <td><a href={l.profile_url} target="_blank" rel="noopener noreferrer">{l.full_name}</a></td><td>{l.company}</td><td>{l.role}</td><td>{l.status}</td></tr>)}
          </tbody></table></div>}
        </section>

        <section className="st-panel">
          <header><h3>New message</h3></header>
          <form className="st-body li-form" onSubmit={e => { e.preventDefault(); schedule(); }}>
            {selected.length>0&&<div className="st-row"><span>Drafts for {selected.length} selected leads</span><button className="st-btn" type="button" onClick={()=>setSelected([])}>Clear selection</button></div>}
            <p className="st-hint">Draft variables <code>{'{{firstName}} {{fullName}} {{company}} {{role}} {{customVariable1}}'}</code></p>
            <label className="st-label">Profile links, one per line
              <textarea className="st-input" rows={3} disabled={selected.length>0} value={form.links} onChange={set('links')} placeholder="https://www.linkedin.com/in/name" /></label>
            {wrong.length > 0 && <p role="alert" className="st-late" style={{ margin: 0 }}>Not a profile link: {wrong[0]}</p>}
            {plans.length > 0 && <label className="st-label">Message
              <select className="st-input" value={plan?.id ?? ''} onChange={e => setForm(f => ({ ...f, plan: e.target.value === '' ? '' : Number(e.target.value) }))}>
                {plans.map(p => <option key={p.id} value={p.id}>{p.name}{p.steps.length > 1 ? ` (${p.steps.length - 1} follow-up${p.steps.length > 2 ? 's' : ''})` : ''}</option>)}
                <option value="">Write one message now</option>
              </select></label>}
            {plan
              ? <ol className="li-steps">{plan.steps.map((s, i) => <li key={i}><b>{stepTitle(s, i)}</b><p>{s.body}</p></li>)}</ol>
              : <label className="st-label">{plans.length ? 'Your message' : 'Message'}
                <textarea className="st-input" rows={6} maxLength={MAX_MESSAGE} value={form.body} onChange={set('body')} /></label>}
            <div className="st-row">
              <label className="st-label">Date<input className="st-input" type="date" min={istToday()} value={form.date} onChange={set('date')} required /></label>
              <label className="st-label">Time (IST)<input className="st-input" type="time" value={form.time} onChange={set('time')} required /></label>
              <button type="submit" className="st-btn primary" disabled={busy || !ready}>{links.length > 1 ? `Schedule ${links.length} messages` : 'Schedule message'}</button>
            </div>
          </form>
        </section>

        <section className="st-panel">
          <header><h3>Saved messages</h3><button type="button" className="st-btn sm" style={{ marginLeft: 'auto' }} onClick={() => { setError(''); setPlanEdit({}); }}><Plus size={14} />New saved messages</button></header>
          {!plans.length ? <p className="st-body st-hint" style={{ margin: 0 }}>Write your first message and its follow-ups once, then choose them for everyone you message.</p> : (
            <ul className="li-due">{plans.map(p => (
              <li key={p.id}>
                <div className="what"><b>{p.name}</b> <span className="st-muted">{p.steps.length > 1 ? `${p.steps.length - 1} follow-up${p.steps.length > 2 ? 's' : ''}` : 'No follow-ups'}</span></div>
                <button type="button" className="st-btn sm icon" aria-label={`Edit the saved messages ${p.name}`} title="Edit" onClick={() => { setError(''); setPlanEdit(p); }}><Pencil size={14} /></button>
                <button type="button" className="st-btn sm icon" aria-label={`Delete the saved messages ${p.name}`} title="Delete" disabled={busy} onClick={() => removePlan(p)}><Trash2 size={14} /></button>
              </li>
            ))}</ul>
          )}
        </section>

        <section className="st-panel">
          <header><h3>{FILTERS.find(f => f[0] === filter)[1]}</h3></header>
          {!shown.length ? <div className="st-empty"><b>{messages ? 'No messages here' : error ? 'The list could not be loaded' : 'Loading'}</b></div> : (
            <div className="st-scroll"><table className="st-table li-table">
              <thead><tr><th>Profile</th><th>Message</th><th>Time (IST)</th><th>Status</th><th>Scheduled by</th><th /></tr></thead>
              <tbody>{shown.map(m => {
                const status = messageStatus(m);
                const who = leadLabel(m);
                return (
                  <tr key={m.id}>
                    <td><a href={m.profile_url} target="_blank" rel="noopener noreferrer">{who}</a><div className="st-muted">{stepLabel(m)}</div></td>
                    <td className="msg"><span className="st-clamp" title={m.body}>{m.body}</span>{m.reply_note&&<p className="st-muted">{m.reply_note}</p>}</td>
                    <td>{istWhen(m.send_at)}</td>
                    <td><span className={`st-tag ${status.tone}`}><i /><span>{status.label}</span></span></td>
                    <td>{m.actor_name}</td>
                    <td><div className="st-row" style={{ flexWrap: 'nowrap' }}>
                      {m.state === 'scheduled' && <>
                        <button type="button" className="st-btn sm icon" aria-label={`Edit the message to ${who}`} title="Edit" onClick={() => { setError(''); setEditing(m); }}><Pencil size={14} /></button>
                        <button type="button" className="st-btn sm icon" aria-label={`Cancel the message to ${who}`} title="Cancel" disabled={busy} onClick={() => cancel(m)}><X size={14} /></button>
                      </>}
                      {m.state === 'sent' && !answered.has(m.thread) && <button type="button" className="st-btn sm" disabled={busy} onClick={() => markReplied(m)}><MessageSquareReply size={14} />They replied</button>}
                    </div></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
        <section className="st-panel">
          <header><h3>Activity</h3></header>
          {!activity.length?<p className="st-body st-hint">Scheduled drafts, completed sends and recorded replies will appear here.</p>:
            <div className="st-scroll"><table className="st-table"><thead><tr><th>Time (IST)</th><th>Lead</th><th>Action</th></tr></thead><tbody>
              {activity.map(event=><tr key={event.id}><td>{istWhen(event.created_at)}</td><td>{event.full_name||profileLabel(event.profile_url)}</td><td>{event.kind}</td></tr>)}
            </tbody></table></div>}
        </section>
      </main>
      {reply&&<Dialog title={`Reply from ${leadLabel(reply)}`} error={error} onClose={closeReply}
        actions={<button className="st-btn primary" disabled={busy} onClick={recordReply}>Record reply and stop follow-ups</button>}>
        <label className="st-label">Reply note (optional)<textarea className="st-input" rows={4} maxLength={1000} value={replyNote} onChange={e=>setReplyNote(e.target.value)}/></label>
      </Dialog>}
      {editing && <EditDialog key={editing.id} item={editing} busy={busy} error={error} onClose={closeEdit} onSave={saveEdit} />}
      {planEdit && <PlanDialog key={planEdit.id || 'new'} plan={planEdit} busy={busy} error={error} onClose={closePlan} onSave={savePlan} />}
    </div>
  );
}
