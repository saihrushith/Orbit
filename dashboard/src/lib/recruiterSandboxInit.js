export const MEMBER = { id: 'recruiter-preview', name: 'Recruiter', email: 'recruiter@example.com', branch: 'Demo', role: 'admin', status: 'approved', is_active: true, recruiterDemo: true };

function memoryStorage(seed = {}) {
  const items = new Map(Object.entries(seed));
  return {
    getItem: key => items.get(String(key)) ?? null,
    setItem: (key, value) => items.set(String(key), String(value)),
    removeItem: key => items.delete(String(key)),
    clear: () => items.clear(),
    key: index => [...items.keys()][index] ?? null,
    get length() { return items.size; }
  };
}

if (typeof window !== 'undefined' && window.__orbitRecruiter && window.origin === 'null') {
  const { rows, origin } = window.__orbitRecruiter;
  let transport;
  Object.defineProperties(window, {
    localStorage: { value: memoryStorage({ orbit_session: JSON.stringify({ access_token: 'recruiter-demo', user: MEMBER }) }) },
    sessionStorage: { value: memoryStorage() },
    fetch: { value: (...args) => {
      transport ??= import('./recruiterSandbox').then(({ createRecruiterTransport }) => createRecruiterTransport(rows, origin));
      return transport.then(request => request(...args));
    } }
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('a[href]')) event.preventDefault();
  }, true);
}
