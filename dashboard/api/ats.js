import {
  HttpError,
  assertSameOrigin,
  rateLimit,
  requireTeamMember,
  sendError
} from './_lib/server.js';
import { callData } from './_lib/orbitData.js';
import { OUTREACH_MAILBOX, emailMailboxOf, emailTableAllowed, restrictedScope } from '../src/lib/portalAccess.js';
import { prepareScopedRows, scopeOfReference, scopeRows } from '../src/lib/atsScope.js';
import { personOfMember } from '../src/lib/taskRules.js';

// The ATS sheet: every approved team member can read it, edit cells and add rows.
// Requests are checked here, then forwarded to the private n8n "Orbit ATS API" workflow, which
// writes to the Google Sheet first and then to the Orbit database (see vps-db/build-ats-api-workflow.js).
const WEBHOOK_URL = (process.env.ORBIT_ATS_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-ats';
// Trimmed: a pasted value often carries a trailing space or newline, which n8n would reject.
const WEBHOOK_KEY = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

// Website traffic (Google Analytics 4) for the Migration dashboard: asked from the n8n workflow "Orbit Google Analytics", which holds the Google service account.
// The GA4 property number is the only thing kept here (Vercel setting GA4_PROPERTY_ID).
const GA_WEBHOOK_URL = (process.env.ORBIT_GA_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-ga';
const GA_MAX_DAYS = 400;
const OUTREACH_SHEETS = new Set(Object.values(OUTREACH_MAILBOX).flatMap(box => box.sheets));
OUTREACH_SHEETS.add('email_summary');
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v; // 2026-02-31 is not a day

const MAX_CELL_CHARS = 50_000; // Google Sheets' own per-cell limit
const MAX_VIEW_CHARS = 100_000;
const MAX_COLUMNS = 200;
const MAX_APPEND_ROWS = 2000;
const MAX_DELETE_ROWS = 1000;
const MAX_APPEND_CHARS = 3_500_000; // stays under Vercel's 4.5 MB request limit

const isText = (v, max) => typeof v === 'string' && v.length <= max;

// Returns only the fields each action needs, plus the sheet (table) it is about, or throws a 400.
// Report tabs are private: they never leave the database. n8n also checks the sheet against its own list.
export function validateAtsRequest(body) {
  const request = validateAction(body);
  if (request.action === 'tables' || request.action === 'analytics') return request;
  const table = body?.table ?? 'ats';
  if (typeof table !== 'string' || !/^[a-z0-9_]{1,63}$/.test(table) || table.startsWith('report_')) {
    throw new HttpError(400, 'Unknown sheet');
  }
  return { ...request, table };
}

function validateAction(body) {
  const { action } = body || {};
  switch (action) {
    case 'tables':
    case 'load':
    case 'version':
      return { action };
    case 'analytics': {
      const { from, to } = body;
      if (!isDay(from) || !isDay(to) || to < from) throw new HttpError(400, 'Invalid dates');
      if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 >= GA_MAX_DAYS) throw new HttpError(400, `Pick at most ${GA_MAX_DAYS} days`);
      return { action, from, to, kind: body.kind === 'channels' ? 'channels' : 'overview' };
    }
    case 'update': {
      const { id, column, value, expected } = body;
      if (!Number.isInteger(id) || id < 2 || id > 10_000_000) throw new HttpError(400, 'Invalid row');
      if (!isText(column, 300) || !column) throw new HttpError(400, 'Invalid column');
      if (!isText(value, MAX_CELL_CHARS)) throw new HttpError(400, `A cell can hold at most ${MAX_CELL_CHARS} characters`);
      if (!isText(expected ?? '', MAX_CELL_CHARS)) throw new HttpError(400, 'Invalid previous value');
      return { action, id, column, value, expected: expected ?? '' };
    }
    case 'append': {
      // One row ({ values }) or many pasted rows ({ rows: [...] }), added to the sheet in one write.
      const rows = Array.isArray(body.rows) ? body.rows : [body.values];
      if (rows.length === 0 || rows.length > MAX_APPEND_ROWS) throw new HttpError(400, `Add between 1 and ${MAX_APPEND_ROWS} rows at a time`);
      if (JSON.stringify(rows).length > MAX_APPEND_CHARS) throw new HttpError(413, 'Too much data at once. Paste fewer rows.');
      rows.forEach((values, i) => {
        const where = rows.length > 1 ? ` (row ${i + 1})` : '';
        if (!values || typeof values !== 'object' || Array.isArray(values)) throw new HttpError(400, `Invalid row${where}`);
        const entries = Object.entries(values);
        if (entries.length > MAX_COLUMNS) throw new HttpError(400, `Too many columns${where}`);
        for (const [k, v] of entries) {
          if (!isText(k, 300) || !k) throw new HttpError(400, `Invalid column${where}`);
          if (!isText(v, MAX_CELL_CHARS)) throw new HttpError(400, `A cell can hold at most ${MAX_CELL_CHARS} characters${where}`);
        }
        if (!entries.some(([, v]) => v.trim())) throw new HttpError(400, `Fill in at least one field${where}`);
      });
      return { action, rows };
    }
    case 'delete': {
      const { ids } = body;
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_DELETE_ROWS) throw new HttpError(400, `Delete between 1 and ${MAX_DELETE_ROWS} rows at a time`);
      if (!ids.every(id => Number.isInteger(id) && id >= 2 && id <= 10_000_000)) throw new HttpError(400, 'Invalid row');
      return { action, ids };
    }
    case 'saveView': {
      const { view } = body;
      if (!view || typeof view !== 'object' || Array.isArray(view)) throw new HttpError(400, 'Invalid view');
      if (JSON.stringify(view).length > MAX_VIEW_CHARS) throw new HttpError(413, 'Saved view is too large');
      return { action, view };
    }
    default:
      throw new HttpError(400, 'Unknown action');
  }
}

