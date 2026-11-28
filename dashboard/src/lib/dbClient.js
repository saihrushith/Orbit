import { createOrbitClient } from './orbitClient.js';
import { pushLeadToAts } from './atsClient.js';
import { splitConversationUpdate } from './conversationFields.js';
import { getConversationSortTime, resolveLeadStatus, getManualStatusOverrides, setManualStatusOverride, countCandidateAnswers, isRealScreeningDate } from './formatters.js';

// LocalStorage Keys for credentials and settings
const STORAGE_KEYS = {
  WA_PHONE_ID_1: 'orbit_wa_phone_id_1',
  WA_PHONE_ID_2: 'orbit_wa_phone_id_2',
  THEME: 'orbit_theme',
  MASTER_AUTH: 'orbit_auth_session',
  LOCAL_CONVERSATIONS: 'orbit_local_conversations',
  LOCAL_MESSAGES: 'orbit_local_messages'
};

export const isUUID = (str) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

export const getStoredCredentials = () => {
  const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};
  return {
    waPhoneId1: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.WA_PHONE_ID_1) : null) || env.VITE_WA_PHONE_ID_1 || '1332437583293252', // Main (+61 420 746 737)
    waPhoneId2: (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.WA_PHONE_ID_2) : null) || env.VITE_WA_PHONE_ID_2 || '1326541553874195', // Second (+61 424 035 081)
  };
};

export const saveStoredCredentials = ({ waPhoneId1, waPhoneId2, waToken }) => {
  if (waPhoneId1 !== undefined) localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_1, waPhoneId1.trim());
  if (waPhoneId2 !== undefined) localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_2, waPhoneId2.trim());
  // Also keep them in the shared app_settings so all company teammates automatically inherit them
  // (the database only accepts this from admins). The WhatsApp token is stored only
  // in app_settings, where /api/send-whatsapp reads it; it is never kept in the browser.
  if (dbInstance) {
    const upserts = [];
    if (waToken && waToken.trim()) upserts.push({ key: 'whatsapp_access_token', value: waToken.trim(), description: 'Meta WhatsApp Permanent System User Access Token' });
    if (waPhoneId1 && waPhoneId1.trim()) upserts.push({ key: 'whatsapp_phone_number_id', value: waPhoneId1.trim(), description: 'Meta WhatsApp Line 1 Phone Number ID' });
    if (waPhoneId2 && waPhoneId2.trim()) upserts.push({ key: 'whatsapp_phone_number_id_2', value: waPhoneId2.trim(), description: 'Meta WhatsApp Line 2 Phone Number ID' });
    if (upserts.length > 0) {
      dbInstance.from('app_settings').upsert(upserts, { onConflict: 'key' }).then(() => {});
    }
  }
};

let dbInstance = null;

// Older versions cached the WhatsApp access token in the browser; purge it.
try {
  if (typeof localStorage !== 'undefined') {
    ['orbit_wa_token', 'orbit_hostinger_smtp_password', 'orbit_custom_passcode', 'orbit_team_users_v3',
      'orbit_admin_session', 'orbit_sales_session', 'orbit_email_session', 'orbit_auth_session',
      'orbit_auth_hash', 'orbit_email_2fa_active'].forEach(k => localStorage.removeItem(k));
  }
} catch {}

// Bearer token of the signed-in team member, for calls to our own /api endpoints
export const getAccessToken = async () => {
  if (!dbInstance) return null;
  const { data } = await dbInstance.auth.getSession();
  return data?.session?.access_token || null;
};

export const getDb = () => dbInstance;

// Automatically load company credentials stored in Orbit DB app_settings table
export const loadRemoteAppSettings = async () => {
  if (!dbInstance) return;
  try {
    const { data, error } = await dbInstance
      .from('app_settings')
      .select('key,value').in('key', ['whatsapp_phone_number_id', 'whatsapp_phone_number_id_2']);
    if (!error && data && data.length > 0) {
      data.forEach(item => {
        if (item.key === 'whatsapp_phone_number_id' && item.value) {
          localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_1, item.value.trim());
        }
        if (item.key === 'whatsapp_phone_number_id_2' && item.value) {
          localStorage.setItem(STORAGE_KEYS.WA_PHONE_ID_2, item.value.trim());
        }
      });
    }
  } catch (err) {
    console.warn('Could not load remote app_settings from Orbit DB:', err);
  }
};

export const initClient = () => {
  if (!dbInstance) {
    dbInstance = createOrbitClient();
  }
  return dbInstance;
};

// Initialize immediately
initClient();

export const isDbConfigured = () => true;

