// ============================================================================
// ORBIT AU: Team Authentication, Approvals, Round-Robin & Sales Activity Tracker
// Dual Branches: Recruitment (Toyota, Scania, Healthcare) & Migration (Visas)
//
// Accounts are rows in team_members (role, branch, approval status, password hash).
// Access to data is enforced on the server (api/db.js), not by this file: everything here is UX.
// ============================================================================

import { getDb, getAccessToken } from './dbClient.js';
import { BRANCHES, determineLeadBranch } from './branches.js';
import { SALESFORCE_ONLY_ROLE, OUTREACH_MAILBOX, blockedPortals, canUseMail, emailMailboxOf, hasPortal, isCustom } from './portalAccess.js';

export { BRANCHES, determineLeadBranch, getAccessToken };

// Which roles may open which portal
const ATS_ROLES = ['admin', 'sales', 'email_lead', 'ats'];
const PORTAL_ROLES = {
  admin: ['admin'],
  crm: ['admin'],
  sales: ['admin', 'sales'],
  email: ['admin', 'email_lead'],
  'email-sales': ['admin'], // and Srikanth (email_lead, see canAccessPortal)
  analytics: ['admin'], // Meta ad spend and website traffic: admins only
  content: ['admin'], // the social posts and blogs the automations make: admins only
  linkedin: ['admin'], // LinkedIn messages to send, with reminders: admins only
  salesforce: ['admin'],
  ats: ATS_ROLES, // the Migration ATS dashboard
  'ats-marketing': ATS_ROLES // the Marketing ATS dashboard: the same people, the same logins
};

// The Sales team portal (daily tasks) is for Vivek, Deeksha and Harry, and for admins.
const SALES_TEAM_FIRST_NAMES = ['vivek', 'deeksha', 'harry'];

export function canAccessPortal(member, portal) {
  if (!member || member.status !== 'approved') return false;
  if (portal === 'outreach') return !member.recruiterDemo && !blockedPortals(member).includes(portal) && (member.role === 'admin' || hasPortal(member, portal) || (member.role === 'email_lead' && /^(rahul|srikanth)\b/i.test(String(member.name || '').trim())));
  if (member.recruiterDemo && portal === 'linkedin') return false; // the walkthrough has no sample LinkedIn data
  if (member.role === SALESFORCE_ONLY_ROLE) return portal === 'salesforce';
  if (isCustom(member)) return hasPortal(member, portal);
  // Email accounts (Rahul, Srikanth) open their own email dashboard and nothing else.
  const mailbox = emailMailboxOf(member);
  if (mailbox) return portal === OUTREACH_MAILBOX[mailbox].portal;
  if (blockedPortals(member).includes(portal)) return false;
  if (portal === 'mail') return canUseMail(member);
  if (portal === 'sales') return member.role === 'admin' || SALES_TEAM_FIRST_NAMES.includes(String(member.name || '').trim().split(/\s+/)[0].toLowerCase());
  return (PORTAL_ROLES[portal] || []).includes(member.role);
}

// localStorage keys that are UI preferences rather than candidate data
const PRESERVED_STORAGE_KEYS = new Set([
  'orbit_theme',
  'orbit_cookie_consent'
]);

// Candidate data is cached in localStorage for speed; wipe it on sign-out so
// it does not linger on shared computers.
function clearCachedTeamData() {
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('orbit_') && !PRESERVED_STORAGE_KEYS.has(k))
      .forEach(k => localStorage.removeItem(k));
    Object.keys(sessionStorage)
      .filter(k => k.startsWith('orbit_'))
      .forEach(k => sessionStorage.removeItem(k));
  } catch (e) {
    console.warn('Could not clear cached team data:', e);
  }
}

function requireClient() {
  const client = getDb();
  if (!client) throw new Error('Database connection is not configured.');
  return client;
}

// --- TEAM DIRECTORY CACHE ---
// Many components read the team list synchronously during render, so the
// latest copy from Orbit DB is cached in memory and refreshed on demand.
let teamUsersCache = [];

