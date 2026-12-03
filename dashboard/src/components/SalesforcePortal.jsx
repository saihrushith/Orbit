import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Plus, RefreshCw, Search } from 'lucide-react';
import { getAccessToken } from '../lib/teamAuth.js';
import { fields, DEFAULT_FIELDS, fieldOptions, followupParts, followupTimestamp, TIMES, titleForCode } from '../lib/salesforceEnquiries.js';
import './salesforcePortal.css';

async function request(body) {
  const token = await getAccessToken();
  const result = await fetch('/api/sales-board', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ ...body, action: 'salesforce' })
  });
  const data = await result.json().catch(() => null);
  if (!result.ok || !data?.success) throw new Error(data?.error || 'Could not reach Salesforce Data.');
  return data;
}

function Opportunity({ id, value, setValue, name }) {
  const [term, setTerm] = useState('');
  const [matches, setMatches] = useState([]);
  const [status, setStatus] = useState('');
  async function lookup(event) {
    event.preventDefault();
    setStatus('Searching…');
    try {
      const data = await request({ op: 'opportunity', term });
      setMatches(data.rows);
      setStatus(data.rows.length ? '' : 'No matching Opportunities.');
    } catch (error) {
      setStatus(error.message);
    }
  }
  return <div className="sf-lookup">
    <div className="sf-inline">
      <input id={id} value={term} onChange={event => setTerm(event.target.value)} maxLength={80} placeholder="Search by Opportunity name" />
      <button type="button" onClick={lookup} disabled={term.trim().length < 2}><Search size={16} /> Search</button>
    </div>
    <select aria-label="Matching Opportunities" value={value || ''} onChange={event => setValue(event.target.value)} required>
      <option value="">Select an Opportunity</option>
      {value && !matches.some(row => row.id === value) && <option value={value}>{name || value}</option>}
      {matches.map(row => <option key={row.id} value={row.id}>{row.name} · {row.id.slice(-6)}</option>)}
    </select>
    <small role="status">{status}</small>
  </div>;
}

