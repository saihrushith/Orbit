import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Image as ImageIcon, KeyRound, LogOut, MessageSquareShare, Pause, Pencil, Play, RefreshCw, X } from 'lucide-react';
import { TASKS_CSS } from './tasksStyles';
import { linkedin } from '../lib/atsClient';
import { istSendAt, istToday } from '../lib/outreachCustom';
import { ACCOUNT_STOPS, FILTERS, MAX_MESSAGE, inFilter, istInputs, istWhen, messageStatus, profileLabel, readLinks } from '../lib/linkedin';

const CSS = `
.li-form{display:grid;gap:14px;max-width:760px}
.li-form .st-label{display:grid;gap:4px}
.li-form .st-row{gap:12px;align-items:end;flex-wrap:wrap}
.li-account{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.li-account p{flex:1;min-width:220px;margin:0}
.li-table td{height:auto;padding-top:10px;padding-bottom:10px;vertical-align:top}
.li-table tbody tr{cursor:default}
.li-table td.msg{white-space:normal;min-width:240px;max-width:420px;overflow-wrap:anywhere}
.li-table td.why{white-space:normal;min-width:180px;max-width:300px}
.li-shot{flex:1;min-height:0;overflow:auto;padding:16px;background:var(--st-hover)}
.li-shot img{display:block;max-width:100%;margin:auto;border:1px solid var(--st-line-2)}
`;

const emptyForm = () => ({ links: '', body: '', date: istToday(), time: '10:00' });

function Dialog({ title, onClose, children, foot, style }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="st-modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} style={style}>
        <header className="st-d-head"><h2>{title}</h2><button type="button" className="st-btn ghost icon" style={{ marginLeft: 'auto' }} aria-label="Close" onClick={onClose}><X size={16} /></button></header>
        {children}
        {foot && <footer className="st-d-foot">{foot}</footer>}
      </div>
    </div>
  );
}