export function getTeamUsers() {
  return teamUsersCache;
}

export async function refreshTeamUsers() {
  const client = getDb();
  if (!client) return teamUsersCache;
  const { data, error } = await client
    .from('team_members')
    .select('id, name, email, role, branch, status, is_active, approved_at, approved_by, last_active_at, created_at')
    .order('created_at', { ascending: true });
  if (error) {
    console.warn('Could not load team members:', error.message);
    return teamUsersCache;
  }
  teamUsersCache = data || [];
  window.dispatchEvent(new CustomEvent('orbit:team_users_updated'));
  return teamUsersCache;
}

// --- SESSION ---

async function loadMember(client, userId) {
  const { data, error } = await client
    .from('team_members')
    .select('id, name, email, role, branch, status, is_active')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load your team profile: ${error.message}`);
  return data;
}

const MEMBER_CACHE_KEY = 'orbit_member_cache';

// The member checked on this browser last time, so a returning user sees the app at once while the session is re-checked.
export function getCachedMember() {
  try {
    return JSON.parse(localStorage.getItem(MEMBER_CACHE_KEY)) || null;
  } catch {
    return null;
  }
}

function cacheMember(member) {
  try {
    if (member) localStorage.setItem(MEMBER_CACHE_KEY, JSON.stringify(member));
    else localStorage.removeItem(MEMBER_CACHE_KEY);
  } catch {}
}

// Returns the signed-in, approved team member, or null.
export async function getCurrentMember() {
  const client = getDb();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  const user = data?.session?.user;
  if (!user) { cacheMember(null); return null; }
  try {
    const member = await loadMember(client, user.id);
    const approved = member && member.status === 'approved' ? member : null;
    cacheMember(approved);
    return approved;
  } catch (e) {
    console.warn(e);
    return null;
  }
}

export function onAuthStateChange(callback) {
  const client = getDb();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((event) => callback(event));
  return () => data?.subscription?.unsubscribe();
}

export async function signOutTeamMember() {
  cacheMember(null);
  const client = getDb();
  clearCachedTeamData();
  teamUsersCache = [];
  if (client) await client.auth.signOut();
}

// Login verification
export async function loginTeamMember({ email, password, portal = 'sales' }) {
  const trimmedEmail = email?.trim().toLowerCase();
  if (!trimmedEmail || !password) {
    return { success: false, error: 'Please enter your email address and password.' };
  }

  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({ email: trimmedEmail, password, portal });
  if (error || !data?.user) {
    const msg = error?.message || '';
    let reason;
    if (/confirm/i.test(msg)) {
      reason = 'Please confirm your email address using the link we sent you, then sign in.';
    } else if (error?.code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
      reason = 'Invalid email or password.';
    } else if (!error?.status || error?.name === 'AuthRetryableFetchError' || /fetch|network/i.test(msg)) {
      reason = 'Could not reach the login server. Check your connection and try again.';
    } else {
      reason = `Sign-in failed: ${msg || 'unknown error'}`;
    }
    return { success: false, error: reason };
  }

  // The sign-in answer already carries the profile, so a pending account can be told why it cannot enter.
  const member = data.user;

  if (!member) {
    await client.auth.signOut();
    return { success: false, error: 'No team profile exists for this account. Please contact an administrator.' };
  }

  if (member.status === 'pending') {
    await client.auth.signOut();
    return {
      success: false,
      isPending: true,
      error: '⏳ Account Pending Approval: Your account is awaiting approval from the Administrator. Please contact your branch supervisor.'
    };
  }

  if (member.status !== 'approved') {
    await client.auth.signOut();
    return {
      success: false,
      error: '🚫 Account Inactive: Your account has been suspended or rejected by the Administrator. Please contact HR.'
    };
  }

  if (portal !== 'gateway' && !canAccessPortal(member, portal)) {
    await client.auth.signOut();
    return {
      success: false,
      error: portal === 'admin'
        ? 'Access denied: This account does not have Administrator privileges. Please use the Sales Team Workspace.'
        : 'Access denied: Your account is not permitted to open this workspace.'
    };
  }

  client.rpc('touch_last_active').then(() => {}, () => {});

  logTeamActivity({
    userId: member.id,
    userName: member.name,
    userEmail: member.email,
    branch: member.branch,
    actionType: 'rep_login',
    details: `${member.name} logged into ${BRANCHES[member.branch]?.shortName || member.branch} workspace`
  });

  return { success: true, user: member, portal };
}

// Admin only: create and change the logins with hand-picked dashboards (api/auth.js).
export async function callAccounts(body) {
  const res = await fetch('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getAccessToken()}` },
    body: JSON.stringify(body)
  });
  const payload = await res.json().catch(() => null);
  if (!payload?.success) throw new Error(payload?.error || 'Could not reach the login server.');
  return payload;
}

