// Google Sheets Live Integration Client
// Full sync and real-time lookup across Orbit AU Google Sheets ecosystem
// Includes: ATS Central Sheet, Healthcare Leads, Toyota Technician, Scania Technician, 189 Visa, Visitor Visa, Working Holiday Visa

import { ALL_HISTORICAL_CONVERSATIONS, ALL_HISTORICAL_MESSAGES } from './allHistoricalLeads';
import { mergeConversations, getLocalConversations, getLocalMessages } from './supabaseClient';
import { resolveLeadStatus, getManualStatusOverrides, countCandidateAnswers } from './formatters';

export const SHEET_URLS = {
  ATS: 'https://docs.google.com/spreadsheets/d/15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y/gviz/tq?tqx=out:json&sheet=ATS',
  HEALTHCARE_LEADS: 'https://docs.google.com/spreadsheets/d/1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8/gviz/tq?tqx=out:json&gid=870458729',
  SCANIA_LEADS: 'https://docs.google.com/spreadsheets/d/1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8/gviz/tq?tqx=out:json&sheet=Scania%20Technician',
  TOYOTA_LEADS: 'https://docs.google.com/spreadsheets/d/1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8/gviz/tq?tqx=out:json&sheet=Toyota%20Technician',
  VISA_485: 'https://docs.google.com/spreadsheets/d/1QlnBYhbh3aKjXpcf21pSA3teTipWIAwSU54uk1hTjzY/gviz/tq?tqx=out:json',
  VISA_189: 'https://docs.google.com/spreadsheets/d/1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic/gviz/tq?tqx=out:json&sheet=189%20visa',
  VISA_VISITOR: 'https://docs.google.com/spreadsheets/d/1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic/gviz/tq?tqx=out:json&sheet=Visitor%20Visa',
  VISA_WORKING_HOLIDAY: 'https://docs.google.com/spreadsheets/d/1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic/gviz/tq?tqx=out:json&sheet=Working%20Holiday%20Visa'
};

// In-memory cache with 45-second TTL
const sheetCache = {};
const CACHE_TTL_MS = 45000;

export async function fetchGvizSheet(url) {
  const now = Date.now();
  if (sheetCache[url] && now - sheetCache[url].timestamp < CACHE_TTL_MS) {
    return sheetCache[url].data;
  }

  try {
    const res = await fetch(url, { headers: { 'Accept': 'text/plain' } });
    if (!res.ok) return null;
    const text = await res.text();
    // Parse Google Visualization JSON response: /*O_o*/ google.visualization.Query.setResponse({...});
    const raw = text.replace(/^[^{]*/, '').replace(/[^}]*$/, '');
    const json = JSON.parse(raw);
    sheetCache[url] = { data: json, timestamp: now };
    return json;
  } catch (err) {
    console.warn('Could not fetch Google Sheet:', url, err);
    return null;
  }
}

export function cleanDigits(val) {
  if (!val) return '';
  return String(val).replace(/\D/g, '');
}

export function getPhoneKey(val) {
  const d = cleanDigits(val);
  return d.length >= 8 ? d.slice(-9) : d;
}

export function parseCommentsBlock(commentsText) {
  if (!commentsText) return {};
  const result = {};
  const lines = String(commentsText).split('\n');

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const label = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (label.includes('country')) result.current_country = value;
    else if (label.includes('city')) result.current_city = value;
    else if (label.includes('course') || label.includes('qualification')) result.qualification = value;
    else if (label.includes('experience')) result.experience_years = value;
    else if (label.includes('registration')) result.registration_status = value;
    else if (label.includes('english test')) result.english_test_type = value;
    else if (label.includes('english score') || label.includes('scores')) result.english_scores = value;
    else if (label.includes('current visa') || label.includes('visa interested')) result.current_visa = value;
    else if (label.includes('relocation') || label.includes('location')) result.relocation_preference = value;
    else if (label.includes('lead source')) result.lead_source = value;
    else if (label.includes('campaign')) result.campaign = value;
    else if (label.includes('ai qualification')) result.ai_qualification = value;
    else if (label.includes('outcome')) result.outcome = value;
    else if (label.includes('notes') || label.includes('recruiter notes')) result.recruiter_notes = value;
  }
  return result;
}

