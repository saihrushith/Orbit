// ============================================================================
// ORBIT AU • EMAIL AUTOMATION CLIENT
// Interacts with Supabase (email_messages, email_campaign_leads, email_daily_summaries)
// with seamless LocalStorage fallback and real-time syncing.
// Hostinger Account: maria@orbitmigrationadvisory.com
// ============================================================================

import { getSupabaseInstance } from './supabaseClient';
import { 
  HOSTINGER_ACCOUNT_CONFIG, 
  INITIAL_EMAIL_MESSAGES, 
  INITIAL_EMAIL_LEADS, 
  INITIAL_EMAIL_SUMMARIES 
} from './emailMockData';

const STORAGE_KEYS = {
  EMAIL_MESSAGES: 'orbit_email_messages_v1',
  EMAIL_LEADS: 'orbit_email_leads_v1',
  EMAIL_SUMMARIES: 'orbit_email_summaries_v1',
  EMAIL_CONFIG: 'orbit_email_config_v1'
};

// --- Local Storage Helpers ---
export function getLocalEmailMessages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EMAIL_MESSAGES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Error reading local email messages:', e);
  }
  saveLocalEmailMessages(INITIAL_EMAIL_MESSAGES);
  return INITIAL_EMAIL_MESSAGES;
}

export function saveLocalEmailMessages(messages) {
  try {
    localStorage.setItem(STORAGE_KEYS.EMAIL_MESSAGES, JSON.stringify(messages));
  } catch (e) {
    console.warn('Error saving local email messages:', e);
  }
}

export function getLocalEmailLeads() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EMAIL_LEADS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Error reading local email leads:', e);
  }
  saveLocalEmailLeads(INITIAL_EMAIL_LEADS);
  return INITIAL_EMAIL_LEADS;
}

export function saveLocalEmailLeads(leads) {
  try {
    localStorage.setItem(STORAGE_KEYS.EMAIL_LEADS, JSON.stringify(leads));
  } catch (e) {
    console.warn('Error saving local email leads:', e);
  }
}

export function getLocalEmailSummaries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EMAIL_SUMMARIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Error reading local email summaries:', e);
  }
  return INITIAL_EMAIL_SUMMARIES;
}

// --- Supabase / Live Fetching ---

/**
 * Fetch all email messages with folder filtering
 */
export async function fetchEmailMessages(folder = 'inbox') {
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      let query = supabase
        .from('email_messages')
        .select('*')
        .order('date', { ascending: false });

      if (folder && folder !== 'all') {
        if (folder === 'hot') {
          query = query.eq('lead_class', 'Hot');
        } else if (folder === 'warm') {
          query = query.eq('lead_class', 'Warm');
        } else if (folder === 'cold') {
          query = query.eq('lead_class', 'Cold');
        } else {
          query = query.eq('folder', folder);
        }
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        // Merge with local storage
        const local = getLocalEmailMessages();
        const mergedMap = new Map();
        local.forEach(m => mergedMap.set(m.id, m));
        data.forEach(m => mergedMap.set(m.id, m));
        const merged = Array.from(mergedMap.values()).sort((a,b) => new Date(b.date) - new Date(a.date));
        saveLocalEmailMessages(merged);
        return merged;
      }
    } catch (e) {
      console.warn('Supabase email_messages fetch error, using local fallback:', e);
    }
  }
  return getLocalEmailMessages();
}

/**
 * Fetch all leads from the email campaign (matches Raw Data sheet)
 */
export async function fetchEmailLeads() {
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('email_campaign_leads')
        .select('*')
        .order('row_number', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        saveLocalEmailLeads(data);
        return data;
      }
    } catch (e) {
      console.warn('Supabase email_campaign_leads fetch error, using local fallback:', e);
    }
  }
  return getLocalEmailLeads();
}

/**
 * Fetch daily summaries and rollups (matches Summary sheet)
 */
export async function fetchEmailSummaries() {
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('email_daily_summaries')
        .select('*')
        .order('summary_date', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        return data;
      }
    } catch (e) {
      console.warn('Supabase email_daily_summaries fetch error, using local fallback:', e);
    }
  }
  return getLocalEmailSummaries();
}

/**
 * Send an email reply from Outlook interface:
 * Saves to Sent Items folder, persists to Supabase if connected,
 * and updates local cache.
 */
