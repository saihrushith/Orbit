// ============================================================================
// ORBIT AU: Team Authentication, Approvals, Round-Robin & Sales Activity Tracker
// Dual Branches: Recruitment (Toyota, Scania, Healthcare) & Migration (Visas)
// ============================================================================

export const BRANCHES = {
  recruitment: {
    id: 'recruitment',
    name: 'Recruitment Branch (Toyota, Scania & Healthcare)',
    shortName: 'Recruitment',
    phoneLine: '+61 424 035 081',
    businessPhoneNumberId: '1326541553874195',
    focus: 'Toyota Technicians, Scania Heavy Vehicle & Healthcare / Clinical Specialists',
    subsectors: ['Toyota Technicians', 'Scania Technicians', 'Healthcare & Clinical'],
    color: '#00a884',
    badgeBg: 'rgba(0, 168, 132, 0.15)',
    icon: '💼'
  },
  migration: {
    id: 'migration',
    name: 'Migration Branch (Visas)',
    shortName: 'Migration',
    phoneLine: '+61 420 746 737',
    businessPhoneNumberId: '1332437583293252',
    focus: 'Australian Visas (189, 190, 485, 482, Working Holiday & Visitor Visas)',
    subsectors: ['189 Skilled Visa', '190 State Nominated', '485 Graduate', 'Working Holiday'],
    color: '#3b82f6',
    badgeBg: 'rgba(59, 130, 246, 0.15)',
    icon: '🦘'
  }
};

// Default seed users for immediate operation and testing
const DEFAULT_SEED_USERS = [
  {
    id: 'user_admin_01',
    name: 'Executive Director (Admin HQ)',
    email: 'admin@orbit.com.au',
    password: 'orbitadmin2026',
    role: 'admin',
    branch: 'recruitment',
    status: 'approved',
    created_at: '2026-09-01T08:00:00.000Z',
    approved_at: '2026-09-01T08:00:00.000Z',
    approved_by: 'System',
    last_active_at: new Date().toISOString(),
    is_active: true
  },
  // Branch 1: Recruitment (Toyota, Scania & Healthcare)
  {
    id: 'user_sales_rec_01',
    name: 'Liam O\'Connor',
    email: 'liam.recruitment@orbit.com.au',
    password: 'sales2026',
    role: 'sales',
    branch: 'recruitment',
    status: 'approved',
    created_at: '2026-09-10T09:30:00.000Z',
    approved_at: '2026-09-10T10:00:00.000Z',
    approved_by: 'admin@orbit.com.au',
    last_active_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    is_active: true
  },
  {
    id: 'user_sales_rec_02',
    name: 'Chloe Davis',
    email: 'chloe.recruitment@orbit.com.au',
    password: 'sales2026',
    role: 'sales',
    branch: 'recruitment',
    status: 'approved',
    created_at: '2026-09-12T11:00:00.000Z',
    approved_at: '2026-09-12T11:30:00.000Z',
    approved_by: 'admin@orbit.com.au',
    last_active_at: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    is_active: true
  },
  {
    id: 'user_sales_rec_pending',
    name: 'Marcus Vance (Applicant)',
    email: 'marcus.recruitment@orbit.com.au',
    password: 'sales2026',
    role: 'sales',
    branch: 'recruitment',
    status: 'pending',
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    approved_at: null,
    approved_by: null,
    last_active_at: null,
    is_active: false
  },
  // Branch 2: Migration (Visas)
  {
    id: 'user_sales_mig_01',
    name: 'Sarah Jenkins',
    email: 'sarah.migration@orbit.com.au',
    password: 'sales2026',
    role: 'sales',
    branch: 'migration',
    status: 'approved',
    created_at: '2026-09-15T14:00:00.000Z',
    approved_at: '2026-09-15T14:15:00.000Z',
    approved_by: 'admin@orbit.com.au',
    last_active_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    is_active: true
  },
  {
    id: 'user_sales_mig_02',
    name: 'David Zhang',
    email: 'david.migration@orbit.com.au',
    password: 'sales2026',
    role: 'sales',
    branch: 'migration',
    status: 'approved',
    created_at: '2026-09-18T10:00:00.000Z',
    approved_at: '2026-09-18T10:45:00.000Z',
    approved_by: 'admin@orbit.com.au',
    last_active_at: new Date(Date.now() - 120 * 60 * 1000).toISOString(),
    is_active: true
  },
  {
    id: 'user_sales_mig_pending',
    name: 'Priya Sharma (Applicant)',
    email: 'priya.migration@orbit.com.au',
    password: 'sales2026',
    role: 'sales',
    branch: 'migration',
    status: 'pending',
    created_at: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    approved_at: null,
    approved_by: null,
    last_active_at: null,
    is_active: false
  }
];

