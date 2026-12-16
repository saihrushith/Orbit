import { isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ListChecks, RefreshCw, X } from 'lucide-react';
import { LEAD_STATUSES } from '../lib/leadStage';
import { leadStatusRequest } from '../lib/leadStatusClient';
import { salesDayOf } from '../lib/taskRules';
import { phoneCountry } from '../lib/localTime';
import SalesAssignmentField from './SalesAssignmentField';
import ChatView from './ChatView';
import LocalTime from './LocalTime';
import './adminLeadStatuses.css';

const day = at => salesDayOf(Date.parse(at));
const time = at => new Date(at).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const SECTIONS = [['profile', 'Details'], ['chat', 'WhatsApp chat'], ['activity', 'Call notes & sales activity'], ['calls', 'Tracked calls'], ['comments', 'ATS comments'], ['ats', 'ATS changes'], ['status', 'Status changes']];
const PROFILE_FIELDS = [
  ['Phone', 'PhoneNumber', 'phone'], ['Email', 'Email', 'email'], ['Alternate email', 'AlternateEmail', 'alternate_email'],
  ['Position', 'Position', 'position'], ['Source', 'References', 'ats_references'], ['Date received', 'Date'],
  ['Region', 'Region', 'region'], ['ATS pipeline status', 'Status'], ['Assigned to in ATS', 'Assigned To'],
  ['Screening date', 'Screening Date'], ['Candidate follow-up date', 'Candidate Follow-up Date'],
  ['Category', 'Category'], ['Lead relevancy', 'Lead Relevancy'], ['Qualified lead', 'Qualified Lead'], ['Sales qualified lead', 'Sales Qualified Lead'],
  ['Profession', null, 'profession'], ['Current country', null, 'current_country'], ['Current city', null, 'current_city'],
  ['Qualification', null, 'qualification'], ['Years of experience', null, 'experience_years'], ['Current visa', null, 'current_visa'],
  ['Visa expiry', null, 'visa_expiry'], ['Skills assessment', null, 'skills_assessment'], ['Registration status', null, 'registration_status'],
  ['Registration ETA', null, 'registration_eta'], ['English test', null, 'english_test_type'], ['English scores', null, 'english_scores'],
  ['English test ETA', null, 'english_eta'], ['Relocation preference', null, 'relocation_preference'],
  ['Meeting time (Melbourne)', null, 'meeting_time_melbourne']
];
const NOTE_FIELDS = [['First contact', 'first_contact'], ...[1, 2, 3, 4].map(step => [`Follow-up ${step}`, `followup${step}`])];
const emptyFilters = { status: '', source: '', from: '', to: '', search: '' };
const PAGE = 40;

function ActivityText({ entry }) {
  let parsed;
  try { parsed = JSON.parse(entry.detail); } catch { /* Older history can be plain text. */ }
  if (entry.kind === 'saved') {
    const label = parsed?.phase === 'first' ? 'First call comment saved' : parsed?.phase === 'followup' ? 'Follow-up comment saved' : 'Call comment saved';
    return <><strong>{label}</strong><p>{parsed?.comment || parsed?.outcome || entry.detail}</p>{parsed?.dueDay && <div className="als-muted">Scheduled follow-up {parsed.dueDay}</div>}</>;
  }
  if (entry.kind === 'marketing_review' && parsed) {
    const label = parsed.operation === 'followup' ? 'Marketing scheduled a follow-up' : parsed.operation === 'assign' ? 'Marketing reassigned the lead' : 'Marketing reviewed the lead';
    return <><strong>{label}</strong>{parsed.comment && <p>{parsed.comment}</p>}
      {parsed.operation !== 'verify' && <div className="als-muted">{[parsed.owner, parsed.operation === 'followup' && parsed.dueDay].filter(Boolean).join(' · ')}</div>}</>;
  }
  const labels = { created: 'Lead added to Sales', assigned: 'Lead assigned', reopened: 'Lead reopened', emailed: 'Email sent', recycled: 'Assigned from the Migration backlog', marketing_review: 'Marketing review' };
  const detail = parsed?.subject || parsed?.comment || parsed?.outcome || entry.detail;
  return <><strong>{labels[entry.kind] || entry.kind}</strong>{detail && <p>{detail}</p>}</>;
}

