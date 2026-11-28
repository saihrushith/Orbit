import { createHash, randomBytes } from 'node:crypto';
import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';

// Call and WhatsApp activity tracking.
//   Admins (team session): register a phone/browser for a salesperson (gives a one-time token), list/revoke devices, read the report.
//   Devices (Bearer device token, no session): send events. Only metadata is accepted: number, direction, time, duration. Never message text.
// The extension sends the text of WhatsApp messages too (professional work chats, admins only), capped at 1000 characters.
// Events from the Android app and the Chrome extension arrive from other origins, so `ingest` answers CORS; it is protected by the token.
const KINDS = ['call', 'whatsapp_call', 'whatsapp_message'];
const MAX_BATCH = 500;
const MAX_REPORT_ROWS = 20_000;
const MAX_REPORT_BYTES = 3_800_000; // leave room under Vercel’s response limit
const REPORT_PAGE = 5000;
const MAX_RANGE_DAYS = 93;
const IST_MS = 19_800_000;
const hash = (token) => createHash('sha256').update(token).digest('hex');
const isDay = (day) => {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
};
const label = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null);

export function validateAdminRequest(body) {
  const { action } = body || {};
  if (action === 'register') {
    const name = label(body.name);
    if (!name) throw new HttpError(400, 'Enter the salesperson name');
    if (!['android', 'extension'].includes(body.kind)) throw new HttpError(400, 'Choose Android app or Chrome extension');
    return { action, name, kind: body.kind };
  }
  if (action === 'devices') return { action };
  if (action === 'revoke') {
    if (!Number.isInteger(body.id) || body.id < 1) throw new HttpError(400, 'Invalid device');
    return { action, id: body.id };
  }
  if (action === 'report') {
    if (!isDay(body.from) || !isDay(body.to) || body.to < body.from) throw new HttpError(400, 'Invalid days');
    if ((Date.parse(`${body.to}T00:00:00Z`) - Date.parse(`${body.from}T00:00:00Z`)) / 86_400_000 >= MAX_RANGE_DAYS) throw new HttpError(400, `Pick at most ${MAX_RANGE_DAYS} days`);
    return { action, from: body.from, to: body.to };
  }
  throw new HttpError(400, 'Unknown action');
}

// One event from a device -> a clean row, or null when it must be dropped (wrong line, bad data).
// line = the SIM / WhatsApp the event happened on; only the one the salesperson chose as work is kept.
export function cleanEvent(e, device, now = Date.now()) {
  if (!e || typeof e !== 'object') return null;
  if (!KINDS.includes(e.kind) || !['in', 'out'].includes(e.direction)) return null;
  const phone = String(e.phone ?? '').trim();
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) return null;
  const startedAt = Date.parse(e.startedAt);
  if (!Number.isFinite(startedAt) || startedAt < now - 40 * 86_400_000 || startedAt > now + 86_400_000) return null;
  const duration = Number.isInteger(e.durationSec) ? e.durationSec : 0;
  if (duration < 0 || duration > 86_400) return null;
  const work = e.kind === 'call' ? device.work_sim : device.work_whatsapp;
  if (work && label(e.line) !== work) return null;
  return {
    device_id: device.id, person_name: device.person_name, kind: e.kind, direction: e.direction, phone: phone.slice(0, 30),
    phone9: digits.slice(-9), started_at: new Date(startedAt).toISOString(), duration_sec: e.kind === 'whatsapp_message' ? 0 : duration,
    missed: e.kind !== 'whatsapp_message' && e.missed === true,
    body: e.kind === 'whatsapp_message' && typeof e.body === 'string' && e.body.trim() ? e.body.trim().slice(0, 1000) : null
  };
}

