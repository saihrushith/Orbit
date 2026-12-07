import React, { useEffect, useState } from 'react';
import { loadAts } from '../lib/atsClient';
import { versionResults, versionVerdict } from '../lib/abResults';

// How each draft version of one sector is doing, counted from its contact tables.
export default function VersionResults({ mailbox, list }) {
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const { key, table, label } = list;

  useEffect(() => {
    let off = false;
    setResults(null);
    setError('');
    // finished contacts of Healthcare and of the sales@ lists live in a completed table
    const done = key === 'healthcare' ? 'email_contacts_completed' : mailbox === 'sales' && !list.custom ? 'sl_completed' : null;
    Promise.all([loadAts(table), done ? loadAts(done) : null])
      .then(([working, finished]) => {
        if (off) return;
        const gone = (finished?.rows ?? []).filter(row => done !== 'sl_completed' || row.List === label);
        setResults(versionResults([...(working.rows ?? []), ...gone]));
      })
      .catch(e => { if (!off) setError(e.message || 'Could not load the results'); });
    return () => { off = true; };
  }, [mailbox, key, table, label, list.custom]);

  return (
    <section className="st-panel">
      <header><h3>Which version works better</h3><p>{results ? versionVerdict(results) : error || 'Counting…'}</p></header>
      {results?.length > 0 && (
        <div className="st-body" style={{ padding: 16, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
            <thead><tr>{['Version', 'Contacts', 'Hot + warm', 'Per 100', 'All replies', 'Bounced', 'Opted out'].map(h => <th key={h} scope="col" style={{ textAlign: 'left', padding: '4px 10px 4px 0' }}>{h}</th>)}</tr></thead>
            <tbody>{results.map(r => <tr key={r.version}>{[r.version, r.contacts, r.positive, r.rate, r.replies, r.bounced, r.optOuts].map((v, i) => <td key={i} style={{ padding: '4px 10px 4px 0' }}>{v}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
