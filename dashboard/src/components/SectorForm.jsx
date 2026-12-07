import React, { useState } from 'react';
import { readContactFile } from '../lib/sectorImport';

// Name + contact file for a new sector. onCreate(name, contacts) saves it.
export default function SectorForm({ busy, onCreate, onCancel }) {
  const [name, setName] = useState('');
  const [contacts, setContacts] = useState(null);
  const [error, setError] = useState('');
  const pick = async (event) => {
    const file = event.target.files?.[0];
    setContacts(null);
    setError('');
    if (!file) return;
    try {
      setContacts(await readContactFile(file));
    } catch (e) {
      setError(e.message || 'Could not read that file');
    }
  };
  const submit = (event) => {
    event.preventDefault();
    if (name.trim() && contacts) onCreate(name.trim(), contacts);
  };
  const { noEmail = 0, duplicate = 0 } = contacts?.skipped ?? {};
  return (
    <form className="st-panel" onSubmit={submit} style={{ maxWidth: 760 }}>
      <header><h3>Add a sector</h3><p>It gets its own table, drafts and daily limit. The file needs a header row with an Email column; every other column can be used in the emails.</p></header>
      <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
        <label className="st-label" style={{ display: 'grid', gap: 4 }}>Sector name<input className="st-input" required maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="Aged care" /></label>
        <label className="st-label" style={{ display: 'grid', gap: 4 }}>Contacts (.xlsx or .csv)<input className="st-input" required type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={pick} /></label>
        {error && <p role="alert" className="st-alert">{error}</p>}
        {contacts && (
          <p className="st-hint" style={{ margin: 0 }}>
            {contacts.rows.length} contacts{noEmail ? `, ${noEmail} rows without a usable address left out` : ''}{duplicate ? `, ${duplicate} repeated addresses left out` : ''}.
            {' '}Columns are kept as in your file. Placeholders: {['Email', ...contacts.columns.filter(c => !Object.values(contacts.colMap).includes(c) && c !== 'Email' && /^[A-Za-z0-9 _\-/.]+$/.test(c))].map(c => `{${c}}`).join(' ')}
          </p>
        )}
        <div className="st-row" style={{ gap: 8 }}>
          <button type="submit" className="st-btn primary" disabled={busy || !name.trim() || !contacts?.rows.length}>Create sector</button>
          <button type="button" className="st-btn" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </form>
  );
}
