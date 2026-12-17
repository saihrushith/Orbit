import React, { useState, useRef, useEffect } from 'react';
import { databaseRequest as api } from '../lib/atsClient';

export default function DriveBrowser({ drive, run, load, select, known }) {
  const file = useRef(null);
  const [view, setView] = useState('shared'),
    [team, setTeam] = useState(null),
    [query, setQuery] = useState('');
  const [result, setResult] = useState(null),
    [waiting, setWaiting] = useState(false);
  const cancel = useRef(null);
  useEffect(() => () => cancel.current?.(), []);
  async function list(nextView = view, group = team, page = '', search = query) {
    const response = await api('driveList', { config: { view: nextView, drive: group?.id, page, query: search } });
    setResult({
      items: [...(page ? result.items : []), ...(response.files || response.drives || [])],
      page: response.nextPageToken,
      query: search,
    });
    setTeam(group);
    setView(nextView);
    setQuery(search);
  }
  useEffect(() => {
    if (drive?.email) run(() => list('shared', null, '', ''));
  }, [drive?.email]);
  if (!drive) return <p>Drive connection unavailable. Refresh to retry.</p>;
  function connect() {
    const popup = window.open('about:blank', '_blank', 'width=550,height=710');
    run(async () => {
      if (!popup) throw Error('Allow pop-ups for Orbit, then try again.');
      popup.opener = null;
      try {
        const start = await api('driveStart');
        const channel = new BroadcastChannel('orbit-google-' + start.state);
        const timer = setTimeout(() => cancel.current?.(), 600000);
        cancel.current = () => {
          clearTimeout(timer);
          channel.close();
          setWaiting(false);
          cancel.current = null;
        };
        channel.onmessage = ({ data }) => {
          if (data.state !== start.state) return;
          cancel.current?.();
          run(async () => {
            if (!data.code) throw Error('Google sign-in cancelled.');
            await api('driveFinish', { config: data });
            await load();
          });
        };
        setWaiting(true);
        popup.location.href = start.url;
      } catch (e) {
        popup.close();
        throw e;
      }
    });
  }
  return (
    <section>
      <h3>{drive.email || 'Connect your Google account'}</h3>
      <p>
        Orbit lists spreadsheet metadata and uses Sheets access to read selected tabs and sync approved edits. Only
        your admin login can browse this account. Imported leads are visible to the ATS team.
      </p>
      <details open={!drive.configured}>
        <summary>Google Cloud setup</summary>
        <p>
          In{' '}
          <a
            href="https://console.cloud.google.com/auth/clients?project=orbit-outreach-508707"
            target="_blank"
            rel="noreferrer"
          >
            Orbit Outreach → Clients
          </a>
          , create a Web application named Orbit ATS Drive. Add this authorized redirect URI exactly.
        </p>
        <code>{drive.redirect}</code>
        <p>
          Enable Drive and Sheets APIs. Download the OAuth client JSON and choose it below. Your existing service
          account key stays separate.
        </p>
        <input aria-label="OAuth client JSON" type="file" accept=".json" ref={file} />
        <button
          onClick={() =>
            run(async () => {
              const chosen = file.current.files[0];
              if (!chosen || chosen.size > 16384) throw Error('Choose the downloaded OAuth client JSON.');
              await api('driveSetup', { raw: await chosen.text() });
              file.current.value = '';
              await load();
            })
          }
        >
          Save encrypted client
        </button>
      </details>
      {drive.configured && (
        <button onClick={waiting ? () => cancel.current?.() : connect}>
          {waiting ? 'Cancel sign-in' : drive.email ? 'Reconnect Google' : 'Connect Google account'}
        </button>
      )}
      {drive.email && (
        <>
          <button
            onClick={() => {
              if (window.confirm('Pause your linked imports and remove the saved Google token from Orbit?'))
                run(async () => {
                  await api('driveDisconnect');
                  setResult(null);
                  await load();
                });
            }}
          >
            Disconnect
          </button>
          <nav>
            {[
              ['shared', 'Shared with me'],
              ['mine', 'My Drive · owned'],
              ['drives', 'Shared drives'],
            ].map(([v, l]) => (
              <button
                key={v}
                aria-pressed={v === view || (v === 'drives' && team != null)}
                onClick={() => run(() => list(v, null, '', ''))}
              >
                {l}
              </button>
            ))}
          </nav>
          {team && <h3>{team.name}</h3>}
          <div className="odb-row">
            {view !== 'drives' && (
              <input placeholder="Find spreadsheet" value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
            <button onClick={() => run(() => list())}>Refresh results</button>
          </div>
          {result && (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Access</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((f) => (
                  <tr key={f.id}>
                    <td>
                      {f.name}
                      {known.has(f.id) && <small>Has linked tabs</small>}
                    </td>
                    <td>
                      {view === 'drives' ? 'Shared drive' : f.capabilities?.canEdit ? 'Editor' : 'Read only'}
                    </td>
                    <td>
                      <button onClick={() => run(() => (view === 'drives' ? list('team', f, '', '') : select(f)))}>
                        {view === 'drives' ? 'Open' : 'Choose tab'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {result && !result.items.length && <p>No results. Use Refresh results to check for new shares.</p>}
          {result?.page && (
            <button onClick={() => run(() => list(view, team, result.page, result.query))}>Load more</button>
          )}
        </>
      )}
    </section>
  );
}
