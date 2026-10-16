// Google Sheets Live Integration Client
// Full sync and real-time lookup across Orbit AU Google Sheets ecosystem
// Includes: ATS Central Sheet, Healthcare Leads, Toyota Technician, Scania Technician, 189 Visa, Visitor Visa, Working Holiday Visa

import { ALL_HISTORICAL_CONVERSATIONS, ALL_HISTORICAL_MESSAGES } from './allHistoricalLeads.js';
import { mergeConversations, getLocalConversations, getLocalMessages } from './supabaseClient.js';
import { resolveLeadStatus, getManualStatusOverrides, countCandidateAnswers, isRealScreeningDate } from './formatters.js';

export const SHEET_URLS = {
  ATS: 'https://docs.google.com/spreadsheets/d/15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y/gviz/tq?tqx=out:json&sheet=ATS',
  ATS_CSV: 'https://docs.google.com/spreadsheets/d/15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y/export?format=csv&sheet=ATS',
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

export function parseCSV(text) {
  if (!text) return [];
  const lines = [];
  let row = [];
  let inQuotes = false;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '"') {
      if (inQuotes && next === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      row.push(cur);
      cur = '';
    } else if ((c === '\r' || c === '\n') && !inQuotes) {
      if (c === '\r' && next === '\n') i++;
      row.push(cur);
      cur = '';
      if (row.length > 1 || row[0] !== '') lines.push(row);
      row = [];
    } else {
      cur += c;
    }
  }
  if (cur || row.length > 0) {
    row.push(cur);
    lines.push(row);
  }
  return lines;
}

export async function fetchCsvSheet(url, bypassCache = false) {
  const now = Date.now();
  if (!bypassCache && sheetCache[url] && now - sheetCache[url].timestamp < CACHE_TTL_MS) {
    return sheetCache[url].data;
  }

  try {
    const res = await fetch(url, { cache: bypassCache ? 'no-cache' : 'default' });
    if (!res.ok) return null;
    const text = await res.text();
    const rows = parseCSV(text);
    sheetCache[url] = { data: rows, timestamp: now };
    return rows;
  } catch (err) {
    console.warn('Could not fetch CSV Sheet:', url, err);
    return null;
  }
}

export async function fetchGvizSheet(url, bypassCache = false) {
  const now = Date.now();
  if (!bypassCache && sheetCache[url] && now - sheetCache[url].timestamp < CACHE_TTL_MS) {
    return sheetCache[url].data;
  }

  try {
    const res = await fetch(url, { 
      headers: { 'Accept': 'text/plain' },
      cache: bypassCache ? 'no-cache' : 'default'
    });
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

export function normalizePhone(val) {
  if (!val) return '';
  let d = cleanDigits(val);
  if (d.startsWith('00')) d = d.slice(2);
  return d;
}

export function normalizeName(val) {
  if (!val) return '';
  return String(val).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getPhoneKey(val) {
  const d = normalizePhone(val);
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
    if (!value) continue;

    if (label.includes('citizenship')) {
      result.citizenship_country = value;
    } else if (label.includes('country')) {
      result.current_country = value;
    } else if (label.includes('city')) {
      result.current_city = value;
    } else if (label.includes('course') || label.includes('major')) {
      result.course = value;
      if (!result.qualification) result.qualification = value;
    } else if (label.includes('qualification level')) {
      result.qualification_level = value;
    } else if (label.includes('qualification') || label.includes('education')) {
      result.qualification = value;
    } else if (label.includes('institution') || label.includes('university') || label.includes('college')) {
      result.institution = value;
    } else if (label.includes('study status')) {
      result.study_status = value;
    } else if (label.includes('completion date') || label.includes('graduation date')) {
      result.completion_date = value;
    } else if (label.includes('visa expiry') || label.includes('expiry date')) {
      result.visa_expiry = value;
    } else if (label.includes('485') || label.includes('476')) {
      result.previous_485_476 = value;
    } else if (label.includes('experience')) {
      result.experience_years = value;
    } else if (label.includes('registration')) {
      result.registration_status = value;
    } else if (label.includes('english test') || label.includes('english level')) {
      result.english_test_type = value;
    } else if (label.includes('english score') || label.includes('scores')) {
      result.english_scores = value;
    } else if (label.includes('visit purpose') || label.includes('purpose of visit')) {
      result.visit_purpose = value;
    } else if (label.includes('stay duration') || label.includes('duration of stay') || label.includes('stay')) {
      result.stay_duration = value;
    } else if (label.includes('funds status') || label.includes('sufficient funds') || label.includes('funds')) {
      result.funds_status = value;
      result.sufficient_funds = value;
    } else if (label.includes('employment status') || label.includes('employment')) {
      result.employment_status = value;
    } else if (label.includes('travel timeline')) {
      result.travel_timeline = value;
    } else if (label.includes('previous application') || label.includes('previous refusal') || label.includes('refusal')) {
      result.previous_application = value;
      result.previous_working_holiday_visa = value;
    } else if (label.includes('australia contact') || label.includes('contacts')) {
      result.australia_contacts = value;
    } else if (label.includes('passport')) {
      result.passport_status = value;
      result.valid_passport = value;
    } else if (label.includes('assistance timeline')) {
      result.assistance_timeline = value;
    } else if (label.includes('points') || label.includes('points score')) {
      result.points_score = value;
    } else if (label.includes('eoi')) {
      result.eoi_status = value;
    } else if (label.includes('skills assessment') || label.includes('skill assessment')) {
      result.skills_assessment = value;
    } else if (label.includes('occupation') || label.includes('job title')) {
      result.occupation = value;
    } else if (label.includes('job interest')) {
      result.job_interest = value;
    } else if (label.includes('guidance')) {
      result.wants_guidance = value;
    } else if (label.includes('current visa')) {
      result.current_visa = value;
    } else if (label.includes('visa interested')) {
      result.visa_interested = value;
      if (!result.current_visa) result.current_visa = value;
    } else if (label.includes('relocation') || label.includes('location')) {
      result.relocation_preference = value;
    } else if (label.includes('lead source')) {
      result.lead_source = value;
    } else if (label.includes('campaign')) {
      result.campaign = value;
    } else if (label.includes('ai qualification')) {
      result.ai_qualification = value;
    } else if (label.includes('outcome')) {
      result.outcome = value;
    } else if (label.includes('recruiter notes') || label.includes('recruiter note')) {
      result.recruiter_notes = value;
    } else if (label.includes('age')) {
      result.age = value;
    }
  }
  return result;
}

// Global cached candidates index from last full sheets fetch
let globalSheetCandidatesMap = new Map();
let globalSheetNamesMap = new Map();
let globalLastSyncTimestamp = 0;

export function normalizeHeader(h) {
  return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extracts normalized header names and mapped data rows dynamically.
 * Works seamlessly across CSV rows and Google Visualization JSON tables.
 * Eliminates fragile hardcoded column index assumptions!
 */
export function extractHeadersAndRows(jsonOrRows, isCsv = false) {
  if (isCsv) {
    const rows = jsonOrRows;
    if (!rows || rows.length === 0) return { headers: [], dataRows: [] };
    const rawHeaders = rows[0] || [];
    const headers = rawHeaders.map(normalizeHeader);
    const dataRows = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (!r || r.length === 0) continue;
      const obj = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = String(r[idx] != null ? r[idx] : '').trim();
      });
      dataRows.push({ obj, rawRow: r, rowIndex: i });
    }
    return { headers, dataRows };
  }

  // Google Visualization (GViz) JSON table
  const table = jsonOrRows?.table;
  if (!table || !table.rows) return { headers: [], dataRows: [] };

  let rawHeaders = table.cols?.map(c => c.label) || [];
  let startRow = 0;

  // If table.cols has empty labels (common in Google Sheets gviz queries), inspect row 0
  const hasLabels = rawHeaders.some(l => l && l.trim().length > 0);
  if (!hasLabels && table.rows.length > 0) {
    const r0 = table.rows[0]?.c?.map(cell => (cell ? cell.v : '')) || [];
    const isHeaderRow = r0.some(val => {
      const n = normalizeHeader(val);
      return n.includes('phone') || n.includes('name') || n.includes('email') || n.includes('timestamp');
    });
    if (isHeaderRow) {
      rawHeaders = r0;
      startRow = 1;
    }
  }

  const headers = rawHeaders.map(normalizeHeader);
  const dataRows = [];
  for (let i = startRow; i < table.rows.length; i++) {
    const r = table.rows[i];
    if (!r || !r.c) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) {
        const cell = r.c[idx];
        obj[h] = String(cell && cell.v != null ? cell.v : '').trim();
      }
    });
    dataRows.push({ obj, rawRow: r, rowIndex: i });
  }
  return { headers, dataRows };
}

