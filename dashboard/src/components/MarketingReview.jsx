import { useCallback, useEffect, useState } from 'react';
import { getMarketingLead, getMarketingLeads, saveMarketingReview } from '../lib/atsClient';
import { formatIstTime } from '../lib/phoneCopy';
import { MAX_FOLLOWUPS, PEOPLE } from '../lib/taskRules';
import { LeadDialog } from './AdminLeadStatuses';
import './marketingReview.css';

function ReviewActions({ profile, today, onDone }) {
  const [operation, setOperation] = useState('verify');
  const [to, setTo] = useState('');
  const [date, setDate] = useState(today);
  const [step, setStep] = useState(Math.min(MAX_FOLLOWUPS, Number(profile.task.step) || 0));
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
      onDone(operation === 'verify' ? 'Review saved.' : operation === 'assign' ? `Assigned to ${to}.` : 'Follow-up scheduled.');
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
      <div className="marketing-fields">
        <label>Action<select className="st-input" value={operation} onChange={event => { setOperation(event.target.value); setError(''); }}>
          <option value="verify">Mark reviewed</option><option value="assign">Reassign</option><option value="followup">Schedule follow-up</option>
        </select></label>
        {operation !== 'verify' && <label>Assign to<select className="st-input" value={to} required={operation === 'assign'} onChange={event => setTo(event.target.value)}>
          <option value="">{operation === 'assign' ? 'Select a person' : `Keep ${profile.task.owner}`}</option>
          {PEOPLE.map(name => <option key={name}>{name}</option>)}
        </select></label>}
        {operation === 'followup' && <>
          <label>Follow-up date<input className="st-input" type="date" value={date} min={today} required onChange={event => setDate(event.target.value)} /></label>
          <label>Contact step<select className="st-input" value={step} onChange={event => setStep(Number(event.target.value))}>
            {Array.from({ length: MAX_FOLLOWUPS + 1 }, (_, index) => <option key={index} value={index}>{index ? `Follow-up ${index}` : 'First contact'}</option>)}
          </select></label>
        </>}
      </div>
      <label>Review note<textarea className="st-input" value={note} required={operation === 'verify'} maxLength={2000} onChange={event => setNote(event.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="st-btn primary" type="submit">{busy ? 'Saving…' : 'Save review'}</button>
    </fieldset>
  </form>;
}

export default function MarketingReview({ today, onChanged }) {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [owner, setOwner] = useState('');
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
  const filtered = rows.filter(lead => (!reason || lead.reason === reason) && (!owner || lead.owner === owner) &&
    (!needle || [lead.name, lead.source, lead.position, lead.comment].some(value => String(value ?? '').toLowerCase().includes(needle))));
  const reviewed = message => {
    setSelected(null);
    setNotice(message);
    onChanged();
    refresh();
  };

  return <div className="st-marketing">
    <div className="marketing-fields marketing-filters">
      <label>Search<input className="st-input" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, position or comment" /></label>
      <label>Reason<select className="st-input" value={reason} onChange={event => setReason(event.target.value)}>
        <option value="">All reasons</option>
        {['Dead lead', 'Closed', 'Four unanswered follow-ups'].map(item => <option key={item}>{item}</option>)}
      </select></label>
      <label>Sales owner<select className="st-input" value={owner} onChange={event => setOwner(event.target.value)}>
        <option value="">All owners</option>{PEOPLE.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <button className="st-btn" type="button" disabled={busy} onClick={() => refresh()}>Refresh</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="st-alert">{error}</p>}
    <section className="st-panel">
      <header><h3>Leads to verify</h3><p>{busy ? 'Loading…' : `${filtered.length} of ${rows.length} leads`}</p></header>
      {!busy && !error && !filtered.length && <p className="st-body">No leads match these filters.</p>}
      {filtered.length > 0 && <div className="st-scroll">
        <table className="st-table">
          <thead><tr><th>Lead</th><th>Sales owner</th><th>Reason</th><th>Last updated</th><th>Latest comment</th></tr></thead>
          <tbody>{filtered.map(lead => <tr key={lead.id} onClick={() => { setNotice(''); setSelected(lead); }}>
            <td><button className="st-btn" type="button" aria-haspopup="dialog">{lead.name || 'Unnamed lead'}</button><div className="st-muted">{lead.position || lead.source}</div></td>
            <td>{lead.owner || '–'}</td><td>{lead.reason}</td><td>{formatIstTime(lead.at)}</td><td>{lead.comment || '–'}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>
    {selected && <LeadDialog key={selected.id} lead={selected} onClose={() => setSelected(null)} requestLead={getMarketingLead}
      reviewActions={profile => <ReviewActions profile={profile} today={today} onDone={reviewed} />} />}
  </div>;
}
