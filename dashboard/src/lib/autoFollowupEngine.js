// ============================================================================
// ORBIT AU: Client-Side Automated Follow-Up Engine
// Exact Rules:
// 1. Only if the chat is completed/ended, leave them.
//    If NOT completed, follow up with them!
// 2. Rather than guessing questions, tell them: "you haven't answered the last question"
// 3. Gap between reminders must be AT LEAST 3 hours
// 4. If inactivity reaches 24 hours, LEAVE IT (Zero Meta fees)
// 5. As many follow-ups as can fit in the 24h window
// 6. Natural conversational language, NO candidate names
// ============================================================================

import { determineLeadBranch, BRANCHES, logTeamActivity } from './teamAuth.js';

export const FOLLOWUP_CONFIG = {
  GAP_HOURS: 3,           // Minimum gap between reminders (at least 3 hours)
  MAX_WINDOW_HOURS: 24,   // Strictly leave it if total inactivity reaches 24 hours
  INTERVAL_MS: 60 * 1000, // Background scan interval (every 60 seconds)
  STORAGE_KEY: 'orbit_auto_followup_state_v3',
  ENABLED_KEY: 'orbit_auto_followup_enabled_v1'
};

// Retrieve persistent follow-up state from localStorage
export function getFollowupState() {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FOLLOWUP_CONFIG.STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    }
  } catch (e) {
    console.warn('Error reading followup state:', e);
  }
  return {};
}

export function saveFollowupState(state) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FOLLOWUP_CONFIG.STORAGE_KEY, JSON.stringify(state));
    }
  } catch (e) {
    console.warn('Error saving followup state:', e);
  }
}

export function isAutoFollowupEnabled() {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(FOLLOWUP_CONFIG.ENABLED_KEY);
      return val === 'true'; // Default to FALSE to prevent unintended background dispatches
    }
    return false;
  } catch (e) {
    return false;
  }
}

export function setAutoFollowupEnabled(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FOLLOWUP_CONFIG.ENABLED_KEY, enabled ? 'true' : 'false');
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('orbit:auto_followup_toggle', { detail: { enabled } }));
    }
  } catch (e) {}
}

/**
 * Natural conversational follow-up wording generator.
 * Directly reminds candidates: "you haven't answered the last question".
 * Cycles naturally for as many follow-ups as fit in the 24-hour window (at least 3h apart).
 * STRICT RULE: No candidate names are used.
 */
export function generateFollowupMessage(followupNumber) {
  const templates = [
    // Follow-up 1 (at 3h inactivity)
    `Hi! 👋 Just checking in—it looks like you haven't answered the last question. Could you please let us know so we can guide you on the next steps? 🇦🇺`,
    // Follow-up 2 (at 6h inactivity)
    `Hi! Following up on our previous note—you haven't answered the last question yet. Whenever you have a moment, please reply so our team can review your profile! 🙂`,
    // Follow-up 3 (at 9h inactivity)
    `Hi! Just a quick check-in—you haven't answered the last question. Whenever you have a second, please send your answer so we can keep things moving! 📄`,
    // Follow-up 4 (at 12h inactivity)
    `Hi! Hope you're having a good day—just checking in as you haven't answered the last question. Feel free to reply whenever you are free! 🇦🇺`,
    // Follow-up 5 (at 15h inactivity)
    `Hi! Checking in again—we noticed you haven't answered the last question. Feel free to reply whenever you have a moment! 👍`,
    // Follow-up 6 (at 18h inactivity)
    `Hi! A quick reminder—you haven't answered the last question. If you are still interested in opportunities in Australia, please let us know! 🌏`,
    // Follow-up 7 (at 21h inactivity - final before 24h window closes)
    `Hi! Checking in one last time—you haven't answered the last question. If you would like to proceed with your application, please drop your answer here today! 🚀`
  ];

  const idx = Math.min(Math.max(0, followupNumber - 1), templates.length - 1);
  return templates[idx];
}

/**
 * Checks if a conversation is completed or ended.
 * STRICT RULE: Only if the chat is completed/ended, leave them.
 * If NOT completed, the candidate is eligible for follow-ups!
 */
