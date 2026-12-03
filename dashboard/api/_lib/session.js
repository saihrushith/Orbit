// Sign-in sessions: a signed token (HS256) the browser keeps and sends as "Authorization: Bearer ...".
// It carries who the person is; whether they are still approved is checked against the database on use (see server.js).
import crypto from 'node:crypto';
import { SALESFORCE_ONLY_ROLE } from '../../src/lib/portalAccess.js';

const SESSION_HOURS = 12;
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url');

// Signing key: ORBIT_AUTH_SECRET if set, otherwise derived from the server-side data key, so no extra setup is needed.
function secret() {
  const own = (process.env.ORBIT_AUTH_SECRET || '').trim();
  if (own.length >= 32) return own;
  const base = (process.env.ORBIT_DATA_WEBHOOK_KEY || process.env.ORBIT_ATS_WEBHOOK_KEY || process.env.ORBIT_DIRECT_DB_KEY || '').trim();
  if (!base) throw new Error('Sign-in is not configured (no server key)');
  return crypto.createHash('sha256').update('orbit-session|' + base).digest('hex');
}

const sign = (data, scoped = false) => crypto.createHmac('sha256', secret()).update(scoped ? 'orbit-salesforce-only|' + data : data).digest();

export function issueToken(member, now = Date.now()) {
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(JSON.stringify({
    sub: member.id, email: member.email, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + SESSION_HOURS * 3600
  }));
  const data = `${header}.${payload}`;
  const scoped = member.role === SALESFORCE_ONLY_ROLE;
  return `${scoped ? 'sf.' : ''}${data}.${b64(sign(data, scoped))}`;
}

// Returns the payload, or null for a missing, forged or expired token.
export function readToken(token, now = Date.now()) {
  const parts = String(token || '').split('.');
  const scoped = parts.length === 4 && parts[0] === 'sf';
  if (scoped) parts.shift();
  if (parts.length !== 3) return null;
  const expected = sign(`${parts[0]}.${parts[1]}`, scoped);
  const given = unb64(parts[2]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(unb64(parts[1]).toString('utf8'));
    if (!payload.sub || !payload.exp || payload.exp * 1000 < now) return null;
    return scoped ? { ...payload, salesforceOnly: true } : payload;
  } catch {
    return null;
  }
}

export const SESSION_SECONDS = SESSION_HOURS * 3600;
