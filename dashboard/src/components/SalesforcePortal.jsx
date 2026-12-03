import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, ClipboardList, Database, ExternalLink, LogOut, Plus, RefreshCw, Search, Sheet, X } from 'lucide-react';
import { getAccessToken } from '../lib/teamAuth.js';
import { fields, DEFAULT_FIELDS, fieldOptions, followupParts, followupTimestamp, TIMES, titleForCode } from '../lib/salesforceEnquiries.js';
import { TASKS_CSS } from './tasksStyles';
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

const enquiryColumns = [
  ['Name', 'Opportunity_Name__c', 'Source__c', 'Status__c', 'Prospect_Industry__c', 'Prospect_Interest_Area__c', 'Other_Enquiry_Industry__c'],
  ['Region__c', 'Location__c', 'SCSCHAMPS__Website__c', 'SCSCHAMPS__URL__c', 'SCSCHAMPS__Address__c', 'FollowupDate_Time__c', 'SCSCHAMPS__Remarks__c']
];
const contactFields = ['SCSCHAMPS__Last_Name__c', 'SCSCHAMPS__MobilePhone__c', 'SCSCHAMPS__Email__c', 'SCSCHAMPS__Designation__c', 'SCSCHAMPS__Alternate_Email__c'];
const enquiryFieldByName = new Map(fields.map(field => [field.name, field]));