export function isChatCompleted(conv) {
  if (!conv) return false;

  // 1. Progress Status (Completed, Ended, Closed, Opted Out, etc.)
  const status = String(conv.status || '').toLowerCase().trim();
  if (
    status === 'completed' ||
    status === 'ended' ||
    status === 'closed' ||
    status === 'opted_out' ||
    status === 'opt_out' ||
    status === 'hired' ||
    status === 'placed'
  ) {
    return true;
  }

  // 2. Lead Outcome (e.g., 'Completed - Needs team review', 'Ended - Not qualified')
  const outcome = String(conv.outcome || '').toLowerCase().trim();
  if (
    outcome.startsWith('completed') ||
    outcome.startsWith('ended') ||
    outcome.includes('opted out') ||
    outcome.includes('not qualified') ||
    outcome.includes('closed')
  ) {
    return true;
  }

  // 3. Custom fields or explicit conversation status
  const chatStatus = String(
    conv.chat_status || 
    conv.conversation_status || 
    conv.custom_fields?.status || 
    conv.custom_fields?.outcome || 
    conv.custom_fields?.chat_status || 
    ''
  ).toLowerCase().trim();
  if (
    chatStatus === 'completed' ||
    chatStatus === 'ended' ||
    chatStatus === 'closed' ||
    chatStatus.startsWith('completed') ||
    chatStatus.startsWith('ended')
  ) {
    return true;
  }

  // 4. ATS Status
  const ats = String(conv.ats_status || '').toLowerCase().trim();
  if (ats === 'hired' || ats === 'placed' || ats === 'closed' || ats === 'rejected') {
    return true;
  }

  // 5. Explicit completed status in lead_status
  const leadStatus = String(conv.lead_status || '').toLowerCase().trim();
  if (leadStatus === 'completed' || leadStatus === 'ended' || leadStatus === 'closed' || leadStatus === 'opted_out') {
    return true;
  }

  // 6. Email Provided Check: In the Orbit workflow, email is the final question. Providing email signifies chat completion.
  if (hasProvidedCandidateEmail(conv)) {
    return true;
  }

  // 7. Check last message if it's the Step 10 closing confirmation
  const lastMsg = String(conv.last_message || '').toLowerCase();
  if (
    lastMsg.includes('recruitment team will go through your details') ||
    lastMsg.includes('won\'t continue the recruitment conversation') ||
    lastMsg.includes('our team will review your profile')
  ) {
    return true;
  }

  return false;
}

/**
 * Checks if candidate has provided a valid email address.
 * In the Orbit automation workflow, email is the final question across branches.
 * Providing email signifies chat completion.
 */
export function hasProvidedCandidateEmail(conv) {
  if (!conv) return false;
  const rawEmail = String(
    conv.email || 
    conv.candidate_email || 
    conv.custom_fields?.candidate_email || 
    conv.custom_fields?.email || 
    conv.custom_fields?.Email || 
    ''
  ).trim().toLowerCase();

  if (!rawEmail) return false;
  // Ignore fallback system/internal marketing email
  if (rawEmail === 'mkleads@gmail.com' || rawEmail.includes('orbit.com.au') || rawEmail.includes('admin@')) {
    return false;
  }
  // Standard valid email format check
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail);
}

/**
 * Safely parse date from multiple possible formats (ISO, DD/MM/YYYY, timestamp)
 */
function parseSafeTimestamp(raw) {
  if (!raw) return NaN;
  if (typeof raw === 'number') return raw;
  const direct = Date.parse(raw);
  if (!isNaN(direct)) return direct;

  const dmy = String(raw).match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s*,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10) - 1;
    const year = parseInt(dmy[3], 10);
    let hour = dmy[4] ? parseInt(dmy[4], 10) : 0;
    const min = dmy[5] ? parseInt(dmy[5], 10) : 0;
    const sec = dmy[6] ? parseInt(dmy[6], 10) : 0;
    const ampm = dmy[7] ? dmy[7].toLowerCase() : null;
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    const d = new Date(year, month, day, hour, min, sec);
    if (!isNaN(d.getTime())) return d.getTime();
  }
  return NaN;
}

/**
 * Detailed diagnostic check for a conversation's follow-up eligibility:
 * 1. ONLY if chat is completed/ended -> leave them. If NOT completed -> send follow-ups!
 * 2. Inactive for AT LEAST 3 hours.
 * 3. Inactive for >= 24 hours -> LEAVE IT (Zero Meta fees).
 * 4. At least 3h gap between successive follow-ups.
 */
