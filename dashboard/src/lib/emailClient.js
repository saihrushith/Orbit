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
  EMAIL_MESSAGES: 'orbit_email_messages_v3',
  EMAIL_LEADS: 'orbit_email_leads_v3',
  EMAIL_SUMMARIES: 'orbit_email_summaries_v3',
  EMAIL_CONFIG: 'orbit_email_config_v3'
};


/**
 * Official Main Email HTML Template (Matches n8n "Build main email" node exactly)
 */
export function buildMainEmailHtml(contactName = 'there', company = 'your organisation') {
  const firstName = (contactName || 'there').split(' ')[0].trim() || 'there';
  const comp = (company || 'your organisation').trim();
  return `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;max-width:680px;">
<p style="margin:0 0 14px 0;">Hi ${firstName},</p>
<p style="margin:0 0 14px 0;">I’m reaching out from Orbit Migration Advisory to introduce our support for Australian healthcare providers managing international recruitment and employer-sponsored visa pathways.</p>
<p style="margin:0 0 14px 0;">We help employers navigate the process from overseas candidate selection and recruitment through to sponsorship, visa applications and ongoing migration requirements.</p>
<p style="margin:0 0 14px 0;">For hospitals and healthcare organisations managing workforce shortages, having the right recruitment and migration support can help reduce administrative pressure on HR teams and make international hiring easier to manage.</p>
<p style="margin:0 0 14px 0;">Is ${comp} currently recruiting internationally or considering employer sponsorship to fill hard-to-fill healthcare roles?</p>
<p style="margin:0 0 14px 0;">If so, I’d welcome a brief conversation to understand your workforce requirements and explore whether we could assist.</p>
<p style="margin:18px 0 2px 0;">Kind regards,<br><strong>Maria</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
<p style="margin:4px 0 16px 0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
<p style="font-size:11px;color:#777;line-height:1.4;border-top:1px solid #e1dfdd;padding-top:10px;margin-top:16px;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory. and unauthorized possession or use may have legal consequences. If you are not the intended recipient of this message, please leave a reply with “REMOVE” in the subject line, and notify the sender. Thank You. conditions apply.</p>
</div>`;
}

/**
 * Official Main Email Plain Text Template
 */
export function buildMainEmailText(contactName = 'there', company = 'your organisation') {
  const firstName = (contactName || 'there').split(' ')[0].trim() || 'there';
  const comp = (company || 'your organisation').trim();
  return `Hi ${firstName},

I’m reaching out from Orbit Migration Advisory to introduce our support for Australian healthcare providers managing international recruitment and employer-sponsored visa pathways.

We help employers navigate the process from overseas candidate selection and recruitment through to sponsorship, visa applications and ongoing migration requirements.

For hospitals and healthcare organisations managing workforce shortages, having the right recruitment and migration support can help reduce administrative pressure on HR teams and make international hiring easier to manage.

Is ${comp} currently recruiting internationally or considering employer sponsorship to fill hard-to-fill healthcare roles?

If so, I’d welcome a brief conversation to understand your workforce requirements and explore whether we could assist.

Kind regards,
Maria | Business Development Executive,
Orbit Migration Advisory Pty Ltd - Australia.

[Orbit Migration Advisory Logo]
Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory. and unauthorized possession or use may have legal consequences. If you are not the intended recipient of this message, please leave a reply with “REMOVE” in the subject line, and notify the sender. Thank You. conditions apply.`;
}

/**
 * Enriches any email message with proper HTML structure, preventing collapsed text.
 */
