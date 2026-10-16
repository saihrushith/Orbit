// Utility formatters and sector tag line resolution

export function getCandidateTagline(conv) {
  if (!conv) return 'New WhatsApp Inquiry';

  // Specific occupation or course from Visa sheets
  const occ = (conv.occupation || conv.custom_fields?.occupation || '').trim();
  const course = (conv.course || conv.custom_fields?.course || '').trim();
  if (occ && occ.toLowerCase() !== 'visitor visa' && !occ.toLowerCase().includes('candidate')) {
    return occ;
  }
  if (course && !course.toLowerCase().includes('candidate')) {
    return course;
  }

  // 1. Explicit specific position or profession from ATS / CRM / Sheets
  const pos = (conv.position || '').trim();
  const prof = (conv.profession || '').trim();
  const rawRole = pos || prof;

  if (rawRole) {
    const rLower = rawRole.toLowerCase();
    // If it's a specific recognized role, return cleanly
    if (
      rLower !== 'candidate' &&
      rLower !== 'lead' &&
      rLower !== 'sourced' &&
      rLower !== 'not provided' &&
      !rLower.includes('healthcare candidate') && 
      !rLower.includes('healthcare professional')
    ) {
      if (rLower === 'visitor visa' && conv.visit_purpose) {
        return `Visitor Visa (${conv.visit_purpose})`;
      }
      return rawRole;
    }
  }

  // 2. Visa or Campaign or Last Message heuristics
  const camp = (conv.campaign || '').toLowerCase();
  const visa = (conv.visa_interested || conv.current_visa || '').toLowerCase();
  let lastMsg = (conv.last_message || '').toLowerCase();
  // Filter out system / Shelly AI bot inquiry prompts so bot questions aren't misattributed as candidate answers
  if (
    lastMsg.startsWith('sorry') || 
    lastMsg.startsWith('hi ') || 
    lastMsg.startsWith('hi!') || 
    lastMsg.startsWith('hi,') || 
    lastMsg.startsWith('hello') || 
    lastMsg.includes('shelly here') ||
    lastMsg.includes('shelly ai') ||
    lastMsg.includes('orbit au') ||
    lastMsg.includes('thanks for reaching out') ||
    lastMsg.includes('are you looking at healthcare roles') ||
    lastMsg.includes('which australian visa are you planning') ||
    lastMsg.includes('which visa')
  ) {
    lastMsg = '';
  }
  const qual = (conv.qualification || '').toLowerCase();
  const notes = (conv.recruiter_notes || '').toLowerCase();
  const comments = (conv.new_comments || '').toLowerCase();
  const fullContext = `${pos} ${prof} ${camp} ${visa} ${lastMsg} ${qual} ${notes} ${comments}`.toLowerCase();

  // Toyota Heavy Vehicle / Diesel Technician (New Branch in Orbit 2)
  if (
    fullContext.includes('toyota') || 
    camp.includes('toyota') || 
    lastMsg === '3' || 
    lastMsg.startsWith('3.') ||
    lastMsg.startsWith('3 -') ||
    lastMsg.startsWith('3-')
  ) {
    return 'Toyota Heavy Vehicle Technician';
  }

  // Scania Heavy Vehicle / Diesel Technician
  if (
    fullContext.includes('scania') || 
    camp.includes('scania') || 
    lastMsg === '2' || 
    lastMsg.startsWith('2.') ||
    lastMsg.startsWith('2 -') ||
    lastMsg.startsWith('2-')
  ) {
    return 'Scania Heavy Vehicle Technician';
  }

  // Australian Working Holiday Visa (New Branch in Orbit 2)
  if (
    fullContext.includes('working holiday') || 
    fullContext.includes('holiday visa') || 
    fullContext.includes('backpacker') || 
    fullContext.includes('whv') || 
    fullContext.includes('417') || 
    fullContext.includes('462')
  ) {
    return 'Working Holiday Visa Candidate';
  }

  // Australian Skilled Independent / Nominated Visa (189 / 190 / 491)
  if (
    fullContext.includes('189') || 
    fullContext.includes('190') || 
    fullContext.includes('491') || 
    fullContext.includes('skilled independent')
  ) {
    return '189 / 190 Skilled Visa Candidate';
  }

  // 485 Temporary Graduate Visa
  if (fullContext.includes('485') || fullContext.includes('temporary graduate') || fullContext.includes('graduate visa')) {
    return '485 Graduate Visa Candidate';
  }

  // Visitor Visa Subclass 600
  if (fullContext.includes('visitor') || fullContext.includes('tourist') || fullContext.includes('subclass 600') || fullContext.includes('visit visa')) {
    return 'Visitor Visa Candidate';
  }

  // Specific Healthcare Specialties (User requirement: specific rather than healthcare directly)
  if (fullContext.includes('speech patholog') || fullContext.includes('baslp') || fullContext.includes('mslp') || fullContext.includes('audiolog')) {
    return 'Speech Pathologist';
  }
  if (fullContext.includes('occupational therap') || fullContext.includes('otc assessment')) {
    return 'Occupational Therapist';
  }
  if (fullContext.includes('podiatr')) {
    return 'Podiatrist';
  }
  if (fullContext.includes('sonograph') || fullContext.includes('ultrasound') || fullContext.includes('radiograph')) {
    return 'Sonographer';
  }
  if (fullContext.includes('physiotherap')) {
    return 'Physiotherapist';
  }
  if (fullContext.includes('doctor') || fullContext.includes('general medicine') || fullContext.includes('mbbs') || fullContext.includes('emergency medicine')) {
    return 'Medical Practitioner / Doctor';
  }
  if (fullContext.includes('nurse') || fullContext.includes('nursing') || fullContext.includes('nclex') || fullContext.includes('osce')) {
    return 'Registered Nurse';
  }

  // General Healthcare Candidate if confirmed healthcare choice or health tags
  if (
    lastMsg === '1' || 
    lastMsg.startsWith('1.') || 
    lastMsg.startsWith('1 -') ||
    fullContext.includes('healthcare') || 
    fullContext.includes('ahpra')
  ) {
    return 'Healthcare Professional';
  }

  // Skilled Trades & Logistics Occupations
  if (fullContext.includes('forklift') || fullContext.includes('planer machine')) {
    return 'Forklift Driver / Operator';
  }
  if (fullContext.includes('electrician') || fullContext.includes('electrical')) {
    return 'Electrician';
  }
  if (fullContext.includes('welder') || fullContext.includes('fabricat')) {
    return 'Welder / Fabricator';
  }
  if (fullContext.includes('carpenter') || fullContext.includes('joiner')) {
    return 'Carpenter';
  }
  if (fullContext.includes('chef') || fullContext.includes('cook')) {
    return 'Chef / Commercial Cook';
  }
  if (fullContext.includes('caregiver') || fullContext.includes('aged care') || fullContext.includes('disability support')) {
    return 'Caregiver / Healthcare Support';
  }
  if (fullContext.includes('diesel') || fullContext.includes('mechanic')) {
    return 'Heavy Vehicle Diesel Mechanic';
  }

  return 'Awaiting Sector Selection';
}

