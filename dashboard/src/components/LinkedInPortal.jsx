import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bell, Check, Copy, LogOut, MessageSquareReply, MessageSquareShare, Pencil, RefreshCw, X } from 'lucide-react';
import { TASKS_CSS } from './tasksStyles';
import { linkedin } from '../lib/atsClient';
import { istSendAt, istToday } from '../lib/outreachCustom';
import { FILTERS, MAX_MESSAGE, inFilter, isDue, istInputs, istWhen, messageStatus, profileLabel, readLinks } from '../lib/linkedin';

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
.li-alerts{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:20px}
.li-table td{height:auto;padding-top:10px;padding-bottom:10px;vertical-align:top}
.li-table tbody tr{cursor:default}
.li-table td.msg{white-space:normal;min-width:240px;max-width:420px;overflow-wrap:anywhere}
`;

const emptyForm = () => ({ links: '', body: '', date: istToday(), time: '' });
const alertState = () => ('Notification' in window ? Notification.permission : 'unsupported');

function EditDialog({ item, busy, error, onClose, onSave }) {
  const [form, setForm] = useState(() => ({ body: item.body, ...istInputs(item.send_at) }));
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));
  const title = `Message to ${profileLabel(item.profile_url)}`;
  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="st-modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} style={{ width: 'min(620px,100%)', height: 'auto' }}>
        <header className="st-d-head"><h2>{title}</h2><button type="button" className="st-btn ghost icon" style={{ marginLeft: 'auto' }} aria-label="Close" onClick={onClose}><X size={16} /></button></header>
        <div className="st-d-body li-form">
          {error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{error}</p>}
          <label className="st-label">Message<textarea className="st-input" rows={8} maxLength={MAX_MESSAGE} value={form.body} onChange={set('body')} /></label>
          <div className="st-row">
            <label className="st-label">Date<input className="st-input" type="date" min={istToday()} value={form.date} onChange={set('date')} /></label>
            <label className="st-label">Time (IST)<input className="st-input" type="time" value={form.time} onChange={set('time')} /></label>
          </div>
        </div>
        <footer className="st-d-foot"><button type="button" className="st-btn" onClick={onClose}>Close</button><button type="button" className="st-btn primary" disabled={busy || !form.body.trim()} onClick={() => onSave(form)}>Save</button></footer>
      </div>
    </div>
  );
}

// Orbit keeps the message and the time; the person sends it from their own LinkedIn.
export default function LinkedInPortal({ member, onSwitchPortal, onLogout }) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [opened, setOpened] = useState(() => new Set()); // profiles opened from here, waiting for "I sent it"
  const [alerts, setAlerts] = useState(alertState);

  const load = useCallback(async () => {
    try {
      setMessages((await linkedin('list')).messages || []);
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
  const due = all.filter(m => isDue(m));
  const shown = all.filter(m => inFilter(m, filter));
  const { links, wrong } = readLinks(form.links);
  const ready = links.length > 0 && !wrong.length && form.body.trim() !== '' && form.date && form.time;

  const schedule = async () => {
    const sendAt = istSendAt(form.date, form.time);
    if (!sendAt) return setError('Pick a date and time.');
    const ok = await act(() => linkedin('schedule', { links, body: form.body, sendAt }), ({ added }) => `${added} message${added === 1 ? '' : 's'} scheduled for ${istWhen(sendAt)}.${added < links.length ? ` ${links.length - added} already had a message at that time.` : ''}`);
    if (ok) setForm(f => ({ ...f, links: '' }));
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
  const saveEdit = async (f) => {
    const sendAt = istSendAt(f.date, f.time);
    if (!sendAt) return setError('Pick a date and time.');
    if (await act(() => linkedin('edit', { id: editing.id, body: f.body, sendAt }), 'Message updated.')) setEditing(null);
    return undefined;
  };
  const cancel = (m) => {
    if (window.confirm(`Cancel the message to ${profileLabel(m.profile_url)}?`)) act(() => linkedin('cancel', { id: m.id }), 'Message cancelled.');
  };
  const markSent = (m) => act(() => linkedin('sent', { id: m.id }), `Marked as sent to ${profileLabel(m.profile_url)}.`);

  return (
    <div className="st">
      <style>{TASKS_CSS}{CSS}</style>
      <nav className="st-side" aria-label="LinkedIn">
        <div className="st-brand"><span className="st-mark"><MessageSquareShare size={20} /></span><div><b>LinkedIn</b><span>Messages</span></div></div>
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
          <div><h1>LinkedIn messages</h1><p>Orbit tells you when it is time. You send it from your own LinkedIn · India time</p></div>
          <div className="st-head-tools"><button type="button" className="st-btn" disabled={busy} onClick={load}><RefreshCw size={14} />Refresh</button></div>
        </header>
        {error && !editing && <p role="alert" className="st-alert">{error}</p>}
        {notice && <p role="status" className="st-preview" style={{ marginBottom: 16 }}>{notice}</p>}

        {alerts === 'default' && <div className="li-alerts"><button type="button" className="st-btn" onClick={async () => setAlerts(await Notification.requestPermission())}><Bell size={14} />Turn on alerts</button><p className="st-hint">So you are told even when another tab is in front. Orbit must be open in a tab.</p></div>}
        {alerts === 'denied' && <p className="st-hint" style={{ marginBottom: 20 }}>Alerts are blocked for this site in your browser. Allow notifications in the site settings beside the address. Until then, the reminder shows only inside Orbit.</p>}

        {due.length > 0 && (
          <section className="st-panel">
            <header><h3>Ready to send</h3></header>
            <ul className="li-due">{due.map(m => {
              const who = profileLabel(m.profile_url);
              const went = opened.has(m.id);
              return (
                <li key={m.id}>
                  <div className="what"><b>{who}</b> <span className="st-muted">{istWhen(m.send_at)}</span><p>{m.body}</p></div>
                  <button type="button" className={`st-btn ${went ? '' : 'primary'}`} aria-label={`Copy the message and open ${who}`} onClick={() => copyAndOpen(m)}><Copy size={14} />{went ? 'Copy and open again' : 'Copy and open profile'}</button>
                  <button type="button" className={`st-btn ${went ? 'primary' : ''}`} aria-label={`I sent the message to ${who}`} disabled={busy} onClick={() => markSent(m)}><Check size={14} />I sent it</button>
                </li>
              );
            })}</ul>
          </section>
        )}

        <section className="st-panel">
          <header><h3>New message</h3></header>
          <form className="st-body li-form" onSubmit={e => { e.preventDefault(); schedule(); }}>
            <label className="st-label">Profile links, one per line
              <textarea className="st-input" rows={3} value={form.links} onChange={set('links')} placeholder="https://www.linkedin.com/in/name" /></label>
            {wrong.length > 0 && <p role="alert" className="st-late" style={{ margin: 0 }}>Not a profile link: {wrong[0]}</p>}
            <label className="st-label">Message
              <textarea className="st-input" rows={6} maxLength={MAX_MESSAGE} value={form.body} onChange={set('body')} /></label>
            <div className="st-row">
              <label className="st-label">Date<input className="st-input" type="date" min={istToday()} value={form.date} onChange={set('date')} required /></label>
              <label className="st-label">Time (IST)<input className="st-input" type="time" value={form.time} onChange={set('time')} required /></label>
              <button type="submit" className="st-btn primary" disabled={busy || !ready}>{links.length > 1 ? `Schedule ${links.length} messages` : 'Schedule message'}</button>
            </div>
          </form>
        </section>

        <section className="st-panel">
          <header><h3>{FILTERS.find(f => f[0] === filter)[1]}</h3></header>
          {!shown.length ? <div className="st-empty"><b>{messages ? 'No messages here' : error ? 'The list could not be loaded' : 'Loading'}</b></div> : (
            <div className="st-scroll"><table className="st-table li-table">
              <thead><tr><th>Profile</th><th>Message</th><th>Time (IST)</th><th>Status</th><th>Scheduled by</th><th /></tr></thead>
              <tbody>{shown.map(m => {
                const status = messageStatus(m);
                const who = profileLabel(m.profile_url);
                return (
                  <tr key={m.id}>
                    <td><a href={m.profile_url} target="_blank" rel="noopener noreferrer">{who}</a></td>
                    <td className="msg"><span className="st-clamp" title={m.body}>{m.body}</span></td>
                    <td>{istWhen(m.send_at)}</td>
                    <td><span className={`st-tag ${status.tone}`}><i /><span>{status.label}</span></span></td>
                    <td>{m.actor_name}</td>
                    <td><div className="st-row" style={{ flexWrap: 'nowrap' }}>
                      {m.state === 'scheduled' && <>
                        <button type="button" className="st-btn sm icon" aria-label={`Edit the message to ${who}`} title="Edit" onClick={() => { setError(''); setEditing(m); }}><Pencil size={14} /></button>
                        <button type="button" className="st-btn sm icon" aria-label={`Cancel the message to ${who}`} title="Cancel" disabled={busy} onClick={() => cancel(m)}><X size={14} /></button>
                      </>}
                      {m.state === 'sent' && !m.replied_at && <button type="button" className="st-btn sm" disabled={busy} onClick={() => act(() => linkedin('replied', { id: m.id }), `Marked as replied: ${who}.`)}><MessageSquareReply size={14} />They replied</button>}
                    </div></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
      </main>
      {editing && <EditDialog key={editing.id} item={editing} busy={busy} error={error} onClose={closeEdit} onSave={saveEdit} />}
    </div>
  );
}