export function enrichEmailMessage(msg) {
  if (!msg) return msg;
  const copy = { ...msg };

  const isOutbound = copy.direction === 'outbound' || 
    copy.folder === 'sent' || 
    (copy.sender_email && copy.sender_email.includes('maria@orbit'));

  const needsOutboundHtmlHeal = isOutbound && (
    !copy.body_html ||
    copy.body_html.length < 280 ||
    !copy.body_html.includes('<p>')
  );

  const contact = copy.contact_name || (copy.recipient_name && !copy.recipient_name.includes('@') ? copy.recipient_name : 'there');
  const comp = copy.company || 'your organisation';

  if (needsOutboundHtmlHeal) {
    copy.body_html = buildMainEmailHtml(contact, comp);
    if (!copy.body_text || copy.body_text.length < 280) {
      copy.body_text = buildMainEmailText(contact, comp);
    }
  } else if (!copy.body_html && copy.body_text) {
    copy.body_html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;white-space:pre-wrap;">${copy.body_text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`;
  }

  if (!copy.body_text && copy.body_html) {
    copy.body_text = copy.body_html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  if (!copy.snippet) {
    const plain = (copy.body_text || '').replace(/\s+/g, ' ').trim();
    copy.snippet = plain.slice(0, 150) + (plain.length > 150 ? '...' : '');
  }

  return copy;
}

// --- Local Storage Helpers ---
export function getLocalEmailMessages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EMAIL_MESSAGES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(enrichEmailMessage);
    }
    // Migration: check v2 and heal
    const rawV2 = localStorage.getItem('orbit_email_messages_v2');
    if (rawV2) {
      const parsedV2 = JSON.parse(rawV2);
      if (Array.isArray(parsedV2) && parsedV2.length > 0) {
        const enriched = parsedV2.map(enrichEmailMessage);
        saveLocalEmailMessages(enriched);
        return enriched;
      }
    }
  } catch (e) {
    console.warn('Error reading local email messages:', e);
  }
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
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Error reading local email leads:', e);
  }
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
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Error reading local email summaries:', e);
  }
  return INITIAL_EMAIL_SUMMARIES;
}

export function saveLocalEmailSummaries(summaries) {
  try {
    localStorage.setItem(STORAGE_KEYS.EMAIL_SUMMARIES, JSON.stringify(summaries));
  } catch (e) {
    console.warn('Error saving local email summaries:', e);
  }
}

// --- Google Sheets Live Synchronizer (Matches n8n Google Sheet) ---
const GOOGLE_SHEET_ID = '1YBDM3mpUFIjIHSc9ALRahRYVyx7A5j34HCsHKaI6kT0';

