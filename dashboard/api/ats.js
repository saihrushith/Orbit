import { directRequest } from './_lib/directDatabase.js';
import { fetchAts } from './_lib/atsTransport.js';
import { usesDirectDatabase } from './_lib/directDatabase.js';
import {
  HttpError,
  assertSameOrigin,
  rateLimit,
  requireTeamMember,
  sendError
} from './_lib/server.js';
import { OUTREACH_MAILBOX, canAddAtsRows, customRows, prepareCustomRows, emailAddableTables, emailMailboxOf, emailTableAllowed, grantedMailboxes, hasAtsPortal, hasPortal, isCustom, isSectorTable, restrictedScope } from '../src/lib/portalAccess.js';
import { callData } from './_lib/orbitData.js';
import { prepareScopedRows, scopeRows } from '../src/lib/atsScope.js';
import { LEAD_STATUS_COLUMN, LEAD_STATUSES } from '../src/lib/leadStage.js';
import handleCrm from './_lib/crm.js';
import handleLeadStatus from './_lib/lead-status.js';
import handleRecruiterDemo from './_lib/recruiterDemo.js';
import { personOfMember } from '../src/lib/taskRules.js';

// The ATS sheet: every approved team member can read it, edit cells and add rows.
// The selected ATS transport uses the same planners for Postgres and Sheet-first tabs.
// Trimmed: a pasted value often carries a trailing space or newline, which n8n would reject.
const WEBHOOK_KEY = (process.env.ORBIT_ATS_WEBHOOK_KEY || '').trim();