function DetailFields({ fields }) {
  return <dl className="als-detail-fields">{fields.filter(([, value]) => value != null && value !== '').map(([label, value]) => (
    <div key={label}><dt>{label}</dt><dd>{isValidElement(value) ? value : typeof value === 'object' ? Object.entries(value).map(([key, part]) => `${key} ${part}`).join(', ') : String(value)}</dd></div>
  ))}</dl>;
}

function LeadProfile({ profile, showLocalTime }) {
  const { lead, status, task, chat } = profile;
  const location = showLocalTime ? phoneCountry(lead.PhoneNumber) || phoneCountry(chat?.phone) : null;
  return <>
    <DetailFields fields={[
      ['Lead Status', status], ...PROFILE_FIELDS.map(([label, atsKey, chatKey]) => [label, lead[atsKey] || chat?.[chatKey]]),
      ['Sales owner', task?.owner], ['Sales follow-up due', task?.due_date],
      ...(showLocalTime ? [
        ['Country', <span title="Based on the lead’s phone number">{location?.country || 'Unknown'}</span>],
        ['Current local time', <LocalTime info={location} showCountry={false} />]
      ] : [])
    ]} />
    <DetailFields fields={[
      ['Latest ATS comments', lead['Latest Comments']], ['New ATS comments', lead['New Comments']],
      ['WhatsApp recruiter notes', chat?.recruiter_notes], ['Latest WhatsApp comments', chat?.latest_comments], ['New WhatsApp comments', chat?.new_comments]
    ]} />
  </>;
}

function LeadHistory({ rowId, section, notes, requestLead, chatLead }) {
  const [page, setPage] = useState({ rows: [], hasMore: false });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const request = useRef(null);
  const load = useCallback(async (offset = 0) => {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const data = await requestLead('history', { rowId, section, offset }, controller.signal);
      if (!controller.signal.aborted) setPage(old => ({
        rows: offset ? [...old.rows, ...data.rows] : data.rows, hasMore: data.hasMore
      }));
    } catch (e) { if (!controller.signal.aborted) setError(e.message); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }, [rowId, section, requestLead]);
  useEffect(() => {
    load();
    return () => request.current?.abort();
  }, [load]);

  if (section === 'chat' && chatLead) {
    return <ChatView readOnly conversation={chatLead} messages={[...page.rows].reverse()} transcriptTools={
      <div className="marketing-transcript-tools">
        {error ? <><p role="alert">{error}</p><button className="als-button" onClick={() => load(page.rows.length)}>Retry</button></>
          : page.hasMore ? <button className="als-button" disabled={busy} onClick={() => load(page.rows.length)}>{busy ? 'Loading…' : 'Load older messages'}</button>
          : busy ? <p role="status">Loading WhatsApp messages…</p>
          : !page.rows.length ? <p>No WhatsApp messages are linked to this lead.</p> : null}
      </div>
    } />;
  }

  return <>
    {section === 'activity' && notes && <details className="als-call-notes" open>
      <summary>Comments by call step</summary>
      <DetailFields fields={NOTE_FIELDS.map(([label, field]) => [label, notes[field]])} />
    </details>}
    {error && <><p role="alert">{error}</p><button className="als-button" onClick={() => load(page.rows.length)}>Retry</button></>}
    {busy && <p role="status">Loading history…</p>}
    {!busy && !error && !page.rows.length && <p>{section === 'calls' ? 'No tracked calls for this phone number.' : section === 'chat' ? 'No WhatsApp messages are linked to this lead.' : 'No records found for this history view.'}</p>}
    <ol className="als-history">
      {page.rows.map(entry => <li key={entry.id}>
        <div className="als-muted">{time(entry.created_at || entry.at || entry.started_at)} IST · {entry.user_name || entry.person || entry.person_name || entry.by_name || entry.sender_name || entry.sender_type || (section === 'comments' ? 'Source not recorded' : 'System')}{entry.line ? ` · ${entry.line}` : ''}</div>
        {section === 'status' && <strong>{entry.old_value || 'Unclassified'} → {entry.new_value}</strong>}
        {section === 'ats' && <><strong>{entry.column_name || entry.action}</strong><p>{entry.old_value || '–'} → {entry.new_value || '–'}</p></>}
        {section === 'chat' && <p>{entry.body || 'No message text'}</p>}
        {section === 'activity' && <ActivityText entry={entry} />}
        {section === 'comments' && <p>{entry.detail || 'No comment text recorded'}</p>}
        {section === 'calls' && <p>{entry.direction === 'in' ? 'Incoming' : 'Outgoing'} {entry.kind === 'whatsapp_call' ? 'WhatsApp call' : 'phone call'} · {entry.missed ? 'Missed' : `${entry.duration_sec ?? 0}s`}</p>}
      </li>)}
    </ol>
    {page.hasMore && !error && <button className="als-button" disabled={busy} onClick={() => load(page.rows.length)}>Load older records</button>}
  </>;
}

