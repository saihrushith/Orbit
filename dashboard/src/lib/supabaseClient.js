import { createClient } from '@supabase/supabase-js';
import { INITIAL_CONVERSATIONS, INITIAL_MESSAGES } from './mockData.js';
import { ALL_HISTORICAL_CONVERSATIONS, ALL_HISTORICAL_MESSAGES } from './allHistoricalLeads.js';
import { checkSecureAuth, loginWithSecurePasscode, logoutSecure } from './security.js';
import { parseTimestamp, getConversationSortTime, computeAutoLeadStatus, resolveLeadStatus, getManualStatusOverrides, setManualStatusOverride, countCandidateAnswers, isRealScreeningDate } from './formatters.js';

// LocalStorage Keys for credentials and settings
const STORAGE_KEYS = {
  SUPABASE_URL: 'orbit_supabase_url',
  SUPABASE_KEY: 'orbit_supabase_key',
  WA_PHONE_ID_1: 'orbit_wa_phone_id_1',
  WA_PHONE_ID_2: 'orbit_wa_phone_id_2',
  WA_TOKEN: 'orbit_wa_token',
  N8N_SHEETS_WEBHOOK: 'orbit_n8n_sheets_webhook_url',
  THEME: 'orbit_theme',
  MASTER_AUTH: 'orbit_auth_session',
  LOCAL_CONVERSATIONS: 'orbit_local_conversations',
  LOCAL_MESSAGES: 'orbit_local_messages'
};

export const isUUID = (str) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

export const getStoredCredentials = () => {
  const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};
  let defaultUrl = env.VITE_SUPABASE_URL || 'https://xpgmplgbqxmzphawhrnv.supabase.co';
  // Use /supabase-proxy in browser (both localhost and deployed on Vercel) to completely bypass ISP DNS sinkholes
  if (typeof window !== 'undefined') {
    defaultUrl = `${window.location.origin}/supabase-proxy`;
  }

  let storedUrl = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.SUPABASE_URL) : null;
  // Automatically migrate stored URL to proxy if empty or pointing to blocked supabase.co domain
  if (!storedUrl || (typeof window !== 'undefined' && storedUrl.includes('xpgmplgbqxmzphawhrnv.supabase.co'))) {
    storedUrl = defaultUrl;
    if (typeof localStorage !== 'undefined') {
      try { localStorage.setItem(STORAGE_KEYS.SUPABASE_URL, defaultUrl); } catch (e) {}
    }
  }

  return {
    supabaseUrl: storedUrl,
    supabaseKey: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.SUPABASE_KEY) : null) || env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI',
    waPhoneId1: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.WA_PHONE_ID_1) : null) || env.VITE_WA_PHONE_ID_1 || '1332437583293252', // Main (+61 420 746 737)
    waPhoneId2: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.WA_PHONE_ID_2) : null) || env.VITE_WA_PHONE_ID_2 || '1326541553874195', // Second (+61 424 035 081)
    waToken: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.WA_TOKEN) : null) || env.VITE_WA_TOKEN || '',
    n8nSheetsWebhook: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.N8N_SHEETS_WEBHOOK) : null) || env.VITE_N8N_SHEETS_WEBHOOK_URL || 'https://script.google.com/macros/s/AKfycbw5LgX5XqvVDr34fOdeiJdTTbu1m40t1pf2AhKkfeIAI86SoG9yXdjj4LylovpADMU/exec'
  };
};

export const saveStoredCredentials = ({ supabaseUrl, supabaseKey, waPhoneId1, waPhoneId2, waToken, n8nSheetsWebhook }) => {
  if (supabaseUrl !== undefined) localStorage.setItem(STORAGE_KEYS.SUPABASE_URL, supabaseUrl.trim());
  if (supabaseKey !== undefined) localStorage.setItem(STORAGE_KEYS.SUPABASE_KEY, supabaseKey.trim());
  if (waPhoneId1 !== undefined) localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_1, waPhoneId1.trim());
  if (waPhoneId2 !== undefined) localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_2, waPhoneId2.trim());
  if (waToken !== undefined) localStorage.setItem(STORAGE_KEYS.WA_TOKEN, waToken.trim());
  if (n8nSheetsWebhook !== undefined) localStorage.setItem(STORAGE_KEYS.N8N_SHEETS_WEBHOOK, n8nSheetsWebhook.trim());
  initClient();

  // Also sync to Supabase app_settings so all company teammates automatically inherit them
  if (supabaseInstance) {
    const upserts = [];
    if (waToken && waToken.trim()) upserts.push({ key: 'whatsapp_access_token', value: waToken.trim(), description: 'Meta WhatsApp Permanent System User Access Token' });
    if (waPhoneId1 && waPhoneId1.trim()) upserts.push({ key: 'whatsapp_phone_number_id', value: waPhoneId1.trim(), description: 'Meta WhatsApp Line 1 Phone Number ID' });
    if (waPhoneId2 && waPhoneId2.trim()) upserts.push({ key: 'whatsapp_phone_number_id_2', value: waPhoneId2.trim(), description: 'Meta WhatsApp Line 2 Phone Number ID' });
    if (n8nSheetsWebhook && n8nSheetsWebhook.trim()) upserts.push({ key: 'n8n_sheets_webhook_url', value: n8nSheetsWebhook.trim(), description: 'n8n Webhook for Google Sheets CRM sync' });
    if (upserts.length > 0) {
      supabaseInstance.from('app_settings').upsert(upserts, { onConflict: 'key' }).then(() => {});
    }
  }
};

