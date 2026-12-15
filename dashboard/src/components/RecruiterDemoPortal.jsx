import { useEffect, useMemo, useRef, useState } from 'react';
import { ContactRound } from 'lucide-react';
import './recruiterDemo.css';

function sandboxDocument() {
  const origin = window.location.origin;
  const nonce = crypto.randomUUID();
  const script = document.querySelector('script[type="module"][src*="/assets/"], script[type="module"][src$="/src/main.jsx"]');
  if (!script) throw new Error('Orbit entry point is unavailable.');
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
    .filter(link => new URL(link.href).origin === origin)
    .map(link => `<link rel="stylesheet" crossorigin href="${link.href}">`).join('');
  return `<!doctype html><html lang="en" data-theme="light"><head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' ${origin}; style-src 'unsafe-inline' ${origin} https://fonts.googleapis.com; img-src data: blob:; font-src ${origin} https://fonts.gstatic.com; connect-src 'none'; form-action 'none'; base-uri 'none'">
    ${styles}
    </head><body><div id="root"></div><script nonce="${nonce}">
    const origin = ${JSON.stringify(origin)};
    addEventListener('message', function receive(event) {
      if (event.origin !== origin || event.source !== parent || event.data?.type !== 'orbit-recruiter-data') return;
      removeEventListener('message', receive);
      window.__orbitRecruiter = { origin, rows: event.data.rows };
      const entry = document.createElement('script');
      entry.type = 'module';
      entry.crossOrigin = 'anonymous';
      entry.src = ${JSON.stringify(script.src)};
      document.head.append(entry);
    });
    </script></body></html>`;
}

function RecruiterWorkspaces({ rows, onLogout }) {
  const frame = useRef(null);
  const [version, setVersion] = useState(0);
  const srcDoc = useMemo(sandboxDocument, []);
  useEffect(() => {
    function receive(event) {
      if (event.source === frame.current?.contentWindow && event.origin === 'null' && event.data === 'orbit-recruiter-signout') onLogout();
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onLogout]);

  return <div className="recruiter-workspaces">
    <div className="recruiter-workspaces-bar"><button type="button" onClick={() => setVersion(current => current + 1)}>Orbit AU home</button><span>Read-only · Sample data</span></div>
    <iframe key={version} title="Orbit AU workspaces" ref={frame} sandbox="allow-scripts" srcDoc={srcDoc}
      onLoad={() => frame.current.contentWindow.postMessage({ type: 'orbit-recruiter-data', rows }, '*')} />
  </div>;
}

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

  if (rows) return <RecruiterWorkspaces rows={rows} onLogout={() => setRows(null)} />;

  return <main className="recruiter-login">
    <form className="crm-panel" onSubmit={signIn}>
      <div className="crm-brand"><span><ContactRound size={21} /></span><strong>Orbit AU</strong></div>
      <div>
        <h1>Recruiter sign-in</h1>
        <p>Explore the Orbit workspaces with sample data.</p>
      </div>
      <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert" className="crm-alert">{error}</p>}
      <button className="crm-primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </main>;
}
