import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import { outreachCustom } from '../lib/emailClient';
import { getDb } from '../lib/dbClient';
import { automationKey, outreachSchedule } from '../lib/outreachAutomation';
import { byDueDay, contactKey, dayLabel, etaText, filterContacts, istSendAt, istToday, nextFollowups, reasonLabels, sentDay, sentDays, stepLabel } from '../lib/outreachCustom';
import { formatIstTime } from '../lib/phoneCopy';
import OutreachFollowupGaps from './OutreachFollowupGaps';

const SHOWN = 300;
const MOST = 1000;
const counted = reasons => Object.entries(reasons ?? {}).map(([reason, count]) => `${count} ${reasonLabels[reason] || reason}`).join(', ');

// Send any first email or follow-up to the people you pick, today or on a date you choose.
export default function OutreachCustomEngine({ mailbox, readOnly = false }) {
  const [data, setData] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [filters, setFilters] = useState({ list: '', step: '', sent: '', search: '' });
  const [howMany, setHowMany] = useState(20);
  const [picked, setPicked] = useState(() => new Set());
  const [later, setLater] = useState(false);
  const [date, setDate] = useState(() => istToday());
  const [time, setTime] = useState('10:00');
  const [extra, setExtra] = useState(true);
  const [pool, setPool] = useState(25);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // sending days and holidays, for the date of the follow-up after this one
  const [schedule, setSchedule] = useState(null);
  // the same id is sent again after a lost reply, so nothing is queued twice
  const jobId = useRef(null);

  const loadJobs = useCallback(async () => {
    const result = await outreachCustom(mailbox, 'customJobs');
    setJobs(result.jobs);
  }, [mailbox]);
  const load = useCallback(async () => {
    setError('');
    try {
      const result = await outreachCustom(mailbox, 'customCandidates');
      setData(result);
      await loadJobs();
    } catch (e) {
      setError(e.message);
    }
  }, [mailbox, loadJobs]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let off = false;
    (async () => {
      const { data: row } = await getDb().from('app_settings').select('value').eq('key', automationKey(mailbox)).maybeSingle();
      if (!off) setSchedule(outreachSchedule(mailbox, row?.value ? JSON.parse(row.value) : null));
    })().catch(() => { /* the next dates are simply not shown */ });
    return () => { off = true; };
  }, [mailbox]);
  const waiting = jobs.some(job => job.queued > 0);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => { if (!document.hidden) loadJobs().catch(() => {}); }, 30_000);
    return () => clearInterval(timer);
  }, [waiting, loadJobs]);
  useEffect(() => { jobId.current = null; }, [picked, later, date, time, extra]);

  const contacts = data?.candidates ?? [];
  const labels = new Map((data?.lists ?? []).map(list => [list.key, list.label]));
  const steps = [...new Set(filterContacts(contacts, { list: filters.list }).map(item => item.step))].sort((a, b) => a - b);
  const days = sentDays(filterContacts(contacts, { list: filters.list, step: filters.step }));
  const visible = byDueDay(filterContacts(contacts, filters));
  const chosen = contacts.filter(item => picked.has(contactKey(item)));
  const firstEmails = chosen.filter(item => item.step === 0).length;
  const sendDay = later && date ? date : istToday();
  const upcoming = schedule ? nextFollowups(chosen, data?.lists ?? [], sendDay, schedule) : [];
  const filter = name => event => setFilters(previous => ({ ...previous, [name]: event.target.value,
    ...(name === 'list' && { step: '', sent: '' }), ...(name === 'step' && { sent: '' }) }));
  const toggle = key => setPicked(previous => {
    const next = new Set(previous);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const pickFirst = count => setPicked(new Set(visible.slice(0, Math.min(count, MOST)).map(contactKey)));

  const act = async work => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const sendAt = later ? istSendAt(date, time) : null;
    if (later && !sendAt) return setError('Choose a date and time.');
    const when = later ? `on ${formatIstTime(sendAt)}` : 'now';
    if (!window.confirm(`Send ${chosen.length} email${chosen.length === 1 ? '' : 's'} ${when}? ${chosen.length - firstEmails} follow-up and ${firstEmails} first.`)) return undefined;
    return act(async () => {
      jobId.current ||= crypto.randomUUID();
      const result = await outreachCustom(mailbox, 'customQueue', {
        jobId: jobId.current, sendAt, extra,
        items: chosen.map(({ table, row, recipient, step }) => ({ table, row, recipient, step }))
      });
      jobId.current = null;
      setPicked(new Set());
      const left = counted(result.rejected);
      setNotice(`${result.queued} email${result.queued === 1 ? '' : 's'} ${later ? 'scheduled' : 'in the queue'}.${left ? ` Left out: ${left}.` : ''}`);
    });
  };

  const cancel = job => {
    if (!window.confirm(`Cancel the ${job.queued} emails still waiting?`)) return;
    act(async () => {
      const result = await outreachCustom(mailbox, 'customCancel', { jobId: job.job_id });
      setNotice(`${result.cancelled} waiting emails cancelled.`);
    });
  };

  const takeFromPool = () => act(async () => {
    const result = await outreachCustom(mailbox, 'customPool', { count: pool });
    setNotice(`${result.added} contacts added to Healthcare from the pool.`);
  });

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {error && <p role="alert" className="st-alert">{error}</p>}
      {notice && <p role="status" className="st-hint">{notice}</p>}
      {data?.paused && <p role="alert" className="st-alert">Sending is paused in Automation settings. Queued emails wait until you switch the pause off.</p>}

      <section className="st-panel" style={{ marginBottom: 0 }}>
        <header style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <h3>1. Pick who to email</h3>
          <button type="button" className="st-btn sm" style={{ marginLeft: 'auto' }} disabled={busy} onClick={load}><RefreshCw size={14} />Refresh</button>
        </header>
        <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
          {!data && !error && <p className="st-hint">Loading the contacts…</p>}
          {data && <>
            <div className="st-row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
              <label className="st-label">Sector
                <select className="st-input" value={filters.list} onChange={filter('list')}>
                  <option value="">All sectors</option>
                  {data.lists.map(list => <option key={list.key} value={list.key}>{list.label}</option>)}
                </select>
              </label>
              <label className="st-label">Which email
                <select className="st-input" value={filters.step} onChange={filter('step')}>
                  <option value="">First emails and follow-ups</option>
                  {steps.map(step => <option key={step} value={step}>{stepLabel(step)} ({filterContacts(contacts, { list: filters.list, step }).length})</option>)}
                </select>
              </label>
              <label className="st-label">Last email sent on
                <select className="st-input" value={filters.sent} onChange={filter('sent')}>
                  <option value="">Any date</option>
                  {days.map(([day, count]) => <option key={day} value={day}>{dayLabel(day)} ({count})</option>)}
                </select>
              </label>
              <label className="st-label">Search
                <input type="search" className="st-input" placeholder="Email, name or company" value={filters.search} onChange={filter('search')} />
              </label>
              <label className="st-label">How many
                <input type="number" className="st-input" min={1} max={MOST} style={{ width: 100 }} value={howMany} onChange={e => setHowMany(e.target.valueAsNumber || '')} />
              </label>
              <button type="button" className="st-btn" disabled={!howMany || !visible.length} onClick={() => pickFirst(howMany)}>Select that many</button>
              <button type="button" className="st-btn" disabled={!visible.length} onClick={() => pickFirst(visible.length)}>Select all {Math.min(visible.length, MOST)}</button>
              <button type="button" className="st-btn" disabled={!picked.size} onClick={() => setPicked(new Set())}>Clear</button>
            </div>
            {counted(data.excluded) && <p className="st-hint">Not offered: {counted(data.excluded)}.</p>}
            {visible.length ? <div style={{ overflow: 'auto', maxHeight: 420 }}><table className="st-table">
              <thead><tr><th>Pick</th><th>Contact</th><th>Sector</th><th>Email to send</th><th>Last email sent</th><th>Would go automatically</th></tr></thead>
              <tbody>{visible.slice(0, SHOWN).map(item => {
                const key = contactKey(item);
                return <tr key={key}>
                  <td><input type="checkbox" aria-label={`Pick ${item.recipient}`} checked={picked.has(key)} onChange={() => toggle(key)} /></td>
                  <td>{item.recipient}<br /><small className="st-hint">{[item.name, item.company].filter(Boolean).join(' · ')}</small></td>
                  <td>{labels.get(item.list) || item.list}</td>
                  <td>{stepLabel(item.step)}</td>
                  <td>{sentDay(item) ? `${stepLabel(item.step - 1)} · ${formatIstTime(item.lastSent)}` : '—'}</td>
                  <td>{item.step ? item.due <= istToday() ? 'Today' : dayLabel(item.due) : '—'}</td>
                </tr>;
              })}</tbody>
            </table></div> : <p className="st-hint">No contacts match.</p>}
            {visible.length > SHOWN && <p className="st-hint">Showing {SHOWN} of {visible.length}. The select buttons work on all of them.</p>}
          </>}
        </div>
      </section>

      <section className="st-panel" style={{ marginBottom: 0 }}>
        <header><h3>2. Send</h3><p>Sends on any day and hour, without waiting for the gap or the daily limit</p></header>
        <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
          <div className="st-row" style={{ gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="st-foot-opt"><input type="radio" name="when" checked={!later} onChange={() => setLater(false)} />Now</label>
            <label className="st-foot-opt"><input type="radio" name="when" checked={later} onChange={() => setLater(true)} />On a date</label>
            {later && <>
              <input type="date" className="st-input" aria-label="Send date (India time)" min={istToday()} value={date} onChange={e => setDate(e.target.value)} />
              <input type="time" className="st-input" aria-label="Send time (India time)" value={time} onChange={e => setTime(e.target.value)} />
              <span className="st-hint">India time</span>
            </>}
          </div>
          <label className="st-foot-opt"><input type="checkbox" checked={extra} onChange={e => setExtra(e.target.checked)} />First emails sent here are on top of the daily limit</label>
          {upcoming.length > 0 && <ul className="st-hint" style={{ margin: 0, paddingLeft: 18 }} aria-label="What happens next">
            {upcoming.map(item => <li key={item.key}>{item.text}</li>)}
          </ul>}
          <div className="st-row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="st-btn primary" disabled={busy || !chosen.length} onClick={send}><Send size={14} />{later ? 'Schedule' : 'Send'} {chosen.length || ''} email{chosen.length === 1 ? '' : 's'}</button>
            {chosen.length > 0 && <span className="st-hint">{chosen.length - firstEmails} follow-ups, {firstEmails} first emails · one at a time, {etaText(chosen.length, data.cadenceSeconds)}</span>}
          </div>
        </div>
      </section>

      {mailbox === 'maria' && <section className="st-panel" style={{ marginBottom: 0 }}>
        <header><h3>Need more first emails?</h3><p>Brings extra contacts from the pool into Healthcare</p></header>
        <div className="st-body st-row" style={{ gap: 8, padding: 16, alignItems: 'end' }}>
          <label className="st-label">Contacts
            <input type="number" className="st-input" min={1} max={500} style={{ width: 100 }} value={pool} onChange={e => setPool(e.target.valueAsNumber || '')} />
          </label>
          <button type="button" className="st-btn" disabled={busy || !pool} onClick={takeFromPool}>Take from pool</button>
        </div>
      </section>}

      <section className="st-panel" style={{ marginBottom: 0 }}>
        <header><h3>Queue and history</h3><p>India time</p></header>
        {jobs.length ? <div style={{ overflowX: 'auto' }}><table className="st-table">
          <thead><tr><th>Send from</th><th>By</th><th>Emails</th><th>Waiting</th><th>Sent</th><th>Not sent</th><th /></tr></thead>
          <tbody>{jobs.map(job => <tr key={job.job_id}>
            <td>{formatIstTime(job.send_after)}</td>
            <td>{job.actor_name || '—'}</td>
            <td>{job.total} · {job.first_step === job.last_step ? stepLabel(job.first_step) : `${stepLabel(job.first_step)} to ${stepLabel(job.last_step)}`}</td>
            <td>{job.queued}</td>
            <td>{job.sent}</td>
            <td>{[job.skipped ? `${job.skipped} skipped (${(job.reasons ?? []).map(reason => reasonLabels[reason] || reason).join(', ')})` : '', job.cancelled ? `${job.cancelled} cancelled` : ''].filter(Boolean).join(', ') || '—'}</td>
            <td>{job.queued > 0 && <button type="button" className="st-btn sm" disabled={busy} onClick={() => cancel(job)}>Cancel</button>}</td>
          </tr>)}</tbody>
        </table></div> : <div className="st-body st-hint">Nothing sent from here yet.</div>}
      </section>

      <OutreachFollowupGaps mailbox={mailbox} onSaved={load} readOnly={readOnly} />
    </div>
  );
}