let supabaseInstance = null;

export const getSupabaseInstance = () => supabaseInstance;

// Automatically load company credentials stored in Supabase app_settings table
export const loadRemoteAppSettings = async () => {
  if (!supabaseInstance) return;
  try {
    const { data, error } = await supabaseInstance
      .from('app_settings')
      .select('*');
    if (!error && data && data.length > 0) {
      data.forEach(item => {
        if (item.key === 'whatsapp_access_token' && item.value) {
          localStorage.setItem(STORAGE_KEYS.WA_TOKEN, item.value.trim());
        }
        if (item.key === 'whatsapp_phone_number_id' && item.value) {
          localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_1, item.value.trim());
        }
        if (item.key === 'whatsapp_phone_number_id_2' && item.value) {
          localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_2, item.value.trim());
        }
        if (item.key === 'n8n_sheets_webhook_url' && item.value) {
          localStorage.setItem(STORAGE_KEYS.N8N_SHEETS_WEBHOOK, item.value.trim());
        }
      });
    }
  } catch (err) {
    console.warn('Could not load remote app_settings from Supabase:', err);
  }
};

export const initClient = () => {
  const { supabaseUrl, supabaseKey } = getStoredCredentials();
  if (supabaseUrl && supabaseKey) {
    try {
      supabaseInstance = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: true },
        realtime: { params: { eventsPerSecond: 10 } }
      });
      // Asynchronously fetch team credentials from database
      loadRemoteAppSettings();
      return supabaseInstance;
    } catch (err) {
      console.warn('Could not initialize Supabase client:', err);
      supabaseInstance = null;
    }
  }
  supabaseInstance = null;
  return null;
};

// Initialize immediately
initClient();

export const isSupabaseConfigured = () => {
  const { supabaseUrl, supabaseKey } = getStoredCredentials();
  return Boolean(supabaseUrl && supabaseKey);
};

export const testSupabaseConnection = async () => {
  const client = initClient();
  if (!client) return { success: false, error: 'Please enter both Supabase Project URL and Public Anon Key.' };
  try {
    const { data, error } = await client.from('conversations').select('id').limit(1);
    if (error) throw error;
    return { success: true, count: data ? data.length : 0 };
  } catch (err) {
    return { success: false, error: err.message || 'Failed to connect to Supabase.' };
  }
};

// Local storage fallback helpers for instant zero-config exploration
export const getLocalConversations = () => {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.LOCAL_CONVERSATIONS);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sanitized = parsed.map(c => {
          if (!c) return c;
          let lastMsg = c.last_message;
          if (lastMsg && (
            lastMsg === c.latest_comments ||
            lastMsg === c.recruiter_notes ||
            lastMsg === 'Inquiry received' ||
            lastMsg === 'Inquiry received via WhatsApp' ||
            lastMsg === 'Candidate synced from Google Sheets' ||
            lastMsg === 'Screening scheduled' ||
            lastMsg === 'visa query message sent' ||
            String(lastMsg).toLowerCase() === 'not responding' ||
            String(lastMsg).toLowerCase() === 'not interested'
          ) && (!c.candidate_msg_count || c.candidate_msg_count <= 1)) {
            lastMsg = null;
          }

          if (c && (c.id === '86470070-64fa-4bcc-b9e0-11e494cedb10' || (c.phone && String(c.phone).includes('6025')))) {
            if (c.email === 'niazisamreen53@gmail.com' || c.position === 'Occupational Therapist') {
              return {
                ...c,
                last_message: lastMsg,
                name: 'Samreen Farasat',
                email: '',
                position: '',
                profession: '',
                ats_status: 'Sourced',
                alternate_email: 'mkleads@gmail.com',
                region: 'Australia',
                ats_references: 'Marketing Leads',
                latest_comments: '',
                new_comments: ''
              };
            }
          }
          return { ...c, last_message: lastMsg };
        });
        const rawList = ALL_HISTORICAL_CONVERSATIONS && ALL_HISTORICAL_CONVERSATIONS.length > 0 
          ? ALL_HISTORICAL_CONVERSATIONS 
          : INITIAL_CONVERSATIONS;
        return mergeConversations(sanitized, rawList);
      }
    }
  } catch (e) {
    console.error(e);
  }
  const rawList = ALL_HISTORICAL_CONVERSATIONS && ALL_HISTORICAL_CONVERSATIONS.length > 0 
    ? ALL_HISTORICAL_CONVERSATIONS 
    : INITIAL_CONVERSATIONS;
  const defaultList = mergeConversations([], rawList);
  try {
    localStorage.setItem(STORAGE_KEYS.LOCAL_CONVERSATIONS, JSON.stringify(defaultList));
  } catch (e) {}
  return defaultList;
};