export function formatPhoneNumber(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return phone;

  // Australia: +61 4xx xxx xxx
  if (digits.startsWith('61') && digits.length >= 11) {
    return `+61 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  // India: +91 xxxxx xxxxx
  if (digits.startsWith('91') && digits.length >= 12) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  // Indonesia: +62 8xx xxxx xxxx
  if (digits.startsWith('62') && digits.length >= 11) {
    return `+62 ${digits.slice(2, 5)} ${digits.slice(5, 9)} ${digits.slice(9)}`;
  }
  // UAE: +971 xx xxx xxxx
  if (digits.startsWith('971') && digits.length >= 11) {
    return `+971 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  // UK: +44 7xxx xxx xxx
  if (digits.startsWith('44') && digits.length >= 11) {
    return `+44 ${digits.slice(2, 6)} ${digits.slice(6)}`;
  }
  // USA / Canada: +1 xxx xxx xxxx
  if (digits.startsWith('1') && digits.length === 11) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }

  // Default international format
  if (phone.startsWith('+')) return phone;
  return `+${digits}`;
}

export function parseTimestamp(dateVal) {
  if (!dateVal) return 0;
  if (dateVal instanceof Date) return isNaN(dateVal.getTime()) ? 0 : dateVal.getTime();
  if (typeof dateVal === 'number') return isNaN(dateVal) ? 0 : dateVal;
  const str = String(dateVal).trim();
  if (!str) return 0;

  // 1. Australian / UK / EU format: DD/MM/YYYY or DD-MM-YYYY (with optional time)
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1; // 0-indexed in JS
    const year = parseInt(dmyMatch[3], 10);
    let hours = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0;
    const minutes = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0;
    const seconds = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
    const ampm = dmyMatch[7] ? dmyMatch[7].toLowerCase() : null;

    if (ampm === 'pm' && hours < 12) hours += 12;
    if (ampm === 'am' && hours === 12) hours = 0;

    const parsed = new Date(year, month, day, hours, minutes, seconds).getTime();
    if (!isNaN(parsed)) return parsed;
  }

  // 2. Standard ISO 8601 or YYYY-MM-DD
  const t = new Date(str).getTime();
  if (!isNaN(t)) return t;

  // 3. Fallback for Google Sheets formula style: Date(year, month, day)
  const funcMatch = str.match(/Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})\)/);
  if (funcMatch) {
    const y = parseInt(funcMatch[1], 10);
    const m = parseInt(funcMatch[2], 10);
    const d = parseInt(funcMatch[3], 10);
    const parsed = new Date(y, m, d).getTime();
    if (!isNaN(parsed)) return parsed;
  }

  return 0;
}