export default function LinkedInPortal({ member, onSwitchPortal, onLogout }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [shot, setShot] = useState(null);
  const [cap, setCap] = useState('');

  const load = useCallback(async () => {
    try {
      const out = await linkedin('list');
      setData(out);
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
      if (done) setNotice(typeof done === 'function' ? done(out) : done);
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally { setBusy(false); }
  };
  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));

  const account = data?.account;
  const messages = data?.messages || [];
  const { links, wrong } = readLinks(form.links);
  const ready = links.length > 0 && !wrong.length && form.body.trim() !== '' && form.body.length <= MAX_MESSAGE;
  const stop = account && (!account.signed_in ? ACCOUNT_STOPS.signed_out : account.paused_reason && (ACCOUNT_STOPS[account.paused_reason] || ACCOUNT_STOPS.manual));

  const schedule = async () => {
    const sendAt = istSendAt(form.date, form.time);
    if (!sendAt) return setError('Pick a date and time.');
    const ok = await act(() => linkedin('schedule', { links, body: form.body, sendAt }), ({ added }) => `${added} message${added === 1 ? '' : 's'} scheduled for ${istWhen(sendAt)}.${added < links.length ? ` ${links.length - added} already had a message at that time.` : ''}`);
    if (ok) setForm(f => ({ ...f, links: '' }));
    return undefined;
  };
  const test = () => act(() => linkedin('schedule', { links, body: form.body, test: true }), 'Test started. The result shows in the list in about a minute. Nothing is sent.');
  const openLogin = async () => {
    // Opened straight from the click, so the browser does not block it.
    const tab = window.open('', '_blank');
    setError('');
    try {
      const { url } = await linkedin('login');
      if (!tab) throw new Error('Your browser blocked the sign-in page. Allow pop-ups for this site and try again.');
      tab.opener = null;
      tab.location.replace(url);
    } catch (e) { tab?.close(); setError(e.message); }
  };
  const openShot = async (item) => {
    setError('');
    try { setShot({ item, image: (await linkedin('shot', { id: item.id })).image }); } catch (e) { setError(e.message); }
  };
  const closeShot = useCallback(() => setShot(null), []);
  const closeEdit = useCallback(() => setEditing(null), []);
  const saveEdit = async () => {
    const sendAt = istSendAt(editing.date, editing.time);
    if (!sendAt) return setError('Pick a date and time.');
    if (await act(() => linkedin('edit', { id: editing.id, body: editing.body, sendAt }), 'Message updated.')) setEditing(null);
    return undefined;
  };
  const cancel = (item) => {
    if (window.confirm(`Cancel the message to ${item.person_name || profileLabel(item.profile_url)}?`)) act(() => linkedin('cancel', { id: item.id }), 'Message cancelled.');
  };
  const saveCap = () => act(() => linkedin('settings', { dailyCap: Number(cap) }), 'Daily limit saved.').then(ok => ok && setCap(''));

  const shown = messages.filter(m => inFilter(m, filter));
  return (
    <div className="st">
      <style>{TASKS_CSS}{CSS}</style>
      <nav className="st-side" aria-label="LinkedIn">
        <div className="st-brand"><span className="st-mark"><MessageSquareShare size={20} /></span><div><b>LinkedIn</b><span>Messages</span></div></div>
        <div className="st-group">
          <div className="st-group-title">Show</div>
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" className="st-nav" aria-current={filter === key} onClick={() => setFilter(key)}>
              {label}<small className="st-nav-count">{messages.filter(m => inFilter(m, key)).length}</small>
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
          <div><h1>LinkedIn messages</h1><p>Sent to your connections at the time you set · India time</p></div>
          <div className="st-head-tools"><button type="button" className="st-btn" disabled={busy} onClick={load}><RefreshCw size={14} />Refresh</button></div>
        </header>
        {error && !editing && <p role="alert" className="st-alert">{error}</p>}
        {notice && <p role="status" className="st-preview" style={{ marginBottom: 16 }}>{notice}</p>}

        <section className="st-panel">
          <header><h3>Account</h3></header>
          <div className="st-body li-account">
            {!account ? <p className="st-hint">{error ? 'The account could not be loaded.' : 'Loading'}</p> : <>
              <p><span className={`st-dot ${stop ? 'red' : 'green'}`} />{stop || `Signed in and sending. ${account.today} of ${account.daily_cap} used for today.`}</p>
              <label className="st-label st-row">Daily limit
                <input className="st-input" type="number" min="1" max="25" style={{ width: 64 }} value={cap === '' ? account.daily_cap : cap} onChange={e => setCap(e.target.value)} /></label>
              {cap !== '' && Number(cap) !== account.daily_cap && <button type="button" className="st-btn" disabled={busy} onClick={saveCap}>Save limit</button>}
              {account.signed_in && (account.paused_reason
                ? !['checkpoint', 'signed_out'].includes(account.paused_reason) && <button type="button" className="st-btn" disabled={busy} onClick={() => act(() => linkedin('settings', { paused: false }), 'Sending is on again.')}><Play size={14} />Resume</button>
                : <button type="button" className="st-btn" disabled={busy} onClick={() => act(() => linkedin('settings', { paused: true }), 'Sending is paused.')}><Pause size={14} />Pause</button>)}
              <button type="button" className={`st-btn ${account.signed_in && !['checkpoint', 'restricted'].includes(account.paused_reason) ? '' : 'primary'}`} onClick={openLogin}><KeyRound size={14} />{account.signed_in ? 'Open LinkedIn' : 'Sign in to LinkedIn'}</button>
            </>}
          </div>
        </section>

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
              <button type="button" className="st-btn" disabled={busy || !ready || links.length !== 1 || Boolean(stop)} onClick={test}>Test without sending</button>
            </div>
            <p className="st-hint">Only people already connected to the account can be messaged. Messages go one at a time, at least 3 minutes apart.</p>
          </form>
        </section>

        <section className="st-panel">
          <header><h3>{FILTERS.find(f => f[0] === filter)[1]}</h3></header>
          {!shown.length ? <div className="st-empty"><b>{data ? 'No messages here' : 'Loading'}</b></div> : (
            <div className="st-scroll"><table className="st-table li-table">
              <thead><tr><th>Person</th><th>Message</th><th>Time (IST)</th><th>Status</th><th>Details</th><th /></tr></thead>
              <tbody>{shown.map(m => {
                const status = messageStatus(m);
                const who = m.person_name || profileLabel(m.profile_url);
                return (
                  <tr key={m.id}>
                    <td><a href={m.profile_url} target="_blank" rel="noopener noreferrer">{who}</a></td>
                    <td className="msg"><span className="st-clamp" title={m.body}>{m.body}</span></td>
                    <td>{istWhen(m.send_at)}</td>
                    <td><span className={`st-tag ${status.tone}`}><i /><span>{status.label}</span></span></td>
                    <td className="why">{m.reason || (m.replied_at ? `Reply seen ${istWhen(m.replied_at)}` : '')}</td>
                    <td><div className="st-row" style={{ flexWrap: 'nowrap' }}>
                      {m.has_shot && <button type="button" className="st-btn sm icon" aria-label={`See the LinkedIn page for ${who}`} title="See the LinkedIn page" onClick={() => openShot(m)}><ImageIcon size={14} /></button>}
                      {m.state === 'scheduled' && !m.test_only && <button type="button" className="st-btn sm icon" aria-label={`Edit the message to ${who}`} title="Edit" onClick={() => { setError(''); setEditing({ id: m.id, who, body: m.body, ...istInputs(m.send_at) }); }}><Pencil size={14} /></button>}
                      {m.state === 'scheduled' && <button type="button" className="st-btn sm icon" aria-label={`Cancel the message to ${who}`} title="Cancel" disabled={busy} onClick={() => cancel(m)}><X size={14} /></button>}
                    </div></td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
      </main>
      {editing && (
        <Dialog title={`Message to ${editing.who}`} onClose={closeEdit} style={{ width: 'min(620px,100%)', height: 'auto' }}
          foot={<><button type="button" className="st-btn" onClick={closeEdit}>Close</button><button type="button" className="st-btn primary" disabled={busy || !editing.body.trim()} onClick={saveEdit}>Save</button></>}>
          <div className="st-d-body li-form">
            {error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{error}</p>}
            <label className="st-label">Message<textarea className="st-input" rows={8} maxLength={MAX_MESSAGE} value={editing.body} onChange={e => setEditing(s => ({ ...s, body: e.target.value }))} /></label>
            <div className="st-row">
              <label className="st-label">Date<input className="st-input" type="date" min={istToday()} value={editing.date} onChange={e => setEditing(s => ({ ...s, date: e.target.value }))} /></label>
              <label className="st-label">Time (IST)<input className="st-input" type="time" value={editing.time} onChange={e => setEditing(s => ({ ...s, time: e.target.value }))} /></label>
            </div>
          </div>
        </Dialog>
      )}
      {shot && (
        <Dialog title={`LinkedIn page: ${shot.item.person_name || profileLabel(shot.item.profile_url)}`} onClose={closeShot}>
          <div className="li-shot"><img src={`data:image/jpeg;base64,${shot.image}`} alt="The LinkedIn page when the worker finished this message" /></div>
        </Dialog>
      )}
    </div>
  );
}
