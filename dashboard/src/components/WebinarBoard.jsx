import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Pause, Play, Plus, RefreshCw, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { webinarMail, webinarNew, webinarOverview, webinarPause, webinarRemove, webinarRetry, webinarSave, webinarSend, webinarTest } from '../lib/atsClient';
import { inAustralia, renderWebinarEmail } from '../lib/webinarEmail';
import { formatIstTime } from '../lib/phoneCopy';

// The Webinar page of the Email dashboard: the registrations from the Google Sheet and the emails of the webinar (the confirmation and any
// number of reminders). Each email has its own text (edited here, previewed exactly as it is sent), its own test send and its own Send:
// it goes only to In Australia = Yes registrations, each address once, one every 60 to 64 seconds. The send log keeps every email as it went out.
const nf = new Intl.NumberFormat('en-IN');
const STATUS = { sent: 'Sent', queued: 'Waiting', sending: 'Sending', failed: 'Failed' };
const TABS = [['email', 'Email'], ['log', 'Send log'], ['registrations', 'Registrations'], ['numbers', 'Numbers']];
const FIELDS = [
  ['name', 'Name of this email (only for you, e.g. Reminder 1 day before)'], ['subject', 'Subject'], ['greeting', 'Greeting ({{first_name}} is replaced)'], ['intro', 'Opening line', true],
  ['headline', 'Headline'], ['title', 'Webinar title'], ['dateText', 'Date and time (as shown)'], ['startUtc', 'Start for calendars (UTC, like 2026-11-26T06:30:00Z)'],
  ['host', 'Host'], ['zoomUrl', 'Zoom link'], ['meetingId', 'Meeting ID'], ['passcode', 'Passcode'], ['description', 'Description', true], ['closing', 'Closing line', true],
  ['questionsTo', 'Questions to (optional)'], ['posterUrl', 'Poster image link (https)'], ['signature', 'Signed by']
];
const formOf = (c) => ({ ...c, points: (c.points || []).join('\n') });

function Bars({ items }) {
  const top = Math.max(1, ...items.map(i => i.n));
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {items.map(i => (
        <div key={i.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px,220px) minmax(0,1fr) 48px', gap: 12, alignItems: 'center' }}>
          <span className="st-muted" style={{ fontSize: 13 }}>{i.label}</span>
          <div className="st-bar" style={{ height: 10 }}><i style={{ width: `${(i.n / top) * 100}%`, background: '#09214E', minWidth: i.n ? 3 : 0 }} /></div>
          <span style={{ textAlign: 'right' }}>{nf.format(i.n)}</span>
        </div>
      ))}
    </div>
  );
}

// One sent email, exactly as it went out.
function SentMail({ id, onClose }) {
  const [mail, setMail] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { webinarMail(id).then(setMail).catch(e => setError(e.message)); }, [id]);
  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="st-modal" role="dialog" aria-modal="true" aria-label="Sent email" style={{ width: 'min(860px,100%)' }}>
        <div className="st-d-head">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: 17 }}>{mail?.subject || 'Email'}</h2>
            <p className="st-d-sub">{mail ? `To ${mail.row.name ? `${mail.row.name} · ` : ''}${mail.row.email} · ${STATUS[mail.row.status] || mail.row.status}${mail.row.sent_at ? ` · ${formatIstTime(mail.row.sent_at)}` : ''}` : 'Loading'}</p>
          </div>
          <button type="button" className="st-btn icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {error && <p role="alert" className="st-alert" style={{ margin: 16 }}>{error}</p>}
        {mail && !mail.exact && <p className="st-note" style={{ margin: '0 16px 8px' }}>{mail.row.status === 'sent' ? 'Sent before emails were kept: this is the same email rebuilt from its current text.' : 'Not sent yet: this is what will go out.'}</p>}
        {mail?.row.error && <p className="st-alert" style={{ margin: '0 16px 8px' }}>{mail.row.error}</p>}
        {mail && <iframe title="Sent email" srcDoc={mail.html} sandbox="" style={{ flex: 1, width: '100%', border: 0, background: '#f2f4f7' }} />}
      </section>
    </div>
  );
}