// First-time password for an account that has none yet, using the one-time code an admin handed out.
export async function setPasswordWithCode({ email, code, password }) {
  if (!email?.trim() || !code?.trim() || !password) return { success: false, error: 'Enter your email, the setup code and a new password.' };
  if (password.length < 8) return { success: false, error: 'Password must be at least 8 characters.' };
  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'setup', email: email.trim().toLowerCase(), code: code.trim(), password })
    });
    const payload = await res.json().catch(() => null);
    if (!payload?.success) return { success: false, error: payload?.error || 'Could not set the password.' };
    return { success: true };
  } catch {
    return { success: false, error: 'Could not reach the login server. Check your connection and try again.' };
  }
}

// Register a new sales team member (starts as "pending" until an admin approves)
export async function registerSalesRep({ name, email, password, branch }) {
  const trimmedEmail = email?.trim().toLowerCase();
  const trimmedName = name?.trim();

  if (!trimmedEmail || !trimmedName || !password) {
    return { success: false, error: 'Full Name, Email ID, and Password are all required.' };
  }
  if (password.length < 8) {
    return { success: false, error: 'Password must be at least 8 characters.' };
  }

  const client = requireClient();
  // 'ats' signs up an ATS-Sheet-only account (the database gives it the 'ats' role).
  const normalizedBranch = ['migration', 'email_marketing', 'ats'].includes(branch) ? branch : 'recruitment';
  const { data, error } = await client.auth.signUp({
    email: trimmedEmail,
    password,
    options: { data: { name: trimmedName, branch: normalizedBranch } }
  });

  if (error) {
    return { success: false, error: error.message || 'Registration failed.' };
  }

  // signUp may auto-create a session when email confirmation is disabled;
  // pending accounts must not stay signed in.
  if (data?.session) await client.auth.signOut();

  logTeamActivity({
    userId: data?.user?.id || 'unknown',
    userName: trimmedName,
    userEmail: trimmedEmail,
    branch: normalizedBranch,
    actionType: 'account_registered',
    details: normalizedBranch === 'ats'
      ? 'Registered an ATS Sheet account. Pending Admin approval.'
      : `Registered sales account for ${BRANCHES[normalizedBranch]?.shortName}. Pending Admin approval.`
  });

  return {
    success: true,
    message: 'Account created! If you received a confirmation email, please confirm your address. You will be able to log in as soon as an administrator approves your account.'
  };
}

// --- ADMIN APPROVAL & TEAM MANAGEMENT ACTIONS ---
// The database only allows these updates for approved admins (RLS).

async function updateMember(userId, fields) {
  const client = requireClient();
  const { data, error } = await client
    .from('team_members')
    .update(fields)
    .eq('id', userId)
    .select()
    .maybeSingle();
  if (error) return { success: false, error: error.message };
  if (!data) return { success: false, error: 'User not found or you do not have permission.' };
  await refreshTeamUsers();
  return { success: true, user: data };
}

