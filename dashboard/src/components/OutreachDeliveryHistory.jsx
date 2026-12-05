import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Clock3, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { fetchOutreachDeliveryActivity } from '../lib/emailClient';
import { formatIstTime } from '../lib/phoneCopy';

const workflowIds = { maria: 'JszcI6NXAt4FYRb5', sales: 'M8SpczHWATHVUZ8m' };
const outcomes = {
  INVALID_ADDRESS: 'Invalid email address', DOMAIN_NOT_FOUND: 'Recipient domain does not exist',
  DOMAIN_REFUSES_MAIL: 'Recipient domain does not accept mail', DOMAIN_ACCEPTS_MAIL: 'Domain accepts mail',
  DOMAIN_UNCONFIRMED: 'Mail domain unconfirmed', CHECK_SKIPPED: 'Domain check skipped',
  SENT_FOLDER_APPEND_FAILED: 'Sent copy could not be filed'
};
const states = { sending: 'Awaiting confirmation', sent: 'Sent', needs_review: 'Needs review' };
const issue = item => Boolean(item.error_code || item.state === 'needs_review');

export default function OutreachDeliveryHistory({ mailbox, admin }) {
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const load = useCallback(async signal => {
    setBusy(true);
    try {
      const data = await fetchOutreachDeliveryActivity(mailbox, { signal });
      if (!signal?.aborted) { setHistory(data); setError(''); }
    } catch (e) {
      if (!signal?.aborted) setError(e.message);
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [mailbox]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    const timer = setInterval(() => {
      if (!document.hidden) load(controller.signal);
    }, 60_000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [load]);

  const rows = history?.deliveries ?? [];
  const errors = history?.errors ?? [];
  const sent = rows.filter(item => item.state === 'sent').length;
  const awaiting = rows.filter(item => item.state === 'sending').length;
  const needsReview = rows.filter(issue).length;
  const visible = rows.filter(item =>
    (filter === 'all' || (filter === 'issues' ? issue(item) : item.state === filter))
    && String(item.recipient ?? '').toLowerCase().includes(query.trim().toLowerCase()));
  const workerState = !history ? 'Checking status' : !history.active ? 'Awaiting connection'
    : history.campaignEnabled ? 'Sending enabled' : 'Sending disabled';

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="st-panel" style={{ marginBottom: 0 }}>
        <header style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Activity size={17} /><h3>Orbit worker</h3>
          <span className="st-hint" role="status" style={{ marginLeft: 'auto' }}>{workerState}</span>
          <button type="button" className="st-btn sm" disabled={busy} onClick={() => load()}><RefreshCw size={14} />Refresh</button>
        </header>
        <div className="st-body" style={{ display: 'grid', gap: 12 }}>
          {error && <p className="st-alert" role="alert">{error}{history ? ' Showing the last available data.' : ''}</p>}
          {history && !history.campaignEnabled && (
            <p className="st-hint">Keep the existing campaign published until Orbit passes its send, reply, and Sent folder checks. Switch one mailbox at a time.</p>
          )}
          {admin && <div className="st-row">
            <a className="st-btn" href={`https://n8n.srv2003019.hstgr.cloud/workflow/${workflowIds[mailbox]}`} target="_blank" rel="noreferrer">
              Open n8n workflow <ExternalLink size={14} />
            </a>
          </div>}
        </div>
      </section>
      {history?.active && <>
        <dl className="st-strip" style={{ margin: 0 }}>
          <div><dt><CheckCircle2 size={14} /> Sent</dt><dd>{sent}<small>Recent deliveries</small></dd></div>
          <div><dt><Clock3 size={14} /> Awaiting confirmation</dt><dd>{awaiting}</dd></div>
          <div><dt><AlertCircle size={14} /> Needs review</dt><dd>{needsReview}</dd></div>
        </dl>
        <section className="st-panel" style={{ marginBottom: 0 }}>
          <header><h3>Recent deliveries</h3><p>Latest 50 attempts · India time</p></header>
          <div className="st-body st-row">
            <label className="st-search"><Search size={15} />
              <input type="search" className="st-input" aria-label="Filter by recipient" placeholder="Filter by recipient" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
            <select className="st-input" aria-label="Delivery status" value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="all">All statuses</option><option value="sent">Sent</option>
              <option value="sending">Awaiting confirmation</option><option value="issues">Needs review</option>
            </select>
          </div>
          {visible.length ? <div style={{ overflowX: 'auto' }}><table className="st-table">
            <thead><tr><th>Recipient</th><th>Email</th><th>Attempted</th><th>Verification</th><th>Status</th></tr></thead>
            <tbody>{visible.map((delivery, index) => (
              <tr key={`${delivery.recipient}:${delivery.claimed_at}:${index}`}>
                <td>{delivery.recipient}</td><td>{delivery.step == null ? 'Manual' : delivery.step === 0 ? 'First email' : `Follow-up ${delivery.step}`}</td>
                <td>{formatIstTime(delivery.claimed_at)}</td><td>{outcomes[delivery.verification_code] || '—'}</td>
                <td>{states[delivery.state] || delivery.state}{delivery.error_code ? ` · ${outcomes[delivery.error_code] || delivery.error_code}` : ''}</td>
              </tr>
            ))}</tbody>
          </table></div> : <div className="st-body st-hint">{rows.length ? 'No deliveries match these filters.' : 'No Orbit deliveries recorded yet.'}</div>}
        </section>
        <section className="st-panel">
          <header><h3>Worker errors</h3></header>
          <div className="st-body">{errors.length ? <ul>{errors.map((item, index) =>
            <li key={`${item.event_at}:${index}`}>{formatIstTime(item.event_at)} · {item.event_code}</li>
          )}</ul> : <p className="st-hint">No recent worker errors.</p>}</div>
        </section>
      </>}
    </div>
  );
}
