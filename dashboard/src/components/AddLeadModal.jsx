import React, { useState } from 'react';
import { X } from 'lucide-react';
import { appendAtsRows } from '../lib/atsClient';
import { todayInIst } from '../lib/leadAnalytics';

// Add a lead from the Sales team portal: the only place where the team adds leads. The lead goes into the ATS (sheet and database) as the person's own:
// Vivek adds Marketing leads, Deeksha and Harry Migration leads, and "Assigned To" is the person, which gives them the task.
export const LEAD_SIDE = { Vivek: { label: 'Marketing', reference: 'Marketing Leads' }, Deeksha: { label: 'Migration', reference: 'Migration Leads' }, Harry: { label: 'Migration', reference: 'Migration Leads' } };

// The ATS row for the form values (blank fields are left out), or { problem }.
export function leadRow(person, v, today = todayInIst()) {
  const side = LEAD_SIDE[person];
  const name = String(v.name || '').trim();
  const phone = String(v.phone || '').trim();
  const email = String(v.email || '').trim();
  if (!side) return { problem: 'Pick Vivek, Deeksha or Harry first.' };
  if (!name) return { problem: 'Write the name of the lead.' };
  if (!phone && !email) return { problem: 'Add a phone number or an email address.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { problem: 'The email address does not look right.' };
  const [y, m, d] = today.split('-');
  const row = { Date: `${d}-${m}-${y}`, 'Full Name': name, PhoneNumber: phone, Email: email, Position: String(v.position || '').trim(), Region: String(v.region || '').trim(), References: side.reference, 'New Comments': 'Added in the Sales team portal', 'Assigned To': person };
  return { row: Object.fromEntries(Object.entries(row).filter(([, x]) => x !== '')) };
}

export default function AddLeadModal({ person, onClose, onAdded }) {
  const [v, setV] = useState({ name: '', phone: '', email: '', position: '', region: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const side = LEAD_SIDE[person];
  const set = (k) => (e) => setV(x => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    const made = leadRow(person, v);
    if (made.problem) { setError(made.problem); return; }
    setBusy(true); setError('');
    try { await appendAtsRows('ats', [made.row]); onAdded(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="st-modal" style={{ width: 'min(520px,100%)', height: 'auto' }} onSubmit={submit} role="dialog" aria-modal="true" aria-label="Add a lead">
        <div className="st-d-head">
          <div style={{ minWidth: 0, flex: 1 }}><h2>Add a lead</h2><p className="st-d-sub">{side ? `A ${side.label} lead for ${person}` : ''}</p></div>
          <button type="button" className="st-btn icon" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="st-sec" style={{ display: 'grid', gap: 12, padding: '4px 24px 8px' }}>
          <label className="st-label">Name<input className="st-input" value={v.name} onChange={set('name')} autoFocus /></label>
          <label className="st-label">Phone number<input className="st-input" value={v.phone} onChange={set('phone')} inputMode="tel" placeholder="+61 4xx xxx xxx" /></label>
          <label className="st-label">Email<input className="st-input" value={v.email} onChange={set('email')} type="email" /></label>
          <label className="st-label">Position<input className="st-input" value={v.position} onChange={set('position')} placeholder="For example Radiographer, Visitor Visa" /></label>
          <label className="st-label">Region<input className="st-input" value={v.region} onChange={set('region')} /></label>
          <p className="st-hint">Reference: {side?.reference}. The lead is added to the ATS sheet and becomes your task.</p>
          {error && <p role="alert" className="st-alert">{error}</p>}
        </div>
        <div className="st-d-foot">
          <button type="button" className="st-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="st-btn primary" disabled={busy}>{busy ? 'Adding' : 'Add lead'}</button>
        </div>
      </form>
    </div>
  );
}