function EnquiryForm({ record, opportunity, confirmation, close, saved }) {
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

  async function save(openAnother = false) {
    setBusy(true);
    setError('');
    try {
      const existing = record?.values.FollowupDate_Time__c;
      const unchanged = slot.day === originalSlot.day && slot.time === originalSlot.time;
      const followup = unchanged && existing ? new Date(existing).toISOString() : followupTimestamp(slot.day, slot.time);
      const values = { ...form, FollowupDate_Time__c: followup };
      const result = await request({ op: 'save', id: record?.id, revision: record?.revision, requestId, values });
      if (result.row?.sync_state !== 'synced') throw new Error('Salesforce has not confirmed this save. Refresh before retrying.');
      saved(openAnother);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  function renderField(name) {
    const { label, required, type, length } = enquiryFieldByName.get(name);
    const value = form[name] ?? '';
    const input = { id: name, value, required, onChange: event => set(name, event.target.value) };
    return <div className="sf-field" key={name}>
      {type === 'datetime' ? <div className="sf-field-label">Follow-up date and time</div>
        : <label htmlFor={name}>{label}{required && <span className="sf-required" aria-hidden="true"> *</span>}</label>}
      {type === 'reference' ? <Opportunity id={name} value={value} setValue={selected => set(name, selected)} name={record?.opportunity_name || opportunity?.name} />
        : type === 'datetime' ? <>
          <div className="sf-datetime">
            <div><label htmlFor={name}>Date</label>
              <input type="date" id={name} value={slot.day} onChange={event => setSlot({ ...slot, day: event.target.value })} />
            </div>
            <div><label htmlFor="sf-followup-time">Time</label>
              <select id="sf-followup-time" value={slot.time} onChange={event => setSlot({ ...slot, time: event.target.value })}>
                <option value="">Select time</option>
                {slot.time && !TIMES.includes(slot.time) && <option value={slot.time}>{slot.time}</option>}
                {TIMES.map(time => {
                  const [hour, minute] = time.split(':');
                  return <option key={time} value={time}>{Number(hour) % 12 || 12}:{minute} {Number(hour) < 12 ? 'AM' : 'PM'}</option>;
                })}
              </select>
            </div>
          </div>
          <small className="sf-time-zone">{slot.day ? slot.day.split('-').reverse().join('/') + ' · ' : ''}New Zealand time</small>
        </>
        : type === 'textarea' ? <textarea {...input} maxLength={length} rows={2} />
        : type === 'picklist' ? <select {...input}>
          <option value="">Select</option>
          {fieldOptions(enquiryFieldByName.get(name), form).map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
        </select>
        : <input {...input} type={{ email: 'email', phone: 'tel', url: 'url' }[type] || 'text'} maxLength={length} />}
    </div>;
  }

  return <dialog className="sf-dialog" aria-labelledby="sf-enquiry-title" ref={element => { if (element && !element.open) element.showModal(); }} onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <header>
        <div><h2 id="sf-enquiry-title">{record ? titleForCode(record) : 'New enquiry'}</h2>
          {record && <p>{[record.source_code, record.values.Region__c, stateLabel[record.sync_state]].filter(Boolean).join(' · ')}</p>}
        </div>
        <button type="button" className="sf-icon-button" aria-label="Close enquiry" disabled={busy} onClick={close}><X size={20} /></button>
      </header>
      <div className="sf-editor-body">
        <fieldset disabled={busy} className="sf-fields">
          <section aria-labelledby="sf-details-heading">
            <h3 id="sf-details-heading" className="sf-form-heading">Enquiry details</h3>
            <div className="sf-form-grid">
              {enquiryColumns.map(column => <div key={column[0]} className="sf-field-column">{column.map(renderField)}</div>)}
            </div>
          </section>
          <section aria-labelledby="sf-contact-heading">
            <h3 id="sf-contact-heading" className="sf-form-heading">Primary Business Contact</h3>
            <div className="sf-form-grid sf-contact-fields">{contactFields.map(renderField)}</div>
          </section>
        </fieldset>
      </div>
      <footer>
        {error ? <p role="alert" className="sf-error">{error}</p> : confirmation && <p role="status" className="sf-notice">{confirmation}</p>}
        <div className="sf-editor-actions">
          <button type="button" disabled={busy} onClick={close}>Cancel</button>
          {!record && <button type="button" disabled={busy} onClick={event => { if (event.currentTarget.form.reportValidity()) void save(true); }}>Save &amp; New</button>}
          <button type="submit" className="sf-primary" disabled={busy}>{busy ? 'Saving to Salesforce…' : 'Save'}</button>
        </div>
      </footer>
    </form>
  </dialog>;
}

const stateLabel = { synced: 'Synced', pending: 'Pending sync', sending: 'Sync in progress', failed: 'Needs review', conflict: 'CRM changed' };


const views = [
  ['crm', 'Enquiries', ClipboardList],
  ['analytics', 'Analytics', BarChart3],
  ['source', 'Source sheet', Sheet]
];
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const sfLink = id => 'https://orbitstaffing.lightning.force.com/lightning/r/SCSCHAMPS__Lead__c/' + id + '/view';
const number = new Intl.NumberFormat('en-IN');

function EnquiryMetrics({ analytics }) {
  const measures = [
    ['Total enquiries', analytics.total, 'blue'],
    ['Synced to Salesforce', analytics.synced, 'green'],
    ['Needs review', analytics.review, 'red'],
    ['In progress', analytics.working, 'amber'],
    ['Follow-ups in next 7 days', analytics.followups, 'blue']
  ];
  return <dl className="st-strip" aria-label="Enquiry counts">
    {measures.map(([label, value, color]) => <div key={label}>
      <dt><i className={'st-dot ' + color} />{label}</dt><dd>{number.format(value || 0)}</dd>
    </div>)}
  </dl>;
}

function Breakdown({ title, items }) {
  const maximum = Math.max(1, ...items.map(item => item.total));
  return <section className="st-panel sf-breakdown">
    <header><h3>{title}</h3></header>
    {!items.length ? <p className="st-muted">No enquiries yet.</p> : <ul>
      {items.map(({ label, total }) => <li key={label}>
        <span>{label}</span><strong>{number.format(total)}</strong>
        <div className="sf-chart-track" aria-hidden="true"><i style={{ width: (total / maximum * 100) + '%' }} /></div>
      </li>)}
    </ul>}
  </section>;
}

function EnquiryList({ rows, onOpen, busy, filtered, before, onMore }) {
  return <div className="st-listwrap">
    <div className="sf-scroll">
      <table className="st-table">
        <thead><tr><th>Enquiry</th><th>Contact person</th><th>Region</th><th>Status</th><th>Salesforce sync</th><th><span className="sf-sr">CRM</span></th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} onClick={() => onOpen(row)}>
          <td><button type="button" className="sf-link" onClick={event => { event.stopPropagation(); onOpen(row); }}>
            <span className="st-avatar sm" aria-hidden="true">{initials(titleForCode(row))}</span>
            <span><b>{titleForCode(row)}</b>{row.source_code && <small>{row.source_code}</small>}</span>
          </button></td>
          <td>{row.values.SCSCHAMPS__Last_Name__c || '—'}</td><td>{row.values.Region__c || '—'}</td><td>{row.values.Status__c || '—'}</td>
          <td><span className={'st-tag ' + (row.sync_state === 'synced' ? 'green' : row.sync_error ? 'red' : 'amber')}>
            <i aria-hidden="true" /><span>{stateLabel[row.sync_state] || row.sync_state}</span></span>
            {row.sync_error && <small className="sf-sync-error">{row.sync_error}</small>}</td>
          <td>{row.salesforce_id && <a className="sf-external" href={sfLink(row.salesforce_id)} target="_blank" rel="noreferrer"
            aria-label={'Open ' + titleForCode(row) + ' in Salesforce'} onClick={event => event.stopPropagation()}><ExternalLink size={16} /></a>}</td>
        </tr>)}</tbody>
      </table>
      {!rows.length && <div className="st-empty"><ClipboardList size={25} /><b>{busy ? 'Loading enquiries…' : filtered ? 'No matching enquiries' : 'No enquiries yet'}</b></div>}
    </div>
    {before && <div className="st-more"><button type="button" className="st-btn" disabled={busy} onClick={onMore}>Load more</button></div>}
  </div>;
}

function SourceList({ rows, busy }) {
  return <div className="st-listwrap">
    <div className="sf-scroll"><table className="st-table">
      <thead><tr><th>Code</th><th>Company or member</th><th>Contact person</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}><td>{row.code || '—'}</td><td>{row.name || '—'}</td><td>{row.contact || '—'}</td></tr>)}</tbody>
    </table></div>
    {!rows.length && <div className="st-empty"><Sheet size={25} /><b>{busy ? 'Loading source sheet…' : 'No matching source rows'}</b></div>}
  </div>;
}

