import DriveBrowser from './DriveBrowser';
import GoogleCredentials from './GoogleCredentials';
import React, { useEffect, useRef, useState } from 'react';
import { Database, Plus, RefreshCw, X, KeyRound, Table2 } from 'lucide-react';
import { databaseRequest } from '../lib/atsClient';
import './DatabasePanel.css';

const label = (date) =>
  date ? new Date(date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'Pending';
const initial = (scope) => ({
  scope,
  alias: '',
  reference: scope === 'marketing' ? 'Marketing Leads' : 'Migration Leads',
  zone: 'Asia/Kolkata',
  format: 'auto',
  key: '',
  maps: [],
  headers: [],
  doc: '',
  tab: '',
});
const canonical = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const aliases = {
  workemail: 'Email',
  submittedatutc: 'Date',
  whichvisatypeareyoulookingfor: 'Position',
  visatype: 'Position',
  name: 'Full Name',
  fullname: 'Full Name',
  emailaddress: 'Email',
  mobile: 'PhoneNumber',
  phone: 'PhoneNumber',
  country: 'Region',
  jobtitle: 'Position',
};
function suggestions(headers, fields) {
  const used = new Set();
  return headers.flatMap((source) => {
    const target = fields.find((f) => canonical(f) === canonical(source) || f === aliases[canonical(source)]);
    if (!target || used.has(target)) return [];
    used.add(target);
    return [
      {
        source,
        target,
        type: target.includes('Email')
          ? 'Email'
          : target.includes('Date')
            ? 'Date'
            : target === 'PhoneNumber'
              ? 'Phone'
              : 'Trim',
        write: false,
      },
    ];
  });
}
const options = (values) => values.map((value) => <option key={value}>{value}</option>);

export default function DatabasePanel({ scope, close }) {
  const dialog = useRef(null);
  const [page, go] = useState('Schema'),
    [data, setData] = useState(null),
    [busy, setBusy] = useState(false);
  const [error, fail] = useState(''),
    [query, search] = useState(''),
    [selected, pick] = useState('');
  const [config, set] = useState(initial(scope)),
    [tabs, setTabs] = useState([]),
    [preview, show] = useState(null);
  const [access, setAccess] = useState({});
  async function checkAccess() {
    const docs = [...new Set(data.registered.map((s) => s.doc).filter(Boolean))];
    setAccess({});
    let ready = 0;
    for (const doc of docs) {
      const labels = {};
      try {
        const result = await databaseRequest('registeredAccess', { doc });
        for (const t of result.tabs) {
          labels[t.table] = t.ready ? result.writer + ' · Editor' : 'Check tab ID or baseline';
          if (t.ready) ready++;
        }
      } catch {
        for (const s of data.registered.filter((s) => s.doc === doc))
          labels[s.table_name] = 'Access not verified';
      }
      setAccess((previous) => ({ ...previous, ...labels }));
    }
    notify(
      'Verified editor access and tab IDs for ' +
        ready +
        ' of ' +
        data.registered.length +
        ' tabs. No data was changed.',
    );
  }
  const [notice, notify] = useState('');
  const load = async () => setData(await databaseRequest('catalog'));
  async function run(work) {
    setBusy(true);
    fail('');
    notify('');
    try {
      await work();
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    dialog.current.showModal();
    run(load);
  }, []);
  function change(values) {
    set({ ...config, ...values });
    show(null);
    fail('');
  }
  function map(target, values, reset = false) {
    const maps = config.maps.filter((m) => m.target !== target);
    const m = {
      target,
      type: target.includes('Email')
        ? 'Email'
        : target.includes('Date')
          ? 'Date'
          : target === 'PhoneNumber'
            ? 'Phone'
            : 'Trim',
      write: false,
      ...(!reset && config.maps.find((m) => m.target === target)),
      ...values,
    };
    change({ maps: m.parts || m.source || m.fixed !== undefined ? [...maps, m] : maps });
  }
  const filtered =
    data?.tables.filter((t) =>
      [t.schema, t.name, ...t.columns.map((c) => c.name)]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()),
    ) || [];
  const table = filtered.find((t) => t.schema + '.' + t.name === selected) || filtered[0];
  const current = data?.connections.filter((c) => c.config.scope === scope) || [];
  const inspectTabs = async () => {
    const result = await databaseRequest('tabs', { doc: config.doc });
    setTabs(result.tabs);
    change({ ...initial(scope), doc: config.doc, zone: result.zone || 'Asia/Kolkata' });
  };
  const inspectHeaders = async () => {
    const { headers } = await databaseRequest('headers', { config });
    const maps = suggestions(headers, data.fields);
    if (data.fields.includes('Status') && !maps.some((m) => m.target === 'Status'))
      maps.push({ target: 'Status', fixed: 'Sourced', type: 'Trim', write: false });
    change({ headers, key: '', maps });
  };
  function field(name, title, values) {
    return (
      <label>
        {title}
        {values ? (
          <select value={config[name]} onChange={(e) => change({ [name]: e.target.value })}>
            {options(values)}
          </select>
        ) : (
          <input value={config[name]} onChange={(e) => change({ [name]: e.target.value })} />
        )}
      </label>
    );
  }
  return (
    <dialog ref={dialog} className="odb" onCancel={close} aria-label="ATS database">
      <header>
        <Database size={23} />
        <div>
          <small>ATS / {scope === 'marketing' ? 'Marketing' : 'Migration'}</small>
          <h2>Database & sheets</h2>
        </div>
        <button disabled={busy} onClick={() => run(load)}>
          <RefreshCw size={15} /> Refresh
        </button>
        <button onClick={close} aria-label="Close database">
          <X size={18} />
        </button>
      </header>
      <nav>
        {['Schema', 'Connections', 'Google Drive', 'Google credentials', 'Add sheet'].map((p) => (
          <button
            key={p}
            disabled={busy}
            aria-pressed={page === p}
            onClick={() => {
              go(p);
              fail('');
              notify('');
            }}
          >
            {p === 'Add sheet' && <Plus size={15} />}
            {p}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {busy && <small role="status">Working…</small>}
      {data && (
        <fieldset disabled={busy}>
          {page === 'Google credentials' && <GoogleCredentials vault={data.vault} run={run} load={load} />}
          {page === 'Google Drive' && (
            <DriveBrowser
              drive={data.drive}
              run={run}
              load={load}
              known={
                new Set([...data.registered, ...data.connections.map((c) => c.config)].map((s) => s.doc))
              }
              select={async (f) => {
                const config = {
                  ...initial(scope),
                  doc: f.id,
                  oauth: true,
                  fileName: f.name,
                  readOnly: !f.capabilities?.canEdit,
                };
                const res = await databaseRequest('tabs', { config });
                setTabs(res.tabs);
                set({ ...config, zone: res.zone || 'Asia/Kolkata' });
                show(null);
                go('Add sheet');
              }}
            />
          )}
          {page === 'Schema' && (
            <div className="odb-grid">
              <aside>
                <input
                  aria-label="Search schema"
                  placeholder="Find table or column"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <small>{filtered.length} tables and views</small>
                {filtered.map((t) => (
                  <button
                    key={t.schema + '.' + t.name}
                    aria-pressed={table === t}
                    onClick={() => pick(t.schema + '.' + t.name)}
                  >
                    <Table2 size={14} />
                    {t.schema}.{t.name}
                  </button>
                ))}
              </aside>
              {table ? (
                <section>
                  <h3>
                    {table.schema}.{table.name}
                  </h3>
                  <small>
                    {table.columns.length} columns · ~{Number(table.estimate).toLocaleString()} rows estimated
                    · Declared foreign keys only
                  </small>
                  {table.schema === 'public' && table.name === 'ats' && (
                    <p>Migration and Marketing share these fields. References determines the workspace.</p>
                  )}
                  <table>
                    <thead>
                      <tr>
                        <th>Column</th>
                        <th>Type</th>
                        <th>Required</th>
                        <th>References</th>
                      </tr>
                    </thead>
                    <tbody>
                      {table.columns.map((c) => (
                        <tr key={c.name}>
                          <td>
                            {c.primary && <KeyRound size={14} aria-label="Primary key" />} {c.name}
                          </td>
                          <td>{c.type}</td>
                          <td>{c.required ? 'Yes' : 'No'}</td>
                          <td>{c.links?.join(', ') || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              ) : (
                <p>No matching tables.</p>
              )}
            </div>
          )}
          {page === 'Connections' && (
            <section>
              <h3>{scope === 'marketing' ? 'Marketing' : 'Migration'} imports</h3>
              {!current.length && <p>No custom sources yet. Add a sheet to map columns to ATS.</p>}
              {current.map((c) => (
                <article key={c.id}>
                  <h3>
                    {c.config.alias} · {c.enabled ? 'Enabled' : 'Paused'}
                  </h3>
                  <small>
                    {c.config.tab} → ATS · Key {c.config.key} · {c.config.zone} · Last success{' '}
                    {label(c.checked)}
                  </small>
                  {c.stats && (
                    <p>
                      {c.stats.rows} rows · {c.stats.added} added · {c.stats.updated} updated ·{' '}
                      {c.stats.written} cells written back
                    </p>
                  )}
                  {c.error && <p role="alert">{c.error}</p>}
                  <details>
                    <summary>Column mapping</summary>
                    {c.config.maps.map((m) => (
                      <p key={m.target}>
                        {m.parts?.map((p) => p.label + ' ← ' + p.source).join(' · ') ||
                          m.source ||
                          'Fixed · ' + m.fixed}{' '}
                        {m.write ? '↔' : '→'} {m.target} · {m.type}
                        {m.fallback && ' · If blank: ' + m.fallback}
                      </p>
                    ))}
                  </details>
                  <button
                    onClick={() =>
                      run(async () => {
                        await databaseRequest('toggle', { id: c.id, enabled: !c.enabled });
                        await load();
                      })
                    }
                  >
                    {c.enabled ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    disabled={!c.enabled || !(c.config.oauth ? data.drive?.email : data.connected)}
                    onClick={() =>
                      run(async () => {
                        try {
                          await databaseRequest('retry', { id: c.id });
                        } finally {
                          await load();
                        }
                      })
                    }
                  >
                    Sync now
                  </button>
                </article>
              ))}
              <h3>Registered Google tabs · all workspaces</h3>
              <button onClick={() => run(checkAccess)}>Check registered access</button>
              <small>
                Read-only check of file permissions and tab IDs using the service account and designated
                Google account. No sync changes.
              </small>
              <table>
                <thead>
                  <tr>
                    <th>Tab</th>
                    <th>Table</th>
                    <th>Connection</th>
                    <th>Direct access</th>
                    <th>Last check</th>
                  </tr>
                </thead>
                <tbody>
                  {data.registered.map((s) => (
                    <tr key={s.table_name}>
                      <td>{s.tab}</td>
                      <td>{s.table_name}</td>
                      <td>{s.direct ? 'Direct' : 'Existing sync'}</td>
                      <td>{access[s.table_name] || 'Not checked'}</td>
                      <td>{s.issue ? 'Needs review' : label(s.checked_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {page === 'Add sheet' && (
            <section>
              <h3>1. Select a Google tab</h3>
              {config.oauth ? (
                <article>
                  {config.fileName} · {config.readOnly ? 'Read only' : 'Editor'} · {data.drive?.email}
                  <button onClick={() => go('Google Drive')}>Change file</button>
                  <button
                    onClick={() => {
                      set(initial(scope));
                      setTabs([]);
                      show(null);
                    }}
                  >
                    Use service account
                  </button>
                </article>
              ) : (
                <>
                  <label>
                    Known spreadsheet{' '}
                    <select
                      value=""
                      disabled={!data.connected}
                      onChange={(e) => {
                        setTabs([]);
                        change({ ...initial(scope), doc: e.target.value });
                      }}
                    >
                      <option value="">Choose a file or enter its ID below</option>
                      {[
                        ...new Set(
                          [...data.registered, ...data.connections.map((c) => c.config)]
                            .map((s) => s.doc)
                            .filter(Boolean),
                        ),
                      ].map((doc) => (
                        <option key={doc} value={doc}>
                          {[...data.registered, ...data.connections.map((c) => c.config)]
                            .filter((s) => s.doc === doc)
                            .map((s) => s.tab)
                            .join(', ')
                            .slice(0, 70)}{' '}
                          · {doc.slice(-6)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!data.connected && (
                    <p role="status">
                      Google not connected. Enable the Sheets API, share the spreadsheet with the service
                      account as Editor and open Google credentials to save the key. Existing connections keep
                      running.
                    </p>
                  )}
                </>
              )}
              <div className="odb-row">
                {!config.oauth && (
                  <>
                    <label>
                      Spreadsheet ID or URL
                      <input
                        value={config.doc}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          setTabs([]);
                          change({
                            ...initial(scope),
                            doc: raw.match(/\/spreadsheets\/d\/([\w-]+)/)?.[1] || raw,
                          });
                        }}
                      />
                    </label>
                    <button disabled={!data.connected || !config.doc} onClick={() => run(inspectTabs)}>
                      Fetch tabs
                    </button>
                  </>
                )}
                {!!tabs.length && (
                  <>
                    <label>
                      Tab name
                      <select
                        value={config.tab}
                        onChange={(e) => {
                          const tab = e.target.value;
                          change({
                            tab,
                            gid: tabs.find((t) => t.title === tab)?.sheetId,
                            alias: tab,
                            headers: [],
                            maps: [],
                            key: '',
                          });
                        }}
                      >
                        <option value="">Select tab</option>
                        {options(tabs.map((t) => t.title))}
                      </select>
                    </label>
                    <button disabled={!config.tab} onClick={() => run(inspectHeaders)}>
                      Fetch columns
                    </button>
                  </>
                )}
              </div>
              {!!config.headers.length && (
                <>
                  <h3>2. Define the source</h3>
                  <div className="odb-row">
                    {field('alias', 'Source alias')}

                    <label>
                      Unique row ID
                      <select
                        value={config.key}
                        onChange={(e) =>
                          change({
                            key: e.target.value,
                            maps: config.maps.map((m) =>
                              m.source === e.target.value ? { ...m, write: false } : m,
                            ),
                          })
                        }
                      >
                        <option value="">Choose stable column</option>
                        {options(config.headers)}
                      </select>
                    </label>
                    {field(
                      'zone',
                      'Source time zone',
                      Array.from(
                        new Set([config.zone, 'Asia/Kolkata', 'UTC', ...Intl.supportedValuesOf('timeZone')]),
                      ),
                    )}
                    <label>
                      Input date format
                      <select value={config.format} onChange={(e) => change({ format: e.target.value })}>
                        <option value="auto">Auto-detect (including ISO 8601)</option>
                        <option value="iso">ISO 8601 · 2026-12-02T05:51:41.922Z</option>
                        <option value="dd/MM/yyyy">Day first · 02/12/2026</option>
                        <option value="MM/dd/yyyy">Month first · 12/02/2026</option>
                        <option value="yyyy-MM-dd">Year first · 2026-12-02</option>
                        <option value="dd-MM-yyyy">Day first · 02-12-2026</option>
                        <option value="MM-dd-yyyy">Month first · 12-02-2026</option>
                        <option value="yyyy/MM/dd">Year first · 2026/12/02</option>
                      </select>
                    </label>
                  </div>
                  <p>
                    Use a stable row ID. Timestamps with Z or an offset convert to India time. Other times use
                    the source time zone. Dates without times keep their day. For 02/12/2026, choose day first
                    or month first.
                  </p>
                  <p>2026-12-02T05:51:41.922Z → Date: 02/12/2026 · Date and time: 02/12/2026 11:21 IST</p>
                  <h3>3. Choose what goes into each ATS column</h3>
                  <p>
                    Select a sheet column or type a value for every new lead. When both are set, the text
                    fills empty cells on new leads only. A two-way edit can later update the sheet. Include an
                    email or phone for each lead. Internal IDs are automatic.
                  </p>
                  <p>
                    {config.maps.length} of {data.fields.length} fields selected ·{' '}
                    {config.maps.filter((m) => m.write).length} two-way
                  </p>
                  <table>
                    <thead>
                      <tr>
                        <th>ATS column</th>
                        <th>Google Sheet column</th>
                        <th>Default for new leads</th>
                        <th>Format</th>
                        <th>Sync</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <strong>References</strong>
                        </td>
                        <td>Workspace source</td>
                        <td>
                          <input
                            aria-label="ATS References"
                            maxLength={100}
                            value={config.reference}
                            onChange={(e) => change({ reference: e.target.value })}
                          />
                        </td>
                        <td>Text</td>
                        <td>On creation</td>
                      </tr>
                      {data.fields.map((target) => {
                        const m = config.maps.find((x) => x.target === target);
                        if (m?.parts) {
                          const update = (parts) => map(target, { parts });
                          const move = (i, j) => {
                            const parts = [...m.parts];
                            [parts[i], parts[j]] = [parts[j], parts[i]];
                            update(parts);
                          };
                          return (
                            <tr key={target}>
                              <td>
                                <strong>New Comments</strong>
                                <p>Import only</p>
                              </td>
                              <td colSpan={4}>
                                <strong>Combine columns</strong>
                                <p>
                                  Each answer appears on its own line as Label: Value. Empty answers are
                                  skipped. You can reuse columns mapped above.
                                </p>
                                {m.parts.map((part, i) => (
                                  <div key={part.source} className="odb-row">
                                    <label>
                                      Sheet column
                                      <select
                                        style={{ maxWidth: 280 }}
                                        value={part.source}
                                        onChange={(e) =>
                                          update(
                                            m.parts.map((p, j) =>
                                              j === i
                                                ? {
                                                    source: e.target.value,
                                                    label: e.target.value.slice(0, 200),
                                                  }
                                                : p,
                                            ),
                                          )
                                        }
                                      >
                                        {config.headers.map((h) => (
                                          <option
                                            key={h}
                                            disabled={m.parts.some((p, j) => j !== i && p.source === h)}
                                          >
                                            {h}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                    <label>
                                      Line label
                                      <input
                                        value={part.label}
                                        maxLength={200}
                                        onChange={(e) =>
                                          update(
                                            m.parts.map((p, j) =>
                                              j === i ? { ...p, label: e.target.value } : p,
                                            ),
                                          )
                                        }
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      aria-label={'Move up ' + part.source}
                                      disabled={!i}
                                      onClick={() => move(i, i - 1)}
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={'Move down ' + part.source}
                                      disabled={i === m.parts.length - 1}
                                      onClick={() => move(i, i + 1)}
                                    >
                                      ↓
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => update(m.parts.filter((_, j) => j !== i))}
                                    >
                                      Remove
                                    </button>
                                  </div>
                                ))}
                                <div className="odb-row">
                                  <label>
                                    Add column
                                    <select
                                      value=""
                                      onChange={(e) =>
                                        update([
                                          ...m.parts,
                                          { source: e.target.value, label: e.target.value.slice(0, 200) },
                                        ])
                                      }
                                    >
                                      <option value="" disabled>
                                        Choose a column…
                                      </option>
                                      {options(
                                        config.headers.filter((h) => !m.parts.some((p) => p.source === h)),
                                      )}
                                    </select>
                                  </label>
                                  <label>
                                    Default if all answers are blank
                                    <input
                                      maxLength={2000}
                                      value={m.fallback || ''}
                                      onChange={(e) => map(target, { fallback: e.target.value })}
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => map(target, m.fallback ? { fixed: m.fallback } : {}, true)}
                                  >
                                    Use single column
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }
                        const fixed = m?.fixed !== undefined;
                        return (
                          <tr key={target}>
                            <td>
                              <strong>
                                {target === 'PhoneNumber'
                                  ? 'Phone number'
                                  : target === 'AlternateEmail'
                                    ? 'Alternate email'
                                    : target}
                              </strong>
                            </td>
                            <td>
                              <select
                                style={{ maxWidth: '340px' }}
                                aria-label={'Source for ' + target}
                                value={m?.source ? String(config.headers.indexOf(m.source)) : ''}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  const value = m?.fixed ?? m?.fallback ?? '';
                                  if (v === 'combine')
                                    return map(
                                      target,
                                      {
                                        parts: m?.source
                                          ? [{ source: m.source, label: m.source.slice(0, 200) }]
                                          : [],
                                        type: 'Text',
                                        fallback: value,
                                      },
                                      true,
                                    );
                                  map(
                                    target,
                                    v === ''
                                      ? value
                                        ? { fixed: value }
                                        : {}
                                      : { source: config.headers[Number(v)], fallback: value },
                                    true,
                                  );
                                }}
                              >
                                <option value="">No sheet column</option>
                                {target === 'New Comments' && (
                                  <option value="combine">Combine columns…</option>
                                )}
                                <optgroup label="Sheet columns">
                                  {config.headers.map((h, i) => {
                                    const used = config.maps.find(
                                      (x) => x.source === h && x.target !== target,
                                    );
                                    return (
                                      <option key={h} value={i} disabled={!!used}>
                                        {h}
                                        {used ? ' (used for ' + used.target + ')' : ''}
                                      </option>
                                    );
                                  })}
                                </optgroup>
                              </select>
                            </td>
                            <td>
                              <input
                                aria-label={'Default for ' + target}
                                placeholder={m?.source ? 'If blank' : 'Optional text'}
                                maxLength={2000}
                                value={m?.fixed ?? m?.fallback ?? ''}
                                onChange={(e) => {
                                  const value = e.target.value;
                                  if (m?.source) map(target, { fallback: value });
                                  else if (value) map(target, { fixed: value });
                                  else map(target, {}, true);
                                }}
                              />
                            </td>
                            <td>
                              {m && (
                                <select
                                  aria-label={'Format ' + target}
                                  value={m.type}
                                  onChange={(e) => map(target, { type: e.target.value })}
                                >
                                  {options(data.types)}
                                </select>
                              )}
                            </td>
                            <td>
                              {fixed
                                ? 'On creation'
                                : m &&
                                  (m.source === config.key ? (
                                    'ID · read only'
                                  ) : config.readOnly ? (
                                    'Import only'
                                  ) : (
                                    <label>
                                      <input
                                        type="checkbox"
                                        checked={!!m.write}
                                        onChange={(e) => map(target, { write: e.target.checked })}
                                      />{' '}
                                      Two-way
                                    </label>
                                  ))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p>
                    Unused sheet columns ·{' '}
                    {config.headers
                      .filter(
                        (h) =>
                          !config.maps.some((m) => m.source === h || m.parts?.some((p) => p.source === h)),
                      )
                      .join(', ') || 'None'}
                  </p>
                  <p>
                    Only linked rows sync back. Each new source ID creates a new ATS lead, even if that email
                    already exists in another source. Do not import a tab already feeding ATS.
                  </p>
                  <button
                    disabled={
                      config.maps.some(
                        (m) => m.parts && (!m.parts.length || m.parts.some((p) => !p.label.trim())),
                      ) ||
                      !config.reference.trim() ||
                      !config.key ||
                      !config.maps.some((m) => m.target === 'Email' || m.target === 'PhoneNumber') ||
                      config.maps.some((m) => m.fixed !== undefined && !m.fixed.trim())
                    }
                    onClick={() => run(async () => show(await databaseRequest('preview', { config })))}
                  >
                    Preview import
                  </button>
                  {preview && (
                    <>
                      <h3>4. Review {preview.count} new leads</h3>
                      {preview.count > 1 &&
                        config.maps.some(
                          (m) =>
                            ['Email', 'AlternateEmail', 'PhoneNumber'].includes(m.target) &&
                            (m.fixed || m.fallback?.trim()),
                        ) && (
                          <p role="alert">
                            <strong>Check contact details.</strong> A typed email or phone can be shared by
                            multiple leads. Check that this is intentional before importing.
                          </p>
                        )}
                      <p>
                        Showing {preview.examples.length} of {preview.count} leads. Edit any value above to
                        prepare a new preview.
                      </p>
                      <table>
                        <thead>
                          <tr>
                            <th>References</th>
                            {config.maps.map((m) => (
                              <th key={m.target}>{m.target}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.examples.map((row, i) => (
                            <tr key={i}>
                              <td>{config.reference.trim()}</td>
                              {config.maps.map((m) => (
                                <td
                                  key={m.target}
                                  style={{ whiteSpace: 'pre-wrap', minWidth: m.parts ? 280 : undefined }}
                                >
                                  {row[m.target]}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <button
                        className="odb-primary"
                        onClick={() =>
                          run(async () => {
                            await databaseRequest('save', { config, token: preview.token });
                            set(initial(scope));
                            setTabs([]);
                            show(null);
                            go('Connections');
                            notify('Saved. The first sync is queued. Refresh to check results.');
                            await load();
                          })
                        }
                      >
                        Create {preview.count} leads and start sync
                      </button>
                    </>
                  )}
                </>
              )}
            </section>
          )}
        </fieldset>
      )}
    </dialog>
  );
}