export const saveLocalConversations = (convs) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.LOCAL_CONVERSATIONS, JSON.stringify(convs));
    }
  } catch (e) {}
};

export const getLocalMessages = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      const data = localStorage.getItem(STORAGE_KEYS.LOCAL_MESSAGES);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object') {
          return { ...(ALL_HISTORICAL_MESSAGES || {}), ...parsed };
        }
      }
    }
  } catch (e) {
    console.error(e);
  }
  const defaultMsgs = ALL_HISTORICAL_MESSAGES && Object.keys(ALL_HISTORICAL_MESSAGES).length > 0
    ? { ...(ALL_HISTORICAL_MESSAGES || {}) }
    : INITIAL_MESSAGES;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.LOCAL_MESSAGES, JSON.stringify(defaultMsgs));
    }
  } catch (e) {}
  return defaultMsgs;
};

export const saveLocalMessages = (msgs) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.LOCAL_MESSAGES, JSON.stringify(msgs));
    }
  } catch (e) {}
};

export const getStoredReadConversationIds = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('orbit_read_conversations_v1');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr);
      }
    }
  } catch (e) {}
  return new Set();
};

export const saveStoredReadConversationIds = (set) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('orbit_read_conversations_v1', JSON.stringify(Array.from(set)));
    }
  } catch (e) {}
};

// --- DATA ACCESS LAYER ---