// Global cached candidates map from last full sheets fetch
let globalSheetCandidatesMap = new Map();
let globalLastSyncTimestamp = 0;

/**
 * Fetches all live rows across all connected Google Sheets simultaneously
 * and compiles a unified, normalized candidates index.
 */
export async function fetchAllGoogleSheetsCandidates() {
  const now = Date.now();
  // Return cached index if fresh (< 45s)
  if (globalSheetCandidatesMap.size > 0 && now - globalLastSyncTimestamp < CACHE_TTL_MS) {
    return {
      candidatesMap: globalSheetCandidatesMap,
      allSheetLeads: Array.from(globalSheetCandidatesMap.values()),
      lastSyncTimestamp: globalLastSyncTimestamp
    };
  }

  const map = new Map();
  const allLeads = [];

  const addOrMerge = (key, lead) => {
    if (!key) return;
    if (map.has(key)) {
      map.set(key, { ...map.get(key), ...lead });
    } else {
      map.set(key, lead);
    }
  };

  try {
    const [atsRes, hcRes, toyotaRes, scaniaRes, v189Res, visitorRes, whRes] = await Promise.allSettled([
      fetchGvizSheet(SHEET_URLS.ATS),
      fetchGvizSheet(SHEET_URLS.HEALTHCARE_LEADS),
      fetchGvizSheet(SHEET_URLS.TOYOTA_LEADS),
      fetchGvizSheet(SHEET_URLS.SCANIA_LEADS),
      fetchGvizSheet(SHEET_URLS.VISA_189),
      fetchGvizSheet(SHEET_URLS.VISA_VISITOR),
      fetchGvizSheet(SHEET_URLS.VISA_WORKING_HOLIDAY)
    ]);

    // 1. Parse ATS Central Sheet (700+ rows)
    if (atsRes.status === 'fulfilled' && atsRes.value?.table?.rows) {
      for (const row of atsRes.value.table.rows) {
        if (!row || !row.c) continue;
        const phone = row.c[4] ? String(row.c[4].v || '') : '';
        const name = row.c[1] ? String(row.c[1].v || '') : '';
        const email = row.c[2] ? String(row.c[2].v || '') : '';
        const alternateEmail = row.c[3] ? String(row.c[3].v || '') : 'mkleads@gmail.com';
        const region = row.c[5] ? String(row.c[5].v || '') : 'Australia';
        const position = row.c[6] ? String(row.c[6].v || '') : '';
        const atsReferences = row.c[7] ? String(row.c[7].v || '') : 'Marketing Leads';
        const atsStatus = row.c[8] ? String(row.c[8].v || '') : 'Sourced';
        const newComments = row.c[9] ? String(row.c[9].v || '') : '';
        const latestComments = row.c[10] ? String(row.c[10].v || '') : '';
        const screeningDate = row.c[11] ? String(row.c[11].v || '') : '';
        const followupDate = row.c[12] ? String(row.c[12].v || '') : '';

        const key = getPhoneKey(phone);
        if (!key && !name) continue;

        const parsed = parseCommentsBlock(newComments);
        const lead = {
          phone,
          name,
          email,
          alternate_email: alternateEmail,
          region,
          position,
          profession: position || 'Healthcare Candidate',
          ats_references: atsReferences,
          ats_status: atsStatus,
          screening_date: screeningDate,
          candidate_followup_date: followupDate,
          new_comments: newComments,
          latest_comments: latestComments,
          source: 'ATS Sheet',
          ...parsed
        };

        if (key) addOrMerge(key, lead);
        allLeads.push(lead);
      }
    }

    // 2. Parse Healthcare Leads Sheet (190+ rows)
    if (hcRes.status === 'fulfilled' && hcRes.value?.table?.rows) {
      const rows = hcRes.value.table.rows;
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || !row.c) continue;
        const phone = row.c[1] ? String(row.c[1].v || '') : '';
        const name = row.c[2] ? String(row.c[2].v || '') : '';
        const email = row.c[3] ? String(row.c[3].v || '') : '';
        const profession = row.c[4] ? String(row.c[4].v || '') : 'Healthcare Professional';
        const key = getPhoneKey(phone);
        if (!key && !name) continue;

        const lead = {
          phone,
          name,
          email,
          position: profession,
          profession,
          current_country: row.c[6] ? String(row.c[6].v || '') : '',
          current_city: row.c[7] ? String(row.c[7].v || '') : '',
          qualification: row.c[8] ? String(row.c[8].v || '') : '',
          experience_years: row.c[9] ? String(row.c[9].v || '') : '',
          registration_status: row.c[12] ? String(row.c[12].v || '') : 'Not started',
          english_test_type: row.c[14] ? String(row.c[14].v || '') : '',
          english_scores: row.c[16] ? String(row.c[16].v || '') : '',
          relocation_preference: row.c[21] ? String(row.c[21].v || '') : '',
          lead_source: row.c[25] ? String(row.c[25].v || '') : 'Organic/Direct',
          campaign: row.c[26] ? String(row.c[26].v || '') : '',
          ai_qualification: row.c[27] ? String(row.c[27].v || '') : 'Under Review',
          outcome: row.c[28] ? String(row.c[28].v || '') : 'In progress',
          recruiter_notes: row.c[30] ? String(row.c[30].v || '') : '',
          meeting_time_melbourne: row.c[34] ? String(row.c[34].v || '') : '',
          source: 'Healthcare Leads Sheet'
        };

        if (key) addOrMerge(key, lead);
        allLeads.push(lead);
      }
    }

    // 3. Parse Toyota Technician Sheet (57 rows)
    if (toyotaRes.status === 'fulfilled' && toyotaRes.value?.table?.rows) {
      const rows = toyotaRes.value.table.rows;
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || !row.c) continue;
        const phone = row.c[1] ? String(row.c[1].v || '') : '';
        const name = row.c[2] ? String(row.c[2].v || '') : '';
        const email = row.c[3] ? String(row.c[3].v || '') : '';
        const key = getPhoneKey(phone);
        if (!key && !name) continue;

        const lead = {
          phone,
          name,
          email,
          position: 'Toyota Heavy Vehicle / Diesel Technician',
          profession: 'Toyota Heavy Vehicle / Diesel Technician',
          campaign: 'Toyota Technicians Wanted',
          qualification: row.c[14] ? String(row.c[14].v || '') : 'Pending team review',
          experience_years: row.c[9] ? String(row.c[9].v || '') : (row.c[7] ? String(row.c[7].v || '') : ''),
          recruiter_notes: row.c[19] ? String(row.c[19].v || '') : '',
          meeting_time_melbourne: row.c[22] ? String(row.c[22].v || '') : '',
          source: 'Toyota Technician Sheet'
        };

        if (key) addOrMerge(key, lead);
        allLeads.push(lead);
      }
    }

    // 4. Parse Scania Technician Sheet (28 rows)
    if (scaniaRes.status === 'fulfilled' && scaniaRes.value?.table?.rows) {
      const rows = scaniaRes.value.table.rows;
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || !row.c) continue;
        const phone = row.c[1] ? String(row.c[1].v || '') : '';
        const name = row.c[2] ? String(row.c[2].v || '') : '';
        const email = row.c[3] ? String(row.c[3].v || '') : '';
        const key = getPhoneKey(phone);
        if (!key && !name) continue;

        const lead = {
          phone,
          name,
          email,
          position: 'Scania Heavy Vehicle / Diesel Technician',
          profession: 'Scania Heavy Vehicle / Diesel Technician',
          campaign: 'Scania Technicians Wanted in NZ',
          qualification: row.c[12] ? String(row.c[12].v || '') : '',
          experience_years: row.c[4] ? String(row.c[4].v || '') : '',
          recruiter_notes: row.c[15] ? String(row.c[15].v || '') : '',
          source: 'Scania Technician Sheet'
        };

        if (key) addOrMerge(key, lead);
        allLeads.push(lead);
      }
    }

    // 5. Parse 189 Visa Sheet (38 rows)
    if (v189Res.status === 'fulfilled' && v189Res.value?.table?.rows) {
      const rows = v189Res.value.table.rows;
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || !row.c) continue;
        const phone = row.c[1] ? String(row.c[1].v || '') : '';
        const name = row.c[2] ? String(row.c[2].v || '') : '';
        const email = row.c[3] ? String(row.c[3].v || '') : '';
        const key = getPhoneKey(phone);
        if (!key && !name) continue;

        const lead = {
          phone,
          name,
          email,
          position: '189 / 190 Skilled Visa Candidate',
          profession: row.c[6] ? String(row.c[6].v || '') : 'Skilled Visa Candidate',
          current_visa: '189 / 190 / 491',
          qualification: row.c[8] ? String(row.c[8].v || '') : '',
          experience_years: row.c[7] ? String(row.c[7].v || '') : '',
          recruiter_notes: row.c[20] ? String(row.c[20].v || '') : '',
          source: '189 Visa Sheet'
        };

        if (key) addOrMerge(key, lead);
        allLeads.push(lead);
      }
    }

    // 6. Visitor Visa & Working Holiday
    if (visitorRes.status === 'fulfilled' && visitorRes.value?.table?.rows) {
      const rows = visitorRes.value.table.rows;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || !row.c) continue;
        const phone = row.c[1] ? String(row.c[1].v || '') : '';
        const name = row.c[2] ? String(row.c[2].v || '') : '';
        const email = row.c[3] ? String(row.c[3].v || '') : '';
        const key = getPhoneKey(phone);
        if (!key && !name) continue;

        const lead = {
          phone,
          name,
          email,
          position: 'Visitor Visa Candidate',
          profession: 'Visitor Visa Candidate',
          source: 'Visitor Visa Sheet'
        };
        if (key) addOrMerge(key, lead);
      }
    }

    globalSheetCandidatesMap = map;
    globalLastSyncTimestamp = now;

    console.log(`[SheetsClient] Compiled live index of ${map.size} candidate phones across Google Sheets.`);
  } catch (err) {
    console.error('[SheetsClient] Error compiling Google Sheets data:', err);
  }

  return {
    candidatesMap: globalSheetCandidatesMap,
    allSheetLeads: allLeads,
    lastSyncTimestamp: globalLastSyncTimestamp
  };
}

