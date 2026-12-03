// The dashboard's database client. It speaks to our own /api (sign-in and /api/db), which talks to Orbit DB.
// It offers the same calls the app used before (from().select()..., auth.signInWithPassword, channel().on()), so the
// screens did not have to change.
import { createQueryClient } from './orbitQuery.js';

const SESSION_KEY = 'orbit_session';
const REFRESH_EVERY_MS = 30 * 60_000;
const POLL_MS = 4000;

const readStored = () => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
};
const writeStored = (s) => {
  try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
};

async function post(url, body, token) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body)
  });
  const payload = await res.json().catch(() => null);
  return { status: res.status, payload };
}

export function createOrbitClient() {
  let session = readStored();
  const listeners = new Set();
  const emit = (event) => listeners.forEach(cb => { try { cb(event, session); } catch { /* a listener must not break the others */ } });
  const setSession = (s, event) => { session = s; writeStored(s); emit(event); };

  const token = () => session?.access_token || null;

  async function transport(request) {
    const { status, payload } = await post('/api/db', { request }, token());
    if (status === 401 && session) setSession(null, 'SIGNED_OUT');
    if (!payload?.success) {
      const e = new Error(payload?.error || 'Request failed');
      e.status = status;
      throw e;
    }
    return payload.data;
  }

  const rpc = async (name) => {
    if (name === 'touch_last_active') {
      const { payload } = await post('/api/auth', { action: 'touch' }, token());
      if (!payload?.success) throw new Error(payload?.error || 'Request failed');
      return null;
    }
    throw new Error(`Unknown function ${name}`);
  };

  const db = createQueryClient(transport, rpc);

  const auth = {
    async getSession() {
      return { data: { session: session ? { access_token: session.access_token, user: session.user } : null } };
    },
    onAuthStateChange(cb) {
      listeners.add(cb);
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
    },
    async signInWithPassword({ email, password, portal }) {
      const { status, payload } = await post('/api/auth', { action: 'login', email, password, portal });
      if (!payload?.success) {
        const error = { message: payload?.error || 'Sign-in failed', code: payload?.code, status, name: status ? 'AuthApiError' : 'AuthRetryableFetchError' };
        return { data: { user: null, session: null }, error };
      }
      setSession({ access_token: payload.session.access_token, user: payload.session.user, at: Date.now() }, 'SIGNED_IN');
      return { data: { user: payload.session.user, session }, error: null };
    },
    async signUp({ email, password, options }) {
      const { status, payload } = await post('/api/auth', { action: 'signup', email, password, name: options?.data?.name, branch: options?.data?.branch });
      if (!payload?.success) return { data: { user: null, session: null }, error: { message: payload?.error || 'Registration failed', status } };
      return { data: { user: payload.user, session: null }, error: null };
    },
    async signOut() {
      setSession(null, 'SIGNED_OUT');
      return { error: null };
    }
  };

  // Keep a long-open tab signed in: swap the token for a fresh one now and then.
  if (typeof window !== 'undefined') {
    setInterval(async () => {
      if (!session) return;
      const { status, payload } = await post('/api/auth', { action: 'refresh' }, token()).catch(() => ({ status: 0, payload: null }));
      if (payload?.success) setSession({ ...session, access_token: payload.session.access_token, user: payload.session.user, at: Date.now() }, 'TOKEN_REFRESHED');
      else if (status === 401 || status === 403) setSession(null, 'SIGNED_OUT');
    }, REFRESH_EVERY_MS);
  }

  // Live updates: the old service pushed changes; here the page asks for anything newer every few seconds.
  const STAMP = { messages: 'created_at', conversations: 'updated_at' };
  function channel() {
    const watchers = [];
    let timer = null;
    let stopped = false;
    const ch = {
      on(_type, filter, cb) { if (STAMP[filter?.table]) watchers.push({ table: filter.table, cb, since: null, seen: new Set() }); return ch; },
      subscribe() {
        const poll = async () => {
          if (stopped) return;
          if (typeof document === 'undefined' || !document.hidden) {
            for (const w of watchers) {
              if (stopped) return;
              try {
                const col = STAMP[w.table];
                if (w.since === null) {
                  const { data } = await db.from(w.table).select(col).order(col, { ascending: false }).limit(1);
                  w.since = data?.[0]?.[col] || new Date(0).toISOString();
                  continue;
                }
                const { data } = await db.from(w.table).select('*').gte(col, w.since).order(col, { ascending: true }).limit(200);
                if (stopped) return;
                for (const row of data || []) {
                  const key = `${row.id}:${row[col]}`;
                  if (w.seen.has(key)) continue;
                  w.seen.add(key);
                  w.cb({ eventType: w.table === 'messages' ? 'INSERT' : 'UPDATE', new: row, schema: 'public', table: w.table });
                  if (row[col] > w.since) w.since = row[col];
                }
                if (w.seen.size > 2000) w.seen.clear();
              } catch { /* try again next round */ }
            }
          }
          if (!stopped) timer = setTimeout(poll, POLL_MS);
        };
        poll();
        return ch;
      },
      stop() { stopped = true; if (timer) clearTimeout(timer); }
    };
    return ch;
  }

  return { ...db, auth, channel, removeChannel: (ch) => ch?.stop?.() };
}