function EnquiryForm({ record, opportunity, close, saved }) {
  const [form, setForm] = useState(() => ({ ...DEFAULT_FIELDS, ...(opportunity ? { Opportunity_Name__c: opportunity.id } : {}), ...record?.values }));
  const [slot, setSlot] = useState(() => followupParts(record?.values.FollowupDate_Time__c));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const originalSlot = followupParts(record?.values.FollowupDate_Time__c);
  const set = (name, value) => setForm(previous => {
    const next = { ...previous, [name]: value };
    for (const field of fields.filter(field => field.controllerName === name)) {
      if (!fieldOptions(field, next).some(option => option.value === next[field.name])) next[field.name] = '';
    }
    return next;
  });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const existing = record?.values.FollowupDate_Time__c;
      const unchanged = slot.day === originalSlot.day && slot.time === originalSlot.time;
      const followup = unchanged && existing ? new Date(existing).toISOString() : followupTimestamp(slot.day, slot.time);
      const values = { ...form, FollowupDate_Time__c: followup };
      const result = await request({ op: 'save', id: record?.id, revision: record?.revision, requestId, values });
      if (result.row?.sync_state !== 'synced') throw new Error('Salesforce has not confirmed this save. Refresh before retrying.');
      saved();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  return <dialog className="sf-dialog" ref={element => { if (element && !element.open) element.showModal(); }} onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={submit}>
      <header><h2>{record ? 'Edit enquiry' : 'New enquiry'}</h2><button type="button" disabled={busy} onClick={close}>Close</button></header>
      <fieldset disabled={busy} className="sf-fields">
        {fields.map(field => {
          const { name, label, required, type, length } = field;
          const value = form[name] ?? '';
          const input = { id: name, value, required, onChange: event => set(name, event.target.value) };
          return <div key={name} className={type === 'textarea' || type === 'reference' || type === 'datetime' ? 'sf-wide' : ''}>
            <label htmlFor={name}>{label}{required ? ' *' : ''}</label>
            {type === 'reference' ? <Opportunity id={name} value={value} setValue={selected => set(name, selected)} name={record?.opportunity_name || opportunity?.name} />
              : type === 'datetime' ? <div className="sf-inline">
                <input type="date" id={name} value={slot.day} onChange={event => setSlot({ ...slot, day: event.target.value })} />
                <select aria-label="Follow-up time" value={slot.time} onChange={event => setSlot({ ...slot, time: event.target.value })}>
                  <option value="">Time</option>
                  {slot.time && !TIMES.includes(slot.time) && <option value={slot.time}>{slot.time}</option>}
                  {TIMES.map(time => {
                    const [hour, minute] = time.split(':');
                    return <option key={time} value={time}>{Number(hour) % 12 || 12}:{minute} {Number(hour) < 12 ? 'AM' : 'PM'}</option>;
                  })}
                </select>
                <small>{slot.day ? slot.day.split('-').reverse().join('/') + ' · ' : ''}New Zealand time</small>
              </div>
              : type === 'textarea' ? <textarea {...input} maxLength={length} rows={2} />
              : type === 'picklist' ? <select {...input}>
                <option value="">Select</option>
                {fieldOptions(field, form).map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
              : <input {...input} type={{ email: 'email', phone: 'tel', url: 'url' }[type] || 'text'} maxLength={length} />}
          </div>;
        })}
      </fieldset>
      {error && <p role="alert" className="sf-error">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="sf-primary" disabled={busy}>{busy ? 'Saving to Salesforce…' : 'Save enquiry'}</button></footer>
    </form>
  </dialog>;
}

const stateLabel = { synced: 'Synced', pending: 'Pending sync', sending: 'Sync in progress', failed: 'Needs review', conflict: 'CRM changed' };

export default function SalesforcePortal({ onBack }) {
  const [view, setView] = useState('crm');
  const [sourceRows, setSourceRows] = useState([]);
  const [rows, setRows] = useState([]);
  const [opportunity, setOpportunity] = useState(null);
  const [before, setBefore] = useState(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async (cursor = null) => {
    setError('');
    setBusy(true);
    try {
      const result = await request({ op: 'list', before: cursor });
      setRows(previous => cursor ? [...previous, ...result.rows.filter(row => !previous.some(item => item.id === row.id))] : result.rows);
      setOpportunity(result.defaultOpportunity || null);
      setBefore(result.nextBefore || null);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function openSource() {
    setView('source');
    setError('');
    setBusy(true);
    try {
      const result = await request({ op: 'source' });
      setSourceRows(result.rows);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  const sourceMatches = sourceRows.filter(row => [row.code, row.name, row.contact].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const filtered = rows.filter(row => [titleForCode(row), row.source_code, row.values.SCSCHAMPS__Last_Name__c, row.values.Status__c]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <main className="sf-page">
    <div className="sf-frame">
      <button type="button" className="sf-back" onClick={onBack}><ArrowLeft size={17} /> Portals</button>
      <header className="sf-heading">
        <div><h1>Salesforce Data</h1><p>Enquiries and their Salesforce sync status</p></div>
        <button type="button" className="sf-primary" onClick={() => setSelected(null)}><Plus size={18} /> New enquiry</button>
      </header>
      <nav className="sf-inline" aria-label="Enquiry views">
        <button type="button" aria-pressed={view === 'crm'} onClick={() => { setView('crm'); setError(''); void load(); }}>CRM enquiries</button>
        <button type="button" aria-pressed={view === 'source'} onClick={() => { void openSource(); }}>Source sheet</button>
      </nav>
      <div className="sf-toolbar">
        <label><Search size={17} /><input aria-label="Search loaded enquiries" placeholder="Search enquiries" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button type="button" disabled={busy} onClick={() => { setNotice(''); if (view === 'source') void openSource(); else void load(); }}><RefreshCw size={16} /> Refresh</button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="sf-error">{error}</p>}
      {view === 'source' ? <div className="sf-table-wrap" aria-busy={busy}>
        <table>
          <thead><tr><th>Code</th><th>Company or member</th><th>Contact person</th></tr></thead>
          <tbody>{sourceMatches.map(row => <tr key={row.id}><td>{row.code || '—'}</td><td>{row.name || '—'}</td><td>{row.contact || '—'}</td></tr>)}</tbody>
        </table>
        {!sourceMatches.length && <p className="sf-empty">{busy ? 'Loading source sheet…' : 'No matching source rows.'}</p>}
      </div> : <div className="sf-table-wrap" aria-busy={busy}>
        <table>
          <thead><tr><th>Enquiry</th><th>Contact person</th><th>Region</th><th>Status</th><th>Salesforce sync</th><th></th></tr></thead>
          <tbody>{filtered.map(row => <tr key={row.id}>
            <td><button type="button" className="sf-link" onClick={() => setSelected(row)}>{titleForCode(row)}</button>{row.source_code && <small>{row.source_code}</small>}</td>
            <td>{row.values.SCSCHAMPS__Last_Name__c || '—'}</td><td>{row.values.Region__c || '—'}</td><td>{row.values.Status__c || '—'}</td>
            <td><span className="sf-state">{stateLabel[row.sync_state] || row.sync_state}</span>{row.sync_error && <small>{row.sync_error}</small>}</td>
            <td>{row.salesforce_id && <a href={'https://orbitstaffing.lightning.force.com/lightning/r/SCSCHAMPS__Lead__c/' + row.salesforce_id + '/view'} target="_blank" rel="noreferrer">Open in CRM</a>}</td>
          </tr>)}</tbody>
        </table>
        {!filtered.length && <p className="sf-empty">{busy ? 'Loading enquiries…' : query ? 'No matching enquiries.' : 'No enquiries to show.'}</p>}
      </div>}
      {view === 'crm' && before && <button type="button" disabled={busy} onClick={() => { void load(before); }}>Load more</button>}
    </div>
    {selected !== undefined && <EnquiryForm record={selected} opportunity={opportunity} close={() => setSelected(undefined)}
      saved={() => { setSelected(undefined); setNotice('Enquiry saved in Salesforce.'); void load(); }} />}
  </main>;
}
