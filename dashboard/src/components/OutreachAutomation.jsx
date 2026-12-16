import OutreachFollowupGaps from './OutreachFollowupGaps';
import React, { useEffect, useState } from 'react';
import { getDb } from '../lib/dbClient';
import { automationKey, outreachSchedule } from '../lib/outreachAutomation';
import { OUTREACH_MAILBOXES, outreachLists } from '../lib/outreachEmail';

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const scheduleFields = [
  ['cadenceSeconds', 'Seconds between send attempts', 1, 3600],
  ['startHour', 'Start hour (IST)', 0, 23],
  ['endHour', 'End hour (IST)', 1, 24]
];

export default function OutreachAutomation({ mailbox, readOnly = false }) {
  const [settings, setSettings] = useState(null);
  const [holidayText, setHolidayText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [drafts, setDrafts] = useState(null);
  const key = automationKey(mailbox);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await getDb().from('app_settings').select('value').eq('key', key).maybeSingle();
        if (result.error) throw result.error;
        const loaded = outreachSchedule(mailbox, result.data?.value ? JSON.parse(result.data.value) : null);
        if (active) {
          setSettings(loaded);
          setHolidayText(loaded.holidays.join('\n'));
        }
      } catch (e) {
        if (active) setError(e.message || 'Could not load automation settings.');
      }
    };
    load();
    // sectors added on the Drafts page get their own daily limit here
    getDb().from('app_settings').select('value').eq('key', OUTREACH_MAILBOXES[mailbox].key).maybeSingle()
      .then(result => { if (active && result.data?.value) setDrafts(JSON.parse(result.data.value)); })
      .catch(() => { /* the built-in lists are shown */ });
    return () => { active = false; };
  }, [key, mailbox]);

  const setField = (field, value) => setSettings(previous => ({ ...previous, [field]: value }));
  const save = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const dailyLimits = Object.fromEntries(Object.entries(settings.dailyLimits).filter(([, limit]) => limit !== ''));
      const value = outreachSchedule(mailbox, { ...settings, dailyLimits, holidays: holidayText.split(/[\s,]+/).filter(Boolean) });
      const result = await getDb().from('app_settings').upsert(
        [{ key, value: JSON.stringify(value), description: 'Outreach worker campaign schedule' }], { onConflict: 'key' }
      );
      if (result.error) throw result.error;
      setNotice('Automation settings saved.');
    } catch (e) {
      setError(e.message || 'Could not save automation settings.');
    } finally {
      setBusy(false);
    }
  };

  if (!settings) return <p role={error ? 'alert' : 'status'}>{error || 'Loading automation settings…'}</p>;
  const lists = outreachLists(mailbox, drafts).filter(list => !list.archived);
  return (
    <div style={{ display: 'grid', gap: 18, minWidth: 0 }}>
      <OutreachFollowupGaps key={mailbox} mailbox={mailbox} readOnly={readOnly} />
    <form onSubmit={save} style={{ maxWidth: 780 }}>
      <section className="st-panel">
        <header><h3>Sending schedule</h3></header>
        <div className="st-body">
          <label className="st-foot-opt">
            <input type="checkbox" checked={settings.paused} onChange={event => setField('paused', event.target.checked)} />Pause campaign sending
          </label>
          <div className="st-form">
            {scheduleFields.map(([field, label, min, max]) => <label className="st-label" key={field}>{label}
              <input className="st-input" required type="number" min={min} max={max} value={settings[field]}
                onChange={event => setField(field, event.target.valueAsNumber || (event.target.value === '0' ? 0 : ''))} />
            </label>)}
          </div>
          <p className="st-hint">Each email goes out this many seconds after the one before, plus a random 0 to 4 seconds. Very short gaps can get the mailbox blocked by the mail provider.</p>
          <fieldset className="st-options">
            <legend>Sending days</legend>
            <div className="st-row">
              {weekdays.map((day, index) => <label className="st-foot-opt" key={day}>
                <input type="checkbox" checked={settings.weekdays.includes(index)} onChange={event => setField('weekdays',
                  event.target.checked ? [...settings.weekdays, index] : settings.weekdays.filter(value => value !== index))} />{day}
              </label>)}
            </div>
          </fieldset>
          <label className="st-label">Holidays and blackout dates
            <textarea className="st-input" rows={4} placeholder="YYYY-MM-DD, one date per line" value={holidayText} onChange={event => setHolidayText(event.target.value)} />
          </label>
        </div>
      </section>
      <section className="st-panel">
        <header><h3>Daily first-email limits</h3></header>
        <div className="st-body st-form">
          {lists.map(list => <label className="st-label" key={list.key}>{list.label}
            <input className="st-input" type="number" min={0} max={1000} value={settings.dailyLimits[list.key] ?? ''}
              placeholder="Use Drafts limit"
              onChange={event => setField('dailyLimits', { ...settings.dailyLimits, [list.key]: event.target.value === '' ? '' : event.target.valueAsNumber })} />
          </label>)}
        </div>
      </section>
      <button className="st-btn primary" disabled={busy}>Save automation settings</button>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
    </div>
  );
}
