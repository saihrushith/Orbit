// Content Studio stores posts and blogs in content_items. Picture previews (Drive) and AI captions use the n8n Content Studio API.
import { CONTENT_SHEETS, MAX_CELL, approvedPromotionLine } from '../../src/lib/contentSpec.js';
import { toColumns, toRow } from '../../src/lib/contentRows.js';
import { directRequest, usesDirectDatabase } from './directDatabase.js';
import { HttpError } from './errors.js';

const DB_URL = (process.env.ORBIT_CONTENT_DB_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-content-db';
const STUDIO_URL = (process.env.ORBIT_CONTENT_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-content';
const IDEAS_URL = (process.env.ORBIT_CONTENT_IDEAS_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-content-ideas';
const TITLES_URL = (process.env.ORBIT_CONTENT_TITLES_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-content-titles';
const webhookKey = () => (process.env.ORBIT_DATA_WEBHOOK_KEY || process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();
const KIND = { social: 'post', blogs: 'blog' };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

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
const isId = (v) => Number.isInteger(v) && v >= 1;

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
  if (op === 'approve') {
    if (!isId(body.row)) throw new HttpError(400, 'Invalid item');
    const t = typeof body.postAt === 'string' ? Date.parse(body.postAt) : NaN;
    if (Number.isNaN(t)) throw new HttpError(400, 'Pick a date and time');
    if (t < Date.now() - 60_000) throw new HttpError(400, 'Pick a date and time that has not passed');
    return { action: 'approve', id: body.row, post_at: new Date(t).toISOString() };
  }
  if (op === 'reject') {
    if (!isId(body.row)) throw new HttpError(400, 'Invalid item');
    return { action: 'reject', id: body.row };
  }
  if (op === 'fromTitles') {
    const titles = Array.isArray(body.titles) ? body.titles.map(t => (typeof t === 'string' ? t.trim() : '')).filter(Boolean) : [];
    if (!titles.length || titles.length > 10) throw new HttpError(400, 'Give between 1 and 10 titles');
    if (titles.some(t => t.length < 3 || t.length > 200)) throw new HttpError(400, 'Each title needs 3 to 200 characters');
    const kinds = Array.isArray(body.kinds) ? [...new Set(body.kinds)] : [];
    if (!kinds.length || kinds.some(k => !['post', 'blog'].includes(k))) throw new HttpError(400, 'Choose post, blog or both');
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    if (notes.length > 1000) throw new HttpError(400, 'The notes are too long');
    const promotions = notes.split(/\r?\n/).filter(line => /^Approved promotion:/i.test(line.trim()));
    if (promotions.length) {
      const fields = promotions[0].trim().slice('Approved promotion:'.length).split('|').map(field => field.trim());
      const [discount, service, expires, terms, keyword] = fields;
      const valid = fields.length === 5 && approvedPromotionLine({ discount, service, expires, terms, keyword });
      if (promotions.length !== 1 || !valid || Date.parse(expires) <= Date.now() || titles.length !== 1 || !kinds.includes('post')) {
        throw new HttpError(400, 'An approved promotion needs current terms and exactly one social title');
      }
    }
    return { action: 'fromTitles', titles, kinds, notes };
  }
  if (op === 'ideas') {
    if (body.kind !== undefined && !['post', 'blog'].includes(body.kind)) throw new HttpError(400, 'Unknown kind');
    return { action: 'ideas', kind: body.kind || 'both' };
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
    if (!isId(body.row)) throw new HttpError(400, 'Invalid item');
    const changes = cleanCells(spec, body.changes, false);
    if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to save');
    if (body.expectStatus !== undefined && typeof body.expectStatus !== 'string') throw new HttpError(400, 'Invalid status');
    return { action: 'update', which: body.which, row: body.row, expectStatus: body.expectStatus ?? null, changes };
  }
  throw new HttpError(400, 'Unknown action');
}

async function post(url, request, what, startOnly = false) {
  const key = webhookKey();
  if (!key) throw new HttpError(503, 'The content connection is not configured');
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key }, body: JSON.stringify(request), signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new HttpError(502, `Could not reach ${what}. Please try again.`);
  }
  // The idea generator answers "Workflow got started." at once, so for it any good HTTP answer means it began.
  if (startOnly) {
    if (!res.ok) throw new HttpError(502, `${what} did not start. Please try again.`);
    return { success: true };
  }
  const payload = await res.json().catch(() => null);
  if (!payload) throw new HttpError(502, `${what} sent an unreadable answer`);
  if (!payload.success) throw new HttpError(409, payload.error || `${what} refused this`);
  return payload;
}
export const callContent = (request) => post(STUDIO_URL, request, 'the content service');
async function callDb(request) {
  if (!usesDirectDatabase()) return post(DB_URL, request, 'the content database');
  let res;
  try {
    res = await directRequest('content', request);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, 'Could not reach the content database. Please try again.');
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    throw new HttpError([400, 409].includes(res.status) ? res.status : 502, payload?.error || 'The content database could not confirm the request.');
  }
  return payload;
}

export async function handleContent(body) {
  const request = validateContentRequest(body);
  const { action } = request;
  if (action === 'image' || action === 'caption') { const { write, route, ...answer } = await callContent(request); return { success: true, ...answer }; }
  if (action === 'ideas') {
    // Ask the idea generator to make a fresh batch now (it answers at once and works in the background).
    await post(IDEAS_URL, { action: 'generate', kind: request.kind }, 'the idea generator', true);
    return { success: true };
  }
  if (action === 'fromTitles') {
    // The writer answers at once and works in the background: posts appear in about a minute, blogs when the blog writer has finished them.
    await post(TITLES_URL, { titles: request.titles, kinds: request.kinds, notes: request.notes }, 'the content writer', true);
    return { success: true };
  }
  if (action === 'approve') { await callDb(request); return { success: true }; }
  if (action === 'reject') { await callDb(request); return { success: true }; }
  if (action === 'list') {
    const out = await callDb({ action: 'list', kind: KIND[request.which] });
    return { success: true, rows: (out.rows || []).map(toRow) };
  }
  const kind = KIND[request.which];
  if (action === 'create') {
    const cols = toColumns(request.values, kind);
    await callDb({ action: 'create', kind, values: { ...cols, stage: 'active', status: cols.status ?? (kind === 'blog' ? 'New' : ''), source: undefined } });
    return { success: true };
  }
  await callDb({ action: 'update', id: request.row, changes: toColumns(request.changes, kind), expectStatus: request.expectStatus });
  return { success: true };
}