/**
 * Dynamically maps a row object to the canonical lead model using normalized header matching.
 * No reliance on column order or fixed indexes!
 */
export function mapRowToLead(rowObj, sourceName, rowIndex = 0) {
  // Pass 1: exact normalized match (highest precision & zero collision)
  const exact = (...keys) => {
    for (const k of keys) {
      const norm = normalizeHeader(k);
      if (rowObj[norm] !== undefined && rowObj[norm] !== '') {
        return rowObj[norm];
      }
    }
    return '';
  };

  // Pass 2: fuzzy / alias match (only match if property contains the distinct search key)
  const get = (...keys) => {
    const val = exact(...keys);
    if (val) return val;
    for (const k of keys) {
      const norm = normalizeHeader(k);
      if (norm.length < 4) continue;
      for (const [prop, v] of Object.entries(rowObj)) {
        if (v && (prop === norm || prop.includes(norm))) {
          return v;
        }
      }
    }
    return '';
  };

  const phone = exact('phone', 'phonenumber', 'mobile', 'whatsapp', 'contact', 'contactnumber') ||
    get('phone', 'phonenumber', 'mobile', 'whatsapp');
  const name = exact('fullname', 'name', 'candidatename') || get('fullname', 'name');
  const email = exact('email', 'emailaddress', 'candidateemail') || get('email');
  const alternateEmail = exact('alternateemail', 'altemail') || '';

  // Position, Profession & Course/Occupation
  const occupation = exact('occupation', 'professionother', 'clinicalarea');
  const course = exact('course');
  const position = exact('position', 'profession', 'occupation', 'role', 'jobtitle') ||
    (course ? course : '') ||
    get('position', 'profession', 'role');
  
  const visaInterested = exact('visainterested', 'currentvisa', 'currentvisastatus') ||
    get('visainterested', 'currentvisa');

  // STRICT ATS Status: Match ONLY exact status or atsstatus!
  // NEVER allow fundsstatus, studystatus, passportstatus, or currentvisastatus to bleed into ats_status!
  const atsStatus = exact('status', 'atsstatus', 'leadstatus') || 'Sourced';

  // Region & Location
  const region = exact('region', 'country', 'currentcountry', 'citizenshipcountry', 'location') || 'Australia';
  const currentCity = exact('currentcity', 'city', 'employmentlocation', 'workcountry');

  // Comments & Notes
  const newComments = exact('newcomments', 'comments', 'recruiternotes', 'notes') || get('newcomments');
  const latestComments = exact('latestcomments', 'lastmessage') || get('latestcomments');

  // Lead Entry / Sourced Date (Column 0 in ATS Sheet: 'Date', or 'Timestamp' in other sheets)
  const sheetDate = exact('date', 'timestamp', 'createdat', 'sourceddate', 'entrydate');

  // Screening & Follow-up Dates (STRICT - MUST NEVER MATCH generic 'date' column!)
  const screeningDate = exact('screeningdate', 'meetingtimemelbourne', 'meetingtime', 'interviewdate');
  const followupDate = exact('candidatefollowupdate', 'followupdate');

  // Qualifications & Experience
  const qualification = exact('qualification', 'course', 'qualificationlevel', 'education', 'degree') || get('qualification');
  const experienceYears = exact('experience', 'experienceyears', 'totalexperience', 'scaniaexperience', 'toyotaoverseasexperience') || get('experience');

  // Registration & English (STRICT - MUST NEVER MATCH generic 'status' column!)
  const registrationStatus = exact('registrationstatus', 'skillsassessment', 'ahprastatus', 'registration');
  const registrationDate = exact('registrationdate', 'registrationeta');
  const englishTestType = exact('englishtesttype', 'englishtest', 'englishlevel', 'englishtestresult') || get('englishtesttype');
  const englishScores = exact('englishscores', 'pointsscore', 'ielts', 'pte', 'oet') || get('englishscores');

  // Dedicated Visa Fields:
  // Visitor Visa:
  const visitPurpose = exact('visitpurpose');
  const stayDuration = exact('stayduration');
  const fundsStatus = exact('fundsstatus');
  const employmentStatus = exact('employmentstatus');
  const travelTimeline = exact('traveltimeline');
  const previousApplication = exact('previousapplication', 'previousrefusalorcancellation');
  const australiaContacts = exact('australiacontacts');
  const passportStatus = exact('passportstatus', 'validpassport');
  const assistanceTimeline = exact('assistancetimeline');

  // 189 Skilled Visa:
  const pointsScore = exact('pointsscore');
  const eoiStatus = exact('eoistatus');
  const skillsAssessment = exact('skillsassessment');

  // Working Holiday Visa:
  const citizenshipCountry = exact('citizenshipcountry');
  const age = exact('age');
  const validPassport = exact('validpassport');
  const previousWorkingHolidayVisa = exact('previousworkingholidayvisa');
  const sufficientFunds = exact('sufficientfunds');
  const jobInterest = exact('jobinterest');
  const wantsGuidance = exact('wantsguidance');

  // 485 Graduate Visa:
  const studyStatus = exact('studystatus');
  const qualificationLevel = exact('qualificationlevel');
  const institution = exact('institution');
  const completionDate = exact('completiondate');
  const visaExpiry = exact('visaexpiry');
  const previous485 = exact('previous485476');

  const atsReferences = exact('references', 'atsreferences', 'leadsource') || 'Marketing Leads';
  const campaign = exact('campaign') || get('campaign');
  const outcome = exact('outcome') || get('outcome');
  const recruiterNotes = exact('recruiternotes');

  const parsedComments = parseCommentsBlock(newComments);

  const lead = {
    rowIndex,
    phone,
    name,
    email,
    alternate_email: alternateEmail,
    region,
    current_city: currentCity,
    position,
    profession: position,
    occupation: occupation || position,
    visa_interested: visaInterested,
    current_visa: visaInterested,
    ats_references: atsReferences,
    ats_status: atsStatus,
    new_comments: newComments,
    latest_comments: latestComments,
    sheet_date: sheetDate,
    screening_date: screeningDate,
    candidate_followup_date: followupDate,
    qualification,
    experience_years: experienceYears,
    registration_status: registrationStatus,
    registration_date: registrationDate,
    english_test_type: englishTestType,
    english_scores: englishScores,
    campaign,
    outcome,
    recruiter_notes: recruiterNotes,
    source: sourceName,
    // Visa specific details
    visit_purpose: visitPurpose,
    stay_duration: stayDuration,
    funds_status: fundsStatus,
    employment_status: employmentStatus,
    travel_timeline: travelTimeline,
    previous_application: previousApplication,
    australia_contacts: australiaContacts,
    passport_status: passportStatus,
    assistance_timeline: assistanceTimeline,
    points_score: pointsScore,
    eoi_status: eoiStatus,
    skills_assessment: skillsAssessment,
    citizenship_country: citizenshipCountry,
    age,
    valid_passport: validPassport,
    previous_working_holiday_visa: previousWorkingHolidayVisa,
    sufficient_funds: sufficientFunds,
    job_interest: jobInterest,
    wants_guidance: wantsGuidance,
    study_status: studyStatus,
    course,
    qualification_level: qualificationLevel,
    institution,
    completion_date: completionDate,
    visa_expiry: visaExpiry,
    previous_485_476: previous485
  };

  // Supplement any unpopulated fields from structured comments block
  for (const [k, v] of Object.entries(parsedComments)) {
    if (v && (!lead[k] || lead[k] === 'Not started' || lead[k] === 'Under Review')) {
      lead[k] = v;
    }
  }

  return lead;
}

