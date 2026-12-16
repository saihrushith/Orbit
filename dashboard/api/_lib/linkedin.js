// LinkedIn messages. The queue and the signed-in browser live in the worker on the server (vps-db/linkedin); this passes requests on.
// Both sides derive their key from ORBIT_DIRECT_DB_KEY, which the dashboard and the server already share.
import { createHmac, randomBytes } from 'node:crypto';
import { HttpError } from './errors.js';

const OPERATIONS = new Set(['list', 'schedule', 'edit', 'cancel', 'settings', 'shot']);
const TICKET_MS = 2 * 60_000;

function connection() {
  const secret = process.env.ORBIT_DIRECT_DB_KEY?.trim();
  try {
    if (!secret) throw new Error('no key');
    return { secret, base: `${new URL(process.env.ORBIT_DIRECT_DB_URL?.trim()).origin}/orbit-linkedin` };
  } catch {
    throw new HttpError(503, 'The LinkedIn connection is not configured.');
  }
}

export async function handleLinkedin(body, member) {
  const { action, op, ...input } = body;
  const { secret, base } = connection();
  if (op === 'login') {
    // A one-time link to the sign-in page. It sits after the # so it never reaches a server log.
    const expires = Date.now() + TICKET_MS;
    const nonce = randomBytes(16).toString('hex');
    const proof = createHmac('sha256', secret).update(`orbit-linkedin-login|${expires}|${nonce}`).digest('hex');
    return { success: true, url: `${base}/login#${expires}.${nonce}.${proof}` };
  }
  if (!OPERATIONS.has(op)) throw new HttpError(400, 'Unknown action');
  let res;
  try {
    res = await fetch(`${base}/api/${op}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-orbit-linkedin-key': createHmac('sha256', secret).update('orbit-linkedin').digest('hex') },
      body: JSON.stringify({ ...input, actor: String(member.id), actorName: member.name || member.email || '' }),
      redirect: 'error',
      signal: AbortSignal.timeout(20_000)
    });
  } catch {
    throw new HttpError(502, 'Could not reach the LinkedIn worker. Please try again.');
  }
  const payload = await res.json().catch(() => null);
  if (res.ok && payload?.success) return payload;
  const ours = [400, 404, 409].includes(res.status) && payload?.error;
  throw new HttpError(ours ? res.status : 502, payload?.error && res.status !== 401 ? payload.error : 'The LinkedIn worker is not available right now.');
}
