import React, { useEffect, useState } from 'react';
import { getDb } from '../lib/dbClient';
import { automationKey, outreachSchedule } from '../lib/outreachAutomation';
import { OUTREACH_MAILBOXES, outreachLists } from '../lib/outreachEmail';
import { applyGaps } from '../lib/outreachCustom';

const read = async key => {
  const { data, error } = await getDb().from('app_settings').select('value').eq('key', key).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.value ? JSON.parse(data.value) : null;
};

// The working days before each follow-up of every sector, in one table. The same numbers as on the Drafts page.
export default function OutreachFollowupGaps({ mailbox, onSaved }) {
  const [drafts, setDrafts] = useState();
  const [defaults, setDefaults] = useState([]);
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const key = OUTREACH_MAILBOXES[mailbox].key;

  useEffect(() => {
    let off = false;
    Promise.all([read(key), read(automationKey(mailbox))])
      .then(([saved, automation]) => { if (!off) { setDefaults(outreachSchedule(mailbox, automation).gaps); setDrafts(saved); } })
      .catch(e => { if (!off) setError(e.message || 'Could not load the gaps.'); });
    return () => { off = true; };
  }, [key, mailbox]);

  const lists = drafts ? outreachLists(mailbox, drafts).filter(list => !list.archived && drafts.lists[list.key]?.steps?.length > 1) : [];
  const columns = Math.max(0, ...lists.map(list => drafts.lists[list.key].steps.length - 1));

  const save = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // read again, so drafts edited in another tab are not overwritten
      const value = applyGaps(await read(key), edits);
      const { error: failed } = await getDb().from('app_settings').upsert(
        [{ key, value: JSON.stringify(value), description: 'Cold-email sectors, drafts, footer and emails a day (dashboard > Drafts)' }], { onConflict: 'key' });
      if (failed) throw new Error(failed.message);
      setDrafts(value);
      setEdits({});
      setNotice('Follow-up gaps saved.');
      onSaved?.();
    } catch (e) {
      setError(e.message || 'Could not save the gaps.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="st-panel">
      <header><h3>Follow-up gaps</h3><p>Working days after the previous email before the automatic follow-up goes</p></header>
      <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
        {error && <p role="alert" className="st-alert">{error}</p>}
        {drafts === undefined && !error && <p className="st-hint">Loading the gaps…</p>}
        {drafts === null && <p className="st-hint">Save the drafts once on the Drafts page to set the gaps.</p>}
        {lists.length > 0 && <div style={{ overflowX: 'auto' }}><table className="st-table">
          <thead><tr><th>Sector</th>{Array.from({ length: columns }, (_, i) => <th key={i}>Follow-up {i + 1}</th>)}</tr></thead>
          <tbody>{lists.map(list => <tr key={list.key}>
            <td>{list.label}</td>
            {Array.from({ length: columns }, (_, i) => {
              const step = drafts.lists[list.key].steps[i + 1];
              const cell = `${list.key}:${i + 1}`;
              return <td key={cell}>{step && <input className="st-input" type="number" min={1} max={90} style={{ width: 70 }}
                aria-label={`${list.label} follow-up ${i + 1} gap`}
                value={cell in edits ? (Number.isNaN(edits[cell]) ? '' : edits[cell]) : step.gap ?? defaults[i] ?? 3}
                onChange={e => setEdits(previous => ({ ...previous, [cell]: e.target.valueAsNumber }))} />}</td>;
            })}
          </tr>)}</tbody>
        </table></div>}
        {lists.length > 0 && <div className="st-row" style={{ gap: 10, alignItems: 'center' }}>
          <button type="button" className="st-btn primary" disabled={busy || !Object.keys(edits).length} onClick={save}>Save gaps</button>
          {notice && <p role="status">{notice}</p>}
        </div>}
      </div>
    </section>
  );
}