/**
 * Searches across Google Sheets for a candidate matching phone or name.
 */
export async function fetchCandidateFromSheets(phone, name) {
  const targetKey = getPhoneKey(phone);
  const targetName = (name || '').toLowerCase().trim();

  // Ensure index is loaded
  if (globalSheetCandidatesMap.size === 0) {
    await fetchAllGoogleSheetsCandidates();
  }

  if (targetKey && globalSheetCandidatesMap.has(targetKey)) {
    const item = globalSheetCandidatesMap.get(targetKey);
    return {
      matched: true,
      source: item.source || 'Google Sheets',
      fields: item
    };
  }

  // Name match fallback
  if (targetName) {
    for (const [key, item] of globalSheetCandidatesMap.entries()) {
      const itemName = (item.name || '').toLowerCase().trim();
      if (itemName && (itemName.includes(targetName) || targetName.includes(itemName))) {
        return {
          matched: true,
          source: item.source || 'Google Sheets',
          fields: item
        };
      }
    }
  }

  return { matched: false };
}

// Global cached candidates map getter
export function getGlobalSheetCandidatesMap() {
  return globalSheetCandidatesMap;
}

/**
 * Enriches an array of conversations with live Google Sheets CRM metadata.
 * Recalculates candidate message counts and interest statuses for ALL leads upfront.
 */