export async function sendEmailReply({
  threadId,
  recipientEmail,
  recipientName,
  subject,
  bodyHtml,
  bodyText,
  leadClass = 'Neutral',
  company = '',
  contactName = '',
  inReplyTo = null
}) {
  const now = new Date().toISOString();
  const newMsg = {
    id: `msg_reply_${Date.now()}`,
    thread_id: threadId || `thread_${Date.now()}`,
    direction: 'outbound',
    folder: 'sent',
    sender_email: HOSTINGER_ACCOUNT_CONFIG.email,
    sender_name: HOSTINGER_ACCOUNT_CONFIG.displayName,
    recipient_email: recipientEmail,
    recipient_name: recipientName || contactName || recipientEmail,
    subject: subject.startsWith('Re:') ? subject : `Re: ${subject}`,
    snippet: (bodyText || bodyHtml.replace(/<[^>]+>/g, '')).slice(0, 150) + '...',
    body_html: bodyHtml,
    body_text: bodyText || bodyHtml.replace(/<[^>]+>/g, ''),
    lead_class: leadClass,
    lead_reason: 'Direct reply sent by Maria via Outlook Web Workspace.',
    company: company,
    contact_name: contactName || recipientName,
    is_read: true,
    is_flagged: false,
    in_reply_to: inReplyTo,
    date: now
  };

  // 1. Save to local storage
  const currentMessages = getLocalEmailMessages();
  const updated = [newMsg, ...currentMessages];
  saveLocalEmailMessages(updated);

  // 2. Try Supabase insert
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      await supabase.from('email_messages').insert([{
        thread_id: newMsg.thread_id,
        direction: 'outbound',
        folder: 'sent',
        sender_email: newMsg.sender_email,
        sender_name: newMsg.sender_name,
        recipient_email: newMsg.recipient_email,
        recipient_name: newMsg.recipient_name,
        subject: newMsg.subject,
        body_html: newMsg.body_html,
        body_text: newMsg.body_text,
        lead_class: newMsg.lead_class,
        lead_reason: newMsg.lead_reason,
        company: newMsg.company,
        contact_name: newMsg.contact_name,
        is_read: true,
        date: now
      }]);

      // If matching lead exists, update responded_date
      await supabase
        .from('email_campaign_leads')
        .update({
          status: 'Responded',
          responded_date: now,
          updated_at: now
        })
        .eq('email', recipientEmail);
    } catch (e) {
      console.warn('Error saving sent reply to Supabase:', e);
    }
  }

  return newMsg;
}

/**
 * Compose a brand new outreach or direct message
 */
export async function composeNewEmail({
  recipientEmail,
  recipientName,
  subject,
  bodyHtml,
  bodyText,
  company = ''
}) {
  const now = new Date().toISOString();
  const newMsg = {
    id: `msg_compose_${Date.now()}`,
    thread_id: `thread_manual_${Date.now()}`,
    direction: 'outbound',
    folder: 'sent',
    sender_email: HOSTINGER_ACCOUNT_CONFIG.email,
    sender_name: HOSTINGER_ACCOUNT_CONFIG.displayName,
    recipient_email: recipientEmail,
    recipient_name: recipientName || recipientEmail,
    subject: subject,
    snippet: (bodyText || bodyHtml.replace(/<[^>]+>/g, '')).slice(0, 150) + '...',
    body_html: bodyHtml,
    body_text: bodyText || bodyHtml.replace(/<[^>]+>/g, ''),
    lead_class: 'Neutral',
    lead_reason: 'Direct outreach initiated via Outlook interface.',
    company: company,
    contact_name: recipientName,
    is_read: true,
    is_flagged: false,
    date: now
  };

  const currentMessages = getLocalEmailMessages();
  const updated = [newMsg, ...currentMessages];
  saveLocalEmailMessages(updated);

  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      await supabase.from('email_messages').insert([{
        thread_id: newMsg.thread_id,
        direction: 'outbound',
        folder: 'sent',
        sender_email: newMsg.sender_email,
        sender_name: newMsg.sender_name,
        recipient_email: newMsg.recipient_email,
        recipient_name: newMsg.recipient_name,
        subject: newMsg.subject,
        body_html: newMsg.body_html,
        body_text: newMsg.body_text,
        lead_class: 'Neutral',
        company: company,
        contact_name: recipientName,
        is_read: true,
        date: now
      }]);
    } catch (e) {
      console.warn('Error saving composed email to Supabase:', e);
    }
  }

  return newMsg;
}

/**
 * Update message categorization (Hot / Warm / Cold)
 */
export async function updateMessageClassification(messageId, newClass, reason = '') {
  const currentMessages = getLocalEmailMessages();
  const updated = currentMessages.map(m => {
    if (m.id === messageId) {
      return { ...m, lead_class: newClass, lead_reason: reason || m.lead_reason };
    }
    return m;
  });
  saveLocalEmailMessages(updated);

  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      await supabase
        .from('email_messages')
        .update({ lead_class: newClass, lead_reason: reason })
        .eq('id', messageId);
    } catch (e) {
      console.warn('Error updating message classification on Supabase:', e);
    }
  }

  return updated;
}

/**
 * Mark an email as read
 */
export async function markEmailReadStatus(messageId, isRead = true) {
  const currentMessages = getLocalEmailMessages();
  const updated = currentMessages.map(m => m.id === messageId ? { ...m, is_read: isRead } : m);
  saveLocalEmailMessages(updated);

  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      await supabase
        .from('email_messages')
        .update({ is_read: isRead })
        .eq('id', messageId);
    } catch (e) {}
  }
  return updated;
}

/**
 * Delete / Move to Trash
 */
export async function deleteEmailMessage(messageId) {
  const currentMessages = getLocalEmailMessages();
  const updated = currentMessages.map(m => {
    if (m.id === messageId) {
      return { ...m, folder: 'trash' };
    }
    return m;
  });
  saveLocalEmailMessages(updated);

  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      await supabase
        .from('email_messages')
        .update({ folder: 'trash' })
        .eq('id', messageId);
    } catch (e) {}
  }
  return updated;
}