export default function SalesforcePortal({ member, onBack, onLogout }) {
  const [view, setView] = useState('crm');
  const [sourceRows, setSourceRows] = useState([]);
  const [rows, setRows] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [opportunity, setOpportunity] = useState(null);
  const [before, setBefore] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(undefined);
  const [formVersion, setFormVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async (target = 'crm', cursor = null) => {
    setError('');
    setBusy(true);
    try {
      if (target === 'source') {
        setSourceRows((await request({ op: 'source' })).rows);
      } else {
        const result = await request({ op: 'list', before: cursor });
        setRows(previous => cursor ? [...previous, ...result.rows.filter(row => !previous.some(item => item.id === row.id))] : result.rows);
        setOpportunity(result.defaultOpportunity || null);
        setAnalytics(result.analytics || null);
        setBefore(result.nextBefore || null);
      }
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const go = target => {
    setView(target);
    setQuery('');
    setStatusFilter('');
    setNotice('');
    void load(target);
  };
  const needle = query.trim().toLowerCase();
  const sourceMatches = sourceRows.filter(row => [row.code, row.name, row.contact].join(' ').toLowerCase().includes(needle));
  const filtered = rows.filter(row => (!statusFilter || (row.values.Status__c || 'Unspecified') === statusFilter)
    && [titleForCode(row), row.source_code, row.values.SCSCHAMPS__Last_Name__c, row.values.Status__c].join(' ').toLowerCase().includes(needle));
  const statuses = analytics?.statuses.map(item => item.label) || [];
  const heading = views.find(([key]) => key === view)[1];

  return <div className="st sf-workspace">
    <style>{TASKS_CSS}</style>
    <nav className="st-side" aria-label="Salesforce Data">
      <div className="st-brand"><span className="sf-mark"><Database size={18} /></span><div><b>Salesforce Data</b><span>Orbit AU</span></div></div>
      <div className="st-group">
        {views.map(([key, name, Icon]) => <button key={key} type="button" className="st-nav" aria-current={view === key}
          disabled={busy && view !== key} onClick={() => go(key)}><Icon size={16} />{name}
          {key === 'crm' && analytics && <span className="st-nav-count">{number.format(analytics.total)}</span>}
        </button>)}
      </div>
      <div className="st-side-foot">
        <div className="st-me"><span className="st-avatar">{initials(member?.name || 'Admin')}</span><div><b>{member?.name || 'Admin'}</b><span>{member?.role === 'admin' ? 'Admin' : 'Salesforce Data'}</span></div></div>
        <button type="button" className="st-nav" onClick={onBack}><ArrowLeft size={16} /> Portals</button>
        {onLogout && <button type="button" className="st-nav" onClick={onLogout}><LogOut size={16} /> Sign out</button>}
      </div>
    </nav>
    <main className="st-main" aria-busy={busy}>
      <header className="st-head">
        <div><h1>{heading}</h1><p>{view === 'crm' ? 'Manage enquiries and save changes to Salesforce' : view === 'analytics' ? 'Status, region and sync across all stored enquiries' : 'Google Sheets intake records'}</p></div>
        <div className="st-head-tools">
          <button type="button" className="st-btn" disabled={busy} onClick={() => { setNotice(''); void load(view); }}>
            <RefreshCw size={16} className={busy ? 'st-spin' : ''} /> Refresh</button>
          <button type="button" className="st-btn primary" onClick={() => { setNotice(''); setSelected(null); }}><Plus size={17} /> New enquiry</button>
        </div>
      </header>
      {notice && selected === undefined && <p role="status" className="sf-notice">{notice}</p>}
      {error && <p role="alert" className="st-alert">{error}</p>}
      {view !== 'source' && analytics && <EnquiryMetrics analytics={analytics} />}
      {view === 'analytics' ? analytics && <div className="sf-reports">
        <Breakdown title="Enquiries by status" items={analytics.statuses} />
        <Breakdown title="Enquiries by region" items={analytics.regions} />
      </div> : <>
        <div className="sf-filterbar">
          <label className="st-search"><Search size={16} /><input type="search" className="st-input" aria-label="Search enquiries" placeholder="Search name or contact" value={query} onChange={event => setQuery(event.target.value)} /></label>
          {view === 'crm' && <select className="st-input" aria-label="Filter by enquiry status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
          </select>}
        </div>
        {view === 'source' ? <SourceList rows={sourceMatches} busy={busy} />
          : <EnquiryList rows={filtered} filtered={Boolean(needle || statusFilter)} busy={busy} before={before} onMore={() => { void load('crm', before); }} onOpen={setSelected} />}
      </>}
    </main>
    {selected !== undefined && <EnquiryForm key={formVersion} record={selected} opportunity={opportunity}
      confirmation={selected === null ? notice : ''} close={() => setSelected(undefined)}
      saved={openAnother => {
        if (openAnother) setFormVersion(version => version + 1);
        else setSelected(undefined);
        setView('crm');
        setNotice('Enquiry saved in Salesforce.');
        void load();
      }} />}
  </div>;
}
