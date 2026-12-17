import React, { useRef, useState } from 'react';
import { databaseRequest } from '../lib/atsClient';

export default function GoogleCredentials({ vault, run, load }) {
  const raw = useRef('');
  const file = useRef(null);
  const [source, setSource] = useState('');
  const [sheet, setSheet] = useState('');
  const [property, setProperty] = useState('');
  const [checks, setChecks] = useState(null);
  const [replace, setReplace] = useState(false);
  function clear() {
    raw.current = '';
    file.current.value = '';
    setSource('');
    setReplace(false);
    setChecks(null);
  }
  function paste(event) {
    event.preventDefault();
    clear();
    const value = event.clipboardData.getData('text').trim();
    if (value.length > 16384)
      return run(async () => {
        throw Error('Select a JSON key under 16 KB.');
      });
    raw.current = value;
    if (value) setSource('Pasted JSON');
  }
  function submit(save) {
    run(async () => {
      setChecks(null);
      const selected = file.current.files?.[0];
      if (selected && selected.size > 16384) throw Error('Select a JSON key under 16 KB.');
      const doc = sheet.match(/\/spreadsheets\/d\/([\w-]+)/)?.[1] || sheet.trim();
      const result = await databaseRequest(save ? 'googleSave' : 'googleTest', {
        raw: selected ? await selected.text() : raw.current,
        doc,
        property: property.trim(),
      });
      if (save) clear();
      setChecks({ ...result.checks, savedNow: save });
      if (save) await load();
    });
  }
  if (!vault) return <section>Credential storage unavailable. Refresh to retry.</section>;
  return (
    <section className="odb-google">
      <h3>{vault.saved ? 'Google key saved' : 'Connect Orbit Database Sync'}</h3>
      <p>
        Both ATS workspaces use <strong>{vault.email}</strong>.
      </p>
      {vault.saved && (
        <small>
          Saved {new Date(vault.saved).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST. Test the saved
          key or select a replacement.
        </small>
      )}
      <article>
        <div className="odb-row">
          <label>
            Service account JSON
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                raw.current = '';
                setChecks(null);
                setReplace(false);
                setSource(e.target.files?.[0]?.name || '');
              }}
            />
          </label>
          <label>
            Or paste the complete JSON
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              value=""
              onChange={() => {}}
              onPaste={paste}
              onDrop={(e) => e.preventDefault()}
              placeholder={source === 'Pasted JSON' ? 'JSON received · hidden' : 'Click here and paste'}
            />
          </label>
        </div>
        {source && (
          <p>
            {source} selected · <button onClick={clear}>Clear</button>
          </p>
        )}
        <small>
          Only admins can change this key. Orbit verifies it before saving and encrypts it on the server.
        </small>
      </article>
      <h3>Optional access checks</h3>
      <p>Share a test spreadsheet with the account above as Editor. These checks read metadata only.</p>
      <div className="odb-row">
        <label>
          Test spreadsheet URL or ID
          <input
            value={sheet}
            onChange={(e) => {
              setSheet(e.target.value);
              setChecks(null);
            }}
          />
        </label>
        <label>
          GA4 property ID
          <input
            inputMode="numeric"
            value={property}
            onChange={(e) => {
              setProperty(e.target.value);
              setChecks(null);
            }}
          />
        </label>
      </div>
      {vault.saved && source && (
        <p>
          <label>
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace the
            saved key for both workspaces
          </label>
        </p>
      )}
      <div className="odb-row" style={{ marginTop: 16 }}>
        <button disabled={!source && !vault.saved} onClick={() => submit(false)}>
          Test connection
        </button>
        <button
          className="odb-primary"
          disabled={!source || (!!vault.saved && !replace)}
          onClick={() => submit(true)}
        >
          {vault.saved ? 'Replace key' : 'Save encrypted key'}
        </button>
      </div>
      {checks && (
        <p role="status">
          Google sign-in verified.{' '}
          {checks.savedNow ? 'Key saved.' : source ? 'Key not saved yet.' : 'Saved key tested.'}
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Service</th>
            <th>Latest check</th>
          </tr>
        </thead>
        <tbody>
          {[
            ['Sheets', checks?.sheets],
            ['Drive account metadata', checks?.drive],
            ['Analytics property metadata', checks?.analytics],
            ['Gmail', 'Separate mailbox authorization required'],
          ].map(([name, state]) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{state || 'Not tested'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>Saving enables access for ATS imports. Existing n8n schedules remain unchanged.</small>
    </section>
  );
}