/**
 * Searches across Google Sheets candidate maps strictly and accurately.
 * Supports exact full phone, 9-digit suffix, 8-digit suffix, and recent row index tie-breaking.
 */
export function findCandidateInMap(map, phone, name = '', namesMap = null) {
  const targetMap = map || globalSheetCandidatesMap;
  const targetNames = namesMap || globalSheetNamesMap;
  if (!targetMap || targetMap.size === 0) return null;

  const cleanP = normalizePhone(phone);
  const normN = normalizeName(name);

  let pMatch = null;
  if (cleanP) {
    if (targetMap.has(cleanP)) {
      pMatch = targetMap.get(cleanP);
    } else if (cleanP.length >= 9 && targetMap.has(cleanP.slice(-9))) {
      pMatch = targetMap.get(cleanP.slice(-9));
    } else if (cleanP.length >= 8 && targetMap.has(cleanP.slice(-8))) {
      pMatch = targetMap.get(cleanP.slice(-8));
    } else {
      for (const [k, lead] of targetMap.entries()) {
        const lp = normalizePhone(lead?.phone);
        if (lp && lp.length >= 8) {
          if (lp === cleanP || (cleanP.length >= 8 && (lp.endsWith(cleanP) || cleanP.endsWith(lp)))) {
            pMatch = lead;
            break;
          }
        }
      }
    }
  }

  let nMatch = null;
  if (normN && normN.length >= 3 && targetNames && targetNames.has(normN)) {
    nMatch = targetNames.get(normN);
  }

  // If both phone match and name match exist:
  // If an exact full name match exists on a newer sheet row (e.g. recent ATS inquiry vs obsolete historical entry),
  // prioritize the latest verified row!
  if (pMatch && nMatch) {
    const pRow = typeof pMatch.rowIndex === 'number' ? pMatch.rowIndex : 0;
    const nRow = typeof nMatch.rowIndex === 'number' ? nMatch.rowIndex : 0;
    if (nRow > pRow) {
      return { ...nMatch, phone: phone || nMatch.phone };
    }
    return pMatch;
  }

  if (pMatch) return pMatch;
  if (nMatch) return { ...nMatch, phone: phone || nMatch.phone };
  return null;
}

