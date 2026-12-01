import { useCallback, useEffect, useState } from 'react';
import { getMarketingLead, getMarketingLeads, saveMarketingReview } from '../lib/atsClient';
import { formatIstTime } from '../lib/phoneCopy';
import { MAX_FOLLOWUPS, PEOPLE } from '../lib/taskRules';
import { LeadDialog } from './AdminLeadStatuses';
import './marketingReview.css';

const TABS = [['pending', 'To Review'], ['reviewed', 'Reviewed'], ['followups', 'Follow-ups']];
const OWNERS = ['Marketing', ...PEOPLE];
const dayLabel = day => day ? new Date(`${day}T00:00:00+05:30`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '–';

function ReviewActions({ profile, today, onDone }) {
  const [operation, setOperation] = useState('verify');
  const [to, setTo] = useState(profile.followupOwner || 'Marketing');
  const [date, setDate] = useState(profile.due >= today ? profile.due : today);
  const [step, setStep] = useState(Math.min(MAX_FOLLOWUPS, Number(profile.review?.step ?? profile.task.step) || 0));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const phone = String(profile.lead.PhoneNumber || '').replace(/\D/g, '');

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await saveMarketingReview(Number(profile.lead.id), { operation, note, ...(operation !== 'verify' && to ? { to } : {}),
        ...(operation === 'followup' ? { date, step } : {}) });
      onDone(operation === 'followup' ? 'followups' : 'reviewed',
        operation === 'verify' ? 'Review saved to Reviewed.' : operation === 'assign' ? `Assigned to ${to}. Review saved.` : `Follow-up scheduled for ${to || profile.task.owner}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return <form className="st-panel marketing-actions" onSubmit={submit}>
    <header>
      <h3>Review lead</h3>
      {phone && <div className="marketing-contact">
        <a className="st-btn" href={`tel:+${phone}`}>Call</a>
        <a className="st-btn" href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      </div>}
    </header>
    <fieldset className="st-body" disabled={busy}>
      {profile.review && <div className="marketing-last-review">
        <strong>Latest review</strong>
        <small>{[profile.review.by, profile.review.at && formatIstTime(profile.review.at)].filter(Boolean).join(' · ')}</small>
        {profile.review.comment && <p>{profile.review.comment}</p>}
        {profile.due && <small>{profile.followupOwner} · Due {dayLabel(profile.due)}</small>}
      </div>}
      <div className="marketing-fields">
        <label>Action<select className="st-input" value={operation} onChange={event => {
          const next = event.target.value;
          setOperation(next);
          setTo(next === 'followup' ? profile.followupOwner || 'Marketing' : '');
          setError('');
        }}>
          <option value="verify">Mark reviewed</option><option value="assign">Reassign</option><option value="followup">Schedule follow-up</option>
        </select></label>
        {operation !== 'verify' && <label>Assign to<select className="st-input" value={to} required={operation === 'assign'} onChange={event => setTo(event.target.value)}>
          <option value="">{operation === 'assign' ? 'Select a person' : `Keep ${profile.task.owner}`}</option>
          {(operation === 'followup' ? OWNERS : PEOPLE).map(name => <option key={name}>{name}</option>)}
        </select></label>}
        {operation === 'followup' && <>
          <label>Follow-up date<input className="st-input" type="date" value={date} min={today} required onChange={event => setDate(event.target.value)} /></label>
          <label>Contact step<select className="st-input" value={step} onChange={event => setStep(Number(event.target.value))}>
            {Array.from({ length: MAX_FOLLOWUPS + 1 }, (_, index) => <option key={index} value={index}>{index ? `Follow-up ${index}` : 'First contact'}</option>)}
          </select></label>
        </>}
      </div>
      <label>Review note<textarea className="st-input" value={note} required={operation === 'verify'} maxLength={2000} onChange={event => setNote(event.target.value)} /></label>
      <small className="st-muted">Saved notes appear in Marketing and in the lead’s sales activity history.</small>
      {error && <p role="alert">{error}</p>}
      <button className="st-btn primary" type="submit">{busy ? 'Saving…' : 'Save review'}</button>
    </fieldset>
  </form>;
}

export default function MarketingReview({ today, onChanged }) {
  const [rows, setRows] = useState([]);
  const [bucket, setBucket] = useState('pending');
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [owner, setOwner] = useState('');
  const [dueFilter, setDueFilter] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async signal => {
    setBusy(true);
    setError('');
    try {
      const result = await getMarketingLeads(signal);
      if (!signal?.aborted) setRows(result.rows);
    } catch (err) {
      if (!signal?.aborted) setError(err.message);
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    const interval = setInterval(() => refresh(controller.signal), 60_000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [refresh]);

  const needle = search.trim().toLowerCase();
  const bucketOf = lead => lead.bucket || 'pending';
  const filtered = rows.filter(lead => bucketOf(lead) === bucket
    && (bucket !== 'pending' || !reason || lead.reason === reason)
    && (!owner || (bucket === 'followups' ? lead.followupOwner : lead.owner) === owner)
    && (bucket !== 'followups' || !dueFilter || (dueFilter === 'today' ? lead.due === today : dueFilter === 'overdue' ? lead.due < today : lead.due > today))
    && (!needle || [lead.name, lead.source, lead.position, lead.comment, lead.review?.comment].some(value => String(value ?? '').toLowerCase().includes(needle))));
  if (bucket === 'followups') filtered.sort((a, b) => a.due.localeCompare(b.due) || b.id - a.id);
  if (bucket === 'reviewed') filtered.sort((a, b) => Date.parse(b.review?.at) - Date.parse(a.review?.at));
  const reviewed = (next, message) => {
    setSelected(null);
    setBucket(next);
    setOwner('');
    setDueFilter('');
    setSearch('');
    setNotice(message);
    onChanged();
    refresh();
  };

  return <div className="st-marketing">
    <nav className="marketing-tabs" aria-label="Marketing queues">
      {TABS.map(([id, label]) => <button type="button" key={id} aria-pressed={bucket === id}
        onClick={() => { setBucket(id); setOwner(''); setNotice(''); }}>
        {label}<span>{rows.filter(lead => bucketOf(lead) === id).length}</span>
      </button>)}
    </nav>
    <div className="marketing-fields marketing-filters">
      <label>Search<input className="st-input" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, position or comment" /></label>
      {bucket === 'pending' && <label>Reason<select className="st-input" value={reason} onChange={event => setReason(event.target.value)}>
        <option value="">All reasons</option>
        {['Dead lead', 'Closed', 'Four unanswered follow-ups'].map(item => <option key={item}>{item}</option>)}
      </select></label>}
      {bucket === 'followups' && <label>Due date<select className="st-input" value={dueFilter} onChange={event => setDueFilter(event.target.value)}>
        <option value="">All dates</option><option value="today">Due today</option><option value="overdue">Overdue</option><option value="upcoming">Upcoming</option>
      </select></label>}
      <label>{bucket === 'followups' ? 'Follow-up owner' : 'Sales owner'}<select className="st-input" value={owner} onChange={event => setOwner(event.target.value)}>
        <option value="">All owners</option>{(bucket === 'followups' ? OWNERS : PEOPLE).map(name => <option key={name}>{name}</option>)}
      </select></label>
      <button className="st-btn" type="button" disabled={busy} onClick={() => refresh()}>Refresh</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="st-alert">{error}</p>}
    <section className="st-panel marketing-list">
      <header><h3>{bucket === 'pending' ? 'Leads to verify' : bucket === 'reviewed' ? 'Reviewed leads' : 'Scheduled follow-ups'}</h3>
        <p>{busy ? 'Loading…' : `${filtered.length} of ${rows.filter(lead => bucketOf(lead) === bucket).length} leads`}</p></header>
      {!busy && !error && !filtered.length && <p className="st-body">No leads match these filters.</p>}
      {filtered.length > 0 && <div className="st-scroll">
        <table className="st-table">
          <thead><tr><th>Lead</th><th>{bucket === 'followups' ? 'Follow-up owner' : 'Sales owner'}</th>
            <th>{bucket === 'pending' ? 'Reason' : bucket === 'reviewed' ? 'Reviewed by' : 'Due'}</th>
            <th>{bucket === 'pending' ? 'Last updated' : 'Review saved'}</th><th>{bucket === 'pending' ? 'Latest comment' : 'Review note'}</th></tr></thead>
          <tbody>{filtered.map(lead => <tr key={lead.id} onClick={() => { setNotice(''); setSelected(lead); }}>
            <td><button className="marketing-lead-link" type="button" aria-haspopup="dialog">{lead.name || 'Unnamed lead'}</button><div className="st-muted">{lead.position || lead.source}</div></td>
            <td>{(bucket === 'followups' ? lead.followupOwner : lead.owner) || '–'}</td>
            <td>{bucket === 'pending' ? <span className="marketing-badge">{lead.reason}</span> : bucket === 'reviewed' ? lead.review?.by || '–'
              : <span className={`marketing-badge${lead.due <= today ? ' marketing-badge-due' : ''}`}>{dayLabel(lead.due)}{lead.due === today ? ' · Today' : lead.due < today ? ' · Overdue' : ''}</span>}</td>
            <td>{formatIstTime(bucket === 'pending' ? lead.at : lead.review?.at)}</td><td className="marketing-note">
              <span>{(bucket === 'pending' ? lead.comment : lead.review?.comment) || '–'}</span>
            </td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
    {selected && <LeadDialog fullScreen key={selected.id} lead={selected} onClose={() => setSelected(null)} requestLead={getMarketingLead}
      reviewActions={profile => <ReviewActions profile={profile} today={today} onDone={reviewed} />} />}
  </div>;
}
