// Admin > Team > Logins: create a login with a password, pick the dashboards it may open and, for the ATS, the References and
// Positions it may see. The server enforces all of it (api/_lib/accounts.js, api/ats.js, api/db.js).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { callAccounts, deleteTeamMember, refreshTeamUsers } from '../lib/teamAuth';
import { loadAts } from '../lib/atsClient';
import { scopeOfRow } from '../lib/atsScope';
import { GRANTABLE_PORTALS, plain } from '../lib/portalAccess';

const LABELS = Object.fromEntries(GRANTABLE_PORTALS);
const EMPTY = { id: null, name: '', email: '', password: '', fullAdmin: false, portals: [], references: [], positions: [], addRows: false };
const toggle = (list, value) => (list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

// Distinct values of an ATS column with their lead counts, most used first. Picked values stay listed even with no leads.
export function valuesOf(rows, column, picked) {
  const found = new Map(picked.map(v => [v, { value: v, label: v, count: 0 }]));
  for (const row of rows) {
    const value = plain(row[column]);
    if (!value) continue;
    const entry = found.get(value) || { value, label: value, count: 0 };
    if (!entry.count) entry.label = String(row[column]).trim();
    entry.count += 1;
    found.set(value, entry);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function Picker({ title, options, picked, onChange }) {
  const [search, setSearch] = useState('');
  const shown = options.filter(o => o.value.includes(plain(search)));
  return (
    <fieldset style={box}>
      <legend style={legend}>{title}: {picked.length ? `${picked.length} chosen` : 'all of them'}</legend>
      <input style={input} type="search" placeholder={`Search ${title.toLowerCase()}`} aria-label={`Search ${title.toLowerCase()}`} value={search} onChange={e => setSearch(e.target.value)} />
      <div style={{ maxHeight: 180, overflowY: 'auto', marginTop: 6 }}>
        {shown.map(o => (
          <label key={o.value} style={check}>
            <input type="checkbox" checked={picked.includes(o.value)} onChange={() => onChange(toggle(picked, o.value))} />
            <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{o.label}</span>
            <span style={{ color: 'var(--wa-text-muted)' }}>{o.count}</span>
          </label>
        ))}
        {!shown.length && <p style={note}>Nothing matches.</p>}
      </div>
      {picked.length > 0 && <button type="button" style={linkButton} onClick={() => onChange([])}>Clear choices</button>}
    </fieldset>
  );
}

export default function AccountAccessPanel({ currentUser = null }) {
  const [form, setForm] = useState(EMPTY);
  const [accounts, setAccounts] = useState(null);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }
  const set = (patch) => setForm(prev => ({ ...prev, ...patch }));
  const editing = Boolean(form.id);
  const ats = !form.fullAdmin && (form.portals.includes('ats') || form.portals.includes('ats-marketing'));
  const limited = ats && (form.references.length > 0 || form.positions.length > 0);

  const reload = useCallback(() => callAccounts({ action: 'listAccounts' })
    .then(res => setAccounts(res.accounts))
    .catch(err => { setAccounts([]); setMessage({ ok: false, text: err.message }); }), []);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (!ats || rows) return;
    loadAts('ats').then(res => setRows(res.rows || [])).catch(() => setMessage({ ok: false, text: 'The ATS could not be read, so the Reference and Position lists are empty. Reopen this tab to try again.' }));
  }, [ats, rows]);

  const sideRows = useMemo(() => {
    const sides = [form.portals.includes('ats') && 'migration', form.portals.includes('ats-marketing') && 'marketing'].filter(Boolean);
    return (rows || []).filter(r => sides.includes(scopeOfRow(r)));
  }, [rows, form.portals]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const access = { portals: form.portals, references: form.references, positions: form.positions, addRows: form.addRows };
    try {
      if (editing) await callAccounts({ action: 'setAccess', id: form.id, access });
      else await callAccounts({ action: 'createAccount', name: form.name, email: form.email, password: form.password, fullAdmin: form.fullAdmin, access });
      setMessage({ ok: true, text: editing ? `Access saved for ${form.name}. It applies within a minute.` : `${form.name} can now sign in with ${form.email.trim().toLowerCase()} and the password you set.` });
      setForm(EMPTY);
      reload();
      refreshTeamUsers().catch(() => {});
    } catch (err) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '20px 28px', display: 'flex', flexDirection: 'column', gap: 16, color: 'var(--wa-text-primary)', fontSize: 13 }}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 14 }}>{editing ? `Change access for ${form.name}` : 'Create a login'}</h3>
        {!editing && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              <label style={field}>Name<input style={input} required maxLength={120} autoComplete="off" value={form.name} onChange={e => set({ name: e.target.value })} /></label>
              <label style={field}>Email<input style={input} type="email" required maxLength={254} autoComplete="off" value={form.email} onChange={e => set({ email: e.target.value })} /></label>
              <label style={field}>Password (8 or more)<input style={input} type="password" required minLength={8} maxLength={200} autoComplete="new-password" value={form.password} onChange={e => set({ password: e.target.value })} /></label>
            </div>
            <label style={check}><input type="checkbox" checked={form.fullAdmin} onChange={e => set({ fullAdmin: e.target.checked })} />Full admin (every dashboard, including this one)</label>
          </>
        )}
        {!form.fullAdmin && (
          <fieldset style={box}>
            <legend style={legend}>Dashboards this login may open</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 4 }}>
              {GRANTABLE_PORTALS.map(([id, label]) => (
                <label key={id} style={check}>
                  <input type="checkbox" checked={form.portals.includes(id)} disabled={id === 'analytics' && limited}
                    onChange={() => set({ portals: toggle(form.portals, id) })} />{label}
                </label>
              ))}
            </div>
            {limited && <p style={note}>Analytics shows every lead, so it is off while a Reference or Position limit is set.</p>}
          </fieldset>
        )}
        {ats && (
          <>
            <p style={note}>This login sees and edits only the leads that match. It cannot delete leads, or change their Reference, Position or Assigned To.</p>
            <label style={check}><input type="checkbox" checked={form.addRows === true} onChange={e => set({ addRows: e.target.checked })} />Can add rows (new leads must match the References and Positions below)</label>
            {!rows ? <p style={note} role="status">Reading the ATS…</p> : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                <Picker title="References" options={valuesOf(sideRows, 'References', form.references)} picked={form.references}
                  onChange={references => set({ references, portals: references.length ? form.portals.filter(p => p !== 'analytics') : form.portals })} />
                <Picker title="Positions" options={valuesOf(sideRows, 'Position', form.positions)} picked={form.positions}
                  onChange={positions => set({ positions, portals: positions.length ? form.portals.filter(p => p !== 'analytics') : form.portals })} />
              </div>
            )}
          </>
        )}
        {message && <p role={message.ok ? 'status' : 'alert'} style={{ margin: 0, fontWeight: 600, color: message.ok ? '#10b981' : '#ef4444' }}>{message.text}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn-secondary" disabled={busy || (!form.fullAdmin && !form.portals.length)} style={{ padding: '8px 16px', fontWeight: 700 }}>
            {busy ? 'Saving…' : editing ? 'Save access' : 'Create login'}
          </button>
          {editing && <button type="button" style={linkButton} onClick={() => setForm(EMPTY)}>Cancel</button>}
        </div>
      </form>

      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Logins created here</h3>
        {!accounts ? <p style={note} role="status">Loading…</p> : !accounts.length ? <p style={note}>None yet.</p> : accounts.map(a => (
          <div key={a.id} style={{ ...box, display: 'flex', gap: 12, alignItems: 'center', marginBottom: 8 }}>
            <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
              <b>{a.name}</b> · {a.email}{a.status !== 'approved' && ` · ${a.status}`}
              <p style={note}>
                {a.access.portals.map(p => LABELS[p]).join(', ') || 'No dashboards'}
                {a.access.references.length > 0 && ` | References: ${a.access.references.join(', ')}`}
                {a.access.positions.length > 0 && ` | Positions: ${a.access.positions.join(', ')}`}
                {a.access.addRows && ' | Can add rows'}
              </p>
            </div>
            <button type="button" className="btn-secondary" style={{ padding: '6px 12px' }}
              onClick={() => { setMessage(null); setForm({ ...EMPTY, id: a.id, name: a.name, email: a.email, ...a.access }); }}>Change access</button>
            <button type="button" style={{ ...linkButton, color: '#ef4444' }} onClick={() => remove(a)}>Delete</button>
          </div>
        ))}
      </section>
    </div>
  );

  async function remove(account) {
    if (!window.confirm(`Delete the login of ${account.name} (${account.email})? This cannot be undone.`)) return;
    const res = await deleteTeamMember(account.id, currentUser);
    if (!res.success) setMessage({ ok: false, text: res.error || 'Could not delete the login.' });
    reload();
  }
}

const box = { border: '1px solid var(--wa-border)', borderRadius: 10, padding: 12, margin: 0, minWidth: 0 };
const legend = { fontWeight: 700, padding: '0 6px' };
const field = { display: 'flex', flexDirection: 'column', gap: 4, fontWeight: 600 };
const check = { display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0', cursor: 'pointer' };
const input = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--wa-border)', background: 'var(--wa-app-bg)', color: 'var(--wa-text-primary)', fontFamily: 'inherit', fontSize: 13, width: '100%', boxSizing: 'border-box' };
const note = { margin: '4px 0 0', color: 'var(--wa-text-secondary)', fontSize: 12 };
const linkButton = { background: 'none', border: 'none', color: 'var(--wa-text-secondary)', cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit', fontSize: 12.5, padding: 4 };