// Sample initial team activity logs
const INITIAL_ACTIVITY_LOGS = [
  {
    id: 'act_01',
    user_id: 'user_sales_rec_01',
    user_name: 'Liam O\'Connor',
    user_email: 'liam.recruitment@orbit.com.au',
    branch: 'recruitment',
    action_type: 'message_sent',
    lead_name: 'Robert Scania Tech',
    lead_phone: '+61 412 345 678',
    details: 'Sent Scania workshop screening invite (Toyota/Scania Line)',
    created_at: new Date(Date.now() - 12 * 60 * 1000).toISOString()
  },
  {
    id: 'act_02',
    user_id: 'user_sales_mig_01',
    user_name: 'Sarah Jenkins',
    user_email: 'sarah.migration@orbit.com.au',
    branch: 'migration',
    action_type: 'status_locked',
    lead_name: 'fazlifazalsubhan361',
    lead_phone: '+93772848361',
    details: 'Locked lead status to 🔥 HOT for 485 Graduate Visa',
    created_at: new Date(Date.now() - 28 * 60 * 1000).toISOString()
  },
  {
    id: 'act_03',
    user_id: 'user_sales_rec_02',
    user_name: 'Chloe Davis',
    user_email: 'chloe.recruitment@orbit.com.au',
    branch: 'recruitment',
    action_type: 'screening_scheduled',
    lead_name: 'Anika Occupational Therapist',
    lead_phone: '+61 423 456 789',
    details: 'Booked Healthcare screening for Allied Health placement',
    created_at: new Date(Date.now() - 55 * 60 * 1000).toISOString()
  },
  {
    id: 'act_04',
    user_id: 'user_sales_rec_pending',
    user_name: 'Marcus Vance',
    user_email: 'marcus.recruitment@orbit.com.au',
    branch: 'recruitment',
    action_type: 'account_registered',
    lead_name: null,
    lead_phone: null,
    details: 'New sales rep account created for Recruitment Branch. Pending Admin approval.',
    created_at: new Date(Date.now() - 120 * 60 * 1000).toISOString()
  }
];

// --- STORAGE ACCESSORS ---

export function getTeamUsers() {
  try {
    const raw = localStorage.getItem('orbit_team_users_v2');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Error reading team users:', e);
  }
  saveTeamUsers(DEFAULT_SEED_USERS);
  return DEFAULT_SEED_USERS;
}

export function saveTeamUsers(users) {
  try {
    localStorage.setItem('orbit_team_users_v2', JSON.stringify(users));
  } catch (e) {
    console.warn('Error saving team users:', e);
  }
}

export function getActivityLogs() {
  try {
    const raw = localStorage.getItem('orbit_team_activity_log_v2');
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
    localStorage.setItem('orbit_team_activity_log_v2', JSON.stringify(logs));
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

// --- AUTHENTICATION FUNCTIONS (ISOLATED SESSIONS) ---

const ADMIN_SESSION_KEY = 'orbit_admin_session';
const SALES_SESSION_KEY = 'orbit_sales_session';

export function getActiveSession(portal = 'admin') {
  const key = portal === 'admin' ? ADMIN_SESSION_KEY : SALES_SESSION_KEY;
  try {
    const raw = sessionStorage.getItem(key) || localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.user) return parsed;
    }
  } catch (e) {}
  return null;
}

export function setActiveSession(portal = 'admin', sessionData) {
  const key = portal === 'admin' ? ADMIN_SESSION_KEY : SALES_SESSION_KEY;
  try {
    sessionStorage.setItem(key, JSON.stringify(sessionData));
    localStorage.setItem(key, JSON.stringify(sessionData));
  } catch (e) {}
}

export function clearActiveSession(portal = 'admin') {
  const key = portal === 'admin' ? ADMIN_SESSION_KEY : SALES_SESSION_KEY;
  try {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  } catch (e) {}
}