export function LeadDialog({ lead, onClose, requestLead = leadStatusRequest, reviewActions, readOnly = false, onAssigned, className = '' }) {
  const dialog = useRef(null);
  const titleId = useId();
  const rowId = Number(lead.id);
  const [section, setSection] = useState(reviewActions ? 'chat' : 'profile');
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [statusRevision, setStatusRevision] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    requestLead('profile', { rowId }, controller.signal).then(data => {
      if (!controller.signal.aborted) setProfile(data);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [rowId, retry, requestLead]);

  return <dialog ref={dialog} className={`als-dialog${reviewActions ? ' marketing-lead-dialog' : ''} ${className}`} aria-labelledby={titleId} onClose={onClose}>
    <header className="als-dialog-header">
      <div><h2 id={titleId}>{lead.name || 'Unnamed lead'}</h2><p>{[profile?.reason || profile?.status || lead.status, lead.position, lead.source].filter(Boolean).join(' · ')}</p></div>
      <button type="button" className="als-button" aria-label="Close lead details" onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <nav className="als-sections" aria-label="Lead information">
      {SECTIONS.map(([id, label]) => <button type="button" className="als-button" aria-pressed={section === id} key={id} onClick={() => setSection(id)}>{label}</button>)}
    </nav>
    <div className="als-dialog-body">
      <div className={`als-dialog-content${reviewActions && section === 'chat' ? ' marketing-transcript' : ''}`} key={section}>
        {section === 'profile' ? (
          profile ? <>
            {!reviewActions && !readOnly && <SalesAssignmentField rowId={rowId} owner={profile.task?.owner} request={requestLead} onAssigned={task => { setProfile(current => ({ ...current, task })); onAssigned?.(task); }} />}
            <LeadProfile profile={profile} showLocalTime={Boolean(reviewActions)} />
          </> : error ? <>
            <p role="alert">{error}</p>
            <button className="als-button" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</button>
          </> : <p role="status">Loading lead details…</p>
        ) : <LeadHistory key={section === 'status' || section === 'ats' ? statusRevision : 0}
          rowId={rowId} section={section} notes={profile?.notes} requestLead={requestLead}
          chatLead={reviewActions ? { name: lead.name } : undefined} />}
      </div>
      {reviewActions && profile && <aside className="marketing-review-aside" aria-label="Review and follow-up">{reviewActions(profile, status => {
        setProfile(current => ({ ...current, status }));
        setStatusRevision(revision => revision + 1);
      })}</aside>}
    </div>
  </dialog>;
}

export default function AdminLeadStatuses() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState(emptyFilters);
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async (signal) => {
    setBusy(true);
    setError('');
    try { setRows((await leadStatusRequest('list', {}, signal)).rows); }
    catch (e) { if (!signal?.aborted) setError(e.message); }
    finally { if (!signal?.aborted) setBusy(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const sources = useMemo(() => [...new Set(rows.map(row => row.source).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(() => {
    const search = filter.search.trim().toLowerCase();
    return rows.filter(row =>
      (!filter.status || row.status === filter.status) && (!filter.source || row.source === filter.source) &&
      (!filter.from || day(row.at) >= filter.from) && (!filter.to || day(row.at) <= filter.to) &&
      (!search || [row.name, row.phone, row.position, row.by].some(value => String(value ?? '').toLowerCase().includes(search))));
  }, [rows, filter]);
  const counts = Object.fromEntries(LEAD_STATUSES.map(status => [status, filtered.filter(row => row.status === status).length]));
  const updates = new Map();
  for (const row of filtered) {
    for (const event of row.changes || []) {
      const on = day(event.at);
      if (!on || (filter.from && on < filter.from) || (filter.to && on > filter.to)) continue;
      const daily = updates.get(on) || Object.fromEntries(LEAD_STATUSES.map(status => [status, 0]));
      daily[event.status] += 1;
      updates.set(on, daily);
    }
  }
  const change = (field, value) => { setFilter(old => ({ ...old, [field]: value })); setShown(PAGE); };

  return <main className="als-page">
    <header className="als-page-header">
      <div><h1><ListChecks size={24} /> Lead Status</h1><p>Leads and chats with a saved status.</p></div>
      <button className="als-button" onClick={() => refresh()} disabled={busy}><RefreshCw size={16} /> Refresh</button>
    </header>
    <div className="als-filters">
      <label>Search<input type="search" value={filter.search} placeholder="Name, phone, position" onChange={e => change('search', e.target.value)} /></label>
      <label>Status<select value={filter.status} onChange={e => change('status', e.target.value)}><option value="">All statuses</option>{LEAD_STATUSES.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Source<select value={filter.source} onChange={e => change('source', e.target.value)}><option value="">All sources</option>{sources.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Updated from<input type="date" value={filter.from} max={filter.to || undefined} onChange={e => change('from', e.target.value)} /></label>
      <label>Updated to<input type="date" value={filter.to} min={filter.from || undefined} onChange={e => change('to', e.target.value)} /></label>
      <button className="als-button" onClick={() => { setFilter(emptyFilters); setShown(PAGE); }}>Clear filters</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading leads…</p>}
    {(!error || rows.length > 0) && !busy && <>
      <dl className="als-metrics">
        <div><dt>Leads in view</dt><dd>{filtered.length}</dd></div>
        {LEAD_STATUSES.map(status => <div key={status}><dt>{status}</dt><dd>{counts[status]} <small>{filtered.length ? `${Math.round(100 * counts[status] / filtered.length)}%` : ''}</small></dd></div>)}
      </dl>
      <p className="als-muted">Status date filters use midnight to midnight IST.</p>
      {filtered.length ? <div className="als-table-wrap"><table className="als-table">
        <thead><tr><th>Lead</th><th>Status</th><th>Source</th><th>Last updated</th><th>Updated by</th><th>History</th></tr></thead>
        <tbody>{filtered.slice(0, shown).map(lead => <tr key={lead.id} className="als-lead-row" onClick={event => {
          if (!event.target.closest('button')) event.currentTarget.querySelector('button').focus({ preventScroll: true });
          setSelected(lead);
        }}>
          <td><button type="button" className="als-lead-name" aria-haspopup="dialog">{lead.name || 'Unnamed lead'}</button><div className="als-muted">{[lead.position, lead.phone].filter(Boolean).join(' · ')}</div></td>
          <td><span className="als-badge">{lead.status}</span></td><td>{lead.source || '–'}</td><td>{time(lead.at)}</td><td>{lead.by || '–'}</td>
          <td><button type="button" className="als-button" aria-haspopup="dialog">View details</button></td>
        </tr>)}</tbody>
      </table></div> : <p>{rows.length ? 'No leads match these filters.' : 'No leads have a saved Lead Status yet.'}</p>}
      {updates.size > 0 && <details className="als-activity">
        <summary>Status changes by day</summary>
        <div className="als-table-wrap"><table className="als-table">
          <thead><tr><th>Sales day</th>{LEAD_STATUSES.map(status => <th key={status}>{status}</th>)}</tr></thead>
          <tbody>{[...updates.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, entries]) =>
            <tr key={date}><td>{date}</td>{LEAD_STATUSES.map(status => <td key={status}>{entries[status]}</td>)}</tr>
          )}</tbody>
        </table></div>
      </details>}
      {shown < filtered.length && <button className="als-button" onClick={() => setShown(n => n + PAGE)}>Show more leads</button>}
    </>}
    {selected && <LeadDialog key={selected.id} lead={selected} onClose={() => setSelected(null)} />}
  </main>;
}
