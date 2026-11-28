// Shared helpers for the Vercel serverless functions.
// Files under api/_lib are not exposed as endpoints (leading underscore).
import { HttpError } from './errors.js';
import { callData, getDb } from './orbitData.js';
import { ACCESS_PROFILES } from '../../src/lib/portalAccess.js';
import { readToken } from './session.js';

export { HttpError };

export function accessProfileFor(memberId) {
  const raw = process.env.ORBIT_ACCESS_PROFILES;
  const production = process.env.VERCEL_ENV === 'production';
  if (!raw && !production) return null;
  let mapping;
  try { mapping = JSON.parse(raw); } catch { throw new HttpError(503, 'Account access is misconfigured'); }
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) throw new HttpError(503, 'Account access is misconfigured');
  const ids = ACCESS_PROFILES.map(profile => mapping[profile]);
  if (production && (ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    || new Set(ids.map(id => id.toLowerCase())).size !== ids.length)) throw new HttpError(503, 'Account access is misconfigured');
  if (typeof memberId !== 'string') return null;
  const matches = ACCESS_PROFILES.filter(profile => typeof mapping[profile] === 'string' && mapping[profile].toLowerCase() === memberId.toLowerCase());
  return matches.length === 1 ? matches[0] : null;
}

// Database client for server code that acts on its own (scheduled jobs). Trusted: no per-table rules.
export function getAdminClient() {
  return getDb();
}

// Requests from the dashboard are same-origin, so no CORS headers are sent.
// Browsers then refuse cross-site callers; this check additionally rejects
// an explicit foreign Origin header for non-browser clients that send one.
export function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  const allowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, 'Invalid origin');
  }
  if (originHost !== host && !allowed.includes(origin)) {
    throw new HttpError(403, 'Origin not allowed');
  }
}

// Who is allowed in is checked against the database, but not on every single request: a person who was
// suspended is locked out within this many seconds.
const MEMBER_CACHE_MS = 30_000;
const memberCache = new Map();

async function loadMember(id) {
  const hit = memberCache.get(id);
  if (hit && Date.now() - hit.at < MEMBER_CACHE_MS) return hit.member;
  const data = await callData({ op: 'query', request: { op: 'select', table: 'team_members', columns: 'id,name,email,role,branch,status,is_active', filters: [{ col: 'id', op: 'eq', value: id }], limit: 1 } });
  const member = data?.rows?.[0] || null;
  memberCache.set(id, { at: Date.now(), member });
  return member;
}

/**
 * Verifies the caller's session token and loads their team profile.
 * Returns the member plus the database client for server code.
 * @param {string[]} allowedRoles roles permitted to use the endpoint
 */
export async function requireTeamMember(req, allowedRoles) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Not signed in');

  let session;
  try {
    session = readToken(token);
  } catch {
    throw new HttpError(503, 'Sign-in is not configured on the server');
  }
  if (!session) throw new HttpError(401, 'Session expired. Please sign in again.');

  let member;
  try {
    member = await loadMember(session.sub);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(500, 'Could not load team profile');
  }
  if (!member || member.status !== 'approved' || member.is_active === false) throw new HttpError(403, 'Account is not approved');
  if (allowedRoles && !allowedRoles.includes(member.role)) {
    throw new HttpError(403, 'Your role is not allowed to perform this action');
  }
  return { member: { ...member, accessProfile: accessProfileFor(member.id) }, db: getDb() };
}

// Best-effort per-instance limiter. Serverless instances do not share memory,
// so this caps bursts from a single user rather than enforcing a global quota.
const buckets = new Map();
export function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    throw new HttpError(429, 'Too many requests. Please slow down.');
  }
}

export function sendError(res, err) {
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) console.error(err);
  return res.status(status).json({ success: false, error: err.message || 'Internal error' });
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

// Parses a comma-separated address list and validates every entry.
export function parseEmailList(value, max) {
  if (!value) return [];
  const list = String(value).split(',').map(s => s.trim()).filter(Boolean);
  if (list.length > max) throw new HttpError(400, `At most ${max} recipients allowed`);
  for (const addr of list) {
    if (!EMAIL_RE.test(addr)) throw new HttpError(400, `Invalid email address: ${addr}`);
  }
  return list;
}