export async function approveTeamMember(userId, adminName = 'Admin HQ') {
  const res = await updateMember(userId, {
    status: 'approved',
    approved_at: new Date().toISOString(),
    approved_by: adminName,
    is_active: true
  });
  if (res.success) {
    logTeamActivity({
      userId: res.user.id,
      userName: res.user.name,
      userEmail: res.user.email,
      branch: res.user.branch,
      actionType: 'rep_approved',
      details: res.user.role === 'ats'
        ? `Approved by ${adminName}. Can now open the ATS Sheet.`
        : `Approved by ${adminName}. Rep can now log in and receive round-robin leads.`
    });
  }
  return res;
}

export async function rejectTeamMember(userId, adminName = 'Admin HQ') {
  const res = await updateMember(userId, { status: 'rejected', is_active: false });
  if (res.success) {
    logTeamActivity({
      userId: res.user.id,
      userName: res.user.name,
      userEmail: res.user.email,
      branch: res.user.branch,
      actionType: 'rep_rejected',
      details: `Account rejected by ${adminName}`
    });
  }
  return res;
}

export async function toggleMemberActiveStatus(userId) {
  const current = teamUsersCache.find(u => u.id === userId);
  if (!current) return { success: false, error: 'User not found' };
  const res = await updateMember(userId, { is_active: !current.is_active });
  if (res.success) {
    logTeamActivity({
      userId: res.user.id,
      userName: res.user.name,
      userEmail: res.user.email,
      branch: res.user.branch,
      actionType: res.user.is_active ? 'rep_shift_active' : 'rep_shift_paused',
      details: `${res.user.name} round-robin shift ${res.user.is_active ? 'activated' : 'paused'}`
    });
  }
  return res;
}

export async function updateUserBranch(userId, newBranch) {
  const current = teamUsersCache.find(u => u.id === userId);
  const oldBranch = current?.branch;
  const res = await updateMember(userId, { branch: newBranch });
  if (res.success) {
    logTeamActivity({
      userId: res.user.id,
      userName: res.user.name,
      userEmail: res.user.email,
      branch: newBranch,
      actionType: 'rep_branch_reassigned',
      details: `Transferred from ${BRANCHES[oldBranch]?.shortName} to ${BRANCHES[newBranch]?.shortName}`
    });
  }
  return res;
}

// Removes the team profile, which revokes all data access. The Orbit DB Auth
// login itself can be deleted from the Orbit DB dashboard (Authentication > Users).
export async function deleteTeamMember(userId, actingAdmin = null) {
  const client = requireClient();
  const target = teamUsersCache.find(u => u.id === userId);
  if (!target) return { success: false, error: 'User not found' };
  if (actingAdmin && actingAdmin.id === userId) {
    return { success: false, error: 'You cannot delete your own account.' };
  }

  const { error } = await client.from('team_members').delete().eq('id', userId);
  if (error) return { success: false, error: error.message };
  await refreshTeamUsers();

  logTeamActivity({
    userId: actingAdmin?.id || 'admin',
    userName: actingAdmin?.name || 'Admin HQ',
    userEmail: actingAdmin?.email || '',
    branch: target.branch,
    actionType: 'user_account_deleted',
    details: `Deleted ${target.role} account for ${target.name} (${target.email})`
  });
  return { success: true };
}

// --- ACTIVITY LOG (local to this browser) ---

// Clean initial team activity logs
const INITIAL_ACTIVITY_LOGS = [
  {
    id: 'act_init',
    user_id: 'system',
    user_name: 'Executive Director (Admin HQ)',
    user_email: 'admin@orbit.com.au',
    branch: 'recruitment',
    action_type: 'system_ready',
    lead_name: null,
    lead_phone: null,
    details: 'System initialized. Dual branches ready for live sales reps onboarding.',
    created_at: new Date().toISOString()
  }
];

export function getActivityLogs() {
  try {
    const raw = localStorage.getItem('orbit_team_activity_log_v3');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Error reading activity log:', e);
  }
  saveActivityLogs(INITIAL_ACTIVITY_LOGS);
  return INITIAL_ACTIVITY_LOGS;
}