/**
 * Fetches all live rows across all connected Google Sheets simultaneously
 * and compiles a unified, normalized candidates index with ATS Sheet PRIORITY.
 */
export async function fetchAllGoogleSheetsCandidates() {
  const now = Date.now();
  // Return cached index if fresh (< 45s)
  if (globalSheetCandidatesMap.size > 0 && now - globalLastSyncTimestamp < CACHE_TTL_MS) {
    return {
      candidatesMap: globalSheetCandidatesMap,
      namesMap: globalSheetNamesMap,
      allSheetLeads: Array.from(globalSheetCandidatesMap.values()),
      lastSyncTimestamp: globalLastSyncTimestamp
    };
  }

  const map = new Map();
  const nameMap = new Map();
  const allLeads = [];

  const addLead = (lead, isPriority = false) => {
    if (!lead) return;
    const clean = normalizePhone(lead.phone);
    if (!clean && (!lead.name || lead.name.length < 3)) return;

    let existing = null;
    if (clean) {
      existing = map.get(clean) 
        || (clean.length >= 9 ? map.get(clean.slice(-9)) : null) 
        || (clean.length >= 8 ? map.get(clean.slice(-8)) : null);
    }
    if (!existing && lead.name && lead.name.length >= 3) {
      existing = nameMap.get(normalizeName(lead.name));
    }

    if (existing) {
      if (isPriority) {
        // ATS PRIORITY: ATS values overwrite existing, while preserving non-empty sector sheet values that ATS lacks
        const merged = { ...existing };
        for (const [k, v] of Object.entries(lead)) {
          if (v !== '' && v !== null && v !== undefined) {
            merged[k] = v;
          }
        }
        merged.source = lead.source || existing.source;
        merged.ats_synced = true;
        if (clean) {
          map.set(clean, merged);
          if (clean.length >= 9) map.set(clean.slice(-9), merged);
          if (clean.length >= 8) map.set(clean.slice(-8), merged);
        }
        if (existing.phone) {
          const exClean = normalizePhone(existing.phone);
          if (exClean) {
            map.set(exClean, merged);
            if (exClean.length >= 9) map.set(exClean.slice(-9), merged);
            if (exClean.length >= 8) map.set(exClean.slice(-8), merged);
          }
        }
        if (lead.name) nameMap.set(normalizeName(lead.name), merged);
      } else {
        // Merge sector sheets together
        const merged = { ...existing };
        for (const [k, v] of Object.entries(lead)) {
          if (v && !merged[k]) merged[k] = v;
        }
        if (clean) {
          map.set(clean, merged);
          if (clean.length >= 9) map.set(clean.slice(-9), merged);
          if (clean.length >= 8) map.set(clean.slice(-8), merged);
        }
      }
    } else {
      if (clean) {
        map.set(clean, lead);
        if (clean.length >= 9) map.set(clean.slice(-9), lead);
        if (clean.length >= 8) map.set(clean.slice(-8), lead);
      }
      if (lead.name && lead.name.length >= 3) {
        nameMap.set(normalizeName(lead.name), lead);
      }
    }
    allLeads.push(lead);
  };

  try {
    const [atsCsvRes, atsRes, hcRes, toyotaRes, scaniaRes, v189Res, visitorRes, whRes, v485Res] = await Promise.allSettled([
      fetchCsvSheet(SHEET_URLS.ATS_CSV),
      fetchGvizSheet(SHEET_URLS.ATS),
      fetchGvizSheet(SHEET_URLS.HEALTHCARE_LEADS),
      fetchGvizSheet(SHEET_URLS.TOYOTA_LEADS),
      fetchGvizSheet(SHEET_URLS.SCANIA_LEADS),
      fetchGvizSheet(SHEET_URLS.VISA_189),
      fetchGvizSheet(SHEET_URLS.VISA_VISITOR),
      fetchGvizSheet(SHEET_URLS.VISA_WORKING_HOLIDAY),
      fetchGvizSheet(SHEET_URLS.VISA_485)
    ]);

    // PASS 1: Parse all sector sheets dynamically by header name
    // 1. Healthcare Leads
    if (hcRes.status === 'fulfilled' && hcRes.value) {
      const { dataRows } = extractHeadersAndRows(hcRes.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'Healthcare Leads Sheet', 1000 + idx);
        addLead(lead, false);
      });
    }

    // 2. Toyota Technician
    if (toyotaRes.status === 'fulfilled' && toyotaRes.value) {
      const { dataRows } = extractHeadersAndRows(toyotaRes.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'Toyota Technician Sheet', 2000 + idx);
        if (!lead.position) lead.position = 'Toyota Heavy Vehicle / Diesel Technician';
        if (!lead.profession) lead.profession = 'Toyota Heavy Vehicle / Diesel Technician';
        addLead(lead, false);
      });
    }

    // 3. Scania Technician
    if (scaniaRes.status === 'fulfilled' && scaniaRes.value) {
      const { dataRows } = extractHeadersAndRows(scaniaRes.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'Scania Technician Sheet', 3000 + idx);
        if (!lead.position) lead.position = 'Scania Heavy Vehicle / Diesel Technician';
        if (!lead.profession) lead.profession = 'Scania Heavy Vehicle / Diesel Technician';
        addLead(lead, false);
      });
    }

    // 4. 189 Visa
    if (v189Res.status === 'fulfilled' && v189Res.value) {
      const { dataRows } = extractHeadersAndRows(v189Res.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, '189 Visa Sheet', 4000 + idx);
        if (!lead.position) lead.position = lead.occupation || '189 / 190 Skilled Visa Candidate';
        if (!lead.profession) lead.profession = lead.occupation || lead.position;
        if (!lead.current_visa) lead.current_visa = lead.visa_interested || '189 / 190 / 491';
        addLead(lead, false);
      });
    }

    // 5. Visitor Visa
    if (visitorRes.status === 'fulfilled' && visitorRes.value) {
      const { dataRows } = extractHeadersAndRows(visitorRes.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'Visitor Visa Sheet', 5000 + idx);
        if (!lead.position) lead.position = lead.occupation ? `${lead.occupation} (Visitor Visa)` : (lead.visa_interested || 'Australian Visitor Visa');
        if (!lead.profession) lead.profession = lead.occupation || lead.position;
        if (!lead.current_visa) lead.current_visa = lead.visa_interested || 'Australian Visitor Visa';
        addLead(lead, false);
      });
    }

    // 6. Working Holiday Visa
    if (whRes.status === 'fulfilled' && whRes.value) {
      const { dataRows } = extractHeadersAndRows(whRes.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'Working Holiday Visa Sheet', 6000 + idx);
        if (!lead.position) lead.position = lead.visa_interested || 'Australian Working Holiday Visa';
        if (!lead.profession) lead.profession = lead.position;
        if (!lead.current_visa) lead.current_visa = lead.visa_interested || 'Working Holiday Visa (Subclass 417/462)';
        addLead(lead, false);
      });
    }

    // 7. 485 Graduate Visa
    if (v485Res && v485Res.status === 'fulfilled' && v485Res.value) {
      const { dataRows } = extractHeadersAndRows(v485Res.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, '485 Visa Sheet', 7000 + idx);
        if (!lead.position) lead.position = lead.course ? `${lead.course} (485 Graduate)` : '485 Graduate Visa Candidate';
        if (!lead.profession) lead.profession = lead.course || lead.position;
        if (!lead.qualification) lead.qualification = lead.course || lead.qualification_level || '';
        if (!lead.current_visa) lead.current_visa = lead.visa_interested || 'Temporary Graduate Visa (Subclass 485)';
        addLead(lead, false);
      });
    }

    // PASS 2: Parse ATS Central Sheet with PRIORITY!
    // ATS Sheet is the master CRM record that takes precedence
    if (atsCsvRes.status === 'fulfilled' && Array.isArray(atsCsvRes.value) && atsCsvRes.value.length > 1) {
      const { dataRows } = extractHeadersAndRows(atsCsvRes.value, true);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'ATS Sheet', idx);
        addLead(lead, true); // ATS takes PRIORITY!
      });
    } else if (atsRes.status === 'fulfilled' && atsRes.value) {
      // Fallback GViz for ATS
      const { dataRows } = extractHeadersAndRows(atsRes.value, false);
      dataRows.forEach((r, idx) => {
        const lead = mapRowToLead(r.obj, 'ATS Sheet', idx);
        addLead(lead, true); // ATS takes PRIORITY!
      });
    }

    globalSheetCandidatesMap = map;
    globalSheetNamesMap = nameMap;
    globalLastSyncTimestamp = now;

    console.log(`[SheetsClient] Compiled live index of ${map.size} phones and ${nameMap.size} names across Google Sheets with ATS Priority.`);
  } catch (err) {
    console.error('[SheetsClient] Error compiling Google Sheets data:', err);
  }

  return {
    candidatesMap: globalSheetCandidatesMap,
    namesMap: globalSheetNamesMap,
    allSheetLeads: allLeads,
    lastSyncTimestamp: globalLastSyncTimestamp
  };
}

