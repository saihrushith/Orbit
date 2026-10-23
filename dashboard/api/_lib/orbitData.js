// Server-side access to Orbit DB through the private n8n "Orbit Data API" webhook (the database itself is not on the internet).
import { createQueryClient } from '../../src/lib/orbitQuery.js';
import { HttpError } from './errors.js';

const WEBHOOK_URL = (process.env.ORBIT_DATA_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-data';
// Same header key as the ATS webhook; trimmed because a pasted value often carries a trailing newline.
const webhookKey = () => (process.env.ORBIT_DATA_WEBHOOK_KEY || process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

// One call to the data API: returns its `data`, or throws an HttpError.
export async function callData(body) {
  const key = webhookKey();
  if (!key) throw new HttpError(503, 'The database connection is not configured');
  let res;
  try {
    res = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000)
    });
  } catch {
    throw new HttpError(502, 'Could not reach the database. Please try again.');
  }
  const payload = await res.json().catch(() => null);
  if (!payload) throw new HttpError(502, 'The database sent an unreadable answer');
  if (!payload.success) throw new HttpError(res.status >= 400 && res.status < 500 ? res.status : 400, payload.error || 'Database error');
  return payload.data;
}

// A database client for server code (same chain as the browser's): trusted, no per-table rules.
export function getDb() {
  return createQueryClient(
    (request) => callData({ op: 'query', request }),
    async (name, args) => {
      if (name === 'claim_auto_followup') {
        return callData({ op: 'claim_followup', conversationId: args.p_conversation_id, gapHours: args.p_gap_hours, windowHours: args.p_window_hours });
      }
      throw new Error(`Unknown function ${name}`);
    }
  );
}