export const mergeConversations = (supabaseRows = [], localRows = []) => {
  const map = new Map();
  const getKey = c => {
    if (!c) return '';
    const cleanPhone = c.phone ? String(c.phone).replace(/\D/g, '') : '';
    const key9 = cleanPhone.length >= 8 ? cleanPhone.slice(-9) : cleanPhone;
    return key9 || c.id || '';
  };

  const manualOverrides = getManualStatusOverrides();
  const allStoredMsgs = getLocalMessages() || {};
  const readConvIds = getStoredReadConversationIds();

  // Helper to verify if a conversation has been marked as read in persistent storage
  const isConvMarkedRead = (c, key) => {
    if (!c) return false;
    const cleanPhone = c.phone ? String(c.phone).replace(/\D/g, '') : '';
    const key9 = cleanPhone.length >= 8 ? cleanPhone.slice(-9) : cleanPhone;
    return (
      (c.id && readConvIds.has(String(c.id))) ||
      (key && readConvIds.has(String(key))) ||
      (cleanPhone && readConvIds.has(cleanPhone)) ||
      (key9 && readConvIds.has(key9))
    );
  };

  // 1. Populate baseline historical candidates (preserves all 305+ leads)
  (localRows || []).forEach(c => {
    if (!c) return;
    const key = getKey(c);
    if (key) {
      const histMsgs = ALL_HISTORICAL_MESSAGES?.[c.id] || allStoredMsgs[c.id] || c.messages || [];
      const histCandidateCount = Array.isArray(histMsgs) && histMsgs.length > 0 
        ? histMsgs.filter(m => m.sender_type === 'candidate').length 
        : 0;
      const ansCount = countCandidateAnswers(c);
      const count = Math.max(
        typeof c.candidate_msg_count === 'number' && c.candidate_msg_count > 1 ? c.candidate_msg_count : 0,
        histCandidateCount, 
        ansCount
      );
      const validScreening = isRealScreeningDate(c.screening_date, c.sheet_date || c.created_at) ? c.screening_date : null;
      const cleanLead = { ...c, screening_date: validScreening };
      const resolved = resolveLeadStatus(cleanLead, count, manualOverrides, histMsgs);
      const isRead = isConvMarkedRead(c, key);
      const unreadCount = isRead ? 0 : (c.unread_count || 0);

      map.set(key, { 
        ...cleanLead, 
        unread_count: unreadCount,
        candidate_msg_count: count, 
        lead_status: resolved.status,
        lead_score: resolved.score,
        is_manual_status: resolved.isManual,
        lead_status_source: resolved.source,
        lead_reason: resolved.reason
      });
    }
  });

  // 2. Overlay live updates from Supabase / cached local rows
  (supabaseRows || []).forEach(c => {
    if (!c) return;
    const key = getKey(c);
    if (!key) return;
    const existing = map.get(key) || {};
    const msgs = allStoredMsgs[c.id] || allStoredMsgs[existing.id] || ALL_HISTORICAL_MESSAGES?.[existing.id] || [];
    const histCandidateCount = Array.isArray(msgs) && msgs.length > 0
      ? msgs.filter(m => m.sender_type === 'candidate').length
      : 0;
    const ansCount = countCandidateAnswers({ ...existing, ...c });
    const count = Math.max(
      typeof c.candidate_msg_count === 'number' && c.candidate_msg_count > 1 ? c.candidate_msg_count : 0,
      typeof existing.candidate_msg_count === 'number' && existing.candidate_msg_count > 1 ? existing.candidate_msg_count : 0,
      histCandidateCount,
      ansCount
    );
    const rawScreening = (c.screening_date !== undefined) ? c.screening_date : existing.screening_date;
    const validScreening = isRealScreeningDate(rawScreening, c.sheet_date || existing.sheet_date || c.created_at) ? rawScreening : null;
    const cleanLead = { ...existing, ...c, screening_date: validScreening };
    const resolved = resolveLeadStatus(cleanLead, count, manualOverrides, msgs);
    const isRead = isConvMarkedRead(c, key) || isConvMarkedRead(existing, key);
    const unreadCount = isRead 
      ? 0 
      : (c.unread_count === 0 || existing.unread_count === 0 
          ? 0 
          : (c.unread_count !== undefined ? c.unread_count : (existing.unread_count || 0)));

    map.set(key, { 
      ...cleanLead, 
      unread_count: unreadCount,
      last_message: (c.last_message !== undefined) ? c.last_message : (existing.last_message || null),
      candidate_msg_count: count, 
      lead_status: resolved.status,
      lead_score: resolved.score,
      is_manual_status: resolved.isManual,
      lead_status_source: resolved.source,
      lead_reason: resolved.reason
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    const diff = getConversationSortTime(b) - getConversationSortTime(a);
    if (diff !== 0) return diff;
    const unreadDiff = (b.unread_count || 0) - (a.unread_count || 0);
    if (unreadDiff !== 0) return unreadDiff;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
};

export const fetchConversations = async () => {
  let list = getLocalConversations();
  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      const [{ data, error }, { data: candidateMsgs }] = await Promise.all([
        supabaseInstance
          .from('conversations')
          .select('*')
          .order('last_message_at', { ascending: false })
          .limit(2000),
        supabaseInstance
          .from('messages')
          .select('conversation_id, sender_phone')
          .eq('sender_type', 'candidate')
          .limit(5000)
      ]);

      if (!error && data && data.length > 0) {
        // Build candidate message counts map with 9-digit normalization
        const countsMap = new Map();
        (candidateMsgs || []).forEach(m => {
          if (m.conversation_id) {
            countsMap.set(m.conversation_id, (countsMap.get(m.conversation_id) || 0) + 1);
          }
          if (m.sender_phone) {
            const clean = String(m.sender_phone).replace(/\D/g, '');
            const key9 = clean.length >= 8 ? clean.slice(-9) : clean;
            countsMap.set(clean, (countsMap.get(clean) || 0) + 1);
            countsMap.set(key9, (countsMap.get(key9) || 0) + 1);
          }
        });

        const manualOverrides = getManualStatusOverrides();
        const storedMsgs = getLocalMessages() || {};

        // Intelligent lead evaluation respecting recruiter manual lock
        const enhancedSupabase = data.map(conv => {
          const cleanP = conv.phone ? String(conv.phone).replace(/\D/g, '') : '';
          const key9 = cleanP.length >= 8 ? cleanP.slice(-9) : cleanP;
          const msgCountFromDB = countsMap.get(conv.id) || countsMap.get(cleanP) || countsMap.get(key9) || 0;
          const ansCount = countCandidateAnswers(conv);
          const count = Math.max(
            typeof conv.candidate_msg_count === 'number' && conv.candidate_msg_count > 1 ? conv.candidate_msg_count : 0,
            msgCountFromDB,
            ansCount
          );
          const convMsgs = storedMsgs[conv.id] || [];
          const resolved = resolveLeadStatus(conv, count, manualOverrides, convMsgs);

          // Clean up any remaining sheet comment contamination in last_message
          let cleanLastMsg = conv.last_message || null;
          if (cleanLastMsg && (
            cleanLastMsg === conv.latest_comments ||
            cleanLastMsg === conv.recruiter_notes ||
            cleanLastMsg === 'Inquiry received' ||
            cleanLastMsg === 'Inquiry received via WhatsApp' ||
            cleanLastMsg === 'Candidate synced from Google Sheets' ||
            cleanLastMsg === 'Screening scheduled' ||
            cleanLastMsg === 'visa query message sent' ||
            String(cleanLastMsg).toLowerCase() === 'not responding' ||
            String(cleanLastMsg).toLowerCase() === 'not interested'
          ) && msgCountFromDB === 0 && convMsgs.length === 0) {
            cleanLastMsg = null;
          }

          return {
            ...conv,
            last_message: cleanLastMsg,
            candidate_msg_count: count,
            lead_status: resolved.status,
            lead_score: resolved.score,
            is_manual_status: resolved.isManual,
            lead_status_source: resolved.source,
            lead_reason: resolved.reason
          };
        });

        list = mergeConversations(enhancedSupabase, list);
        saveLocalConversations(list);
      }
    } catch (err) {
      console.warn('Falling back to local data due to Supabase query error:', err);
    }
  }
  return list;
};

export const fetchMessages = async (conversationId, phone) => {
  if (!conversationId) return [];
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  const validUUID = isUUID(conversationId);

  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      let query = supabaseInstance.from('messages').select('*');
      if (validUUID) {
        query = query.eq('conversation_id', conversationId);
      } else if (cleanPhone) {
        query = query.eq('sender_phone', cleanPhone);
      } else {
        query = null;
      }

      if (query) {
        const { data, error } = await query.order('created_at', { ascending: true });
        if (!error && Array.isArray(data)) {
          const candidateCount = data.filter(m => m.sender_type === 'candidate').length;
          const localConvs = getLocalConversations();
          const targetConv = localConvs.find(c => c.id === conversationId || (cleanPhone && c.phone && String(c.phone).replace(/\D/g, '') === cleanPhone));
          const ansCount = countCandidateAnswers(targetConv);
          const totalCount = Math.max(candidateCount, ansCount);
          const manualOverrides = getManualStatusOverrides();
          const resolved = resolveLeadStatus(targetConv || { id: conversationId }, totalCount, manualOverrides, data);

          const isLocked = Boolean(resolved.isManual || targetConv?.is_manual_status);
          const effectiveStatus = resolved.status;

          try {
            const allMsgs = getLocalMessages();
            allMsgs[conversationId] = data;
            saveLocalMessages(allMsgs);

            const allConvs = localConvs.map(c => 
              (c.id === conversationId || (cleanPhone && c.phone && String(c.phone).replace(/\D/g, '') === cleanPhone))
                ? { 
                    ...c, 
                    candidate_msg_count: totalCount, 
                    lead_status: effectiveStatus,
                    lead_score: resolved.score,
                    is_manual_status: isLocked,
                    lead_status_source: isLocked ? 'recruiter' : resolved.source,
                    lead_reason: resolved.reason
                  }
                : c
            );
            saveLocalConversations(allConvs);
          } catch (e) {}
          return data;
        }
      }
    } catch (err) {
      console.warn('Falling back to local messages:', err);
    }
  }
  const allMsgs = getLocalMessages();
  return allMsgs[conversationId] || ALL_HISTORICAL_MESSAGES[conversationId] || [];
};

