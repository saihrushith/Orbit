// Shared helpers for the Vercel serverless functions.
// Files under api/_lib are not exposed as endpoints (leading underscore).
import { createClient } from '@supabase/supabase-js';

// Built-in project defaults so the functions work without any Vercel configuration.
// The anon key is public by design; environment variables override these if set.
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://xpgmplgbqxmzphawhrnv.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI';

const noSession = { persistSession: false, autoRefreshToken: false };

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Service-role client (bypasses RLS). Optional: only needed for the scheduled
// auto follow-up run, which has no signed-in user. Returns null when not configured.
let adminClient = null;
export function getAdminClient() {
  if (adminClient) return adminClient;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;
  adminClient = createClient(SUPABASE_URL, serviceKey, { auth: noSession });
  return adminClient;
}

// Client that acts as the signed-in user, so Row Level Security applies to every query.
export function getUserClient(accessToken) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: noSession,
    global: { headers: { Authorization: `Bearer ${accessToken}` } }
  });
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

/**
 * Verifies the caller's Supabase access token and loads their team profile.
 * Returns the member plus a database client that acts as that member.
 * @param {string[]} allowedRoles roles permitted to use the endpoint
 */
export async function requireTeamMember(req, allowedRoles) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Not signed in');

  const db = getUserClient(token);
  const { data: userData, error: userErr } = await db.auth.getUser(token);
  if (userErr || !userData?.user) throw new HttpError(401, 'Session expired. Please sign in again.');

  const { data: member, error: memberErr } = await db
    .from('team_members')
    .select('id, name, email, role, branch, status')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (memberErr) throw new HttpError(500, 'Could not load team profile');
  if (!member || member.status !== 'approved') throw new HttpError(403, 'Account is not approved');
  if (allowedRoles && !allowedRoles.includes(member.role)) {
    throw new HttpError(403, 'Your role is not allowed to perform this action');
  }
  return { member, db };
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
