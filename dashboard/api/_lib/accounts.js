// Logins an admin creates with hand-picked dashboards (role 'custom'). Reached through api/auth.js.
import { HttpError } from './errors.js';
import { callData } from './orbitData.js';
import { CUSTOM_ROLE, OUTREACH_OWNER_EMAIL, OUTREACH_OWNER_ID, accessKey, cleanAccess } from '../../src/lib/portalAccess.js';

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;
const query = (request) => callData({ op: 'query', request });
const parse = (value) => {
  try { return cleanAccess(JSON.parse(value)); } catch { return cleanAccess(null); }
};

export async function readAccess(id) {
  const data = await query({ op: 'select', table: 'app_settings', columns: 'value', filters: [{ col: 'key', op: 'eq', value: accessKey(id) }], limit: 1 });
  return parse(data?.rows?.[0]?.value);
}

const writeAccess = (id, access, admin) => query({ op: 'upsert', table: 'app_settings', onConflict: 'key', returning: false,
  values: { key: accessKey(id), value: JSON.stringify(access), description: `Dashboard access, set by ${admin.name}`, updated_at: new Date().toISOString() } });

function chosenAccess(body) {
  const access = cleanAccess(body.access);
  if (!access.portals.length) throw new HttpError(400, 'Choose at least one dashboard.');
  // Analytics reads every lead, so it would undo a Reference or Position limit.
  if (access.portals.includes('analytics') && (access.references.length || access.positions.length)) {
    throw new HttpError(400, 'Analytics shows every lead, so it cannot be combined with a Reference or Position limit.');
  }
  return access;
}

export async function createAccount(body, admin) {
  const email = String(body.email || '').trim().toLowerCase();
  const name = String(body.name || '').trim();
  const password = String(body.password || '');
  if (!name || name.length > 120 || email.length > 254 || !EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a name and a valid email address.');
  if (password.length < 8 || password.length > 200) throw new HttpError(400, 'Password must be at least 8 characters.');
  if (email === OUTREACH_OWNER_EMAIL) throw new HttpError(409, 'This email is reserved.');
  const fullAdmin = body.fullAdmin === true;
  const access = fullAdmin ? null : chosenAccess(body);
  let member;
  try {
    member = await callData({ op: 'auth_signup', email, name, password, role: fullAdmin ? 'admin' : CUSTOM_ROLE, branch: 'ats' });
  } catch (err) {
    if (/duplicate|already|unique/i.test(err.message)) throw new HttpError(409, 'An account with this email already exists.');
    throw err;
  }
  // The account stays pending (cannot sign in) until its access is saved.
  if (access) await writeAccess(member.id, access, admin);
  await query({ op: 'update', table: 'team_members', returning: false, filters: [{ col: 'id', op: 'eq', value: member.id }],
    values: { status: 'approved', is_active: true, approved_at: new Date().toISOString(), approved_by: admin.name } });
  return { id: member.id };
}

export async function listAccounts() {
  const data = await query({ op: 'select', table: 'team_members', columns: 'id,name,email,status', filters: [{ col: 'role', op: 'eq', value: CUSTOM_ROLE }, { col: 'id', op: 'neq', value: OUTREACH_OWNER_ID }], order: [{ col: 'created_at', ascending: true }], limit: 500 });
  const members = data?.rows || [];
  if (!members.length) return [];
  const saved = await query({ op: 'select', table: 'app_settings', columns: 'key,value', filters: [{ col: 'key', op: 'in', value: members.map(m => accessKey(m.id)) }], limit: 500 });
  const byKey = new Map((saved?.rows || []).map(r => [r.key, r.value]));
  return members.map(m => ({ ...m, access: parse(byKey.get(accessKey(m.id))) }));
}

export async function setAccess(body, admin) {
  if (body.id === OUTREACH_OWNER_ID) throw new HttpError(404, 'That login was not found.');
  const access = chosenAccess(body);
  const data = await query({ op: 'select', table: 'team_members', columns: 'id,role', filters: [{ col: 'id', op: 'eq', value: String(body.id || '') }], limit: 1 });
  const member = data?.rows?.[0];
  if (member?.role !== CUSTOM_ROLE) throw new HttpError(404, 'That login was not found.');
  await writeAccess(member.id, access, admin);
}