export const testDbConnection = async () => {
  const client = initClient();
  try {
    const { data, error } = await client.from('conversations').select('id').limit(1);
    if (error) throw error;
    return { success: true, count: data ? data.length : 0 };
  } catch (err) {
    return { success: false, error: err.message || 'Failed to connect to the database.' };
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
            /^(followup - )?not responding$/.test(String(lastMsg).toLowerCase()) ||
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
        return mergeConversations(sanitized, []);
      }
    }
  } catch (e) {
    console.error(e);
  }
  return [];
};

export const saveLocalConversations = (convs) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.LOCAL_CONVERSATIONS, JSON.stringify(convs));
    }
  } catch {}
};

export const getLocalMessages = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      const data = localStorage.getItem(STORAGE_KEYS.LOCAL_MESSAGES);
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    }
  } catch (e) {
    console.error(e);
  }
  return {};
};

export const saveLocalMessages = (msgs) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.LOCAL_MESSAGES, JSON.stringify(msgs));
    }
  } catch {}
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
  } catch {}
  return new Set();
};

export const saveStoredReadConversationIds = (set) => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('orbit_read_conversations_v1', JSON.stringify(Array.from(set)));
    }
  } catch {}
};

// --- DATA ACCESS LAYER ---

export const mergeConversations = (dbRows = [], localRows = []) => {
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
      const histMsgs = allStoredMsgs[c.id] || c.messages || [];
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

  // 2. Overlay live updates from Orbit DB / cached local rows
  (dbRows || []).forEach(c => {
    if (!c) return;
    const key = getKey(c);
    if (!key) return;
    const existing = map.get(key) || {};
    const msgs = allStoredMsgs[c.id] || allStoredMsgs[existing.id] || [];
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

const DB_PAGE = 5000;

// onFirstScreen(list) is called early with the 300 newest chats so the list can show after one quick round trip.
// The returned list is always the full one.
export const fetchConversations = async (onFirstScreen, signal) => {
  let list = getLocalConversations();
  if (isDbConfigured() && dbInstance) {
    try {
      // Every row, page by page (the server returns at most 5000 per request), so no lead or message is ever cut off.
      const readAll = async (query) => {
        const rows = [];
        for (let from = 0; from < 40 * DB_PAGE && !signal?.aborted; from += DB_PAGE) {
          const { data, error } = await query().range(from, from + DB_PAGE - 1);
          if (error) throw error;
          rows.push(...(data || []));
          if ((data || []).length < DB_PAGE) break;
        }
        return rows;
      };
      const startFullRead = () => Promise.all([
        readAll(() => dbInstance.from('conversations').select('*').order('last_message_at', { ascending: false }).order('id', { ascending: true })),
        readAll(() => dbInstance.from('messages').select('conversation_id, sender_phone').eq('sender_type', 'candidate').order('id', { ascending: true }))
      ]);

      // rows + the candidate messages of those chats -> the chat list, with counts and lead status worked out
      const build = (data, candidateMsgs) => {
        if (!(data.length > 0)) return null;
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
        const enhancedDb = data.map(conv => {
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
            /^(followup - )?not responding$/.test(String(cleanLastMsg).toLowerCase()) ||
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

        // The database is the only source of truth: a copy saved in this browser must never add, keep or double-count a chat.
        return mergeConversations(enhancedDb, []);
      };

      // First screen: the 300 newest chats and their candidate messages, read alone so nothing slows it down;
      // the full read starts right after it.
      if (onFirstScreen) {
        try {
          const first = await dbInstance.from('conversations').select('*')
            .order('last_message_at', { ascending: false }).order('id', { ascending: true }).limit(300);
          if (!signal?.aborted && !first.error && first.data && first.data.length > 0) {
            const firstMsgs = await dbInstance.from('messages').select('conversation_id, sender_phone')
              .eq('sender_type', 'candidate').in('conversation_id', first.data.map(c => c.id));
            const firstList = build(first.data, (firstMsgs && firstMsgs.data) || []);
            if (!signal?.aborted && firstList) onFirstScreen(firstList);
          }
        } catch (err) {
          console.warn('First screen of chats could not be read early:', err);
        }
      }

      if (signal?.aborted) return [];
      const [data, candidateMsgs] = await startFullRead();
      if (signal?.aborted) return [];
      const built = build(data, candidateMsgs);
      if (built) {
        list = built;
        saveLocalConversations(list);
      }
    } catch (err) {
      console.warn('Falling back to local data due to Orbit DB query error:', err);
    }
  }
  return list;
};

export const fetchMessages = async (conversationId, phone) => {
  if (!conversationId) return [];
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  const validUUID = isUUID(conversationId);

  if (isDbConfigured() && dbInstance) {
    try {
      let query = dbInstance.from('messages').select('*');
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
          } catch {}
          return data;
        }
      }
    } catch (err) {
      console.warn('Falling back to local messages:', err);
    }
  }
  const allMsgs = getLocalMessages();
  return allMsgs[conversationId] || [];
};

// Updates the cached copies so the UI reflects a sent message immediately
const cacheSentMessage = (conversationId, msg, previewText, selectedPhoneId) => {
  const allMsgs = getLocalMessages();
  allMsgs[conversationId] = [...(allMsgs[conversationId] || []), msg];
  saveLocalMessages(allMsgs);

  const updatedConvs = getLocalConversations().map(c =>
    c.id === conversationId ? {
      ...c,
      last_message: previewText,
      last_message_at: msg.created_at,
      business_phone_number_id: selectedPhoneId
    } : c
  );
  saveLocalConversations(updatedConvs);
};

/**
 * Team notes are stored in the database only. WhatsApp messages are sent by
 * /api/send-whatsapp, which holds the Meta token, checks the sender's login,
 * records the message and reports Meta errors. Throws when sending fails; the
 * error carries `failedMessage` (the stored 'failed' row) when one exists.
 */
export const sendHumanMessage = async ({
  conversationId,
  phone,
  body,
  senderName = 'Team Agent',
  businessPhoneNumberId,
  senderType = 'human',
  isInternal = false
}) => {
  const { waPhoneId1 } = getStoredCredentials();
  const selectedPhoneId = businessPhoneNumberId || waPhoneId1 || '1332437583293252';
  const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
  const isTeamNote = isInternal || senderType === 'internal_note';

  if (isTeamNote) {
    const note = {
      id: 'msg-' + Date.now(),
      conversation_id: conversationId,
      business_phone_number_id: selectedPhoneId,
      sender_phone: cleanPhone,
      sender_type: 'internal_note',
      is_internal: true,
      sender_name: senderName,
      body,
      status: 'internal',
      created_at: new Date().toISOString()
    };

    if (isDbConfigured() && dbInstance) {
      let dbConvId = isUUID(conversationId) ? conversationId : null;
      if (!dbConvId && cleanPhone) {
        const { data: convData } = await dbInstance
          .from('conversations')
          .select('id')
          .eq('phone', cleanPhone)
          .maybeSingle();
        dbConvId = convData?.id || null;
      }

      const { data, error } = await dbInstance
        .from('messages')
        .insert([{
          conversation_id: dbConvId,
          business_phone_number_id: selectedPhoneId,
          sender_phone: cleanPhone,
          sender_type: 'internal_note',
          sender_name: senderName,
          body,
          status: 'internal'
        }])
        .select()
        .single();
      if (error) throw new Error(`Team note was not saved: ${error.message}`);
      note.id = data.id;
      note.created_at = data.created_at;

      if (dbConvId) {
        await dbInstance
          .from('conversations')
          .update({ last_message: `[🔒 Team Note] ${body}`, last_message_at: note.created_at, unread_count: 0 })
          .eq('id', dbConvId);
      }
    }

    cacheSentMessage(conversationId, note, `[🔒 Team Note] ${body}`, selectedPhoneId);
    return note;
  }

  const token = await getAccessToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  let res;
  try {
    res = await fetch('/api/send-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ conversationId, phone: cleanPhone, body, businessPhoneNumberId: selectedPhoneId })
    });
  } catch (netErr) {
    throw new Error(`Could not reach the server. The message was not sent. (${netErr.message})`);
  }

  const payload = await res.json().catch(() => ({}));
  const stored = payload.message
    ? { ...payload.message, conversation_id: conversationId }
    : null;

  if (!res.ok || !payload.success) {
    const err = new Error(payload.error || `Message was not sent (HTTP ${res.status}).`);
    if (stored) {
      err.failedMessage = stored;
      cacheSentMessage(conversationId, stored, body, selectedPhoneId);
    }
    throw err;
  }

  const sent = stored || {
    id: 'msg-' + Date.now(),
    conversation_id: conversationId,
    business_phone_number_id: selectedPhoneId,
    sender_phone: cleanPhone,
    sender_type: 'human',
    sender_name: senderName,
    body,
    status: 'sent',
    created_at: new Date().toISOString()
  };
  cacheSentMessage(conversationId, sent, body, selectedPhoneId);
  return sent;
};

export const deleteMessage = async (messageId, conversationId) => {
  if (isDbConfigured() && dbInstance && isUUID(messageId)) {
    try {
      await dbInstance.from('messages').delete().eq('id', messageId);
    } catch (err) {
      console.error('Orbit DB delete message error:', err);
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
  if (isDbConfigured() && dbInstance && isUUID(conversationId)) {
    try {
      await dbInstance.from('conversations').delete().eq('id', conversationId);
    } catch (err) {
      console.error('Orbit DB delete conversation error:', err);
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

  if (isDbConfigured() && dbInstance) {
    try {
      const payload = { 
        lead_status: leadStatus, 
        is_manual_status: isManual,
        lead_status_override: isManual ? leadStatus : null,
        updated_at: new Date().toISOString() 
      };
      if (validUUID) {
        await dbInstance.from('conversations').update(payload).eq('id', conversationId);
      } else if (cleanPhone) {
        await dbInstance.from('conversations').update(payload).eq('phone', cleanPhone);
      }
    } catch (err) {
      console.error('Orbit DB update status error:', err);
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

  if (isDbConfigured() && dbInstance) {
    try {
      const payload = { recruiter_notes: recruiterNotes, updated_at: new Date().toISOString() };
      if (validUUID) {
        await dbInstance.from('conversations').update(payload).eq('id', conversationId);
      } else if (cleanPhone) {
        await dbInstance.from('conversations').update(payload).eq('phone', cleanPhone);
      }
    } catch (err) {
      console.error('Orbit DB update notes error:', err);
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

  if (isDbConfigured() && dbInstance) {
    try {
      const payload = { human_handover_required: isRequired, updated_at: new Date().toISOString() };
      if (validUUID) {
        await dbInstance.from('conversations').update(payload).eq('id', conversationId);
      } else if (cleanPhone) {
        await dbInstance.from('conversations').update(payload).eq('phone', cleanPhone);
      }
    } catch (err) {
      console.error('Orbit DB update handover error:', err);
    }
  }

  const allConvs = getLocalConversations().map(c => 
    c.id === conversationId ? { ...c, human_handover_required: isRequired } : c
  );
  saveLocalConversations(allConvs);
  return true;
};

// Comprehensive lead details update that syncs to Orbit DB and Google Sheets / ATS
export const updateLeadDetails = async (conversationId, phone, updatedFields, changedOnlyFields = null, skipSheetsSync = false) => {
  if (!conversationId) return { success: false, error: 'No conversation ID' };

  const now = new Date().toISOString();
  const delta = (changedOnlyFields && Object.keys(changedOnlyFields).length > 0)
    ? changedOnlyFields
    : updatedFields;

  // Fields the table has no column for go into custom_fields (one unknown column makes Orbit DB refuse the whole save).
  const { columns: payload, custom } = splitConversationUpdate({ ...delta, updated_at: now });

  // 1. Update Orbit DB
  let dbSuccess = false;
  let dbError = null;
  if (isDbConfigured() && dbInstance) {
    try {
      const validUUID = isUUID(conversationId);
      const cleanPhone = phone ? String(phone).replace(/\D/g, '') : '';
      const target = (q) => (validUUID ? q.eq('id', conversationId) : cleanPhone ? q.eq('phone', cleanPhone) : null);
      if (Object.keys(custom).length) {
        const current = target(dbInstance.from('conversations').select('custom_fields'));
        if (current) {
          const { data } = await current.limit(1).maybeSingle();
          payload.custom_fields = { ...(data?.custom_fields || {}), ...custom };
        }
      }
      const query = target(dbInstance.from('conversations').update(payload));
      if (query) {
        const { error } = await query;
        if (error) {
          console.warn('Orbit DB updateLeadDetails notice:', error);
          dbError = error.message;
        } else {
          dbSuccess = true;
        }
      }
    } catch (err) {
      console.error('Orbit DB updateLeadDetails error:', err);
      dbError = err.message;
    }
  }

  // 2. Local fallback sync
  const allConvs = getLocalConversations().map(c => 
    c.id === conversationId ? { ...c, ...updatedFields } : c
  );
  saveLocalConversations(allConvs);

  // 3. Save the changed fields into the ATS table (Orbit DB; the sync keeps the Google Sheet as its backup)
  let atsSynced = false;
  let atsError = null;

  if (!skipSheetsSync) {
    try {
      const cleanPhone = String(phone || '').replace(/\D/g, '');
      await pushLeadToAts(cleanPhone, {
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
        'Latest Comments': updatedFields.latest_comments || ''
      });
      atsSynced = true;
    } catch (atsErr) {
      console.warn('ATS save notice:', atsErr);
      atsError = atsErr.message || 'Network request failed';
    }
  }

  return {
    success: true,
    dbSuccess,
    atsSynced,
    atsError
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

  // 3. Sync to Orbit DB in background
  if (isDbConfigured() && dbInstance) {
    try {
      const validUUID = isUUID(conversationId);
      let query = dbInstance.from('conversations').update({ unread_count: 0 });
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
      console.warn('Orbit DB mark as read notice:', err);
    }
  }

  return true;
};

// Orbit DB Realtime Subscriptions
export const subscribeToRealtimeUpdates = ({ onNewMessage, onUpdatedConversation }) => {
  if (!isDbConfigured() || !dbInstance) return () => {};

  const channel = dbInstance.channel('orbit_live_changes');
  if (onNewMessage) channel.on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, onNewMessage);
  if (onUpdatedConversation) channel.on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, onUpdatedConversation);
  channel.subscribe();

  return () => {
    dbInstance.removeChannel(channel);
  };
};