export async function fetchGoogleSheetSummaries() {
  try {
    const url = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/gviz/tq?tqx=out:json&sheet=Summary`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const text = await res.text();
    const json = JSON.parse(text.substring(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const rows = json.table.rows.map(r => {
      const c = r.c;
      if (!c || !c[0]) return null;
      return {
        summary_date: c[0] ? (c[0].f || c[0].v) : '',
        total_sent: Number(c[1] ? (c[1].f || c[1].v) : 0),
        bounced: Number(c[2] ? (c[2].f || c[2].v) : 0),
        automated_reply: Number(c[3] ? (c[3].f || c[3].v) : 0),
        hot: Number(c[4] ? (c[4].f || c[4].v) : 0),
        warm: Number(c[5] ? (c[5].f || c[5].v) : 0),
        cold: Number(c[6] ? (c[6].f || c[6].v) : 0),
        notes: c[7] ? (c[7].f || c[7].v) : ''
      };
    }).filter(Boolean).filter(s => s.summary_date);
    return rows;
  } catch (e) {
    console.warn('Error fetching Google Sheet summaries:', e);
    return [];
  }
}

export async function fetchGoogleSheetLeads() {
  try {
    const url = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/gviz/tq?tqx=out:json&sheet=Raw%20Data`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const text = await res.text();
    const json = JSON.parse(text.substring(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const leads = json.table.rows.map((r, idx) => {
      const c = r.c;
      const getVal = (index) => (c && c[index] ? (c[index].f || c[index].v) : '');
      const email = String(getVal(6) || '').trim().toLowerCase();
      if (!email || !email.includes('@')) return null;
      return {
        id: 'lead_' + idx,
        row_number: idx + 2,
        email: email,
        contact_name: getVal(1) || (getVal(2) + ' ' + getVal(3)).trim(),
        role: getVal(4) || getVal(13) || 'Director Of Operations',
        company: getVal(7) || 'Beyond Care',
        industry: getVal(10) || 'Hospitals and Health Care',
        state: getVal(20) || 'NSW',
        status: getVal(23) || 'Not Responded',
        main_sent_date: getVal(24) || null,
        followup_sent_date: getVal(25) || null,
        responded_date: getVal(29) || null,
        reply_type: getVal(32) || null,
        reply_snippet: getVal(33) || '',
        lead_class: getVal(36) || 'Neutral',
        lead_reason: getVal(37) || 'Outreach sent'
      };
    }).filter(Boolean);
    return leads;
  } catch (e) {
    console.warn('Error fetching Google Sheet leads:', e);
    return [];
  }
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
        const enriched = data.map(enrichEmailMessage);
        saveLocalEmailMessages(enriched);
        return enriched;
      }
    } catch (e) {
      console.warn('Supabase email_messages fetch error, using fallback:', e);
    }
  }

  const local = getLocalEmailMessages();
  if (local && local.length > 0) {
    const enriched = local.map(enrichEmailMessage);
    if (folder === 'all') return enriched;
    if (folder === 'sent') return enriched.filter(m => m.folder === 'sent' || m.direction === 'outbound');
    if (folder === 'inbox') return enriched.filter(m => m.folder === 'inbox' || m.direction === 'inbound');
    if (['hot', 'warm', 'cold'].includes(folder)) {
      return enriched.filter(m => (m.lead_class || '').toLowerCase() === folder);
    }
    return enriched.filter(m => m.folder === folder);
  }

  // Derive sent messages from sheet leads where main_sent_date exists
  const sheetLeads = await fetchGoogleSheetLeads();
  const derivedSent = sheetLeads
    .filter(l => l.main_sent_date)
    .map(l => {
      const contactName = l.contact_name || l.email.split('@')[0];
      const company = l.company || 'Beyond Care';
      return {
        id: 'msg_sent_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        thread_id: 'thread_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        direction: 'outbound',
        folder: 'sent',
        sender_email: 'maria@orbitmigrationadvisory.com',
        sender_name: 'Maria | Business Development Executive',
        recipient_email: l.email,
        recipient_name: contactName,
        subject: `Employer Sponsorship Support | ${company}`,
        snippet: `Hi ${contactName.split(' ')[0]}, I'm reaching out from Orbit Migration Advisory to introduce our support for Australian healthcare providers...`,
        body_html: buildMainEmailHtml(contactName, company),
        body_text: buildMainEmailText(contactName, company),
        lead_class: l.lead_class || 'Neutral',
        lead_reason: 'Main outreach email sent via n8n batch (Hostinger SMTP)',
        company: company,
        contact_name: contactName,
        is_read: true,
        date: l.main_sent_date
      };
    });

  if (derivedSent.length > 0) {
    const enriched = derivedSent.map(enrichEmailMessage);
    saveLocalEmailMessages(enriched);
    if (folder === 'sent' || folder === 'all') return enriched;
    return [];
  }

  return [];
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
      console.warn('Supabase email_campaign_leads fetch error, using fallback:', e);
    }
  }

  // Fallback: Synchronize with Live Google Sheet "Raw Data" tab
  const sheetLeads = await fetchGoogleSheetLeads();
  if (sheetLeads && sheetLeads.length > 0) {
    saveLocalEmailLeads(sheetLeads);
    return sheetLeads;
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
        saveLocalEmailSummaries(data);
        return data;
      }
    } catch (e) {
      console.warn('Supabase email_daily_summaries fetch error, using fallback:', e);
    }
  }

  // Fallback: Synchronize with Live Google Sheet "Summary" tab
  const sheetSummaries = await fetchGoogleSheetSummaries();
  if (sheetSummaries && sheetSummaries.length > 0) {
    saveLocalEmailSummaries(sheetSummaries);
    return sheetSummaries;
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