// Dedicated Single-Candidate In-Memory Cache (TTL: 5 minutes)
const singleCandidateCache = new Map();
const SINGLE_CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Determines only the specific Google Sheet URL(s) needed for a candidate
 * based on their sector / pathway hint, avoiding unnecessary sheet hits.
 */
export function getRelevantSheetConfigs(candidate = {}) {
  const configs = [
    { key: 'ats', url: SHEET_URLS.ATS_CSV, isCsv: true, name: 'ATS Sheet' }
  ];
  
  const text = `${candidate?.position || ''} ${candidate?.profession || ''} ${candidate?.current_visa || ''} ${candidate?.visa_interested || ''}`.toLowerCase();
  
  if (text.includes('visitor')) {
    configs.push({ key: 'visitor', url: SHEET_URLS.VISA_VISITOR, isCsv: false, name: 'Visitor Visa Sheet' });
  } else if (text.includes('189') || text.includes('190') || text.includes('skilled')) {
    configs.push({ key: '189', url: SHEET_URLS.VISA_189, isCsv: false, name: '189 Visa Sheet' });
  } else if (text.includes('485') || text.includes('graduate')) {
    configs.push({ key: '485', url: SHEET_URLS.VISA_485, isCsv: false, name: '485 Visa Sheet' });
  } else if (text.includes('holiday') || text.includes('417') || text.includes('462')) {
    configs.push({ key: 'holiday', url: SHEET_URLS.VISA_WORKING_HOLIDAY, isCsv: false, name: 'Working Holiday Visa Sheet' });
  } else if (text.includes('toyota')) {
    configs.push({ key: 'toyota', url: SHEET_URLS.TOYOTA_LEADS, isCsv: false, name: 'Toyota Technician Sheet' });
  } else if (text.includes('scania')) {
    configs.push({ key: 'scania', url: SHEET_URLS.SCANIA_LEADS, isCsv: false, name: 'Scania Technician Sheet' });
  } else if (text.includes('occupational') || text.includes('speech') || text.includes('sonographer') || text.includes('health') || text.includes('nurse')) {
    configs.push({ key: 'healthcare', url: SHEET_URLS.HEALTHCARE_LEADS, isCsv: false, name: 'Healthcare Leads Sheet' });
  }

  // If candidate has no specific sector identified (e.g. "Awaiting Sector Selection"),
  // search across all sector sheets to resolve their true visa / trade application record!
  if (configs.length === 1) {
    configs.push(
      { key: '189', url: SHEET_URLS.VISA_189, isCsv: false, name: '189 Visa Sheet' },
      { key: 'visitor', url: SHEET_URLS.VISA_VISITOR, isCsv: false, name: 'Visitor Visa Sheet' },
      { key: '485', url: SHEET_URLS.VISA_485, isCsv: false, name: '485 Visa Sheet' },
      { key: 'holiday', url: SHEET_URLS.VISA_WORKING_HOLIDAY, isCsv: false, name: 'Working Holiday Visa Sheet' },
      { key: 'toyota', url: SHEET_URLS.TOYOTA_LEADS, isCsv: false, name: 'Toyota Technician Sheet' },
      { key: 'scania', url: SHEET_URLS.SCANIA_LEADS, isCsv: false, name: 'Scania Technician Sheet' },
      { key: 'healthcare', url: SHEET_URLS.HEALTHCARE_LEADS, isCsv: false, name: 'Healthcare Leads Sheet' }
    );
  }
  
  return configs;
}

