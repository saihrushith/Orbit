import { HttpError, assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';

// Saved filters: every person keeps their own named filters per screen ("scope"). The person always comes from the session,
// never from the browser, so nobody can read or change another person's filters.
//   list    { scope }               -> { filters: [{ name, value }] }
//   save    { scope, name, value }  -> saves (or replaces) the filter with that name
//   remove  { scope, name }
const MAX_PER_SCOPE = 30;
const MAX_VALUE_BYTES = 20_000;

export function validateFilterRequest(body) {
  const { action, scope } = body || {};
  if (typeof scope !== 'string' || !/^[a-z0-9:_-]{1,60}$/i.test(scope)) throw new HttpError(400, 'Unknown screen');
  if (action === 'list') return { action, scope };
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 60) throw new HttpError(400, 'Give the filter a name (up to 60 characters)');
  if (action === 'remove') return { action, scope, name };
  if (action === 'save') {
    const { value } = body;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Invalid filter');
    if (JSON.stringify(value).length > MAX_VALUE_BYTES) throw new HttpError(400, 'This filter is too large to save');
    return { action, scope, name, value };
  }
  throw new HttpError(400, 'Unknown action');
}

const mine = (member, scope) => [{ col: 'user_id', op: 'eq', value: String(member.id) }, { col: 'scope', op: 'eq', value: scope }];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, undefined, { allowCustom: true });
    rateLimit(`filters:${member.id}`, 120, 60_000);
    const request = validateFilterRequest(req.body);
    const query = (r) => callData({ op: 'query', request: r });

    if (request.action === 'list') {
      const data = await query({ op: 'select', table: 'saved_filters', columns: ['name', 'value'], filters: mine(member, request.scope), order: [{ col: 'name', ascending: true }], limit: MAX_PER_SCOPE });
      return res.status(200).json({ success: true, filters: data?.rows || [] });
    }
    if (request.action === 'remove') {
      await query({ op: 'delete', table: 'saved_filters', returning: false, filters: [...mine(member, request.scope), { col: 'name', op: 'eq', value: request.name }] });
      return res.status(200).json({ success: true });
    }
    const existing = await query({ op: 'select', table: 'saved_filters', columns: ['name'], filters: mine(member, request.scope), limit: MAX_PER_SCOPE + 1 });
    const names = (existing?.rows || []).map(r => r.name);
    if (!names.includes(request.name) && names.length >= MAX_PER_SCOPE) throw new HttpError(400, `You can keep up to ${MAX_PER_SCOPE} saved filters on this screen. Delete one first.`);
    await query({ op: 'upsert', table: 'saved_filters', returning: false, onConflict: 'user_id,scope,name',
      values: { user_id: String(member.id), scope: request.scope, name: request.name, value: request.value, updated_at: new Date().toISOString() } });
    return res.status(200).json({ success: true });
  } catch (err) {
    return sendError(res, err);
  }
}