// Website traffic (Google Analytics 4) for the Migration dashboard: asked from the n8n workflow "Orbit Google Analytics", which holds the Google service account.
// The GA4 property number is the only thing kept here (Vercel setting GA4_PROPERTY_ID).
const GA_WEBHOOK_URL = (process.env.ORBIT_GA_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-ga';
const GA_MAX_DAYS = 400;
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
  if (request.action === 'tables' && ['maria', 'sales'].includes(body.outreach)) return { ...request, outreach: body.outreach };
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
  if (mailbox && !['tables', 'analytics'].includes(request.action)) {
    if (!emailTableAllowed(member, request.table, 'sheet')) throw new HttpError(403, 'This sheet is not part of your email dashboard');
    if (request.action === 'append' && !emailAddableTables(member).includes(request.table) && !isSectorTable(mailbox, request.table)) throw new HttpError(403, 'Contacts are added to the list sheets');
    if (request.action === 'delete') throw new HttpError(403, 'Only an admin can delete rows');
    return request;
  }
  if (mailbox && request.action !== 'tables') throw new HttpError(403, 'Not available');
  if (mailbox) return request;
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

// Which columns decide who sees a row or whose task it is: a custom login cannot change them.
const LOCKED_FOR_CUSTOM = ['References', 'Position', 'Assigned To'];

// A custom login (Admin > Team > Logins): the ATS rows its grants cover (view and edit cells; add rows only with "Can add rows"; no deleting),
// and the contact sheets of the mailboxes it was given.
export async function checkCustom(request, member) {
  const refuse = (why = 'This is not part of your access') => { throw new HttpError(403, why); };
  if (request.action === 'tables') return request;
  if (request.action === 'analytics') return hasPortal(member, 'analytics') ? request : refuse();
  if (request.table === 'ats') {
    const reading = request.action === 'load' || request.action === 'version';
    if (reading && (hasAtsPortal(member) || hasPortal(member, 'analytics'))) return request;
    if (!hasAtsPortal(member)) refuse();
    if (request.action === 'saveView') return request;
    if (request.action === 'append') {
      if (!canAddAtsRows(member)) refuse('Your login can view and edit leads, not add them. Ask an admin to tick "Can add rows".');
      const prepared = prepareCustomRows(request.rows, member);
      if (prepared.problem) throw new HttpError(400, prepared.problem);
      return { ...request, rows: prepared.rows };
    }
    if (request.action !== 'update') refuse('Your login can view and edit leads, not delete them');
    if (LOCKED_FOR_CUSTOM.includes(request.column)) refuse(`Only an admin can change ${request.column}`);
    const data = await callData({ op: 'query', request: { op: 'select', table: 'ats', columns: 'id,References,Position', filters: [{ col: 'id', op: 'eq', value: request.id }], limit: 1 } });
    if (!customRows(data?.rows, member).length) refuse('This lead is not part of your access');
    return request;
  }
  const box = grantedMailboxes(member).find(name => OUTREACH_MAILBOX[name].sheets.includes(request.table) || isSectorTable(name, request.table));
  if (!box) refuse();
  if (request.action === 'delete') refuse('Only an admin can delete rows');
  if (request.action === 'append' && !emailAddableTables(member).includes(request.table) && !isSectorTable(box, request.table)) refuse('Contacts are added to the list sheets');
  return request;
}

export default async function handler(req, res) {
  if (req.method === 'GET' && req.query?.state) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.status(200).send(`<!doctype html><title>Orbit Google sign-in</title><p>Return to Orbit to check your connection.</p><script>
    const q=new URLSearchParams(location.search);
    history.replaceState({},'',location.pathname);
    const channel=new BroadcastChannel('orbit-google-'+q.get('state'));
    channel.postMessage({code:q.get('code'),state:q.get('state')});
    setTimeout(()=>window.close(),500);
    </script>`);
  }
  if (req.body?.action === 'recruiterDemo') return handleRecruiterDemo(req, res);
  if (req.body?.action === 'crm') return handleCrm(req, res);
  if (req.body?.action === 'leadStatus') return handleLeadStatus(req, res, { ...req.body, action: req.body.operation });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, undefined, { allowCustom: true });
    rateLimit(`ats:${member.id}`, 120, 60_000);
    if (req.body?.action === 'database') {
      if (member.recruiterDemo || member.role !== 'admin') throw new HttpError(403, 'Only administrators can manage database connections.');
      const { op, config, id, enabled, doc, token } = req.body;
      res.setHeader('Cache-Control','no-store');
      const credentials = op === 'googleTest' || op === 'googleSave' || op === 'driveSetup';
      if (credentials) {
        rateLimit('google-key:' + member.id, 12, 60_000);
        res.setHeader('Cache-Control', 'no-store');
      }
      const body = credentials ? { op, doc, raw: req.body.raw, property: req.body.property, actor: member.id }
        : { op, config, id, enabled, doc, token, actor: member.id };
      const response = await directRequest('studio/database', body);
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new HttpError(response.status === 400 ? 400 : 502,
        result?.error || 'The database connection is unavailable.');
      return res.status(200).json(result);
    }
    const validated = validateAtsRequest(req.body);
    const request = isCustom(member) ? await checkCustom(validated, member) : scopeAppend(validated, member);
    const updatesLeadStatus = request.table === 'ats' && request.action === 'update' && request.column === LEAD_STATUS_COLUMN;
    if (updatesLeadStatus && member.role !== 'admin') throw new HttpError(403, 'Only an admin can change Lead Status.');
    if (updatesLeadStatus && !LEAD_STATUSES.includes(request.value)) throw new HttpError(400, 'Choose a valid Lead Status.');
    if (request.table === 'ats' && request.action === 'append' && request.rows.some(row => String(row[LEAD_STATUS_COLUMN] || '').trim())) {
      throw new HttpError(400, 'Add the lead first, then set its Lead Status.');
    }
    if (request.action === 'analytics') return res.status(200).json(await trafficReport(request, member));

    let upstream;
    try {
      if (request.outreach && ((emailMailboxOf(member) && emailMailboxOf(member) !== request.outreach) ||
          (isCustom(member) && !grantedMailboxes(member).includes(request.outreach)))) {
        throw new HttpError(403, 'This mailbox is not part of your access');
      }
      upstream = await fetchAts(member, request);
    } catch (netErr) {
      if (netErr instanceof HttpError) throw netErr;
      console.error('ATS service unreachable:', netErr);
      throw new HttpError(502, 'Could not reach the ATS service. Please try again.');
    }

    const payload = await upstream.json().catch(() => null);
    // Vivek only gets Marketing rows, Deeksha and Harry only Migration rows (src/lib/portalAccess.js).
    const limit = restrictedScope(member);
    if (limit && request.action === 'load' && request.table === 'ats' && Array.isArray(payload?.rows)) payload.rows = scopeRows(payload.rows, limit);
    // A custom login only gets the rows it was given; Analytics reports read them all.
    if (isCustom(member) && request.action === 'load' && request.table === 'ats' && !hasPortal(member, 'analytics') && Array.isArray(payload?.rows)) {
      payload.rows = customRows(payload.rows, member);
    }
    if (upstream.status === 409 && payload) {
      return res.status(409).json({ success: false, conflict: true, error: payload.error });
    }
    if (upstream.status === 400 && payload?.error) throw new HttpError(400, payload.error);
    if (usesDirectDatabase() && [401, 403, 404].includes(upstream.status)) throw new HttpError(502, 'Could not reach the configured ATS database service.');
    if (usesDirectDatabase() && upstream.status === 503) throw new HttpError(503, payload?.error || 'The ATS database service is unavailable.');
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
