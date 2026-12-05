import React, { useEffect, useState } from 'react';
import { getAccessToken } from '../lib/dbClient';

async function request(mailbox, action, connection) {
  const token = await getAccessToken();
  if (!token) throw new Error('Sign in as an admin to change mailbox settings.');
  const response = await fetch('/api/db', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ mailboxConnection: { mailbox, action, connection } })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || 'Mailbox settings unavailable.');
  return { ...data.connection, smtpPassword: '', imapPassword: '' };
}

export default function OutreachMailboxConnection({ mailbox }) {
  const [fields, setFields] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    request(mailbox, 'read').then(value => { if (active) setFields(value); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [mailbox]);
  const testSmtp = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(mailbox, 'testSmtp');
      setNotice('Maria’s SMTP login verified. No email was sent.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const change = (key, value) => setFields(previous => ({ ...previous, [key]: value }));
  const save = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setFields(await request(mailbox, 'save', fields));
      setNotice('Saved. Restart this mailbox’s Orbit worker to load the connection settings.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="st-panel" onSubmit={save} style={{ maxWidth: 780 }}>
      <header><h3>Mailbox connection</h3></header>
      <div className="st-body">
        {fields && (
          <>
            <p className="st-hint">Leave a password blank to keep the saved value. These settings apply to the Orbit worker.</p>
            <div className="st-form">
              {['smtp', 'imap'].map(protocol => {
                const title = protocol.toUpperCase();
                return <fieldset key={protocol} className="st-options" disabled={busy}>
                  <legend>{title}</legend>
                  <label className="st-label">{title} host<input className="st-input" value={fields[protocol + 'Host']} readOnly /></label>
                  <label className="st-label">{title} port<select className="st-input" value={fields[protocol + 'Port']}
                    onChange={e => change(protocol + 'Port', Number(e.target.value))}>
                    {(protocol === 'smtp' ? [465, 587] : [993]).map(port => <option value={port} key={port}>{port}</option>)}
                  </select></label>
                  <label className="st-label">{title} username<input className="st-input" type="email" required autoComplete="off"
                    value={fields[protocol + 'User']} onChange={e => change(protocol + 'User', e.target.value)} /></label>
                  <label className="st-label">{title} password<input className="st-input" type="password" autoComplete="new-password"
                    placeholder={fields[protocol + 'Configured'] ? 'Password configured' : 'Enter mailbox password'}
                    value={fields[protocol + 'Password']} onChange={e => change(protocol + 'Password', e.target.value)} /></label>
                </fieldset>;
              })}
            </div>
            <div className="st-row">
              <button className="st-btn primary" disabled={busy}>Save mailbox connection</button>
              {mailbox === 'maria' && <button type="button" className="st-btn" onClick={testSmtp}
                disabled={busy || !fields.smtpConfigured || Boolean(fields.smtpPassword)}>Test saved SMTP login</button>}
            </div>
          </>
        )}
        {!fields && !error && <p role="status">Loading mailbox connection…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </form>
  );
}
