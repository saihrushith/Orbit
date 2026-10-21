// ============================================================================
// ORBIT AU: Auto Follow-Up controls for the dashboard
//
// Sending happens on the server (/api/auto-followup), triggered on a schedule,
// so follow-ups go out once even when several dashboards are open, and keep
// going when none are. This module only reads/writes the on/off switch,
// triggers a manual run, and computes metrics for the UI.
// The eligibility rules live in followupRules.js (shared with the server).
// ============================================================================

import { getSupabaseInstance, getAccessToken } from './supabaseClient.js';
import { evaluateConversationFollowup } from './followupRules.js';

export {
  FOLLOWUP_CONFIG,
  evaluateConversationFollowup,
  generateFollowupMessage,
  isChatCompleted,
  hasProvidedCandidateEmail
} from './followupRules.js';

let enabledCache = false;

export function isAutoFollowupEnabled() {
  return enabledCache;
}

// Reads the shared switch from app_settings
export async function loadAutoFollowupEnabled() {
  const client = getSupabaseInstance();
  if (!client) return enabledCache;
  const { data, error } = await client
    .from('app_settings')
    .select('value')
    .eq('key', 'auto_followup_enabled')
    .maybeSingle();
  if (!error) enabledCache = data?.value === 'true';
  return enabledCache;
}

// Only admins can change the switch (enforced by RLS on app_settings)
export async function setAutoFollowupEnabled(enabled) {
  const client = getSupabaseInstance();
  if (!client) return { success: false, error: 'Database connection is not configured.' };
  const { error } = await client
    .from('app_settings')
    .upsert([{
      key: 'auto_followup_enabled',
      value: enabled ? 'true' : 'false',
      description: 'Server-side WhatsApp auto follow-up switch (admin only)'
    }], { onConflict: 'key' });
  if (error) return { success: false, error: error.message };
  enabledCache = Boolean(enabled);
  window.dispatchEvent(new CustomEvent('orbit:auto_followup_toggle', { detail: { enabled: enabledCache } }));
  return { success: true };
}

// Runs one server-side follow-up cycle now (admins only)
export async function runAutoFollowupNow() {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const res = await fetch('/api/auto-followup', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) {
    throw new Error(payload.error || `Follow-up run failed (HTTP ${res.status})`);
  }
  window.dispatchEvent(new CustomEvent('orbit:auto_followup_dispatched', { detail: { sentCount: payload.sent } }));
  return payload;
}

/**
 * Returns summary metrics for the Auto-Followup Engine UI.
 */
export function getAutoFollowupMetrics(conversations = []) {
  let totalSent = 0;
  let tracked = 0;
  let eligibleCount = 0;
  let inWindowStalled = 0;
  let expiredCount = 0;

  conversations.forEach(c => {
    const count = Number(c.auto_followup_count) || 0;
    totalSent += count;
    if (count > 0) tracked++;

    const res = evaluateConversationFollowup(c);
    if (res.eligible) eligibleCount++;
    if (res.isStalled && !res.windowExpired) inWindowStalled++;
    if (res.windowExpired) expiredCount++;
  });

  return {
    enabled: enabledCache,
    totalSent,
    eligibleCount,
    inWindowStalled,
    expiredCount,
    activeCandidatesTracked: tracked
  };
}
