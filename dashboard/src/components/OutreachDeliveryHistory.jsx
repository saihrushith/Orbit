import React, { useState } from 'react';
import { fetchOutreachDeliveryActivity } from '../lib/emailClient';
import { formatIstTime } from '../lib/phoneCopy';

const outcomes = {
  INVALID_ADDRESS: 'Invalid email address',
  DOMAIN_NOT_FOUND: 'Recipient domain does not exist',
  DOMAIN_REFUSES_MAIL: 'Recipient domain does not accept mail',
  DOMAIN_ACCEPTS_MAIL: 'Domain accepts mail',
  DOMAIN_UNCONFIRMED: 'Mail domain unconfirmed',
  CHECK_SKIPPED: 'Domain check skipped',
  SENT_FOLDER_APPEND_FAILED: 'Email sent. Copy could not be stored in the mailbox folder.'
};

const states = { sending: 'Awaiting confirmation', sent: 'Sent', needs_review: 'Needs review' };

export default function OutreachDeliveryHistory({ mailbox }) {
  const [history, setHistory] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async () => {
    setBusy(true);
    setError('');
    try { setHistory(await fetchOutreachDeliveryActivity(mailbox)); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <section className="st-panel">
      <header><h3>Delivery activity</h3></header>
      <div className="st-body">
        <button type="button" className="st-btn" disabled={busy} onClick={load}>{busy ? 'Loading…' : 'Load recent deliveries'}</button>
        {error && <p role="alert">{error}</p>}
        {history && !history.active && <p role="status">Orbit mail worker is awaiting cutover.</p>}
        {history?.active && history.deliveries.length === 0 && <p role="status">No deliveries recorded by Orbit yet.</p>}
        {history?.active && history.deliveries.length > 0 && (
          <div style={{ overflowX: 'auto' }}><table className="st-table">
            <thead><tr><th>Recipient</th><th>Email</th><th>Attempted (IST)</th><th>Verification</th><th>Status</th></tr></thead>
            <tbody>{history.deliveries.map((delivery, index) => (
              <tr key={`${delivery.recipient}:${delivery.claimed_at}:${index}`}>
                <td>{delivery.recipient}</td><td>{delivery.step == null ? 'Manual' : delivery.step === 0 ? 'First email' : `Follow-up ${delivery.step}`}</td>
                <td>{formatIstTime(delivery.claimed_at)}</td><td>{outcomes[delivery.verification_code] || '—'}</td>
                <td>{states[delivery.state] || delivery.state}{delivery.error_code ? ` · ${outcomes[delivery.error_code] || delivery.error_code}` : ''}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {history?.active && history.errors?.length > 0 && (
          <>
            <h4>Worker errors</h4>
            <ul>{history.errors.map((item, index) => <li key={`${item.event_at}:${index}`}>{formatIstTime(item.event_at)} · {item.event_code}</li>)}</ul>
          </>
        )}
      </div>
    </section>
  );
}