export function getConversationSortTime(conv) {
  if (!conv) return 0;
  // 1. Primary: actual message activity timestamp (standard WhatsApp sorting)
  const tLast = parseTimestamp(conv.last_message_at);
  if (tLast > 0) return tLast;
  
  // 2. Secondary fallback: conversation creation timestamp (only if no messages exist yet)
  const tCreated = parseTimestamp(conv.created_at);
  if (tCreated > 0) return tCreated;

  return 0;
}

export function getConversationTimestamp(conv) {
  return getConversationSortTime(conv);
}

export function formatTime(isoString) {
  if (!isoString) return '';
  try {
    const ts = parseTimestamp(isoString);
    if (!ts) return '';
    const date = new Date(ts);
    const now = new Date();
    
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }

    const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));
    if (diffDays > 0 && diffDays < 7) {
      return date.toLocaleDateString([], { weekday: 'short' });
    }
    return date.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
  } catch (e) {
    return '';
  }
}

export function formatMelbourneDate(isoString) {
  if (!isoString) return 'Not scheduled';
  try {
    const ts = parseTimestamp(isoString);
    if (!ts) return isoString;
    return new Date(ts).toLocaleString('en-AU', {
      timeZone: 'Australia/Melbourne',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch (e) {
    return isoString;
  }
}

/**
 * Access persistent recruiter-assigned manual status overrides from localStorage.
 */
export function getManualStatusOverrides() {
  try {
    return JSON.parse(localStorage.getItem('orbit_manual_lead_status_overrides') || '{}');
  } catch {
    return {};
  }
}

/**
 * Persist or clear a manual recruiter status assignment for a candidate.
 */
export function setManualStatusOverride(convIdOrPhone, status) {
  try {
    const map = getManualStatusOverrides();
    const cleanPhone = String(convIdOrPhone || '').replace(/\D/g, '');
    const phone9 = cleanPhone.length >= 8 ? cleanPhone.slice(-9) : cleanPhone;
    const key = cleanPhone || String(convIdOrPhone || '');
    if (!key) return;
    
    if (status && (status === 'hot' || status === 'warm' || status === 'cold')) {
      map[key] = status;
      if (phone9) map[phone9] = status;
      if (convIdOrPhone && String(convIdOrPhone) !== key) {
        map[String(convIdOrPhone)] = status;
      }
    } else {
      delete map[key];
      if (phone9) delete map[phone9];
      if (convIdOrPhone) delete map[String(convIdOrPhone)];
    }
    localStorage.setItem('orbit_manual_lead_status_overrides', JSON.stringify(map));
  } catch (e) {
    console.warn('Could not persist manual status override:', e);
  }
}

/**
 * Validates whether a date string represents a genuine recruiter screening appointment.
 * Prevents sheet row creation dates (e.g. 16/10/2026) from being mistaken as booked interviews.
 */
export function isRealScreeningDate(dateVal, createdOrSheetDate = null) {
  if (!dateVal) return false;
  const s = String(dateVal).trim();
  if (!s || s === 'Updated' || s.toLowerCase() === 'not scheduled' || s.toLowerCase() === 'sourced' || s.toLowerCase() === 'under review') {
    return false;
  }
  
  // If identical to the sheet creation date (e.g. '16/10/2026'), it's just the row date, not a screening call
  if (createdOrSheetDate && String(createdOrSheetDate).trim() === s) return false;

  // Genuine screening dates in ATS and Healthcare have a time (e.g. '15:30', 'am', 'pm'),
  // a future scheduled month (e.g. 'Feb 2027', 'March 2027'), an ISO timestamp with time, or comma separated
  const hasTime = /[:\s](?:am|pm|\d{1,2}:\d{2})/i.test(s);
  const hasMonthName = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s);
  const isIsoTime = /T\d{2}:\d{2}/.test(s);
  const hasMultipleParts = s.includes(',') || s.includes('at');

  return Boolean(hasTime || hasMonthName || isIsoTime || hasMultipleParts);
}

/**
 * Counts how many qualification questions / requirement answers a candidate provided.
 * Analyzes new_comments, recruiter_notes, custom_fields, and candidate profile fields.
 * Strictly ignores system statuses ('Sourced', 'Under Review', 'Not started', etc.).
 */
export function countCandidateAnswers(conv) {
  if (!conv) return 0;
  let count = 0;
  const comments = (conv?.new_comments || '') + '\n' + (conv?.recruiter_notes || '');
  const lines = comments.split('\n').filter(line => {
    const trimmed = line.trim();
    if (!trimmed.includes(':')) return false;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('recruiter notes:')) return false;
    if (lower.startsWith('campaign:')) return false;
    if (lower.startsWith('source:')) return false;
    if (lower.startsWith('lead source:')) return false;
    return true;
  });
  count = lines.length;

  const systemPlaceholders = new Set([
    'not provided', 'sourced', 'under review', 'not started', 'none', 'n/a', 'na', 'null', 'undefined', 'in progress'
  ]);

  const fields = [
    conv?.qualification,
    conv?.experience_years,
    conv?.current_country,
    conv?.registration_status,
    conv?.english_test_type,
    conv?.current_visa,
    conv?.relocation_preference
  ].filter(f => {
    if (!f) return false;
    const s = String(f).trim().toLowerCase();
    return s !== '' && !systemPlaceholders.has(s);
  });

  return Math.max(count, fields.length);
}

/**
 * Analyzes candidate messages and behavior to determine true lead interest vs spam.
 * Core Rules:
 * 1. Leads are classified based on INTEREST, NOT penalized for missing specific qualifications.
 * 2. Candidates who send multiple messages answering requirements -> HOT LEADS (5+ msgs) or WARM (2-4 msgs).
 * 3. 1 message / inquiry only -> STRICTLY COLD LEADS (New Inquiry / Awaiting Reply).
 * 4. Anti-spam filter: Candidates sending repeated trivial greetings without answering requirements are filtered out as COLD.
 * 5. Verified screening in Melbourne (with actual appointment time) -> HOT LEADS immediately.
 */
export function analyzeLeadInterest(messages = [], candidateMsgCount = 0, conv = {}) {
  let candidateTexts = [];
  if (Array.isArray(messages) && messages.length > 0) {
    candidateTexts = messages
      .filter(m => m && (m.sender_type === 'candidate' || m.from_me === false || m.direction === 'inbound'))
      .map(m => String(m.body || m.content || '').trim())
      .filter(Boolean);
  }

  if (candidateTexts.length === 0 && conv?.last_message) {
    const raw = String(conv.last_message).trim();
    // Exclude bot welcome/qualification prompts so bot text is never treated as candidate replies
    const isBotPrompt = 
      raw.startsWith('Hi 👋') || 
      raw.startsWith('Hi!') || 
      raw.startsWith('Sorry') || 
      raw.includes('Shelly here') || 
      raw.includes('Shelly AI') || 
      raw.includes('Orbit AU') || 
      raw.includes('thanks for reaching out') ||
      raw.includes('are you looking at healthcare roles');
    if (!isBotPrompt) {
      candidateTexts = [raw];
    }
  }

  const answersCount = countCandidateAnswers(conv);
  const explicitCount = typeof candidateMsgCount === 'number' && candidateMsgCount > 0 
    ? candidateMsgCount 
    : (typeof conv?.candidate_msg_count === 'number' && conv.candidate_msg_count > 0 ? conv.candidate_msg_count : 0);

  const rawCount = Math.max(
    candidateTexts.length,
    explicitCount,
    answersCount
  ) || (candidateTexts.length > 0 ? candidateTexts.length : 1);

  const trivialGreetings = new Set([
    'hi', 'hello', 'hey', 'hii', 'hiii', 'helo', 'hola', 'hy', 'ok', 'okay', 'k', '?', '??', '???', 'test', 'yo', 'halo'
  ]);

  const initialInquiryRegex = /^(?:hello|hi|hey|good\s*(?:morning|afternoon|evening)|halo|hola)?\s*(?:po)?\s*(?:how\s*(?:can\s*i|to)\s*apply|i\s*want\s*to\s*apply|interested\s*(?:to\s*apply|in\s*job)?|inquiry|details\s*please|info\s*please|is\s*this\s*(?:still\s*)?available|job\s*openings?|hiring)?\??$/i;

  let meaningfulReplies = 0;
  let spamCount = 0;
  const seenTexts = new Map();
  let answeredRequirements = answersCount > 0;
  const answeredDetails = [];

  if (answersCount > 0) {
    answeredDetails.push(`Answered ${answersCount} qualification questions`);
    meaningfulReplies += answersCount;
  }

  const requirementPatterns = [
    { regex: /^(?:1|2|3|4|5)(?:\s|\.|$)/i, label: 'Selected branch / trade option' },
    { regex: /\b(?:healthcare|nurs|doctor|physio|patholog|audiolog|otc|mbbs|medical)\b/i, label: 'Healthcare specialty' },
    { regex: /\b(?:toyota|scania|diesel|mechanic|technician|heavy vehicle)\b/i, label: 'Automotive / Technician trade' },
    { regex: /\b(?:189|190|491|485|visitor|holiday|visa)\b/i, label: 'Visa subclass interest' },
    { regex: /\b(?:\d+[\s\-]*(?:years?|yrs?|yr|mo|months?)|experience|fresher)\b/i, label: 'Stated years of experience' },
    { regex: /\b(?:degree|diploma|bachelor|master|bsc|msc|certified|license|ahpra|tra)\b/i, label: 'Stated qualification' },
    { regex: /\b(?:ielts|pte|toefl|oet)\b/i, label: 'English test / scores' },
    { regex: /\b(?:india|philippines|uae|dubai|uk|nepal|pakistan|nigeria|kenya|australia|melbourne|sydney|perth|brisbane|nz)\b/i, label: 'Country / Location provided' },
    { regex: /\b(?:yes|interested|ready|relocate|call me|available|when can i|start|share details|sent|attached|cv|resume|passport)\b/i, label: 'Affirmative intent / Document sent' },
    { regex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, label: 'Provided email address' }
  ];

  let hasInitialInquiry = false;

  for (const text of candidateTexts) {
    const cleanLower = text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
    const count = (seenTexts.get(cleanLower) || 0) + 1;
    seenTexts.set(cleanLower, count);

    const isTrivial = trivialGreetings.has(cleanLower) || /^[^\w\s]+$/.test(text);
    const isInquiry = initialInquiryRegex.test(cleanLower);

    if (isInquiry) {
      hasInitialInquiry = true;
    }

    let matchesRequirement = false;
    for (const pat of requirementPatterns) {
      if (pat.regex.test(text)) {
        matchesRequirement = true;
        if (!answeredDetails.includes(pat.label)) answeredDetails.push(pat.label);
      }
    }

    if (matchesRequirement) {
      meaningfulReplies++;
      answeredRequirements = true;
    } else if (isTrivial) {
      spamCount++;
    } else if (isInquiry) {
      // An initial greeting or "how to apply" is a new inquiry, not a qualification answer
    } else {
      if (text.length > 12) meaningfulReplies++;
    }
  }

  const realScreening = isRealScreeningDate(conv?.screening_date, conv?.sheet_date || conv?.created_at) || 
                        isRealScreeningDate(conv?.meeting_time_melbourne);

  if (realScreening) {
    answeredRequirements = true;
    answeredDetails.push('Screening call booked');
  }

  // Pure spam: candidate sent multiple messages, but ALL are trivial repeated greetings with zero answers
  const isPureSpam = rawCount >= 2 && meaningfulReplies === 0 && !answeredRequirements;
  const isInitialContact = rawCount <= 1 && (meaningfulReplies === 0 || hasInitialInquiry) && !realScreening && answersCount === 0;

  let finalStatus = 'cold';
  let interestReason = '';

  if (isPureSpam) {
    // Pure spam or repeated trivial greetings -> STRICTLY COLD
    finalStatus = 'cold';
    interestReason = 'Filtered as spam (repeated greetings without answering requirements)';
  } else if (realScreening) {
    // Verified interview/screening call booked in Melbourne -> STRICTLY HOT
    finalStatus = 'hot';
    interestReason = 'Screening scheduled in Melbourne';
  } else if (rawCount >= 5 && (meaningfulReplies >= 2 || answersCount >= 3)) {
    // STRICT HOT: Must have at least 5 candidate messages/answers and sustained dialogue
    finalStatus = 'hot';
    interestReason = `High interest dialogue (${rawCount} msgs answering requirements)`;
  } else if (rawCount >= 2 && (meaningfulReplies >= 1 || answeredRequirements || answersCount >= 1)) {
    // STRICT WARM: 2 to 4 candidate messages answering requirements
    finalStatus = 'warm';
    interestReason = `Warm lead: ${rawCount} msgs engaged in qualification dialogue`;
  } else {
    // STRICT COLD: 1 single message or only answered 1 question / initial greeting
    finalStatus = 'cold';
    interestReason = isInitialContact 
      ? 'Cold lead: new inquiry (awaiting candidate reply to qualification questions)' 
      : 'Cold lead: insufficient responses to qualify as warm';
  }

  let score = 15;
  if (realScreening) score += 40;
  if (rawCount >= 5) score += 35;
  else if (rawCount >= 3) score += 20;
  else if (rawCount >= 2) score += 10;
  else if (rawCount === 1) score += 2;

  if (answeredRequirements) score += 20;
  if (meaningfulReplies >= 3) score += 15;
  if (isPureSpam) score = Math.max(5, score - 35);
  if (isInitialContact) score = Math.min(22, score);

  const finalScore = Math.min(100, Math.max(5, score));

  return {
    status: finalStatus,
    score: finalScore,
    isPureSpam,
    isInitialContact,
    hasScreening: realScreening,
    answeredRequirements,
    answeredDetails,
    meaningfulReplies,
    rawCount,
    interestReason,
    tier: finalScore >= 75 ? 'Tier A (High Interest)' : finalScore >= 45 ? 'Tier B (Active Inquiry)' : 'Tier C (Nurture)'
  };
}

/**
 * Computes Candidate Intelligence Score focused on candidate interest and responsiveness.
 */
export function computeLeadIntelligenceScore(conv, candidateMsgCount, messages = null) {
  const analysis = analyzeLeadInterest(messages || conv?.messages || [], candidateMsgCount, conv);

  const breakdown = [];
  if (analysis.rawCount >= 5) {
    breakdown.push({ label: `Dialogue Depth (${analysis.rawCount} msgs)`, points: '+30' });
  } else if (analysis.rawCount >= 2 && !analysis.isInitialContact) {
    breakdown.push({ label: `Inquiry Engagement (${analysis.rawCount} msgs)`, points: '+15' });
  }

  if (analysis.answeredRequirements && analysis.answeredDetails.length > 0) {
    breakdown.push({ label: `Answering Requirements: ${analysis.answeredDetails.slice(0, 2).join(', ')}`, points: '+25' });
  }

  if (analysis.hasScreening) {
    breakdown.push({ label: 'Screening Call Scheduled', points: '+35' });
  }

  if (analysis.isInitialContact) {
    breakdown.push({ label: 'New Inquiry: Awaiting candidate reply to bot questions', points: '+0' });
  }

  if (analysis.isPureSpam) {
    breakdown.push({ label: 'Spam Filter: Repeated greetings', points: '-30' });
  }

  return {
    score: analysis.score,
    status: analysis.status,
    breakdown,
    tier: analysis.tier,
    analysis
  };
}

/**
 * Resolves effective lead status:
 * 1. Honors recruiter manual lock if assigned (preserves user choices).
 * 2. Uses interest-focused anti-spam scoring when auto-graded.
 */
export function resolveLeadStatus(conv, candidateMsgCount, manualOverrides = null, messages = null) {
  const overrides = manualOverrides || getManualStatusOverrides();
  const idKey = conv?.id ? String(conv.id) : '';
  const cleanPhone = conv?.phone ? String(conv.phone).replace(/\D/g, '') : '';
  const phone9 = cleanPhone.length >= 8 ? cleanPhone.slice(-9) : cleanPhone;
  
  // 1. Recruiter manual overrides in storage take absolute highest priority (latest user intent)
  const storedOverride = 
    (idKey && overrides[idKey]) || 
    (cleanPhone && overrides[cleanPhone]) || 
    (phone9 && overrides[phone9]) ||
    null;

  // 2. Check conversation object properties if no override in storage
  const manual = storedOverride ||
    conv?.lead_status_override || 
    (conv?.custom_fields?.manual_lead_status) ||
    (conv?.is_manual_status && conv?.lead_status ? conv.lead_status : null) ||
    null;

  const intel = computeLeadIntelligenceScore(conv, candidateMsgCount, messages);

  if (manual) {
    return {
      status: manual,
      score: intel.score,
      isManual: true,
      source: 'recruiter',
      breakdown: intel.breakdown,
      tier: intel.tier,
      reason: 'Recruiter assigned override'
    };
  }

  return {
    status: intel.status,
    score: intel.score,
    isManual: false,
    source: 'ai_score',
    breakdown: intel.breakdown,
    tier: intel.tier,
    reason: intel.analysis.interestReason
  };
}

/**
 * Backward-compatible auto lead status evaluator.
 */
export function computeAutoLeadStatus(candidateMsgCount, conv, messages = null) {
  return resolveLeadStatus(conv, candidateMsgCount, null, messages).status;
}


