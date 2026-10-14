// ============================================================================
// ORBIT AU: Client-Side Automated Follow-Up Engine
// Rules:
// 1. As many follow-ups as possible within the 24h window
// 2. Gap between reminders must be AT LEAST 3 hours
// 3. If inactivity reaches 24 hours, LEAVE IT (Zero Meta fees)
// 4. Natural conversational language, NO candidate names
// ============================================================================

import { determineLeadBranch, BRANCHES, logTeamActivity } from './teamAuth';

export const FOLLOWUP_CONFIG = {
  GAP_HOURS: 3,           // Minimum gap between reminders (at least 3 hours)
  MAX_WINDOW_HOURS: 24,   // Strictly leave it if total inactivity reaches 24 hours
  INTERVAL_MS: 60 * 1000, // Background scan interval (every 60 seconds)
  STORAGE_KEY: 'orbit_auto_followup_state_v2',
  ENABLED_KEY: 'orbit_auto_followup_enabled_v1'
};

// Retrieve persistent follow-up state from localStorage
export function getFollowupState() {
  try {
    const raw = localStorage.getItem(FOLLOWUP_CONFIG.STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Error reading followup state:', e);
  }
  return {};
}

export function saveFollowupState(state) {
  try {
    localStorage.setItem(FOLLOWUP_CONFIG.STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Error saving followup state:', e);
  }
}

export function isAutoFollowupEnabled() {
  try {
    const val = localStorage.getItem(FOLLOWUP_CONFIG.ENABLED_KEY);
    return val !== 'false'; // Default to TRUE
  } catch (e) {
    return true;
  }
}

export function setAutoFollowupEnabled(enabled) {
  try {
    localStorage.setItem(FOLLOWUP_CONFIG.ENABLED_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('orbit:auto_followup_toggle', { detail: { enabled } }));
  } catch (e) {}
}

/**
 * Natural conversational follow-up wording generator.
 * Cycles naturally for as many follow-ups as fit in the 24-hour window (at least 3h apart).
 * STRICT RULE: No candidate names are used.
 */
export function generateFollowupMessage(followupNumber, missingLabel) {
  const templates = [
    // Follow-up 1 (at 3h inactivity)
    `Hi! 👋 Just checking in—it looks like you forgot to answer this question: ${missingLabel}. Could you please let us know so we can guide you on the next steps? 🇦🇺`,
    // Follow-up 2 (at 6h inactivity)
    `Hi! Following up on our previous note regarding ${missingLabel}. Whenever you have a moment, please share this detail so our team can review your file! 🙂`,
    // Follow-up 3 (at 9h inactivity)
    `Hi! Just a quick check-in regarding ${missingLabel}. Our consultants are reviewing candidate profiles today—happy to help if you have any questions! 📄`,
    // Follow-up 4 (at 12h inactivity)
    `Hi there! Hope you are having a great day. Whenever you're free, please share ${missingLabel} so we can keep your Australian application moving forward smoothly! 🇦🇺`,
    // Follow-up 5 (at 15h inactivity)
    `Hi! Checking in again about ${missingLabel}. We want to make sure you have all the information you need—feel free to reply whenever you have a second! 👍`,
    // Follow-up 6 (at 18h inactivity)
    `Hi! A quick reminder regarding ${missingLabel}. If you're still interested in opportunities in Australia, let us know your details so our team can advise you! 🌏`,
    // Follow-up 7 (at 21h inactivity - final before 24h window closes)
    `Hi! Just checking in one last time regarding ${missingLabel}. If you would like to proceed with your application, please drop your answer here today! 🚀`
  ];

  const idx = Math.min(Math.max(0, followupNumber - 1), templates.length - 1);
  return templates[idx];
}

/**
 * Evaluates what question the candidate forgot to answer.
 */
export function getMissingQuestionLabel(conv) {
  if (!conv) return 'your availability to continue your inquiry';

  const branch = determineLeadBranch(conv);

  // 1. Profession or trade check
  const prof = String(conv.profession || conv.position || '').trim().toLowerCase();
  if (!prof || prof === 'candidate' || prof === 'lead' || prof === 'sourced') {
    return branch === 'migration' 
      ? 'which Australian visa subclass you are interested in (189, 190, 485, or Visitor)' 
      : 'which profession or trade role you are applying for';
  }

  // 2. Skills Assessment / Registration status
  const reg = String(conv.registration_status || conv.skills_assessment || '').trim().toLowerCase();
  if (!reg) {
    return branch === 'migration'
      ? 'whether you have completed a skills assessment for your occupation'
      : 'your Australian registration or skills assessment status';
  }

  if ((reg.includes('in progress') || reg.includes('started')) && !conv.registration_eta && !conv.registration_date) {
    return 'when you expect your skills assessment outcome';
  }

  // 3. English Proficiency
  const eng = String(conv.english_test_type || '').trim().toLowerCase();
  if (!eng) {
    return 'which English test you have taken (IELTS, PTE, or OET)';
  }

  if (eng !== 'not yet' && eng !== 'no' && !conv.english_scores && !conv.ielts_score) {
    return 'your English test score breakdown';
  }

  // 4. Contact / Details
  if (!conv.email && !conv.candidate_email) {
    return 'the best email address to send role details to';
  }

  return 'your preferred timeline to relocate or begin';
}

/**
 * Detailed diagnostic check for a conversation's follow-up eligibility.
 * - Gap must be AT LEAST 3 hours.
 * - If inactive time reaches 24 hours, LEAVE IT.
 * - As many follow-ups as can fit in the 24h window.
 */
export function evaluateConversationFollowup(conv) {
  if (!conv) return { eligible: false, reason: 'Invalid conversation' };

  // 1. Check conversation outcome/status
  const status = String(conv.lead_status || '').toLowerCase();
  if (status === 'completed' || status === 'ended' || status === 'closed' || status === 'opted_out') {
    return { eligible: false, reason: 'Candidate chat already completed or ended' };
  }

  const phone = String(conv.phone || conv.sender_phone || '').replace(/\D/g, '');
  if (!phone) return { eligible: false, reason: 'No valid phone number' };

  // 2. Calculate inactivity time from last message
  const now = Date.now();
  const lastMsgTime = conv.last_message_at || conv.updated_at || conv.created_at;
  const parsedTime = Date.parse(lastMsgTime);
  if (isNaN(parsedTime)) return { eligible: false, reason: 'No message timestamp available' };

  const inactivityMs = now - parsedTime;
  const inactivityHours = inactivityMs / (3600 * 1000);
  const hoursLeftInWindow = Math.max(0, FOLLOWUP_CONFIG.MAX_WINDOW_HOURS - inactivityHours);

  // 3. Inactivity bounds:
  // Must be AT LEAST 3 hours inactive
  if (inactivityHours < FOLLOWUP_CONFIG.GAP_HOURS) {
    const hoursToWait = (FOLLOWUP_CONFIG.GAP_HOURS - inactivityHours).toFixed(1);
    return {
      eligible: false,
      isStalled: false,
      reason: `Active within last ${inactivityHours.toFixed(1)}h (Follow-up due in ${hoursToWait}h)`,
      inactivityHours,
      hoursLeftInWindow
    };
  }

  // If 24 hours inactive, LEAVE IT (Zero Meta fees)
  if (inactivityHours >= FOLLOWUP_CONFIG.MAX_WINDOW_HOURS) {
    return {
      eligible: false,
      isStalled: true,
      reason: `Inactive for ${inactivityHours.toFixed(1)}h (>= 24h) - Left alone to avoid Meta charges`,
      inactivityHours,
      hoursLeftInWindow: 0,
      windowExpired: true
    };
  }

  // 4. Check gap since our last follow-up (must be AT LEAST 3 hours gap)
  const state = getFollowupState();
  const history = state[phone] || { count: 0, lastFollowupAt: 0 };

  if (history.lastFollowupAt && (now - history.lastFollowupAt < FOLLOWUP_CONFIG.GAP_HOURS * 3600 * 1000)) {
    const nextDueMinutes = Math.ceil((FOLLOWUP_CONFIG.GAP_HOURS * 3600 * 1000 - (now - history.lastFollowupAt)) / (60 * 1000));
    return {
      eligible: false,
      isStalled: true,
      reason: `At least 3h gap required between follow-ups (next due in ${nextDueMinutes}m)`,
      inactivityHours,
      hoursLeftInWindow
    };
  }

  const missingLabel = getMissingQuestionLabel(conv);

  return {
    eligible: true,
    isStalled: true,
    inactivityHours: parseFloat(inactivityHours.toFixed(1)),
    hoursLeftInWindow: parseFloat(hoursLeftInWindow.toFixed(1)),
    followupNumber: history.count + 1,
    missingLabel,
    phone
  };
}

/**
 * Executes a single follow-up check & dispatch cycle across all conversations.
 */
export async function runAutoFollowupCycle(conversations, onSendMessage) {
  if (!isAutoFollowupEnabled()) return { sentCount: 0, status: 'disabled' };
  if (!Array.isArray(conversations) || conversations.length === 0 || !onSendMessage) {
    return { sentCount: 0, status: 'idle' };
  }

  const state = getFollowupState();
  let sentThisCycle = 0;

  for (const conv of conversations) {
    const evalResult = evaluateConversationFollowup(conv);
    if (!evalResult.eligible) continue;

    const { phone, missingLabel, followupNumber } = evalResult;
    const branch = determineLeadBranch(conv);
    const branchConfig = BRANCHES[branch] || BRANCHES.recruitment;
    const bizId = conv.business_phone_number_id || branchConfig.businessPhoneNumberId;

    // Construct natural conversational message (No candidate names, zero Meta charges)
    const naturalMessage = generateFollowupMessage(followupNumber, missingLabel);

    try {
      // 1. Dispatch through the application's unified messaging handler
      await onSendMessage({
        conversationId: conv.id,
        phone,
        body: naturalMessage,
        senderName: 'Orbit Auto-Followup',
        businessPhoneNumberId: bizId,
        senderType: 'bot',
        isInternal: false
      });

      // 2. Update local tracking state
      state[phone] = {
        phone,
        count: followupNumber,
        lastFollowupAt: Date.now(),
        lastMessage: naturalMessage,
        missingLabel
      };
      saveFollowupState(state);

      // 3. Log sales/admin activity
      logTeamActivity({
        userId: 'system_auto_followup',
        userName: 'Orbit Auto-Followup Engine',
        userEmail: 'automation@orbit.com.au',
        branch,
        actionType: 'auto_followup_sent',
        leadName: conv.name || phone,
        leadPhone: phone,
        details: `[Auto-Followup #${followupNumber}] Dispatched reminder (gap >= 3h, < 24h) for: ${missingLabel}`
      });

      sentThisCycle++;

      // 4. Rate-limit pause (1.5 seconds between outbound WhatsApp dispatches)
      await new Promise(r => setTimeout(r, 1500));

    } catch (err) {
      console.error(`Failed to auto-send follow-up to ${phone}:`, err);
    }
  }

  if (sentThisCycle > 0) {
    window.dispatchEvent(new CustomEvent('orbit:auto_followup_dispatched', { detail: { sentCount: sentThisCycle } }));
  }

  return { sentCount: sentThisCycle, status: 'active' };
}

/**
 * Returns summary metrics for the Auto-Followup Engine UI.
 */
export function getAutoFollowupMetrics(conversations = []) {
  const enabled = isAutoFollowupEnabled();
  const state = getFollowupState();
  const allHistory = Object.values(state);
  const totalSent = allHistory.reduce((acc, h) => acc + (h.count || 0), 0);

  let eligibleCount = 0;
  let inWindowStalled = 0;
  let expiredCount = 0;

  conversations.forEach(c => {
    const res = evaluateConversationFollowup(c);
    if (res.eligible) eligibleCount++;
    if (res.isStalled && !res.windowExpired) inWindowStalled++;
    if (res.windowExpired) expiredCount++;
  });

  return {
    enabled,
    totalSent,
    eligibleCount,
    inWindowStalled,
    expiredCount,
    activeCandidatesTracked: Object.keys(state).length
  };
}