// The website traffic of the period, or a clear message when Google Analytics is not connected yet.
export async function trafficReport({ from, to, kind }, member) {
  if (restrictedScope(member) === 'marketing') throw new HttpError(403, 'Website traffic is part of the Migration dashboard');
  const propertyId = (process.env.GA4_PROPERTY_ID || '').trim();
  if (!/^\d{5,15}$/.test(propertyId)) throw new HttpError(503, 'Google Analytics is not connected yet. Set GA4_PROPERTY_ID (the number of the GA4 property) in Vercel.');
  let upstream;
  try {
    upstream = await fetch(GA_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': WEBHOOK_KEY }, body: JSON.stringify({ propertyId, from, to, kind }), signal: AbortSignal.timeout(25_000) });
  } catch (netErr) {
    console.error('Google Analytics service unreachable:', netErr);
    throw new HttpError(502, 'Could not reach the Google Analytics service. Please try again.');
  }
  const payload = await upstream.json().catch(() => null);
  if (upstream.status === 404) throw new HttpError(503, 'Google Analytics is not connected yet. Publish the "Orbit Google Analytics" workflow in n8n.');
  if (upstream.status === 401 || upstream.status === 403) throw new HttpError(502, 'The Google Analytics service rejected the dashboard\'s key (it uses the same key as the ATS).');
  if (!upstream.ok || !payload?.success) {
    const why = String(payload?.message || payload?.error || '').replace(/\s+/g, ' ').slice(0, 200);
    console.error(`Google Analytics service error: HTTP ${upstream.status}`, why);
    throw new HttpError(502, `Google Analytics did not answer${why ? `: ${why}` : '. Check the Google credential in n8n and that the service account can read the property.'}`);
  }
  return payload;
}

// Rows a person adds to the ATS: only the sales team (Vivek, Deeksha, Harry) and admins add leads, the team from the Sales team portal. An admin may add to any sheet.
// Vivek (Marketing) and Deeksha and Harry (Migration) can only add rows of their own side: a blank Reference gets their side's default and a Reference of the other side is refused.
// A row they add is theirs: "Assigned To" is filled with their name (a different name typed by them is kept), which gives the lead to them.
export function scopeAppend(request, member) {
  // Email accounts (Rahul, Srikanth) work only in their own mailbox's contact sheets, and paste contacts into them.
  const mailbox = emailMailboxOf(member);
  if (request.action === 'delete' && member.role !== 'admin') throw new HttpError(403, 'Only an admin can delete rows');
  if (member.role === 'email_lead' && !mailbox && request.action !== 'tables') throw new HttpError(403, 'Not available');
  if (mailbox && !['tables', 'analytics'].includes(request.action)) {
    if (!emailTableAllowed(member, request.table, 'sheet')) throw new HttpError(403, 'This sheet is not part of your email dashboard');
    if (request.action === 'append' && !OUTREACH_MAILBOX[mailbox].addable.includes(request.table)) throw new HttpError(403, 'Contacts are added to the list sheets');
    return request;
  }
  if (mailbox && request.action !== 'tables') throw new HttpError(403, 'Not available');
  if (mailbox) return request;
  if (member.role !== 'admin' && OUTREACH_SHEETS.has(request.table)) throw new HttpError(403, 'This sheet is restricted to its mailbox');
  if (request.action !== 'append' || member.role === 'admin') return request;
  if (request.table !== 'ats') throw new HttpError(403, 'Only an admin can add rows to this sheet');
  const person = personOfMember(member);
  if (!person) throw new HttpError(403, 'Leads are added from the Sales team portal by the sales team');
  const scope = restrictedScope(member);
  let rows = request.rows;
  if (scope) {
    const prepared = prepareScopedRows(rows, scope);
    if (prepared.problem) throw new HttpError(400, prepared.problem);
    rows = prepared.rows;
  }
  rows = rows.map(r => (String(r['Assigned To'] ?? '').trim() ? r : { ...r, 'Assigned To': person }));
  return { ...request, rows };
}

export async function authorizeAtsUpdate(request, scope) {
  if (!scope || request.table !== 'ats' || request.action !== 'update') return;
  if (request.column === 'References' && scopeOfReference(request.value) !== scope) throw new HttpError(403, 'You cannot move this row to another ATS branch');
  const data = await callData({ op: 'query', request: {
    op: 'select', table: 'ats', columns: 'References', filters: [{ col: 'id', op: 'eq', value: request.id }], limit: 1
  } });
  const row = data?.rows?.[0];
  if (!row || scopeOfReference(row.References) !== scope) throw new HttpError(403, 'This row is outside your ATS branch');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req);
    rateLimit(`ats:${member.id}`, 120, 60_000);
    const request = scopeAppend(validateAtsRequest(req.body), member);
    const limit = restrictedScope(member);
    await authorizeAtsUpdate(request, limit);
    if (!WEBHOOK_KEY) throw new HttpError(500, 'The ATS sheet is not configured yet (ORBIT_ATS_WEBHOOK_KEY is missing).');
    if (request.action === 'analytics') return res.status(200).json(await trafficReport(request, member));

    let upstream;
    try {
      upstream = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': WEBHOOK_KEY },
        // The user comes from the verified session, never from the browser.
        body: JSON.stringify({ ...request, user: { id: member.id, email: member.email, name: member.name, atsScope: limit } }),
        signal: AbortSignal.timeout(25_000)
      });
    } catch (netErr) {
      console.error('ATS service unreachable:', netErr);
      throw new HttpError(502, 'Could not reach the ATS service. Please try again.');
    }

    const payload = await upstream.json().catch(() => null);
    // Vivek only gets Marketing rows, Deeksha and Harry only Migration rows (src/lib/portalAccess.js).
    if (request.action === 'tables' && Array.isArray(payload?.tables) && member.role !== 'admin') {
      payload.tables = payload.tables.filter(t => member.role === 'email_lead'
        ? emailTableAllowed(member, t.table_name, 'sheet') : !OUTREACH_SHEETS.has(t.table_name));
    }
    if (limit && request.action === 'load' && request.table === 'ats' && Array.isArray(payload?.rows)) payload.rows = scopeRows(payload.rows, limit);
    if (upstream.status === 409 && payload) {
      return res.status(409).json({ success: false, conflict: true, error: payload.error });
    }
    if (upstream.status === 400 && payload?.error) throw new HttpError(400, payload.error);
    if (upstream.status === 401 || upstream.status === 403) {
      console.error(`ATS service rejected the key (HTTP ${upstream.status})`);
      throw new HttpError(502, 'The ATS service rejected the dashboard\'s key. ORBIT_ATS_WEBHOOK_KEY in Vercel must match the "Orbit ATS key" credential in n8n.');
    }
    if (upstream.status === 404) {
      console.error('ATS webhook not found: is the "Orbit ATS API" workflow active in n8n?');
      throw new HttpError(502, 'The ATS service is switched off. Activate the "Orbit ATS API" workflow in n8n.');
    }
    if (!upstream.ok || !payload?.success) {
      console.error(`ATS service error (${request.action}): HTTP ${upstream.status}`, payload);
      const unsure = ['update', 'append', 'delete'].includes(request.action);
      throw new HttpError(502, unsure
        ? 'The change could not be confirmed. The sheet will refresh; check whether it was saved before trying again.'
        : 'The ATS service had a problem. Please try again.');
    }

    if (['update', 'append', 'delete'].includes(request.action)) {
      const detail = request.action === 'update' ? ` on row ${request.id} (${request.column})` : ` of ${(request.rows || request.ids).length} row(s)`;
      console.log(`Sheet ${request.table}: ${request.action} by ${member.email}${detail}`);
    }
    return res.status(200).json(payload);
  } catch (err) {
    return sendError(res, err);
  }
}
