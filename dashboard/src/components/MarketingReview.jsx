import { useCallback, useEffect, useMemo, useState } from 'react';
import { getMarketingLead, getMarketingLeads, saveMarketingReview, updateMarketingLeadStatus } from '../lib/atsClient';
import { formatIstTime } from '../lib/phoneCopy';
import { MAX_FOLLOWUPS, PEOPLE } from '../lib/taskRules';
import { matchesDay, QUEUE_DATES, queueRange, taskDay } from '../lib/taskQueues';
import { LEAD_STATUSES } from '../lib/leadStage';
import { LeadDialog } from './AdminLeadStatuses';
import './marketingReview.css';
import LeadSort, { useLeadSort } from './LeadSort';
import { sortLeads } from '../lib/leadSort';

const TABS = [['pending', 'To Review'], ['reviewed', 'Reviewed'], ['followups', 'Follow-ups']];
const OWNERS = ['Marketing', ...PEOPLE];
const REASONS = ['Dead lead', 'Closed', 'Four unanswered follow-ups'];
const ACTIONS = [['verify', 'Marked reviewed'], ['assign', 'Reassigned'], ['followup', 'Follow-up scheduled']];
const bucketOf = lead => lead.bucket || 'pending';
const reasonOf = lead => lead.reason || lead.review?.reason;
const dayLabel = day => day ? new Date(`${day}T00:00:00+05:30`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '–';

function LeadLocalDateTime({ location, times, instant }) {
  if (!location?.zones?.length) return '–';
  return <div className="marketing-local-clock">
    {location.zones.map(({ place, tz }) => (
      <div key={tz}><span>{place}</span> <time dateTime={instant}>{times.get(tz)}</time></div>
    ))}
  </div>;
}

function ReviewActions({ profile, today, onDone, onStatusSaved }) {
  const [operation, setOperation] = useState('verify');
  const [to, setTo] = useState(profile.followupOwner || 'Marketing');
  const [date, setDate] = useState(profile.due >= today ? profile.due : today);
  const [step, setStep] = useState(Math.min(MAX_FOLLOWUPS, Number(profile.review?.step ?? profile.task.step) || 0));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusSaved, setStatusSaved] = useState(false);
  const phone = String(profile.lead.PhoneNumber || '').replace(/\D/g, '');

  const changeStatus = async status => {
    setStatusBusy(true);
    setStatusError('');
    setStatusSaved(false);
    try {
      const result = await updateMarketingLeadStatus(Number(profile.lead.id), status, profile.status || '');
      onStatusSaved(result.status);
      setStatusSaved(true);
    } catch (err) {
      setStatusError(err.message);
    } finally {
      setStatusBusy(false);
    }
  };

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
    <fieldset className="st-body" disabled={busy || statusBusy}>
      <div className="marketing-status-field">
        <label>Lead Status<select className="st-input" value={LEAD_STATUSES.includes(profile.status) ? profile.status : ''}
          onChange={event => changeStatus(event.target.value)}>
          <option value="" disabled>{profile.status || 'Select a lead status'}</option>
          {LEAD_STATUSES.map(status => <option key={status}>{status}</option>)}
        </select></label>
        {statusError && <small role="alert">{statusError}</small>}
        {(statusBusy || statusSaved) && <small role="status">{statusBusy ? 'Saving status…' : 'Lead Status saved to ATS.'}</small>}
      </div>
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
  const [now, setNow] = useState(() => new Date());
  const [bucket, setBucket] = useState('pending');
  const leadSort = useLeadSort(bucket);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [owner, setOwner] = useState('');
  const [dueFilter, setDueFilter] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [dates, setDates] = useState({ from: today, to: today });
  const [position, setPosition] = useState('');
  const [reviewer, setReviewer] = useState('');
  const [action, setAction] = useState('');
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
    const refreshTimer = setInterval(() => refresh(controller.signal), 60_000);
    const clockTimer = setInterval(() => setNow(new Date()), 30_000);
    return () => { controller.abort(); clearInterval(refreshTimer); clearInterval(clockTimer); };
  }, [refresh]);

  const localTimes = useMemo(() => {
    const zones = new Set(rows.flatMap(lead => lead.location?.zones?.map(zone => zone.tz) || []));
    return new Map([...zones].map(timeZone => [timeZone, new Intl.DateTimeFormat('en-GB', {
      timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true
    }).format(now)]));
  }, [now, rows]);
  const instant = now.toISOString();

  const needle = search.trim().toLowerCase();
  const bucketRows = rows.filter(lead => bucketOf(lead) === bucket);
  const optionValues = get => [...new Set(bucketRows.map(get).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const dateRange = datePreset === 'all' ? null : queueRange(datePreset, today, dates);
  const dateField = bucket === 'followups' ? 'Follow-up due date' : bucket === 'reviewed' ? 'Review saved date' : 'Last updated date';
  const rowDay = lead => bucket === 'followups' ? lead.due : taskDay(bucket === 'reviewed' ? lead.review?.at : lead.at);
  const matches = bucketRows.filter(lead => (!dateRange || matchesDay(rowDay(lead), dateRange))
    && (!reason || reasonOf(lead) === reason)
    && (!owner || (bucket === 'followups' ? lead.followupOwner : lead.owner) === owner)
    && (bucket !== 'followups' || !dueFilter || (dueFilter === 'today' ? lead.due === today : dueFilter === 'overdue' ? lead.due < today : lead.due > today))
    && (!position || lead.position === position)
    && (bucket === 'pending' || !reviewer || lead.review?.by === reviewer)
    && (bucket !== 'reviewed' || !action || lead.review?.operation === action)
    && (!needle || [lead.name, lead.source, lead.position, lead.comment, lead.review?.comment].some(value => String(value ?? '').toLowerCase().includes(needle))));
  const sortDate = lead => bucket === 'followups' ? lead.due : bucket === 'reviewed' ? lead.review?.at : lead.at;
  const filtered = sortLeads(matches, leadSort.sort, {
    now: leadSort.now, locationOf: lead => lead.location, nameOf: lead => lead.name, dateOf: sortDate,
    fallback: (a, b) => bucket === 'followups' ? a.due.localeCompare(b.due) || b.id - a.id
      : bucket === 'reviewed' ? Date.parse(b.review?.at) - Date.parse(a.review?.at) : 0
  });
  const resetFilters = () => {
    setOwner('');
    setDueFilter('');
    setSearch('');
    setReason('');
    setDatePreset('all');
    setDates({ from: today, to: today });
    setPosition('');
    setReviewer('');
    setAction('');
  };
  const reviewed = (next, message) => {
    setSelected(null);
    setBucket(next);
    resetFilters();
    setNotice(message);
    onChanged();
    refresh();
  };

  return <div className="st-marketing">
    <nav className="marketing-tabs" aria-label="Marketing queues">
      {TABS.map(([id, label]) => <button type="button" key={id} aria-pressed={bucket === id}
        onClick={() => { setBucket(id); setOwner(''); setReason(''); setPosition(''); setReviewer(''); setAction(''); setNotice(''); }}>
        {label}<span>{rows.filter(lead => bucketOf(lead) === id).length}</span>
      </button>)}
    </nav>
    <div className="marketing-fields marketing-filters">
      <label>Date filter<select className="st-input" value={datePreset} onChange={event => setDatePreset(event.target.value)} aria-describedby="marketing-date-help">
        <option value="all">All dates</option>
        {QUEUE_DATES.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>
      {(datePreset === 'date' || datePreset === 'custom') && <label>{datePreset === 'date' ? 'Date' : 'Start date'}
        <input className="st-input" type="date" value={dates.from} onChange={event => setDates(current => ({ ...current, from: event.target.value }))} />
      </label>}
      {datePreset === 'custom' && <label>End date<input className="st-input" type="date" value={dates.to}
        onChange={event => setDates(current => ({ ...current, to: event.target.value }))} /></label>}
      <label>Search<input className="st-input" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, position or comment" /></label>
      <label>Reason<select className="st-input" value={reason} onChange={event => setReason(event.target.value)}>
        <option value="">All reasons</option>
        {REASONS.map(item => <option key={item}>{item}</option>)}
      </select></label>
      {bucket === 'followups' && <label>Due status<select className="st-input" value={dueFilter} onChange={event => setDueFilter(event.target.value)}>
        <option value="">All statuses</option><option value="today">Due today</option><option value="overdue">Overdue</option><option value="upcoming">Upcoming</option>
      </select></label>}
      <label>{bucket === 'followups' ? 'Follow-up owner' : 'Sales owner'}<select className="st-input" value={owner} onChange={event => setOwner(event.target.value)}>
        <option value="">All owners</option>{(bucket === 'followups' ? OWNERS : PEOPLE).map(name => <option key={name}>{name}</option>)}
      </select></label>
      <LeadSort {...leadSort} />
      <button className="st-btn" type="button" onClick={resetFilters}>Clear filters</button>
      <button className="st-btn" type="button" disabled={busy} onClick={() => refresh()}>Refresh</button>
    </div>
    <p className="st-muted marketing-date-help" id="marketing-date-help">
      {dateField} · {dateRange ? `${dayLabel(dateRange.from)}${dateRange.from === dateRange.to ? '' : ` to ${dayLabel(dateRange.to)}`}` : 'All dates'} · IST
    </p>
    <details className="marketing-more-filters">
      <summary>More filters</summary>
      <div className="marketing-fields">
        <label>Position<select className="st-input" value={position} onChange={event => setPosition(event.target.value)}>
          <option value="">All positions</option>{optionValues(lead => lead.position).map(item => <option key={item}>{item}</option>)}
        </select></label>
        {bucket !== 'pending' && <label>Reviewer<select className="st-input" value={reviewer} onChange={event => setReviewer(event.target.value)}>
          <option value="">All reviewers</option>{optionValues(lead => lead.review?.by).map(item => <option key={item}>{item}</option>)}
        </select></label>}
        {bucket === 'reviewed' && <label>Review action<select className="st-input" value={action} onChange={event => setAction(event.target.value)}>
          <option value="">All actions</option>{ACTIONS.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select></label>}
      </div>
    </details>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="st-alert">{error}</p>}
    <section className="st-panel marketing-list">
      <header><h3>{bucket === 'pending' ? 'Leads to verify' : bucket === 'reviewed' ? 'Reviewed leads' : 'Scheduled follow-ups'}</h3>
        <p>{busy ? 'Loading…' : `${filtered.length} of ${bucketRows.length} leads`}</p></header>
      {!busy && !error && !filtered.length && <p className="st-body">No leads match these filters.</p>}
      {filtered.length > 0 && <div className="st-scroll">
        <table className="st-table">
          <colgroup>
            <col className="marketing-col-lead" />
            <col className="marketing-col-owner" />
            <col className="marketing-col-outcome" />
            <col className="marketing-col-updated" />
            <col />
            <col className="marketing-col-country" />
            <col className="marketing-col-time" />
          </colgroup>
          <thead><tr><th>Lead</th><th>{bucket === 'followups' ? 'Follow-up owner' : 'Sales owner'}</th>
            <th>{bucket === 'pending' ? 'Reason' : bucket === 'reviewed' ? 'Reviewed by' : 'Due'}</th>
            <th>{bucket === 'pending' ? 'Last updated' : 'Review saved'}</th><th>{bucket === 'pending' ? 'Latest comment' : 'Review note'}</th>
            <th title="Based on the lead’s phone number">Country</th><th>Local date &amp; time</th></tr></thead>
          <tbody>{filtered.map(lead => <tr key={lead.id} onClick={event => {
            if (!event.target.closest('button')) event.currentTarget.querySelector('button')?.focus({ preventScroll: true });
            setNotice('');
            setSelected(lead);
          }}>
            <td><button className="marketing-lead-link" type="button" aria-haspopup="dialog">{lead.name || 'Unnamed lead'}</button><div className="st-muted">{lead.position || lead.source}</div></td>
            <td>{(bucket === 'followups' ? lead.followupOwner : lead.owner) || '–'}</td>
            <td>{bucket === 'pending' ? <span className="marketing-badge">{lead.reason}</span> : bucket === 'reviewed' ? lead.review?.by || '–'
              : <span className={`marketing-badge${lead.due <= today ? ' marketing-badge-due' : ''}`}>{dayLabel(lead.due)}{lead.due === today ? ' · Today' : lead.due < today ? ' · Overdue' : ''}</span>}</td>
            <td>{formatIstTime(bucket === 'pending' ? lead.at : lead.review?.at)}</td><td className="marketing-note">
              <span>{(bucket === 'pending' ? lead.comment : lead.review?.comment) || '–'}</span>
            </td>
            <td>{lead.location?.country || 'Unknown'}</td>
            <td><LeadLocalDateTime location={lead.location} times={localTimes} instant={instant} /></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
    {selected && <LeadDialog key={selected.id} lead={selected} onClose={() => setSelected(null)} requestLead={getMarketingLead}
      reviewActions={(profile, onStatusSaved) => <ReviewActions profile={profile} today={today} onDone={reviewed} onStatusSaved={onStatusSaved} />} />}
  </div>;
}
