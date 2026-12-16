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
export default function OutreachFollowupGaps({ mailbox, onSaved, readOnly = false }) {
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


  const save = async () => {
    if (readOnly || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // read again, so drafts edited in another tab are not overwritten
      const latest = await read(key);
      for (const cell of Object.keys(edits)) {
        const [list, index] = cell.split(':');
        const current = latest?.lists?.[list];
        const original = drafts.lists[list];
        if (!current || current.archived || current.steps?.length !== original.steps.length ||
            JSON.stringify(current.steps[index]) !== JSON.stringify(original.steps[index])) {
          throw new Error('This sequence changed. Reopen Follow-up gaps to review it before saving.');
        }
      }
      const value = applyGaps(latest, edits);
      const { error: failed } = await getDb().from('app_settings').upsert(
        [{ key, value: JSON.stringify(value), description: 'Outreach drafts, sectors and follow-up gaps' }], { onConflict: 'key' });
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
    <section className="st-panel" style={{ minWidth: 0 }}>
      <header><h3>Follow-up gaps</h3><p>Working days after the previous email · 1–90 days</p></header>
      <div className="st-body" style={{ display: 'grid', gap: 16, padding: 16 }}>
        <p className="st-hint">Follow-up 1 counts from the first email. Each later gap counts from the last send. Non-sending days and holidays are skipped.</p>
        {error && <p role="alert" className="st-alert">{error}</p>}
        {drafts === undefined && !error && <p className="st-hint">Loading the gaps…</p>}
        {drafts !== undefined && !lists.length && <p>Add a follow-up in Drafts and save it to set its gap here.</p>}
        {lists.map(list => (
          <div key={list.key} style={{ borderTop: '1px solid var(--st-border, #e4e9ee)', paddingTop: 12 }}>
            <strong>{list.label}</strong>
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(115px, 1fr))', marginTop: 10 }}>
              {drafts.lists[list.key].steps.slice(1).map((step, i) => {
                const cell = list.key + ':' + (i + 1);
                return <label key={cell} className="st-label" style={{ display: 'grid', gap: 5 }}>
                  Follow-up {i + 1}
                  <input className="st-input" type="number" min={1} max={90} step={1}
                    disabled={busy || readOnly} aria-label={list.label + ' follow-up ' + (i + 1) + ' gap'}
                    value={cell in edits ? (Number.isNaN(edits[cell]) ? '' : edits[cell]) : step.gap ?? defaults[i] ?? 3}
                    onChange={e => {
                      const days = e.target.valueAsNumber;
                      setEdits(previous => ({ ...previous, [cell]: days }));
                      setNotice('');
                      setError('');
                    }} />
                </label>;
              })}
            </div>
          </div>
        ))}
        {lists.length > 0 && !readOnly && <div className="st-row" style={{ gap: 10 }}>
          <button type="button" className="st-btn primary" disabled={busy || !Object.keys(edits).length} onClick={save}>Save gaps</button>
          {notice && <p role="status">{notice}</p>}
        </div>}
      </div>
    </section>
  );
}