export function enrichConversationsWithSheetData(conversations = [], sheetCandidatesMap = null) {
  const map = sheetCandidatesMap || globalSheetCandidatesMap;
  if (map && map.size > 0) {
    globalSheetCandidatesMap = map;
  }
  const manualOverrides = getManualStatusOverrides();
  const allStoredMsgs = getLocalMessages() || {};

  return (conversations || []).map(conv => {
    if (!conv) return conv;
    const cleanP = conv.phone ? String(conv.phone).replace(/\D/g, '') : '';
    const key = cleanP.length >= 8 ? cleanP.slice(-9) : cleanP;
    const sheet = (map && map.size > 0 && key) ? map.get(key) : null;

    let enriched = conv;
    if (sheet) {
      const currentPos = (conv.position || '').trim();
      const hasSpecificPos = currentPos && currentPos !== 'Not provided' && currentPos !== 'Healthcare Candidate';

      enriched = {
        ...conv,
        name: conv.name && conv.name !== 'Candidate' ? conv.name : (sheet.name || conv.name),
        email: conv.email || sheet.email || '',
        position: hasSpecificPos ? conv.position : (sheet.position || sheet.profession || conv.position),
        profession: hasSpecificPos ? conv.profession : (sheet.profession || sheet.position || conv.profession),
        ats_status: conv.ats_status || sheet.ats_status || 'Sourced',
        screening_date: conv.screening_date || sheet.screening_date || sheet.meeting_time_melbourne || '',
        candidate_followup_date: conv.candidate_followup_date || sheet.candidate_followup_date || '',
        new_comments: conv.new_comments || sheet.new_comments || '',
        latest_comments: conv.latest_comments || sheet.latest_comments || '',
        recruiter_notes: conv.recruiter_notes || sheet.recruiter_notes || '',
        current_country: conv.current_country || sheet.current_country || '',
        current_city: conv.current_city || sheet.current_city || '',
        qualification: conv.qualification || sheet.qualification || '',
        experience_years: conv.experience_years || sheet.experience_years || '',
        registration_status: conv.registration_status || sheet.registration_status || '',
        english_test_type: conv.english_test_type || sheet.english_test_type || '',
        english_scores: conv.english_scores || sheet.english_scores || '',
        current_visa: conv.current_visa || sheet.current_visa || '',
        campaign: conv.campaign || sheet.campaign || '',
        lead_source: conv.lead_source || sheet.lead_source || '',
        sheet_source: sheet.source || 'Google Sheets',
        sheet_synced: true,
        custom_fields: {
          ...(conv.custom_fields || {}),
          ...sheet
        }
      };
    }

    const histMsgs = ALL_HISTORICAL_MESSAGES?.[enriched.id] || allStoredMsgs[enriched.id] || enriched.messages || [];
    const histCandidateCount = Array.isArray(histMsgs) && histMsgs.length > 0 
      ? histMsgs.filter(m => m.sender_type === 'candidate').length 
      : 0;
    const ansCount = countCandidateAnswers(enriched);
    const count = Math.max(
      typeof enriched.candidate_msg_count === 'number' && enriched.candidate_msg_count > 1 ? enriched.candidate_msg_count : 0,
      histCandidateCount,
      ansCount,
      enriched.screening_date ? 2 : 1
    );
    
    const resolved = resolveLeadStatus(enriched, count, manualOverrides, histMsgs);

    return {
      ...enriched,
      candidate_msg_count: count,
      lead_status: resolved.status,
      lead_score: resolved.score,
      is_manual_status: resolved.isManual,
      lead_status_source: resolved.source,
      lead_reason: resolved.reason
    };
  });
}