export function evaluateConversationFollowup(conv) {
  if (!conv) return { eligible: false, reason: 'Invalid conversation' };

  // Rule 1: Only if the chat is completed, leave them. If NOT, send follow-ups!
  if (isChatCompleted(conv)) {
    return { eligible: false, reason: 'Chat completed / ended - Left alone' };
  }

  const phone = String(conv.phone || conv.sender_phone || '').replace(/\D/g, '');
  if (!phone) return { eligible: false, reason: 'No valid phone number' };

  // Rule 2: Inactivity time from last message
  const now = Date.now();
  const lastMsgTime = conv.last_message_at || conv.updated_at || conv.created_at;
  const parsedTime = parseSafeTimestamp(lastMsgTime);
  if (isNaN(parsedTime)) return { eligible: false, reason: 'No message timestamp available' };

  const inactivityMs = now - parsedTime;
  const inactivityHours = inactivityMs / (3600 * 1000);
  const hoursLeftInWindow = Math.max(0, FOLLOWUP_CONFIG.MAX_WINDOW_HOURS - inactivityHours);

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

  // Rule 3: Check gap since our last follow-up (must be AT LEAST 3 hours gap)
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

  return {
    eligible: true,
    isStalled: true,
    inactivityHours: parseFloat(inactivityHours.toFixed(1)),
    hoursLeftInWindow: parseFloat(hoursLeftInWindow.toFixed(1)),
    followupNumber: history.count + 1,
    phone
  };
}

let isCycleInProgress = false;

/**
 * Executes a single follow-up check & dispatch cycle across all conversations.
 * Thread-safe: Protected by isCycleInProgress mutex and processedPhones set.
 */
export async function runAutoFollowupCycle(conversations, onSendMessage) {
  if (!isAutoFollowupEnabled()) return { sentCount: 0, status: 'disabled' };
  if (isCycleInProgress) {
    console.log('[AutoFollowup] Cycle already running, skipping overlapping execution.');
    return { sentCount: 0, status: 'locked' };
  }
  if (!Array.isArray(conversations) || conversations.length === 0 || !onSendMessage) {
    return { sentCount: 0, status: 'idle' };
  }

  isCycleInProgress = true;
  try {
    const state = getFollowupState();
    let sentThisCycle = 0;
    const processedPhones = new Set();

    for (const conv of conversations) {
      const phone = String(conv.phone || conv.sender_phone || '').replace(/\D/g, '');
      if (!phone || processedPhones.has(phone)) continue;

      const evalResult = evaluateConversationFollowup(conv);
      if (!evalResult.eligible) continue;

      // Double-check: ensure at least 3 hours since last message or follow-up
      const now = Date.now();
      const lastSentTime = state[phone]?.lastFollowupAt || (conv.last_message_at ? Date.parse(conv.last_message_at) : 0);
      if (lastSentTime && !isNaN(lastSentTime) && (now - lastSentTime < FOLLOWUP_CONFIG.GAP_HOURS * 3600 * 1000)) {
        continue;
      }

      processedPhones.add(phone);
      const { followupNumber } = evalResult;
      const branch = determineLeadBranch(conv);
      const branchConfig = BRANCHES[branch] || BRANCHES.recruitment;
      const bizId = conv.business_phone_number_id || branchConfig.businessPhoneNumberId;

      // Natural message: "you haven't answered the last question"
      const naturalMessage = generateFollowupMessage(followupNumber);

      // Pre-mark local tracking state immediately to prevent duplicate sends across concurrent tabs
      state[phone] = {
        phone,
        count: followupNumber,
        lastFollowupAt: now,
        lastMessage: naturalMessage
      };
      saveFollowupState(state);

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

        // 2. Log sales/admin activity
        logTeamActivity({
          userId: 'system_auto_followup',
          userName: 'Orbit Auto-Followup Engine',
          userEmail: 'automation@orbit.com.au',
          branch,
          actionType: 'auto_followup_sent',
          leadName: conv.name || phone,
          leadPhone: phone,
          details: `[Auto-Followup #${followupNumber}] Dispatched: you haven't answered the last question`
        });

        sentThisCycle++;

        // 3. Rate-limit pause (1.5 seconds between outbound WhatsApp dispatches)
        await new Promise(r => setTimeout(r, 1500));

      } catch (err) {
        console.error(`Failed to auto-send follow-up to ${phone}:`, err);
      }
    }

    if (sentThisCycle > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('orbit:auto_followup_dispatched', { detail: { sentCount: sentThisCycle } }));
    }

    return { sentCount: sentThisCycle, status: 'active' };
  } finally {
    isCycleInProgress = false;
  }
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