/**
 * Searches across Google Sheets for a SINGLE candidate matching phone or exact name.
 * Queries ONLY the master ATS sheet and the candidate's specific sector sheet
 * rather than fetching all 9 sheets across the entire organisation!
 */
export async function fetchCandidateFromSheets(phone, name, candidateHint = null, forceRefresh = false) {
  if (!phone && !name) return { matched: false };

  const cleanPhone = normalizePhone(phone);
  const normName = normalizeName(name);
  const cacheKey = cleanPhone || normName;

  // 1. Check in-memory single candidate cache
  if (!forceRefresh && singleCandidateCache.has(cacheKey)) {
    const cached = singleCandidateCache.get(cacheKey);
    if (Date.now() - cached.timestamp < SINGLE_CACHE_TTL_MS) {
      return {
        matched: true,
        source: cached.source || 'Google Sheets Cache',
        fields: cached.fields
      };
    }
  }

  // 2. Check if already present in global candidates map
  if (!forceRefresh && globalSheetCandidatesMap.size > 0) {
    const item = findCandidateInMap(globalSheetCandidatesMap, phone, name, globalSheetNamesMap);
    if (item) {
      singleCandidateCache.set(cacheKey, { source: item.source || 'Google Sheets', fields: item, timestamp: Date.now() });
      return {
        matched: true,
        source: item.source || 'Google Sheets',
        fields: item
      };
    }
  }

  // 3. TARGETED SINGLE FETCH:
  // Fetch only ATS + the candidate's specific sector sheet (at most 2 sheets instead of 9!)
  const configs = getRelevantSheetConfigs(candidateHint || {});
  let sectorLead = null;
  let atsLead = null;

  try {
    const fetchPromises = configs.map(async cfg => {
      try {
        const fetchUrl = forceRefresh ? `${cfg.url}&_t=${Date.now()}` : cfg.url;
        if (cfg.isCsv) {
          const rawRows = await fetchCsvSheet(fetchUrl, forceRefresh);
          if (!rawRows || rawRows.length === 0) return null;
          const { dataRows } = extractHeadersAndRows(rawRows, true);
          
          // Pass 1: Match strictly by phone number from the most recent row (bottom-up)
          if (cleanPhone) {
            for (let i = dataRows.length - 1; i >= 0; i--) {
              const r = dataRows[i];
              const lead = mapRowToLead(r.obj, cfg.name, r.rowIndex);
              const lp = normalizePhone(lead.phone);
              if (lp && (lp === cleanPhone || lp.endsWith(cleanPhone) || cleanPhone.endsWith(lp))) {
                return { cfg, lead };
              }
            }
          }

          // Pass 2: Match by exact full name only if phone didn't yield a match
          if (normName && normName.length >= 3) {
            for (let i = dataRows.length - 1; i >= 0; i--) {
              const r = dataRows[i];
              const lead = mapRowToLead(r.obj, cfg.name, r.rowIndex);
              const ln = normalizeName(lead.name);
              if (ln && (ln === normName || ln.includes(normName) || normName.includes(ln))) {
                return { cfg, lead };
              }
            }
          }
        } else {
          const json = await fetchGvizSheet(fetchUrl, forceRefresh);
          if (!json) return null;
          const { dataRows } = extractHeadersAndRows(json, false);
          
          // Pass 1: Match strictly by phone number from the most recent row (bottom-up)
          if (cleanPhone) {
            for (let i = dataRows.length - 1; i >= 0; i--) {
              const r = dataRows[i];
              const lead = mapRowToLead(r.obj, cfg.name, r.rowIndex);
              const lp = normalizePhone(lead.phone);
              if (lp && (lp === cleanPhone || lp.endsWith(cleanPhone) || cleanPhone.endsWith(lp))) {
                return { cfg, lead };
              }
            }
          }

          // Pass 2: Match by exact full name only if phone didn't yield a match
          if (normName && normName.length >= 3) {
            for (let i = dataRows.length - 1; i >= 0; i--) {
              const r = dataRows[i];
              const lead = mapRowToLead(r.obj, cfg.name, r.rowIndex);
              const ln = normalizeName(lead.name);
              if (ln && (ln === normName || ln.includes(normName) || normName.includes(ln))) {
                return { cfg, lead };
              }
            }
          }
        }
      } catch (e) {
        console.warn(`[SheetsClient] Targeted single fetch warning for ${cfg.name}:`, e);
      }
      return null;
    });

    const results = await Promise.allSettled(fetchPromises);
    for (const res of results) {
      if (res.status === 'fulfilled' && res.value) {
        const { cfg, lead } = res.value;
        if (cfg.key === 'ats') {
          atsLead = lead;
        } else {
          sectorLead = lead;
        }
      }
    }

    // Merge: Sector details + ATS priority values
    let finalLead = null;
    if (sectorLead && atsLead) {
      finalLead = { ...sectorLead };
      for (const [k, v] of Object.entries(atsLead)) {
        if (v !== '' && v !== null && v !== undefined) {
          finalLead[k] = v;
        }
      }
      finalLead.ats_synced = true;
    } else if (atsLead) {
      finalLead = atsLead;
    } else if (sectorLead) {
      finalLead = sectorLead;
    }

    if (finalLead) {
      if (cleanPhone) globalSheetCandidatesMap.set(cleanPhone, finalLead);
      if (finalLead.name) globalSheetNamesMap.set(normalizeName(finalLead.name), finalLead);
      singleCandidateCache.set(cacheKey, {
        source: finalLead.source || 'Google Sheets',
        fields: finalLead,
        timestamp: Date.now()
      });

      return {
        matched: true,
        source: finalLead.source || 'Google Sheets',
        fields: finalLead
      };
    }
  } catch (err) {
    console.error('[SheetsClient] Error in targeted candidate fetch:', err);
  }

  return { matched: false };
}

