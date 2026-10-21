// ============================================================================
// ORBIT AU: Auto Follow-Up Rules (pure, shared by the browser UI and /api/auto-followup)
// Exact Rules:
// 1. Only if the chat is completed/ended, leave them.
//    If NOT completed, follow up with them!
// 2. Rather than guessing questions, tell them: "you haven't answered the last question"
// 3. Gap between reminders must be AT LEAST 3 hours
// 4. If 24 hours have passed since the candidate's last inbound message, LEAVE IT
//    (outside Meta's free customer-service window)
// 5. As many follow-ups as can fit in the 24h window
// 6. Natural conversational language, NO candidate names
//
// This module must stay free of browser APIs (localStorage, window) so the
// serverless function can import it.
// ============================================================================

export const FOLLOWUP_CONFIG = {
  GAP_HOURS: 3,           // Minimum gap between reminders (at least 3 hours)
  MAX_WINDOW_HOURS: 24    // Leave it once 24h have passed since the candidate last wrote
};

const HOUR_MS = 3600 * 1000;

/**
 * Natural conversational follow-up wording generator.
 * Directly reminds candidates: "you haven't answered the last question".
 * STRICT RULE: No candidate names are used.
 */
export function generateFollowupMessage(followupNumber) {
  const templates = [
    `Hi! 👋 Just checking in—it looks like you haven't answered the last question. Could you please let us know so we can guide you on the next steps? 🇦🇺`,
    `Hi! Following up on our previous note—you haven't answered the last question yet. Whenever you have a moment, please reply so our team can review your profile! 🙂`,
    `Hi! Just a quick check-in—you haven't answered the last question. Whenever you have a second, please send your answer so we can keep things moving! 📄`,
    `Hi! Hope you're having a good day—just checking in as you haven't answered the last question. Feel free to reply whenever you are free! 🇦🇺`,
    `Hi! Checking in again—we noticed you haven't answered the last question. Feel free to reply whenever you have a moment! 👍`,
    `Hi! A quick reminder—you haven't answered the last question. If you are still interested in opportunities in Australia, please let us know! 🌏`,
    `Hi! Checking in one last time—you haven't answered the last question. If you would like to proceed with your application, please drop your answer here today! 🚀`
  ];

  const idx = Math.min(Math.max(0, followupNumber - 1), templates.length - 1);
  return templates[idx];
}

/**
 * Checks if candidate has provided a valid email address.
 * In the Orbit automation workflow, email is the final question across branches.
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
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail);
}

/**
 * Checks if a conversation is completed or ended.
 * STRICT RULE: Only if the chat is completed/ended, leave them.
 */
export function isChatCompleted(conv) {
  if (!conv) return false;

  const status = String(conv.status || '').toLowerCase().trim();
  if (['completed', 'ended', 'closed', 'opted_out', 'opt_out', 'hired', 'placed'].includes(status)) {
    return true;
  }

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

  const ats = String(conv.ats_status || '').toLowerCase().trim();
  if (['hired', 'placed', 'closed', 'rejected'].includes(ats)) {
    return true;
  }

  const leadStatus = String(conv.lead_status || '').toLowerCase().trim();
  if (['completed', 'ended', 'closed', 'opted_out'].includes(leadStatus)) {
    return true;
  }

  // Email is the final question in the Orbit workflow: providing it signifies completion.
  if (hasProvidedCandidateEmail(conv)) {
    return true;
  }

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
 * Safely parse date from multiple possible formats (ISO, DD/MM/YYYY, timestamp)
 */
export function parseSafeTimestamp(raw) {
  if (!raw) return NaN;
  if (typeof raw === 'number') return raw;
  const direct = Date.parse(raw);
  if (!isNaN(direct)) return direct;

  const dmy = String(raw).match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s*,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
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
 * Follow-up eligibility for one conversation.
 *
 * Timing is measured from `last_inbound_at` (the candidate's last message), not
 * `last_message_at`: our own follow-ups update `last_message_at`, which used to
 * reset the 24h window forever and keep messaging stalled leads every 3 hours.
 *
 * `last_auto_followup_at` / `auto_followup_count` are columns on `conversations`
 * maintained by the database (see supabase/migrations).
 */
export function evaluateConversationFollowup(conv, now = Date.now()) {
  if (!conv) return { eligible: false, reason: 'Invalid conversation' };

  if (isChatCompleted(conv)) {
    return { eligible: false, reason: 'Chat completed / ended - Left alone' };
  }

  const phone = String(conv.phone || conv.sender_phone || '').replace(/\D/g, '');
  if (!phone) return { eligible: false, reason: 'No valid phone number' };

  const lastInbound = parseSafeTimestamp(conv.last_inbound_at);
  if (isNaN(lastInbound)) {
    return { eligible: false, reason: 'Candidate has not messaged yet (outside WhatsApp service window)' };
  }

  const sinceInboundHours = (now - lastInbound) / HOUR_MS;
  const hoursLeftInWindow = Math.max(0, FOLLOWUP_CONFIG.MAX_WINDOW_HOURS - sinceInboundHours);

  if (sinceInboundHours >= FOLLOWUP_CONFIG.MAX_WINDOW_HOURS) {
    return {
      eligible: false,
      isStalled: true,
      reason: `Candidate last wrote ${sinceInboundHours.toFixed(1)}h ago (>= 24h) - Left alone to avoid Meta charges`,
      inactivityHours: sinceInboundHours,
      hoursLeftInWindow: 0,
      windowExpired: true
    };
  }

  // Any activity (bot, human or follow-up) within the gap means we wait.
  const lastActivity = parseSafeTimestamp(conv.last_message_at);
  const sinceActivityHours = isNaN(lastActivity) ? sinceInboundHours : (now - lastActivity) / HOUR_MS;
  if (sinceActivityHours < FOLLOWUP_CONFIG.GAP_HOURS) {
    const hoursToWait = (FOLLOWUP_CONFIG.GAP_HOURS - sinceActivityHours).toFixed(1);
    return {
      eligible: false,
      isStalled: false,
      reason: `Active within last ${sinceActivityHours.toFixed(1)}h (Follow-up due in ${hoursToWait}h)`,
      inactivityHours: sinceActivityHours,
      hoursLeftInWindow
    };
  }

  const lastFollowup = parseSafeTimestamp(conv.last_auto_followup_at);
  if (!isNaN(lastFollowup) && now - lastFollowup < FOLLOWUP_CONFIG.GAP_HOURS * HOUR_MS) {
    const nextDueMinutes = Math.ceil((FOLLOWUP_CONFIG.GAP_HOURS * HOUR_MS - (now - lastFollowup)) / 60000);
    return {
      eligible: false,
      isStalled: true,
      reason: `At least 3h gap required between follow-ups (next due in ${nextDueMinutes}m)`,
      inactivityHours: sinceActivityHours,
      hoursLeftInWindow
    };
  }

  return {
    eligible: true,
    isStalled: true,
    inactivityHours: parseFloat(sinceActivityHours.toFixed(1)),
    hoursLeftInWindow: parseFloat(hoursLeftInWindow.toFixed(1)),
    followupNumber: (Number(conv.auto_followup_count) || 0) + 1,
    phone
  };
}
