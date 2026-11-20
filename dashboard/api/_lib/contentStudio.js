// Content studio (admins only): the social post and blog sheets, read and edited through the private n8n webhook "Orbit Content Studio API".
// The sheets stay the source of truth for now; the automations that write the images, captions and blogs keep working on them.
import { CONTENT_SHEETS, MAX_CELL } from '../../src/lib/contentSpec.js';
import { HttpError } from './errors.js';

const WEBHOOK_URL = (process.env.ORBIT_CONTENT_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-content';
const webhookKey = () => (process.env.ORBIT_DATA_WEBHOOK_KEY || process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Only known columns with short text, and a Status from the allowed list (a different list for a new row).
function cleanCells(spec, value, creating) {
  if (!isObject(value)) throw new HttpError(400, 'Nothing to save');
  const out = {};
  for (const [key, text] of Object.entries(value)) {
    if (!spec.editable.includes(key)) throw new HttpError(400, `${key} cannot be changed here`);
    if (typeof text !== 'string' || text.length > MAX_CELL) throw new HttpError(400, `${key} must be text of at most ${MAX_CELL} characters`);
    out[key] = text;
  }
  const allowed = creating ? spec.createStatuses : spec.statuses;
  if (out.Status !== undefined && !allowed.includes(out.Status)) throw new HttpError(400, 'That status cannot be set here');
  return out;
}

export function validateContentRequest(body) {
  const { op } = body || {};
  if (op === 'image') {
    if (typeof body.fileId !== 'string' || !/^[A-Za-z0-9_-]{10,80}$/.test(body.fileId)) throw new HttpError(400, 'That is not a Google Drive file');
    return { action: 'image', fileId: body.fileId };
  }
  if (op === 'caption') {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!title || title.length > 300 || content.length < 10 || content.length > 5000) throw new HttpError(400, 'Write the title and the text of the post first');
    return { action: 'caption', title, content };
  }
  const spec = CONTENT_SHEETS[body?.which];
  if (!spec) throw new HttpError(400, 'Unknown sheet');
  if (op === 'list') return { action: 'list', which: body.which };
  if (op === 'create') {
    const values = cleanCells(spec, body.values, true);
    if (!String(values.Title || '').trim()) throw new HttpError(400, 'A title is needed');
    return { action: 'create', which: body.which, values };
  }
  if (op === 'update') {
    if (!Number.isInteger(body.row) || body.row < 2 || body.row > 2000) throw new HttpError(400, 'Invalid row');
    const changes = cleanCells(spec, body.changes, false);
    if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to save');
    if (typeof body.expectTitle !== 'string') throw new HttpError(400, 'Missing the title of the item');
    if (body.expectStatus !== undefined && typeof body.expectStatus !== 'string') throw new HttpError(400, 'Invalid status');
    return { action: 'update', which: body.which, row: body.row, expectTitle: body.expectTitle, expectStatus: body.expectStatus ?? null, changes };
  }
  throw new HttpError(400, 'Unknown action');
}

export async function callContent(request) {
  const key = webhookKey();
  if (!key) throw new HttpError(503, 'The content connection is not configured');
  let res;
  try {
    res = await fetch(WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key }, body: JSON.stringify(request), signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new HttpError(502, 'Could not reach the content service. Please try again.');
  }
  const payload = await res.json().catch(() => null);
  if (!payload) throw new HttpError(502, 'The content service sent an unreadable answer');
  if (!payload.success) throw new HttpError(409, payload.error || 'The content service refused this');
  return payload;
}

// The caller has already been checked as an admin.
export async function handleContent(body) {
  const request = validateContentRequest(body);
  const { write, route, ...answer } = await callContent(request);
  return { success: true, ...answer };
}