// Register a new sales team member
export function registerSalesRep({ name, email, password, branch }) {
  const trimmedEmail = email?.trim().toLowerCase();
  const trimmedName = name?.trim();
  const trimmedPassword = password?.trim();

  if (!trimmedEmail || !trimmedName || !trimmedPassword) {
    return { success: false, error: 'Full Name, Email ID, and Password are all required.' };
  }

  if (trimmedPassword.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters.' };
  }

  const users = getTeamUsers();
  const existing = users.find(u => u.email.toLowerCase() === trimmedEmail);

  if (existing) {
    return { success: false, error: 'An account with this email address already exists.' };
  }

  const normalizedBranch = branch === 'migration' ? 'migration' : 'recruitment';

  const newUser = {
    id: `user_sales_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    name: trimmedName,
    email: trimmedEmail,
    password: trimmedPassword,
    role: 'sales',
    branch: normalizedBranch,
    status: 'pending', // Awaiting Admin Approval
    created_at: new Date().toISOString(),
    approved_at: null,
    approved_by: null,
    last_active_at: null,
    is_active: false
  };

  saveTeamUsers([...users, newUser]);

  logTeamActivity({
    userId: newUser.id,
    userName: newUser.name,
    userEmail: newUser.email,
    branch: newUser.branch,
    actionType: 'account_registered',
    details: `Registered sales account for ${BRANCHES[newUser.branch]?.shortName}. Pending Admin approval.`
  });

  return {
    success: true,
    user: newUser,
    message: 'Account created successfully! Your account is now pending Admin approval. You will be able to log in as soon as an administrator approves your account.'
  };
}

// Login verification
export function loginTeamMember({ email, password, portal = 'sales' }) {
  const trimmedEmail = email?.trim().toLowerCase();
  const trimmedPassword = password?.trim();

  // Admin master passcode fallback
  if (portal === 'admin' && (trimmedPassword === 'orbit2026' || trimmedPassword === 'orbitadmin2026') && !trimmedEmail.includes('@')) {
    const adminUser = getTeamUsers().find(u => u.role === 'admin') || DEFAULT_SEED_USERS[0];
    const session = { user: adminUser, portal: 'admin', token: `admin_${Date.now()}` };
    setActiveSession('admin', session);
    logTeamActivity({
      userId: adminUser.id,
      userName: adminUser.name,
      userEmail: adminUser.email,
      branch: adminUser.branch,
      actionType: 'rep_login',
      details: 'Administrator logged in to Command Center via master key'
    });
    return { success: true, user: adminUser, portal: 'admin' };
  }

  const users = getTeamUsers();
  const user = users.find(u => u.email.toLowerCase() === trimmedEmail);

  if (!user) {
    return {
      success: false,
      error: 'Invalid email or password. Please verify your credentials or register a new account.'
    };
  }

  if (user.password !== trimmedPassword) {
    return {
      success: false,
      error: 'Incorrect password. Please try again.'
    };
  }

  if (portal === 'admin' && user.role !== 'admin') {
    return {
      success: false,
      error: 'Access denied: This account does not possess Administrator privileges. Please use the Sales Team Workspace.'
    };
  }

  // Admin Approval Check
  if (user.status === 'pending') {
    return {
      success: false,
      isPending: true,
      error: '⏳ Account Pending Approval: Your sales account has been registered but is awaiting approval from the Administrator. Please contact your branch supervisor.'
    };
  }

  if (user.status === 'rejected' || user.status === 'suspended') {
    return {
      success: false,
      error: '🚫 Account Inactive: Your account has been suspended or rejected by the Administrator. Please contact HR.'
    };
  }

  user.last_active_at = new Date().toISOString();
  saveTeamUsers(users);

  const sessionData = {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      branch: user.branch,
      status: user.status
    },
    portal,
    token: `tok_${user.id}_${Date.now()}`
  };

  setActiveSession(portal, sessionData);

  logTeamActivity({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    branch: user.branch,
    actionType: 'rep_login',
    details: `${user.name} logged into ${BRANCHES[user.branch]?.shortName || user.branch} workspace`
  });

  return { success: true, user, portal };
}

// --- ADMIN APPROVAL & TEAM MANAGEMENT ACTIONS ---

export function approveTeamMember(userId, adminName = 'Admin HQ') {
  const users = getTeamUsers();
  const user = users.find(u => u.id === userId);
  if (!user) return { success: false, error: 'User not found' };

  user.status = 'approved';
  user.approved_at = new Date().toISOString();
  user.approved_by = adminName;
  user.is_active = true;

  saveTeamUsers(users);

  logTeamActivity({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    branch: user.branch,
    actionType: 'rep_approved',
    details: `Approved by ${adminName}. Rep can now log in and receive round-robin leads.`
  });

  window.dispatchEvent(new CustomEvent('orbit:team_users_updated'));
  return { success: true, user };
}

export function rejectTeamMember(userId, adminName = 'Admin HQ') {
  const users = getTeamUsers();
  const user = users.find(u => u.id === userId);
  if (!user) return { success: false, error: 'User not found' };

  user.status = 'rejected';
  user.is_active = false;
  saveTeamUsers(users);

  logTeamActivity({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    branch: user.branch,
    actionType: 'rep_rejected',
    details: `Account rejected by ${adminName}`
  });

  window.dispatchEvent(new CustomEvent('orbit:team_users_updated'));
  return { success: true, user };
}

export function toggleMemberActiveStatus(userId) {
  const users = getTeamUsers();
  const user = users.find(u => u.id === userId);
  if (!user) return { success: false, error: 'User not found' };

  user.is_active = !user.is_active;
  saveTeamUsers(users);

  logTeamActivity({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    branch: user.branch,
    actionType: user.is_active ? 'rep_shift_active' : 'rep_shift_paused',
    details: `${user.name} round-robin shift ${user.is_active ? 'activated' : 'paused'}`
  });

  window.dispatchEvent(new CustomEvent('orbit:team_users_updated'));
  return { success: true, user };
}

export function updateUserBranch(userId, newBranch) {
  const users = getTeamUsers();
  const user = users.find(u => u.id === userId);
  if (!user) return { success: false, error: 'User not found' };

  const oldBranch = user.branch;
  user.branch = newBranch;
  saveTeamUsers(users);

  logTeamActivity({
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    branch: newBranch,
    actionType: 'rep_branch_reassigned',
    details: `Transferred from ${BRANCHES[oldBranch]?.shortName} to ${BRANCHES[newBranch]?.shortName}`
  });

  window.dispatchEvent(new CustomEvent('orbit:team_users_updated'));
  return { success: true, user };
}

// --- DUAL BRANCH CLASSIFICATION HELPER ---

export function determineLeadBranch(lead) {
  if (!lead) return 'recruitment';

  // 1. WhatsApp phone line ID
  if (lead.business_phone_number_id === '1332437583293252') return 'migration';
  if (lead.business_phone_number_id === '1326541553874195') return 'recruitment';

  // 2. Keyword matching across candidate details
  const haystack = [
    lead.position,
    lead.qualification,
    lead.profession,
    lead.current_visa,
    lead.sectorTag,
    lead.ats_references,
    lead.last_message,
    lead.name
  ].filter(Boolean).join(' ').toLowerCase();

  // Migration keywords (Visas: 189, 190, 485, 482, WHV, Visitor)
  if (
    haystack.includes('visa') ||
    haystack.includes('189') ||
    haystack.includes('190') ||
    haystack.includes('485') ||
    haystack.includes('482') ||
    haystack.includes('holiday') ||
    haystack.includes('migration') ||
    haystack.includes('visitor') ||
    haystack.includes('whv') ||
    haystack.includes('pr pathway')
  ) {
    return 'migration';
  }

  // Recruitment keywords (Toyota, Scania, Healthcare)
  if (
    haystack.includes('toyota') ||
    haystack.includes('scania') ||
    haystack.includes('technician') ||
    haystack.includes('mechanic') ||
    haystack.includes('diesel') ||
    haystack.includes('heavy vehicle') ||
    haystack.includes('health') ||
    haystack.includes('therap') ||
    haystack.includes('nurse') ||
    haystack.includes('speech') ||
    haystack.includes('podiatr') ||
    haystack.includes('clinical') ||
    haystack.includes('occupational')
  ) {
    return 'recruitment';
  }

  return 'recruitment';
}

// --- ROUND-ROBIN ALLOCATION ENGINE ---

function getRoundRobinPointers() {
  try {
    const raw = localStorage.getItem('orbit_round_robin_pointers_v2');
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { recruitment: 0, migration: 0 };
}

function saveRoundRobinPointers(pointers) {
  try {
    localStorage.setItem('orbit_round_robin_pointers_v2', JSON.stringify(pointers));
  } catch (e) {}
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