/**
 * Syncs all candidates and their chats from Google Sheets into the app.
 * Fetches the live Google Sheets, merges with live Supabase & local state,
 * and ensures all candidate profiles display real Google Sheet fields.
 */
export async function syncAllPreviousChatsFromSheets(supabaseInstance = null) {
  try {
    console.log('[SheetsClient] Starting live multi-sheet synchronization...');
    
    // 1. Fetch live multi-sheet index
    const { candidatesMap, allSheetLeads } = await fetchAllGoogleSheetsCandidates();

    // 2. Load existing conversations and historical baseline
    const existingConvs = getLocalConversations() || [];
    const baselineHistorical = ALL_HISTORICAL_CONVERSATIONS || [];
    const localMsgs = ALL_HISTORICAL_MESSAGES || {};

    // 3. Merge baseline historical with existing local conversations
    let mergedConvs = mergeConversations(existingConvs, baselineHistorical);

    // 4. Enrich every conversation with live Google Sheets details
    mergedConvs = enrichConversationsWithSheetData(mergedConvs, candidatesMap);

    const manualOverrides = getManualStatusOverrides();

    // 5. Add any sheet candidate who doesn't yet have a conversation stub
    const existingPhoneKeys = new Set(
      mergedConvs.map(c => getPhoneKey(c.phone)).filter(Boolean)
    );

    const sheetOnlyLeads = [];
    for (const lead of allSheetLeads) {
      const key = getPhoneKey(lead.phone);
      if (key && !existingPhoneKeys.has(key)) {
        existingPhoneKeys.add(key);
        const cleanDigitsPhone = cleanDigits(lead.phone);
        const ansCount = countCandidateAnswers(lead);
        const count = Math.max(ansCount, lead.screening_date ? 5 : 1);
        const resolved = resolveLeadStatus(lead, count, manualOverrides);

        sheetOnlyLeads.push({
          id: `sheet-${cleanDigitsPhone || key}`,
          phone: lead.phone.startsWith('+') ? lead.phone : `+${cleanDigitsPhone}`,
          name: lead.name || 'Candidate',
          email: lead.email || '',
          position: lead.position || lead.profession || 'Healthcare Candidate',
          profession: lead.profession || lead.position || 'Healthcare Candidate',
          lead_status: resolved.status,
          lead_score: resolved.score,
          ats_status: lead.ats_status || 'Sourced',
          screening_date: lead.screening_date || '',
          candidate_followup_date: lead.candidate_followup_date || '',
          recruiter_notes: lead.recruiter_notes || lead.new_comments || '',
          last_message: lead.latest_comments || (lead.screening_date ? 'Screening scheduled' : 'Candidate synced from Google Sheets'),
          last_message_at: new Date().toISOString(),
          unread_count: 0,
          candidate_msg_count: count,
          sheet_source: lead.source || 'Google Sheets',
          sheet_synced: true,
          custom_fields: lead
        });
      }
    }

    if (sheetOnlyLeads.length > 0) {
      mergedConvs = [...mergedConvs, ...sheetOnlyLeads];
    }

    // 6. Save updated enriched conversations to localStorage
    localStorage.setItem('orbit_local_conversations', JSON.stringify(mergedConvs));

    const existingMsgs = getLocalMessages() || {};
    const mergedMsgs = { ...localMsgs, ...existingMsgs };
    localStorage.setItem('orbit_local_messages', JSON.stringify(mergedMsgs));

    // 7. If Supabase client is connected, batch sync to Supabase conversations
    if (supabaseInstance) {
      try {
        console.log('[SheetsClient] Syncing enriched leads to Supabase conversations table...');
        const dbConvs = mergedConvs.map(c => {
          const cleanPhone = cleanDigits(c.phone);
          if (!cleanPhone) return null;
          return {
            phone: cleanPhone,
            name: c.name || 'Candidate',
            email: c.email || '',
            profession: c.profession || c.position || 'Healthcare Candidate',
            lead_status: c.lead_status || 'warm',
            human_handover_required: Boolean(c.human_handover_required),
            recruiter_notes: c.recruiter_notes || c.new_comments || '',
            outcome: c.outcome || 'In progress',
            last_message: c.last_message || 'Inquiry received',
            last_message_at: c.last_message_at || new Date().toISOString(),
            unread_count: 0
          };
        }).filter(Boolean);

        const BATCH_SIZE = 50;
        for (let i = 0; i < dbConvs.length; i += BATCH_SIZE) {
          const batch = dbConvs.slice(i, i + BATCH_SIZE);
          await supabaseInstance
            .from('conversations')
            .upsert(batch, { onConflict: 'phone' });
        }
      } catch (dbErr) {
        console.warn('[SheetsClient] Supabase sync background note:', dbErr);
      }
    }

    return {
      success: true,
      count: mergedConvs.length,
      sheetIndexedCount: candidatesMap.size,
      conversations: mergedConvs,
      messages: mergedMsgs
    };
  } catch (err) {
    console.error('[SheetsClient] Error in syncAllPreviousChatsFromSheets:', err);
    return {
      success: false,
      error: err.message,
      conversations: getLocalConversations() || []
    };
  }
}