export default function WebinarBoard() {
  const [data, setData] = useState(null);
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('email');
  const [form, setForm] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [q, setQ] = useState('');
  const [logEmail, setLogEmail] = useState('all');
  const [viewId, setViewId] = useState(null);
  const load = useCallback(async (k, keepForm) => {
    setError('');
    try {
      const d = await webinarOverview(k || undefined);
      setData(d); setKey(d.selected);
      if (!keepForm) { setForm(formOf(d.config)); setDirty(false); }
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const sending = (data?.log || []).some(l => l.status === 'queued' || l.status === 'sending');
  useEffect(() => { // while emails are going out, the numbers and the log follow
    if (!sending) return undefined;
    const t = setInterval(() => load(key, true), 20_000);
    return () => clearInterval(t);
  }, [sending, key, load]);
  const act = async (fn, done, next) => {
    setBusy(true); setError(''); setNote('');
    try { const r = await fn(); setNote(typeof done === 'function' ? done(r) : done); await load(next ? next(r) : key, !next && dirty); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const pick = (k) => {
    if (k === key) return;
    if (dirty && !window.confirm('This email has changes that are not saved. Leave them?')) return;
    setNote(''); load(k);
  };
  const config = useMemo(() => (form ? { ...form, points: String(form.points || '').split('\n').map(s => s.trim()).filter(Boolean) } : null), [form]);
  const preview = useMemo(() => (config ? renderWebinarEmail(config, 'Priya Sharma') : null), [config]);
  const nameOf = useMemo(() => Object.fromEntries((data?.emails || []).map(e => [e.campaign, e.name || e.campaign])), [data]);
  const sentBy = useMemo(() => Object.fromEntries((data?.log || []).filter(l => l.campaign === key).map(l => [l.email, l])), [data, key]);
  const needle = q.trim().toLowerCase();
  const rows = useMemo(() => (data?.rows || []).filter(r => !needle || Object.values(r).join(' ').toLowerCase().includes(needle)), [data, needle]);
  const log = useMemo(() => (data?.log || []).filter(r => (logEmail === 'all' || r.campaign === logEmail) && (!needle || `${r.email} ${r.name} ${r.status} ${r.subject || ''} ${r.error || ''}`.toLowerCase().includes(needle))), [data, needle, logEmail]);
  const set = (k) => (e) => { setForm(f => ({ ...f, [k]: e.target.value })); setDirty(true); };

  if (error && !data) return <p role="alert" className="st-alert">{error}</p>;
  if (!data) return <p className="st-hint">Loading the registrations</p>;
  const n = data.numbers;
  const current = data.emails.find(e => e.campaign === key) || data.emails[0];
  const sentAny = (k) => (data.log || []).some(l => l.campaign === k);
  const send = () => {
    if (dirty) { setError('Save the email first, so the saved text is what goes out.'); return; }
    if (!n.notSent) { setNote(`Everyone with In Australia = Yes has already been sent "${current.name}".`); return; }
    if (!window.confirm(`Send "${current.name}" to ${n.notSent} registration${n.notSent === 1 ? '' : 's'} with In Australia = Yes?\n\nSubject: ${current.subject}\n\nOne goes out every 60 to 64 seconds, so this takes about ${Math.ceil((n.notSent * 62) / 60)} minutes. You can close the dashboard meanwhile.`)) return;
    act(() => webinarSend(key), (r) => `${r.added} added to the queue. ${r.queued} waiting to be sent, one every 60 to 64 seconds.`);
  };
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="st-panel">
        <header><h3>Emails of this webinar</h3><p>The confirmation and the reminders. Each one is sent separately, to everyone with In Australia = Yes</p></header>
        <div className="st-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: 16, alignItems: 'center' }}>
          {data.emails.map(e => {
            const m = data.perEmail[e.campaign];
            return (
              <button key={e.campaign} type="button" className="st-chip" aria-pressed={e.campaign === key} onClick={() => pick(e.campaign)} title={e.subject}>
                {e.name || e.campaign}<small>{nf.format(m.sent)} of {nf.format(m.eligible)} sent{m.queued ? ` · ${nf.format(m.queued)} waiting` : ''}</small>
              </button>
            );
          })}
          <button type="button" className="st-btn sm" disabled={busy} onClick={() => act(() => webinarNew(key), (r) => `"${r.config.name}" added, copied from "${current.name}". Change its subject and text, save, then Send.`, (r) => r.config.campaign)}><Plus size={16} />New reminder</button>
          {data.emails.length > 1 && !sentAny(key) && <button type="button" className="st-btn sm ghost" disabled={busy} onClick={() => { if (window.confirm(`Delete "${current.name}"? Nobody has been sent it.`)) act(() => webinarRemove(key), 'Deleted', () => ''); }}><Trash2 size={16} />Delete this email</button>}
        </div>
      </section>

      <dl className="st-strip">
        <div><dt>Registrations</dt><dd>{nf.format(n.total)}</dd></div>
        <div><dt>In Australia</dt><dd>{nf.format(n.inAustralia)}<small>{nf.format(n.outside)} not in Australia</small></dd></div>
        <div><dt>Get this email</dt><dd>{nf.format(n.eligible)}<small>In Australia, valid email, each address once</small></dd></div>
        <div><dt>Sent</dt><dd>{nf.format(n.sent)}</dd></div>
        <div><dt>Waiting</dt><dd>{nf.format(n.queued)}</dd></div>
        <div className={n.failed ? 'is-red' : ''}><dt>Failed</dt><dd>{nf.format(n.failed)}</dd></div>
        <div><dt>Not sent this yet</dt><dd>{nf.format(n.notSent)}</dd></div>
      </dl>
      <div className="st-head-tools" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="st-btn primary" disabled={busy || !n.notSent} onClick={send}><Send size={16} />Send "{current.name}" to {nf.format(n.notSent)}</button>
        {data.state.paused
          ? <button type="button" className="st-btn" disabled={busy} onClick={() => act(() => webinarPause(false), 'Sending again')}><Play size={16} />Resume</button>
          : <button type="button" className="st-btn" disabled={busy || !sending} onClick={() => act(() => webinarPause(true), 'Paused. The waiting emails stay in the queue')}><Pause size={16} />Pause</button>}
        <button type="button" className="st-btn" disabled={busy || !(data.log || []).some(l => l.status === 'failed')} onClick={() => act(webinarRetry, (r) => `${r.requeued} back in the queue`)}><RotateCcw size={16} />Try failed again</button>
        <button type="button" className="st-btn" disabled={busy} onClick={() => act(async () => {}, '')}><RefreshCw size={16} />Refresh</button>
        <span className="st-hint">{data.state.paused ? 'Paused' : sending ? (data.state.running ? 'Sending now, one every 60 to 64 seconds' : 'Waiting to start') : 'Nothing is being sent'} · from the sales mailbox</span>
      </div>
      {note && <p className="st-note" role="status">{note}</p>}
      {error && <p role="alert" className="st-alert">{error}</p>}

      <div className="st-seg" role="tablist" aria-label="Webinar">
        {TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {(tab === 'registrations' || tab === 'log') && (
        <div className="st-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="st-search" style={{ maxWidth: 360 }}><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search" aria-label="Search" /></label>
          {tab === 'log' && (
            <select className="st-input" style={{ width: 'auto' }} value={logEmail} onChange={e => setLogEmail(e.target.value)} aria-label="Which email">
              <option value="all">All emails</option>
              {data.emails.map(e => <option key={e.campaign} value={e.campaign}>{e.name || e.campaign}</option>)}
            </select>
          )}
        </div>
      )}

      {tab === 'email' && form && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16, alignItems: 'start' }}>
          <section className="st-panel">
            <header><h3>{current.name}</h3><p>{dirty ? 'Changes not saved yet' : 'Saved · sent from the sales mailbox'}</p></header>
            <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
              {FIELDS.map(([k, label, long]) => (
                <label key={k} className="st-label" style={{ display: 'grid', gap: 4 }}>{label}
                  {long ? <textarea className="st-input" rows={3} value={form[k] || ''} onChange={set(k)} /> : <input className="st-input" value={form[k] || ''} onChange={set(k)} />}
                </label>
              ))}
              <label className="st-label" style={{ display: 'grid', gap: 4 }}>What it covers (one per line)<textarea className="st-input" rows={5} value={form.points || ''} onChange={set('points')} /></label>
              <div className="st-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="st-btn primary" disabled={busy} onClick={() => act(() => webinarSave(config), 'Saved', (r) => r.config.campaign)}>Save the email</button>
                <input className="st-input" style={{ width: 240 }} type="email" value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="Your email, for a test" aria-label="Test address" />
                <button type="button" className="st-btn" disabled={busy || !testTo} onClick={() => act(async () => { await webinarSave(config); return webinarTest(testTo, key); }, (r) => `Test sent to ${r.sentTo}: exactly the email that goes out`, () => key)}>Save and send a test</button>
              </div>
            </div>
          </section>
          <section className="st-panel">
            <header><h3>Preview</h3><p>Subject: {preview?.subject}</p></header>
            <iframe title="Email preview" srcDoc={preview?.html || ''} style={{ width: '100%', height: 1100, border: 0, background: '#f2f4f7' }} sandbox="" />
          </section>
        </div>
      )}

      {tab === 'log' && (
        <section className="st-panel">
          <header><h3>Send log</h3><p>{nf.format(log.length)} email{log.length === 1 ? '' : 's'} · India time · View shows the email exactly as it went out</p></header>
          <div className="st-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }}>
            <thead><tr><th>Email</th><th>To</th><th>Name</th><th>Subject</th><th>Status</th><th>Queued</th><th>Sent</th><th>Problem</th><th /></tr></thead>
            <tbody>
              {log.map(r => (
                <tr key={r.id} style={{ cursor: 'default' }}>
                  <td>{nameOf[r.campaign] || r.campaign}</td><td>{r.email}</td><td>{r.name}</td>
                  <td style={{ maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.subject || ''}>{r.subject || <span className="st-muted">–</span>}</td>
                  <td>{STATUS[r.status] || r.status}</td><td>{r.queued_at ? formatIstTime(r.queued_at) : ''}</td><td>{r.sent_at ? formatIstTime(r.sent_at) : ''}</td>
                  <td style={{ whiteSpace: 'normal' }}>{r.error}</td>
                  <td><button type="button" className="st-btn sm" onClick={() => setViewId(r.id)}><Eye size={16} />View</button></td>
                </tr>
              ))}
              {!log.length && <tr><td colSpan={9} className="st-muted" style={{ padding: 16 }}>Nothing sent yet.</td></tr>}
            </tbody>
          </table></div>
        </section>
      )}

      {tab === 'registrations' && (
        <section className="st-panel">
          <header><h3>Registrations</h3><p>{nf.format(rows.length)} of {nf.format(data.rows.length)} · from the Google Sheet · the last column is about "{current.name}"</p></header>
          <div className="st-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }}>
            <thead><tr><th>Submitted (Melbourne)</th><th>Name</th><th>Email</th><th>In Australia</th><th>Visa status</th><th>Course</th><th>Specialization</th><th>University</th><th>Mobile</th><th>{current.name}</th></tr></thead>
            <tbody>{rows.map((r, i) => {
              const s = sentBy[String(r.Email || '').trim().toLowerCase()];
              return (
                <tr key={i} style={{ cursor: 'default' }}>
                  <td>{r['Submitted At (Melbourne)']}</td><td>{r['Full Name']}</td><td>{r.Email}</td>
                  <td>{inAustralia(r) ? <b>Yes</b> : <span className="st-muted">{r['In Australia'] || 'No'}</span>}</td>
                  <td>{r['Visa Status']}</td><td>{r.Course}</td><td>{r.Specialization}</td><td>{r.University}</td><td>{r['Mobile Number']}</td>
                  <td>{s ? `${STATUS[s.status] || s.status}${s.sent_at ? ` · ${formatIstTime(s.sent_at)}` : ''}` : inAustralia(r) ? <span className="st-muted">Not yet</span> : <span className="st-muted">Not emailed (outside Australia)</span>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </section>
      )}

      {tab === 'numbers' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16 }}>
          <section className="st-panel"><header><h3>Each email</h3><p>Sent out of the people who get it</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={data.emails.map(e => ({ label: e.name || e.campaign, n: data.perEmail[e.campaign].sent }))} /></div></section>
          <section className="st-panel"><header><h3>Registrations each day</h3><p>Melbourne date</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.perDay.map(d => ({ label: d.day, n: d.n }))} /></div></section>
          <section className="st-panel"><header><h3>Visa status</h3><p>All registrations</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.byVisa} /></div></section>
          <section className="st-panel"><header><h3>Course</h3><p>All registrations</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.byCourse} /></div></section>
          <section className="st-panel"><header><h3>Visa pathway interest</h3><p>All registrations</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.byInterest} /></div></section>
        </div>
      )}
      {viewId && <SentMail id={viewId} onClose={() => setViewId(null)} />}
    </div>
  );
}