export const sendHumanMessage = async ({ 
  conversationId, 
  phone, 
  body, 
  senderName = 'Team Agent', 
  businessPhoneNumberId,
  senderType = 'human',
  isInternal = false
}) => {
  const { waPhoneId1, waPhoneId2, waToken } = getStoredCredentials();
  const selectedPhoneId = businessPhoneNumberId || waPhoneId1 || '1332437583293252';
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  const validUUID = isUUID(conversationId);
  const isTeamNote = isInternal || senderType === 'internal_note';
  const effectiveSenderType = isTeamNote ? 'internal_note' : 'human';

  const newMsg = {
    id: 'msg-' + Date.now(),
    conversation_id: conversationId,
    business_phone_number_id: selectedPhoneId,
    sender_phone: phone,
    sender_type: effectiveSenderType,
    is_internal: isTeamNote,
    sender_name: senderName,
    body,
    status: isTeamNote ? 'internal' : 'sent',
    created_at: new Date().toISOString()
  };

  // 1. If Supabase configured, insert row
  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      let dbConvId = validUUID ? conversationId : null;
      if (!dbConvId && cleanPhone) {
        const { data: convData } = await supabaseInstance
          .from('conversations')
          .select('id')
          .eq('phone', cleanPhone)
          .maybeSingle();
        if (convData?.id) {
          dbConvId = convData.id;
        }
      }

      const { data, error } = await supabaseInstance
        .from('messages')
        .insert([{
          conversation_id: dbConvId,
          business_phone_number_id: selectedPhoneId,
          sender_phone: phone,
          sender_type: effectiveSenderType,
          sender_name: senderName,
          body,
          status: isTeamNote ? 'internal' : 'sent'
        }])
        .select()
        .single();
      
      if (!error && data) {
        newMsg.id = data.id;
        newMsg.created_at = data.created_at;
      }

      // Update conversation last_message only if NOT internal note (or mark as [Team Note])
      const updatePayload = {
        last_message: isTeamNote ? `[🔒 Team Note] ${body}` : body,
        last_message_at: new Date().toISOString(),
        business_phone_number_id: selectedPhoneId,
        unread_count: 0
      };

      if (dbConvId) {
        await supabaseInstance.from('conversations').update(updatePayload).eq('id', dbConvId);
      } else if (cleanPhone) {
        await supabaseInstance.from('conversations').update(updatePayload).eq('phone', cleanPhone);
      }

    } catch (err) {
      console.error('Supabase message insert error:', err);
    }
  }

  // 2. Local fallback sync
  const allMsgs = getLocalMessages();
  const currentList = allMsgs[conversationId] || [];
  allMsgs[conversationId] = [...currentList, newMsg];
  saveLocalMessages(allMsgs);

  const allConvs = getLocalConversations();
  const updatedConvs = allConvs.map(c => 
    c.id === conversationId ? { 
      ...c, 
      last_message: isTeamNote ? `[🔒 Team Note] ${body}` : body, 
      last_message_at: newMsg.created_at, 
      business_phone_number_id: selectedPhoneId 
    } : c
  );
  saveLocalConversations(updatedConvs);

  // 3. Optional: Send to Meta WhatsApp Cloud API ONLY for non-internal outbound messages
  if (!isTeamNote && selectedPhoneId && waToken) {
    try {
      await fetch(`https://graph.facebook.com/v21.0/${selectedPhoneId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${waToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'text',
          text: { body }
        })
      });
    } catch (apiErr) {
      console.warn('Meta WhatsApp API dispatch note:', apiErr);
    }
  }

  return newMsg;
};

export const deleteMessage = async (messageId, conversationId) => {
  if (isSupabaseConfigured() && supabaseInstance && isUUID(messageId)) {
    try {
      await supabaseInstance.from('messages').delete().eq('id', messageId);
    } catch (err) {
      console.error('Supabase delete message error:', err);
    }
  }

  // Local sync
  const allMsgs = getLocalMessages();
  if (allMsgs[conversationId]) {
    allMsgs[conversationId] = allMsgs[conversationId].filter(m => m.id !== messageId);
    saveLocalMessages(allMsgs);
  }
  return true;
};

export const deleteConversation = async (conversationId) => {
  if (isSupabaseConfigured() && supabaseInstance && isUUID(conversationId)) {
    try {
      await supabaseInstance.from('conversations').delete().eq('id', conversationId);
    } catch (err) {
      console.error('Supabase delete conversation error:', err);
    }
  }

  // Local sync
  const allConvs = getLocalConversations().filter(c => c.id !== conversationId);
  saveLocalConversations(allConvs);

  const allMsgs = getLocalMessages();
  delete allMsgs[conversationId];
  saveLocalMessages(allMsgs);
  return true;
};

export const updateLeadStatus = async (conversationId, leadStatus, phone, isManual = true) => {
  const validUUID = isUUID(conversationId);
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  const phone9 = cleanPhone.length >= 8 ? cleanPhone.slice(-9) : cleanPhone;

  // 1. If manual, persist lock so background polling or new messages never revert it
  if (isManual) {
    if (conversationId) setManualStatusOverride(conversationId, leadStatus);
    if (cleanPhone) setManualStatusOverride(cleanPhone, leadStatus);
    if (phone9) setManualStatusOverride(phone9, leadStatus);
  } else {
    // Recruiter chose to unlock and return to AI auto-grading
    if (conversationId) setManualStatusOverride(conversationId, null);
    if (cleanPhone) setManualStatusOverride(cleanPhone, null);
    if (phone9) setManualStatusOverride(phone9, null);
  }

  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      const payload = { 
        lead_status: leadStatus, 
        is_manual_status: isManual,
        lead_status_override: isManual ? leadStatus : null,
        updated_at: new Date().toISOString() 
      };
      if (validUUID) {
        await supabaseInstance.from('conversations').update(payload).eq('id', conversationId);
      } else if (cleanPhone) {
        await supabaseInstance.from('conversations').update(payload).eq('phone', cleanPhone);
      }
    } catch (err) {
      console.error('Supabase update status error:', err);
    }
  }

  const allConvs = getLocalConversations().map(c => {
    const cClean = c.phone ? String(c.phone).replace(/\D/g, '') : '';
    const match = c.id === conversationId || (cleanPhone && cClean && (cClean === cleanPhone || cClean.endsWith(cleanPhone) || cleanPhone.endsWith(cClean)));
    return match ? { 
      ...c, 
      lead_status: leadStatus,
      lead_status_override: isManual ? leadStatus : null,
      is_manual_status: isManual,
      lead_status_source: isManual ? 'recruiter' : 'ai_score'
    } : c;
  });
  saveLocalConversations(allConvs);
  return true;
};

export const updateRecruiterNotes = async (conversationId, recruiterNotes, phone) => {
  const validUUID = isUUID(conversationId);
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';

  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      const payload = { recruiter_notes: recruiterNotes, updated_at: new Date().toISOString() };
      if (validUUID) {
        await supabaseInstance.from('conversations').update(payload).eq('id', conversationId);
      } else if (cleanPhone) {
        await supabaseInstance.from('conversations').update(payload).eq('phone', cleanPhone);
      }
    } catch (err) {
      console.error('Supabase update notes error:', err);
    }
  }

  const allConvs = getLocalConversations().map(c => 
    c.id === conversationId ? { ...c, recruiter_notes: recruiterNotes } : c
  );
  saveLocalConversations(allConvs);
  return true;
};

export const toggleHumanHandover = async (conversationId, isRequired, phone) => {
  const validUUID = isUUID(conversationId);
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';

  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      const payload = { human_handover_required: isRequired, updated_at: new Date().toISOString() };
      if (validUUID) {
        await supabaseInstance.from('conversations').update(payload).eq('id', conversationId);
      } else if (cleanPhone) {
        await supabaseInstance.from('conversations').update(payload).eq('phone', cleanPhone);
      }
    } catch (err) {
      console.error('Supabase update handover error:', err);
    }
  }

  const allConvs = getLocalConversations().map(c => 
    c.id === conversationId ? { ...c, human_handover_required: isRequired } : c
  );
  saveLocalConversations(allConvs);
  return true;
};

// Comprehensive lead details update that syncs to Supabase and Google Sheets / ATS
export const updateLeadDetails = async (conversationId, phone, updatedFields, changedOnlyFields = null, skipSheetsSync = false) => {
  if (!conversationId) return { success: false, error: 'No conversation ID' };

  const now = new Date().toISOString();
  const delta = (changedOnlyFields && Object.keys(changedOnlyFields).length > 0)
    ? changedOnlyFields
    : updatedFields;

  const payload = {
    ...delta,
    updated_at: now
  };

  // 1. Update Supabase
  let dbSuccess = false;
  let dbError = null;
  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      const validUUID = isUUID(conversationId);
      const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
      let query = supabaseInstance.from('conversations').update(payload);
      if (validUUID) {
        query = query.eq('id', conversationId);
      } else if (cleanPhone) {
        query = query.eq('phone', cleanPhone);
      } else {
        query = null;
      }
      if (query) {
        const { error } = await query;
        if (error) {
          console.warn('Supabase updateLeadDetails notice:', error);
          dbError = error.message;
        } else {
          dbSuccess = true;
        }
      }
    } catch (err) {
      console.error('Supabase updateLeadDetails error:', err);
      dbError = err.message;
    }
  }

  // 2. Local fallback sync
  const allConvs = getLocalConversations().map(c => 
    c.id === conversationId ? { ...c, ...updatedFields } : c
  );
  saveLocalConversations(allConvs);

  // 3. Auto-sync changed fields to Google Sheets & ATS via Webhook (Apps Script Web App or n8n)
  let sheetsSynced = false;
  let webhookMissing = false;
  let webhookError = null;

  if (!skipSheetsSync) {
    const { n8nSheetsWebhook } = getStoredCredentials();
    if (n8nSheetsWebhook && n8nSheetsWebhook.trim()) {
      try {
        const cleanPhone = String(phone || '').replace(/\D/g, '');
        const webhookUrl = n8nSheetsWebhook.trim();

        const sheetRowData = {
          'Full Name': updatedFields.name || '',
          'Email': updatedFields.email || '',
          'AlternateEmail': updatedFields.alternate_email || 'mkleads@gmail.com',
          'PhoneNumber': cleanPhone ? ('+' + cleanPhone) : '',
          'Region': updatedFields.region || 'Australia',
          'Position': updatedFields.position || updatedFields.profession || '',
          'References': updatedFields.ats_references || 'Marketing Leads',
          'Status': updatedFields.ats_status || 'Sourced',
          'Screening Date': updatedFields.screening_date || '',
          'Candidate Follow-up Date': updatedFields.candidate_followup_date || '',
          'New Comments': updatedFields.new_comments || updatedFields.recruiter_notes || '',
          'Latest Comments': updatedFields.latest_comments || '',
          'Current_Country': updatedFields.current_country || '',
          'Current_City': updatedFields.current_city || '',
          'Qualification': updatedFields.qualification || '',
          'Registration_Status': updatedFields.registration_status || '',
          'Skills_Assessment': updatedFields.skills_assessment || '',
          'English_Test_Type': updatedFields.english_test_type || '',
          'Current_Visa': updatedFields.current_visa || '',
          'Relocation_Preference': updatedFields.relocation_preference || '',
          'Lead_Source': updatedFields.lead_source || '',
          'Campaign': updatedFields.campaign || '',
          'AI_Qualification': updatedFields.ai_qualification || '',
          'Outcome': updatedFields.outcome || '',
          'Meeting_Time_Melbourne': updatedFields.meeting_time_melbourne || ''
        };

        const postBody = JSON.stringify({
          phone: cleanPhone,
          timestamp: now,
          action: 'update_lead_fields',
          changed_fields: delta,
          all_fields: updatedFields,
          sheet_row_data: sheetRowData
        });

        const isGoogleScript = webhookUrl.includes('script.google.com');
        let res;
        if (isGoogleScript) {
          // Google Apps Script requires text/plain and mode: 'no-cors' from browser to avoid CORS/preflight blocks
          res = await fetch(webhookUrl, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: postBody
          });
          sheetsSynced = true; // In no-cors mode, completion of fetch without throw confirms delivery
        } else {
          // Standard webhook (e.g. n8n)
          res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: postBody
          });
          if (res.ok || res.type === 'opaque') {
            sheetsSynced = true;
          } else {
            webhookError = `HTTP ${res.status}`;
          }
        }
      } catch (webhookErr) {
        console.warn('Google Sheets sync webhook notice:', webhookErr);
        webhookError = webhookErr.message || 'Network request failed';
      }
    } else {
      webhookMissing = true;
    }
  }

  return {
    success: true,
    dbSuccess,
    sheetsSynced,
    webhookMissing,
    webhookError
  };
};

export const markConversationAsRead = async (conversationId, phone) => {
  if (!conversationId && !phone) return true;

  // 1. Immediately record in persistent read set so it survives refreshes across all keys
  const readConvIds = getStoredReadConversationIds();
  if (conversationId) {
    readConvIds.add(String(conversationId));
  }
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  if (cleanPhone) {
    readConvIds.add(cleanPhone);
    const key9 = cleanPhone.length >= 8 ? cleanPhone.slice(-9) : cleanPhone;
    readConvIds.add(key9);
  }

  // Also match existing conversation from local storage to register its alternate IDs
  const allConvs = getLocalConversations();
  const existing = allConvs.find(c => 
    (conversationId && c.id === conversationId) || 
    (cleanPhone && c.phone && String(c.phone).replace(/\D/g, '') === cleanPhone) ||
    (cleanPhone && c.phone && String(c.phone).replace(/\D/g, '').endsWith(cleanPhone)) ||
    (cleanPhone && c.phone && cleanPhone.endsWith(String(c.phone).replace(/\D/g, '')))
  );

  if (existing) {
    if (existing.id) readConvIds.add(String(existing.id));
    if (existing.phone) {
      const pClean = String(existing.phone).replace(/\D/g, '');
      if (pClean) {
        readConvIds.add(pClean);
        if (pClean.length >= 8) readConvIds.add(pClean.slice(-9));
      }
    }
  }
  saveStoredReadConversationIds(readConvIds);

  // 2. Always persist unread_count: 0 directly to localStorage
  const updatedConvs = allConvs.map(c => {
    const isTarget = (conversationId && c.id === conversationId) || 
      (existing && c.id === existing.id) ||
      (cleanPhone && c.phone && String(c.phone).replace(/\D/g, '') === cleanPhone) ||
      (cleanPhone && c.phone && String(c.phone).replace(/\D/g, '').endsWith(cleanPhone));
    return isTarget ? { ...c, unread_count: 0 } : c;
  });
  saveLocalConversations(updatedConvs);

  // 3. Sync to Supabase in background
  if (isSupabaseConfigured() && supabaseInstance) {
    try {
      const validUUID = isUUID(conversationId);
      let query = supabaseInstance.from('conversations').update({ unread_count: 0 });
      if (validUUID) {
        query = query.eq('id', conversationId);
      } else if (cleanPhone) {
        query = query.eq('phone', cleanPhone);
      } else {
        query = null;
      }
      if (query) {
        await query.gt('unread_count', 0);
      }
    } catch (err) {
      console.warn('Supabase mark as read notice:', err);
    }
  }

  return true;
};

// Supabase Realtime Subscriptions
export const subscribeToRealtimeUpdates = ({ onNewMessage, onUpdatedConversation }) => {
  if (!isSupabaseConfigured() || !supabaseInstance) return () => {};

  const channel = supabaseInstance
    .channel('orbit_live_changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages' },
      (payload) => {
        if (onNewMessage) onNewMessage(payload);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'conversations' },
      (payload) => {
        if (onUpdatedConversation) onUpdatedConversation(payload);
      }
    )
    .subscribe();

  return () => {
    supabaseInstance.removeChannel(channel);
  };
};

// Master Passcode Auth Handling with Cryptographic Verification & Rate Limiting
export const checkAuth = () => {
  return checkSecureAuth();
};

export const loginWithPassword = async (password) => {
  return await loginWithSecurePasscode(password);
};

export const logout = () => {
  logoutSecure();
};
