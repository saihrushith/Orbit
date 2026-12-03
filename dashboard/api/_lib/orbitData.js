// Server-side access to Orbit DB. The production webhook remains the default until the direct service is configured.
import { setTimeout as delay } from 'node:timers/promises';
import { createQueryClient } from '../../src/lib/orbitQuery.js';
import { HttpError } from './errors.js';
import { directRequest, usesDirectDatabase } from './directDatabase.js';

const WEBHOOK_URL = (process.env.ORBIT_DATA_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-data';
// Same header key as the ATS webhook; trimmed because a pasted value often carries a trailing newline.
const webhookKey = () => (process.env.ORBIT_DATA_WEBHOOK_KEY || process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

// One call to the data API: returns its `data`, or throws an HttpError.
export async function callData(body) {
  const key = webhookKey();
  const direct = usesDirectDatabase();
  if (!direct && !key) throw new HttpError(503, 'The database connection is not configured');
  const signal = AbortSignal.timeout(25_000);
  const options = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key },
    body: JSON.stringify(body),
    signal
  };
  const request = () => direct ? directRequest('data', body, signal) : fetch(WEBHOOK_URL, options);
  const readOnly = body.op === 'query' && body.request?.op === 'select';
  let res;
  try {
    res = await request().catch(async (err) => {
      if (!readOnly || signal.aborted || err instanceof HttpError) throw err;
      // A transport error can happen before the database service replies. Retry reads only.
      await delay(250, undefined, { signal });
      return request();
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error('Orbit Data API transport failed', err.cause?.code ?? err.code ?? err.name);
    throw new HttpError(502, 'Could not reach the database. Please try again.');
  }
  const payload = await res.json().catch(() => null);
  if (!payload) throw new HttpError(502, 'The database sent an unreadable answer');
  if (res.ok === false || !payload.success) {
    if (direct && [401, 403].includes(res.status)) throw new HttpError(502, 'Could not authenticate to the configured database service.');
    const status = res.status >= 400 && (direct || res.status < 500) ? res.status : 400;
    throw new HttpError(status, payload.error || 'Database error');
  }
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
