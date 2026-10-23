// Body of the "Prepare" Code node in the n8n "Orbit Data API" workflow. `buildQuery` comes from query.js (inlined by build.js).
// Input: the webhook body. Output: { sql } for the Postgres node, or { error } to be sent back.
const sqlUq = (s, quote) => {
  const str = String(s);
  const doubled = str.split(quote).join(quote + quote);
  if (!/[$\\]/.test(str)) return quote + doubled + quote;
  return 'U&' + quote + doubled.replace(/\\/g, '\\\\').replace(/\$/g, '\\0024') + quote;
};
const sqlLit = (s) => sqlUq(s, "'");
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const text = (v, max = 500) => { if (typeof v !== 'string' || !v.length || v.length > max) bad('Invalid input'); return v; };
const uuid = (v) => { if (typeof v !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) bad('Invalid id'); return v; };
const int = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 100000) bad('Invalid number'); return n; };

function statement(b) {
  switch (b.op) {
    case 'query': return 'SELECT public.orbit_exec(' + sqlLit(buildQuery(b.request)) + ') AS result';
    case 'claim_followup': return 'SELECT public.claim_auto_followup(' + sqlLit(uuid(b.conversationId)) + '::uuid, ' + int(b.gapHours) + ', ' + int(b.windowHours) + ') AS result';
    case 'auth_verify': return 'SELECT public.orbit_auth_verify(' + sqlLit(text(b.email, 254)) + ', ' + sqlLit(text(b.password, 200)) + ') AS result';
    case 'auth_signup': return 'SELECT public.orbit_auth_signup(' + [text(b.email, 254), text(b.name, 120), text(b.password, 200), text(b.role, 20), text(b.branch, 30)].map(sqlLit).join(', ') + ') AS result';
    case 'auth_change_password': return 'SELECT public.orbit_auth_change_password(' + sqlLit(uuid(b.id)) + '::uuid, ' + sqlLit(text(b.oldPassword, 200)) + ', ' + sqlLit(text(b.newPassword, 200)) + ') AS result';
    case 'auth_use_setup_code': return 'SELECT public.orbit_auth_use_setup_code(' + [text(b.email, 254), text(b.code, 100), text(b.newPassword, 200)].map(sqlLit).join(', ') + ') AS result';
    case 'touch': return 'UPDATE public.team_members SET last_active_at = now() WHERE id = ' + sqlLit(uuid(b.id)) + '::uuid RETURNING true AS result';
    default: return bad('Unknown operation');
  }
}

let body = $input.first().json.body;
if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
try {
  if (!body || typeof body !== 'object') bad('Invalid request');
  return [{ json: { sql: statement(body) } }];
} catch (e) {
  return [{ json: { sql: 'SELECT NULL::jsonb AS result WHERE false', error: e.message || 'Invalid request', status: e.status || 400 } }];
}
