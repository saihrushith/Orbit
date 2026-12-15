import { useState } from 'react';
import { ContactRound } from 'lucide-react';
import CrmDashboard from './CrmDashboard';
import './recruiterDemo.css';

export default function RecruiterDemoPortal() {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function signIn(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const credentials = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/ats', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'recruiterDemo', ...credentials })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!Array.isArray(result.rows)) throw new Error('Could not load the sample leads.');
      setRows(result.rows);
    } catch (err) {
      setError(err.message || 'Could not sign in. Please try again.');
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  if (rows) return <CrmDashboard demoRows={rows} member={{ name: 'Recruiter' }} onLogout={() => setRows(null)} />;

  return <main className="recruiter-login">
    <form className="crm-panel" onSubmit={signIn}>
      <div className="crm-brand"><span><ContactRound size={21} /></span><strong>Orbit CRM</strong></div>
      <div>
        <h1>Recruiter sign-in</h1>
        <p>Explore the CRM with sample leads.</p>
      </div>
      <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert" className="crm-alert">{error}</p>}
      <button className="crm-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>;
}
