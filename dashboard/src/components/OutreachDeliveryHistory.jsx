import React, { useState } from 'react';
import { fetchOutreachDeliveryActivity } from '../lib/emailClient';
import { formatIstTime } from '../lib/phoneCopy';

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
            <thead><tr><th>Recipient</th><th>Email</th><th>Attempted (IST)</th><th>Status</th></tr></thead>
            <tbody>{history.deliveries.map((delivery, index) => (
              <tr key={`${delivery.recipient}:${delivery.claimed_at}:${index}`}>
                <td>{delivery.recipient}</td><td>{delivery.step == null ? 'Manual' : delivery.step === 0 ? 'First email' : `Follow-up ${delivery.step}`}</td>
                <td>{formatIstTime(delivery.claimed_at)}</td><td>{states[delivery.state] || delivery.state}{delivery.error_code ? ` · ${delivery.error_code}` : ''}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </section>
  );
}