// Global cached candidates map getter
export function getGlobalSheetCandidatesMap() {
  return globalSheetCandidatesMap;
}

export function getGlobalSheetNamesMap() {
  return globalSheetNamesMap;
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
    const sheet = findCandidateInMap(map, conv.phone, conv.name, globalSheetNamesMap);

    let enriched = conv;
    if (sheet) {
      const candidatePosition = (sheet.position && sheet.position !== 'Awaiting Sector Selection')
        ? sheet.position
        : (sheet.occupation || sheet.course || (conv.position && conv.position !== 'Awaiting Sector Selection' ? conv.position : ''));
      const candidateProfession = (sheet.profession && sheet.profession !== 'Awaiting Sector Selection')
        ? sheet.profession
        : (sheet.occupation || candidatePosition || (conv.profession && conv.profession !== 'Awaiting Sector Selection' ? conv.profession : ''));

      enriched = {
        ...conv,
        name: sheet.name && sheet.name !== 'Candidate' ? sheet.name : (conv.name || sheet.name || 'Candidate'),
        email: sheet.email ? sheet.email : (conv.email || ''),
        alternate_email: sheet.alternate_email || conv.alternate_email || 'mkleads@gmail.com',
        position: candidatePosition,
        profession: candidateProfession,
        occupation: sheet.occupation || candidatePosition,
        region: (sheet.region && sheet.region !== 'Australia') ? sheet.region : (conv.region || sheet.region || 'Australia'),
        ats_references: sheet.ats_references || conv.ats_references || 'Marketing Leads',
        ats_status: sheet.ats_status || conv.ats_status || 'Sourced',
        screening_date: isRealScreeningDate(sheet.screening_date, sheet.sheet_date || conv.sheet_date || conv.created_at)
          ? sheet.screening_date
          : (isRealScreeningDate(conv.screening_date, conv.sheet_date || conv.created_at) ? conv.screening_date : (isRealScreeningDate(sheet.meeting_time_melbourne) ? sheet.meeting_time_melbourne : '')),
        candidate_followup_date: sheet.candidate_followup_date ? sheet.candidate_followup_date : (conv.candidate_followup_date || ''),
        new_comments: sheet.new_comments ? sheet.new_comments : (conv.new_comments || ''),
        latest_comments: sheet.latest_comments ? sheet.latest_comments : (conv.latest_comments || ''),
        recruiter_notes: sheet.recruiter_notes ? sheet.recruiter_notes : (conv.recruiter_notes || ''),
        current_country: sheet.current_country || conv.current_country || '',
        current_city: sheet.current_city || conv.current_city || '',
        qualification: sheet.qualification || conv.qualification || '',
        experience_years: sheet.experience_years || conv.experience_years || '',
        registration_status: sheet.registration_status || conv.registration_status || '',
        english_test_type: sheet.english_test_type || conv.english_test_type || '',
        english_scores: sheet.english_scores || conv.english_scores || '',
        current_visa: sheet.current_visa || conv.current_visa || '',
        campaign: sheet.campaign || conv.campaign || '',
        lead_source: sheet.lead_source || conv.lead_source || '',
        outcome: sheet.outcome || conv.outcome || '',
        occupation: sheet.occupation || conv.occupation || '',
        visit_purpose: sheet.visit_purpose || conv.visit_purpose || '',
        stay_duration: sheet.stay_duration || conv.stay_duration || '',
        funds_status: sheet.funds_status || conv.funds_status || '',
        employment_status: sheet.employment_status || conv.employment_status || '',
        travel_timeline: sheet.travel_timeline || conv.travel_timeline || '',
        previous_application: sheet.previous_application || conv.previous_application || '',
        australia_contacts: sheet.australia_contacts || conv.australia_contacts || '',
        passport_status: sheet.passport_status || conv.passport_status || '',
        assistance_timeline: sheet.assistance_timeline || conv.assistance_timeline || '',
        points_score: sheet.points_score || conv.points_score || '',
        eoi_status: sheet.eoi_status || conv.eoi_status || '',
        skills_assessment: sheet.skills_assessment || conv.skills_assessment || '',
        citizenship_country: sheet.citizenship_country || conv.citizenship_country || '',
        age: sheet.age || conv.age || '',
        valid_passport: sheet.valid_passport || conv.valid_passport || '',
        previous_working_holiday_visa: sheet.previous_working_holiday_visa || conv.previous_working_holiday_visa || '',
        sufficient_funds: sheet.sufficient_funds || conv.sufficient_funds || '',
        job_interest: sheet.job_interest || conv.job_interest || '',
        wants_guidance: sheet.wants_guidance || conv.wants_guidance || '',
        study_status: sheet.study_status || conv.study_status || '',
        course: sheet.course || conv.course || '',
        qualification_level: sheet.qualification_level || conv.qualification_level || '',
        institution: sheet.institution || conv.institution || '',
        completion_date: sheet.completion_date || conv.completion_date || '',
        visa_expiry: sheet.visa_expiry || conv.visa_expiry || '',
        previous_485_476: sheet.previous_485_476 || conv.previous_485_476 || '',
        sheet_source: sheet.source || 'Google Sheets',
        sheet_synced: true,
        custom_fields: {
          ...(conv.custom_fields || {}),
          ...sheet
        }
      };
    }

    // Supplement any unpopulated visa or qualification fields from structured comments
    if (enriched.new_comments) {
      const parsedBlock = parseCommentsBlock(enriched.new_comments);
      for (const [k, v] of Object.entries(parsedBlock)) {
        if (v && (!enriched[k] || enriched[k] === 'Not started' || enriched[k] === 'Under Review')) {
          enriched[k] = v;
        }
      }
    }

    const histMsgs = ALL_HISTORICAL_MESSAGES?.[enriched.id] || allStoredMsgs[enriched.id] || enriched.messages || [];
    const histCandidateCount = Array.isArray(histMsgs) && histMsgs.length > 0 
      ? histMsgs.filter(m => m.sender_type === 'candidate').length 
      : 0;
    const ansCount = countCandidateAnswers(enriched);
    const count = Math.max(
      typeof enriched.candidate_msg_count === 'number' && enriched.candidate_msg_count > 1 ? enriched.candidate_msg_count : 0,
      histCandidateCount,
      ansCount
    );
    
    const resolved = resolveLeadStatus(enriched, count, manualOverrides, histMsgs);
    const isLocked = Boolean(resolved.isManual || enriched.is_manual_status);
    const effectiveStatus = resolved.status;

    return {
      ...enriched,
      candidate_msg_count: count,
      lead_status: effectiveStatus,
      lead_score: resolved.score,
      is_manual_status: isLocked,
      lead_status_source: isLocked ? 'recruiter' : resolved.source,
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
        const count = Math.max(ansCount, 1);
        const resolved = resolveLeadStatus(lead, count, manualOverrides);

        sheetOnlyLeads.push({
          ...lead,
          id: `sheet-${cleanDigitsPhone || key}`,
          phone: lead.phone.startsWith('+') ? lead.phone : `+${cleanDigitsPhone}`,
          name: lead.name || 'Candidate',
          email: lead.email || '',
          position: lead.position || lead.profession || '',
          profession: lead.profession || lead.position || '',
          lead_status: resolved.status,
          lead_score: resolved.score,
          ats_status: lead.ats_status || 'Sourced',
          screening_date: lead.screening_date || '',
          candidate_followup_date: lead.candidate_followup_date || '',
          recruiter_notes: lead.recruiter_notes || '',
          new_comments: lead.new_comments || '',
          latest_comments: lead.latest_comments || '',
          last_message: null,
          last_message_at: lead.screening_date ? new Date().toISOString() : null,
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
          const payload = {
            phone: cleanPhone,
            name: c.name || 'Candidate',
            email: c.email || '',
            profession: c.profession || c.position || '',
            lead_status: c.lead_status || 'warm',
            human_handover_required: Boolean(c.human_handover_required),
            recruiter_notes: c.recruiter_notes || c.new_comments || '',
            latest_comments: c.latest_comments || '',
            new_comments: c.new_comments || '',
            outcome: c.outcome || 'In progress',
            unread_count: 0
          };
          // Only sync last_message if it's a real WhatsApp message body (not sheet notes)
          if (c.last_message && !['Inquiry received', 'Candidate synced from Google Sheets', 'Screening scheduled'].includes(c.last_message)) {
            payload.last_message = c.last_message;
            payload.last_message_at = c.last_message_at || new Date().toISOString();
          }
          return payload;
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
