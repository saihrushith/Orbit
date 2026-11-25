import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pause, Play, RefreshCw, RotateCcw, Send } from 'lucide-react';
import { webinarOverview, webinarPause, webinarRetry, webinarSave, webinarSend, webinarTest } from '../lib/atsClient';
import { inAustralia, renderWebinarEmail } from '../lib/webinarEmail';
import { formatIstTime } from '../lib/phoneCopy';

// The Webinar page of the Email dashboard: the registrations from the Google Sheet, the email (edited here, previewed exactly as it is sent),
// a test email, and the Send button. Only In Australia = Yes registrations are emailed, each address once, one every 60 to 64 seconds.
const nf = new Intl.NumberFormat('en-IN');
const STATUS = { sent: 'Sent', queued: 'Waiting', sending: 'Sending', failed: 'Failed' };
const TABS = [['registrations', 'Registrations'], ['log', 'Send log'], ['email', 'Email'], ['numbers', 'Numbers']];
const FIELDS = [
  ['subject', 'Subject'], ['greeting', 'Greeting ({{first_name}} is replaced)'], ['intro', 'Opening line', true], ['headline', 'Headline'], ['title', 'Webinar title'],
  ['dateText', 'Date and time (as shown)'], ['startUtc', 'Start for calendars (UTC, like 2026-11-26T06:30:00Z)'], ['host', 'Host'], ['zoomUrl', 'Zoom link'], ['meetingId', 'Meeting ID'],
  ['passcode', 'Passcode'], ['description', 'Description', true], ['closing', 'Closing line', true], ['questionsTo', 'Questions to (optional)'], ['posterUrl', 'Poster image link (https)'],
  ['signature', 'Signed by'], ['campaign', 'Campaign name (a new name emails everyone again)']
];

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

