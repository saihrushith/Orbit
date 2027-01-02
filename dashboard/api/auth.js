// Sign-in for the dashboard: checks the password in Orbit DB (bcrypt, never leaves the database) and hands back a
// signed session token. Replaces the old hosted login service.
import { HttpError } from './_lib/errors.js';
import { assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { callData } from './_lib/orbitData.js';
import { verifySalesforceLogin } from './_lib/salesforceEnquiries.js';
import { SESSION_SECONDS, issueToken } from './_lib/session.js';
import { createAccount, listAccounts, readAccess, setAccess } from './_lib/accounts.js';
import { isCustom, isOutreachOwner, OUTREACH_OWNER_EMAIL } from '../src/lib/portalAccess.js';

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;
// A new account's role follows the branch it signs up for (admins promote people afterwards).
const ROLE_FOR_BRANCH = { recruitment: 'sales', migration: 'sales', email_marketing: 'email_lead', ats: 'ats' };

const text = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

const publicMember = (m) => ({ id: m.id, email: m.email, name: m.name, role: m.role, branch: m.branch, status: m.status, is_active: m.is_active, ...(isCustom(m) ? { access: m.access } : {}) });
const session = (member) => ({ access_token: issueToken(member), expires_in: SESSION_SECONDS, user: publicMember(member) });

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  try {
    assertSameOrigin(req);
    const { action } = req.body || {};
    const body = req.body || {};

    if (action === 'login') {
      const email = text(body.email, 254)?.trim().toLowerCase();
      const password = text(body.password, 200);
      if (!email || !password) throw new HttpError(400, 'Please enter your email address and password.');
      rateLimit(`login:${clientIp(req)}`, 30, 60_000);
      rateLimit(`login:${email}`, 8, 60_000);
      const member = await callData({ op: 'auth_verify', email, password })
        || (['salesforce', 'gateway'].includes(body.portal) ? await verifySalesforceLogin(email, password) : null);
      if (!member) return res.status(401).json({ success: false, code: 'invalid_credentials', error: 'Invalid email or password.' });
      if (isCustom(member) && !isOutreachOwner(member)) member.access = await readAccess(member.id);
      return res.status(200).json({ success: true, session: session(member) });
    }

    if (action === 'signup') {
      const email = text(body.email, 254)?.trim().toLowerCase();
      const name = text(body.name, 120)?.trim();
      const password = text(body.password, 200);
      if (!email || !EMAIL_RE.test(email) || !name || !password) throw new HttpError(400, 'Full Name, Email ID, and Password are all required.');
      if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
      if (email === OUTREACH_OWNER_EMAIL) throw new HttpError(409, 'This email is reserved.');
      rateLimit(`signup:${clientIp(req)}`, 5, 60 * 60_000);
      const branch = ['migration', 'email_marketing', 'ats'].includes(body.branch) ? body.branch : 'recruitment';
      try {
        const member = await callData({ op: 'auth_signup', email, name, password, role: ROLE_FOR_BRANCH[branch], branch });
        return res.status(200).json({ success: true, user: publicMember(member) });
      } catch (err) {
        if (/duplicate|already|unique/i.test(err.message)) throw new HttpError(409, 'An account with this email already exists.');
        throw err;
      }
    }

    if (action === 'setup') {
      // First-time password for an existing account, with the one-time code an admin gave out.
      const email = text(body.email, 254)?.trim().toLowerCase();
      const code = text(body.code, 100);
      const password = text(body.password, 200);
      if (!email || !code || !password) throw new HttpError(400, 'Email, setup code and a new password are required.');
      if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
      rateLimit(`setup:${clientIp(req)}`, 10, 60 * 60_000);
      const ok = await callData({ op: 'auth_use_setup_code', email, code, newPassword: password });
      if (!ok) throw new HttpError(400, 'That setup code is not valid or has expired.');
      return res.status(200).json({ success: true });
    }

    // everything below needs a signed-in member
    const { member } = await requireTeamMember(req, undefined, { allowSalesforceOnly: true, allowCustom: true });
    if (action === 'refresh') return res.status(200).json({ success: true, session: session(member) });
    if (action === 'touch') {
      await callData({ op: 'touch', id: member.id });
      return res.status(200).json({ success: true });
    }
    if (action === 'changePassword') {
      const oldPassword = text(body.oldPassword, 200);
      const newPassword = text(body.newPassword, 200);
      if (!oldPassword || !newPassword) throw new HttpError(400, 'Enter your current and new password.');
      if (newPassword.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
      rateLimit(`pw:${member.id}`, 5, 60_000);
      const ok = await callData({ op: 'auth_change_password', id: member.id, oldPassword, newPassword });
      if (!ok) throw new HttpError(400, 'Your current password is not correct.');
      return res.status(200).json({ success: true });
    }
    if (['createAccount', 'listAccounts', 'setAccess'].includes(action)) {
      if (member.role !== 'admin') throw new HttpError(403, 'Only an admin can manage logins');
      rateLimit(`accounts:${member.id}`, 30, 60_000);
      if (action === 'createAccount') return res.status(200).json({ success: true, ...(await createAccount(body, member)) });
      if (action === 'listAccounts') return res.status(200).json({ success: true, accounts: await listAccounts() });
      await setAccess(body, member);
      return res.status(200).json({ success: true });
    }
    throw new HttpError(400, 'Unknown action');
  } catch (err) {
    return sendError(res, err);
  }
}