export function saveActivityLogs(logs) {
  try {
    localStorage.setItem('orbit_team_activity_log_v3', JSON.stringify(logs));
  } catch (e) {
    console.warn('Error saving activity log:', e);
  }
}

// Log an action performed by a sales rep or admin
export function logTeamActivity({
  userId,
  userName,
  userEmail,
  branch,
  actionType,
  leadName = null,
  leadPhone = null,
  details
}) {
  const newEntry = {
    id: `act_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    user_id: userId,
    user_name: userName,
    user_email: userEmail,
    branch: branch || 'recruitment',
    action_type: actionType,
    lead_name: leadName,
    lead_phone: leadPhone,
    details,
    created_at: new Date().toISOString()
  };

  const logs = getActivityLogs();
  const updated = [newEntry, ...logs.slice(0, 199)];
  saveActivityLogs(updated);

  window.dispatchEvent(new CustomEvent('orbit:activity_updated', { detail: newEntry }));
  return newEntry;
}

// --- ROUND-ROBIN ALLOCATION ENGINE ---

function getRoundRobinPointers() {
  try {
    const raw = localStorage.getItem('orbit_round_robin_pointers_v3');
    if (raw) return JSON.parse(raw);
  } catch {}
  return { recruitment: 0, migration: 0 };
}

function saveRoundRobinPointers(pointers) {
  try {
    localStorage.setItem('orbit_round_robin_pointers_v3', JSON.stringify(pointers));
  } catch {}
}

// Assign a lead to the next active, approved sales rep in that branch
export function assignLeadRoundRobin(lead, preferredBranch = null) {
  if (!lead) return null;

  const branchKey = preferredBranch || determineLeadBranch(lead);

  // Fetch approved, active sales reps for this branch
  const users = getTeamUsers();
  const eligibleReps = users.filter(u => 
    u.role === 'sales' && 
    u.branch === branchKey && 
    u.status === 'approved' && 
    u.is_active !== false
  );

  if (eligibleReps.length === 0) {
    const anyRep = users.find(u => u.role === 'sales' && u.status === 'approved');
    return anyRep ? {
      assigned_to_user_id: anyRep.id,
      assigned_to_name: anyRep.name,
      assigned_to_email: anyRep.email,
      assigned_branch: anyRep.branch,
      assigned_at: new Date().toISOString()
    } : null;
  }

  // Round-Robin distribution
  const pointers = getRoundRobinPointers();
  const currentIndex = (pointers[branchKey] || 0) % eligibleReps.length;
  const assignedRep = eligibleReps[currentIndex];

  pointers[branchKey] = (currentIndex + 1) % eligibleReps.length;
  saveRoundRobinPointers(pointers);

  return {
    assigned_to_user_id: assignedRep.id,
    assigned_to_name: assignedRep.name,
    assigned_to_email: assignedRep.email,
    assigned_branch: branchKey,
    assigned_at: new Date().toISOString()
  };
}

// Auto-assign any unassigned leads in a list using round robin
export function autoAssignConversations(conversations) {
  if (!Array.isArray(conversations)) return conversations;

  const users = getTeamUsers();
  const validReps = users.filter(u => u.role === 'sales' && u.status === 'approved');
  const validRepIds = new Set(validReps.map(u => u.id));
  const validRepEmails = new Set(validReps.map(u => u.email.toLowerCase()));

  let hasChanges = false;
  const updated = conversations.map(c => {
    // Keep existing assignment only if assigned to an active approved sales rep
    const isIdValid = c.assigned_to_user_id && validRepIds.has(c.assigned_to_user_id);
    const isEmailValid = c.assigned_to_email && validRepEmails.has(c.assigned_to_email.toLowerCase());

    if (isIdValid || isEmailValid) {
      return c;
    }

    const assignment = assignLeadRoundRobin(c);
    if (assignment) {
      hasChanges = true;
      return {
        ...c,
        ...assignment
      };
    }
    return c;
  });

  return updated;
}