export default function WebinarBoard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('registrations');
  const [form, setForm] = useState(null);
  const [testTo, setTestTo] = useState('');
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { const d = await webinarOverview(); setData(d); setForm(f => f || { ...d.config, points: d.config.points.join('\n') }); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { // while emails are going out, the numbers follow
    if (!data || !(data.numbers.queued > 0)) return undefined;
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [data, load]);
  const act = async (fn, done) => {
    setBusy(true); setError(''); setNote('');
    try { const r = await fn(); setNote(typeof done === 'function' ? done(r) : done); await load(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const config = useMemo(() => (form ? { ...form, points: String(form.points || '').split('\n').map(s => s.trim()).filter(Boolean) } : null), [form]);
  const preview = useMemo(() => (config ? renderWebinarEmail(config, 'Priya Sharma') : null), [config]);
  const sentBy = useMemo(() => Object.fromEntries((data?.log || []).map(l => [l.email, l])), [data]);
  const needle = q.trim().toLowerCase();
  const rows = useMemo(() => (data?.rows || []).filter(r => !needle || Object.values(r).join(' ').toLowerCase().includes(needle)), [data, needle]);
  const log = useMemo(() => (data?.log || []).filter(r => !needle || `${r.email} ${r.name} ${r.status} ${r.error || ''}`.toLowerCase().includes(needle)), [data, needle]);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  if (error && !data) return <p role="alert" className="st-alert">{error}</p>;
  if (!data) return <p className="st-hint">Loading the registrations</p>;
  const n = data.numbers;
  const send = () => {
    if (!n.notSent) { setNote('Everyone with In Australia = Yes has already been emailed for this campaign.'); return; }
    if (!window.confirm(`Send the webinar email to ${n.notSent} registration${n.notSent === 1 ? '' : 's'} with In Australia = Yes? One goes out every 60 to 64 seconds, so this takes about ${Math.ceil((n.notSent * 62) / 60)} minutes.`)) return;
    act(webinarSend, (r) => `${r.added} added to the queue. ${r.queued} waiting to be sent, one every 60 to 64 seconds.`);
  };
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <dl className="st-strip">
        <div><dt>Registrations</dt><dd>{nf.format(n.total)}</dd></div>
        <div><dt>In Australia</dt><dd>{nf.format(n.inAustralia)}<small>{nf.format(n.outside)} not in Australia</small></dd></div>
        <div><dt>To email</dt><dd>{nf.format(n.eligible)}<small>In Australia, valid email, each address once</small></dd></div>
        <div><dt>Sent</dt><dd>{nf.format(n.sent)}</dd></div>
        <div><dt>Waiting</dt><dd>{nf.format(n.queued)}</dd></div>
        <div className={n.failed ? 'is-red' : ''}><dt>Failed</dt><dd>{nf.format(n.failed)}</dd></div>
        <div><dt>Not emailed yet</dt><dd>{nf.format(n.notSent)}</dd></div>
      </dl>
      <div className="st-head-tools" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="st-btn primary" disabled={busy || !n.notSent} onClick={send}><Send size={16} />Send to {nf.format(n.notSent)} not emailed yet</button>
        {data.state.paused
          ? <button type="button" className="st-btn" disabled={busy} onClick={() => act(() => webinarPause(false), 'Sending again')}><Play size={16} />Resume</button>
          : <button type="button" className="st-btn" disabled={busy || !n.queued} onClick={() => act(() => webinarPause(true), 'Paused. The waiting emails stay in the queue')}><Pause size={16} />Pause</button>}
        <button type="button" className="st-btn" disabled={busy || !n.failed} onClick={() => act(webinarRetry, (r) => `${r.requeued} back in the queue`)}><RotateCcw size={16} />Try failed again</button>
        <button type="button" className="st-btn" disabled={busy} onClick={() => act(async () => {}, '')}><RefreshCw size={16} />Refresh</button>
        <span className="st-hint">{data.state.paused ? 'Paused' : n.queued ? (data.state.running ? 'Sending now, one every 60 to 64 seconds' : 'Waiting to start') : 'Nothing is being sent'} · from the sales mailbox</span>
      </div>
      {note && <p className="st-note" role="status">{note}</p>}
      {error && <p role="alert" className="st-alert">{error}</p>}

      <div className="st-seg" role="tablist" aria-label="Webinar">
        {TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {(tab === 'registrations' || tab === 'log') && <label className="st-search" style={{ maxWidth: 360 }}><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search" aria-label="Search" /></label>}

      {tab === 'registrations' && (
        <section className="st-panel">
          <header><h3>Registrations</h3><p>{nf.format(rows.length)} of {nf.format(data.rows.length)} · from the Google Sheet, newest last</p></header>
          <div className="st-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }}>
            <thead><tr><th>Submitted (Melbourne)</th><th>Name</th><th>Email</th><th>In Australia</th><th>Visa status</th><th>Course</th><th>Specialization</th><th>University</th><th>Mobile</th><th>Email sent</th></tr></thead>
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

      {tab === 'log' && (
        <section className="st-panel">
          <header><h3>Send log</h3><p>Campaign {data.config.campaign} · India time</p></header>
          <div className="st-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }}>
            <thead><tr><th>Email</th><th>Name</th><th>Status</th><th>Queued</th><th>Sent</th><th>Problem</th></tr></thead>
            <tbody>
              {log.map(r => <tr key={r.id} style={{ cursor: 'default' }}><td>{r.email}</td><td>{r.name}</td><td>{STATUS[r.status] || r.status}</td><td>{r.queued_at ? formatIstTime(r.queued_at) : ''}</td><td>{r.sent_at ? formatIstTime(r.sent_at) : ''}</td><td style={{ whiteSpace: 'normal' }}>{r.error}</td></tr>)}
              {!log.length && <tr><td colSpan={6} className="st-muted" style={{ padding: 16 }}>Nothing sent yet. Press Send when the email is ready.</td></tr>}
            </tbody>
          </table></div>
        </section>
      )}

      {tab === 'email' && form && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16, alignItems: 'start' }}>
          <section className="st-panel">
            <header><h3>The email</h3><p>Saved for everyone; sent from the sales mailbox</p></header>
            <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
              {FIELDS.map(([k, label, long]) => (
                <label key={k} className="st-label" style={{ display: 'grid', gap: 4 }}>{label}
                  {long ? <textarea className="st-input" rows={3} value={form[k] || ''} onChange={set(k)} /> : <input className="st-input" value={form[k] || ''} onChange={set(k)} />}
                </label>
              ))}
              <label className="st-label" style={{ display: 'grid', gap: 4 }}>What it covers (one per line)<textarea className="st-input" rows={5} value={form.points || ''} onChange={set('points')} /></label>
              <div className="st-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="st-btn primary" disabled={busy} onClick={() => act(() => webinarSave(config), 'Saved')}>Save the email</button>
                <input className="st-input" style={{ width: 240 }} type="email" value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="Your email, for a test" aria-label="Test address" />
                <button type="button" className="st-btn" disabled={busy || !testTo} onClick={() => act(async () => { await webinarSave(config); return webinarTest(testTo); }, (r) => `Test sent to ${r.sentTo}`)}>Save and send a test</button>
              </div>
            </div>
          </section>
          <section className="st-panel">
            <header><h3>Preview</h3><p>Subject: {preview?.subject}</p></header>
            <iframe title="Email preview" srcDoc={preview?.html || ''} style={{ width: '100%', height: 1100, border: 0, background: '#f2f4f7' }} sandbox="" />
          </section>
        </div>
      )}

      {tab === 'numbers' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16 }}>
          <section className="st-panel"><header><h3>Registrations each day</h3><p>Melbourne date</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.perDay.map(d => ({ label: d.day, n: d.n }))} /></div></section>
          <section className="st-panel"><header><h3>Visa status</h3><p>All registrations</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.byVisa} /></div></section>
          <section className="st-panel"><header><h3>Course</h3><p>All registrations</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.byCourse} /></div></section>
          <section className="st-panel"><header><h3>Visa pathway interest</h3><p>All registrations</p></header><div className="st-body" style={{ padding: 16 }}><Bars items={n.byInterest} /></div></section>
        </div>
      )}
    </div>
  );
}