// [start, end) of a run of IST days as ISO times
export function istRange(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`) - IST_MS;
  return { from: new Date(start).toISOString(), to: new Date(Date.parse(`${to}T00:00:00Z`) - IST_MS + 86_400_000).toISOString() };
}

async function ingest(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token.length < 32) throw new HttpError(401, 'Unknown device');
  const found = await callData({ op: 'query', request: { op: 'select', table: 'track_devices', columns: 'id,person_name,work_sim,work_whatsapp,revoked',
    filters: [{ col: 'token_hash', op: 'eq', value: hash(token) }], limit: 1 } });
  const device = found?.rows?.[0];
  if (!device || device.revoked) throw new HttpError(401, 'Unknown device');
  rateLimit(`track:${device.id}`, 120, 60_000);

  const body = req.body || {};
  const events = Array.isArray(body.events) ? body.events : [];
  if (events.length > MAX_BATCH) throw new HttpError(400, `Send at most ${MAX_BATCH} events at a time`);
  const update = { last_seen_at: new Date().toISOString() };
  const sim = label(body.workSim), wa = label(body.workWhatsapp);
  if (sim !== null) { update.work_sim = sim; device.work_sim = sim; }
  if (wa !== null) { update.work_whatsapp = wa; device.work_whatsapp = wa; }
  await callData({ op: 'query', request: { op: 'update', table: 'track_devices', values: update, returning: false, filters: [{ col: 'id', op: 'eq', value: device.id }] } });

  const rows = events.map(e => cleanEvent(e, device)).filter(Boolean);
  if (rows.length) {
    await callData({ op: 'query', request: { op: 'upsert', table: 'track_events', values: rows, onConflict: 'device_id,kind,started_at,phone9', ignoreDuplicates: true, returning: false } });
  }
  return { success: true, accepted: rows.length, dropped: events.length - rows.length };
}

async function admin(req) {
  assertSameOrigin(req);
  const { member } = await requireTeamMember(req);
  if (member.role !== 'admin') throw new HttpError(403, 'Only an admin can see this');
  rateLimit(`track-admin:${member.id}`, 60, 60_000);
  const request = validateAdminRequest(req.body);

  if (request.action === 'register') {
    const token = randomBytes(24).toString('hex');
    await callData({ op: 'query', request: { op: 'insert', table: 'track_devices', returning: false, values: { person_name: request.name, kind: request.kind, token_hash: hash(token) } } });
    return { success: true, token }; // shown once; only its hash is stored
  }
  if (request.action === 'devices') {
    const data = await callData({ op: 'query', request: { op: 'select', table: 'track_devices', columns: 'id,created_at,person_name,kind,work_sim,work_whatsapp,last_seen_at,revoked', order: [{ col: 'created_at', ascending: false }], limit: 500 } });
    return { success: true, devices: data?.rows || [] };
  }
  if (request.action === 'revoke') {
    await callData({ op: 'query', request: { op: 'update', table: 'track_devices', values: { revoked: true }, returning: false, filters: [{ col: 'id', op: 'eq', value: request.id }] } });
    return { success: true };
  }
  return readTrackReport(request.from, request.to);
}

export async function readTrackReport(from, to) {
  const range = istRange(from, to);
  const filters = [{ col: 'started_at', op: 'gte', value: range.from }, { col: 'started_at', op: 'lt', value: range.to }];
  const newest = await callData({ op: 'query', request: { op: 'select', table: 'track_events', columns: 'id',
    filters, order: [{ col: 'id', ascending: false }], limit: 1 } });
  const lastId = newest?.rows?.[0]?.id;
  const events = [];
  let bytes = 0;
  if (lastId == null) return { success: true, events, truncated: false };
  filters.push({ col: 'id', op: 'lte', value: lastId });
  const order = [{ col: 'started_at', ascending: true }, { col: 'id', ascending: true }];
  for (let offset = 0; offset < MAX_REPORT_ROWS; offset += REPORT_PAGE) {
    const data = await callData({ op: 'query', request: { op: 'select', table: 'track_events',
      columns: 'person_name,kind,direction,phone,phone9,started_at,duration_sec,missed,body',
      filters, order, offset, limit: REPORT_PAGE } });
    const page = data?.rows || [];
    for (const event of page) {
      bytes += Buffer.byteLength(JSON.stringify(event)) + 1;
      if (bytes > MAX_REPORT_BYTES) return { success: true, events, truncated: true };
      events.push(event);
    }
    if (page.length < REPORT_PAGE) return { success: true, events, truncated: false };
  }
  const extra = await callData({ op: 'query', request: { op: 'select', table: 'track_events', columns: 'id',
    filters, order, offset: MAX_REPORT_ROWS, limit: 1 } });
  return { success: true, events, truncated: Boolean(extra?.rows?.length) };
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const fromDevice = req.body?.action === 'ingest';
  try {
    if (fromDevice) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.status(200).json(await ingest(req));
    }
    return res.status(200).json(await admin(req));
  } catch (err) {
    if (fromDevice) res.setHeader('Access-Control-Allow-Origin', '*');
    return sendError(res, err);
  }
}
