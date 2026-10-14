// Shelly AI Copilot Studio & Candidate Intelligence Engine
// Context-aware smart replies, tone polisher, match scoring, and timezone calculation.

export function getCandidateCountryInfo(phone, countryName = '') {
  const digits = String(phone || '').replace(/\D/g, '');

  let flag = '🌏';
  let name = countryName || 'International';
  let timeZone = 'UTC';
  let offsetHours = 0;

  if (digits.startsWith('63')) {
    flag = '🇵🇭';
    name = 'Philippines';
    timeZone = 'Asia/Manila';
    offsetHours = 8;
  } else if (digits.startsWith('62')) {
    flag = '🇮🇩';
    name = 'Indonesia';
    timeZone = 'Asia/Jakarta';
    offsetHours = 7;
  } else if (digits.startsWith('91')) {
    flag = '🇮🇳';
    name = 'India';
    timeZone = 'Asia/Kolkata';
    offsetHours = 5.5;
  } else if (digits.startsWith('971')) {
    flag = '🇦🇪';
    name = 'UAE (Dubai)';
    timeZone = 'Asia/Dubai';
    offsetHours = 4;
  } else if (digits.startsWith('44')) {
    flag = '🇬🇧';
    name = 'United Kingdom';
    timeZone = 'Europe/London';
    offsetHours = 1;
  } else if (digits.startsWith('61')) {
    flag = '🇦🇺';
    name = 'Australia';
    timeZone = 'Australia/Melbourne';
    offsetHours = 11; // AEDT
  } else if (digits.startsWith('1')) {
    flag = '🇺🇸';
    name = 'USA / Canada';
    timeZone = 'America/New_York';
    offsetHours = -4;
  } else if (digits.startsWith('65')) {
    flag = '🇸🇬';
    name = 'Singapore';
    timeZone = 'Asia/Singapore';
    offsetHours = 8;
  } else if (digits.startsWith('60')) {
    flag = '🇲🇾';
    name = 'Malaysia';
    timeZone = 'Asia/Kuala_Lumpur';
    offsetHours = 8;
  }

  // Calculate candidate's current local time
  let candidateTimeStr = '';
  let candidateHour = 12;
  try {
    const now = new Date();
    candidateTimeStr = now.toLocaleTimeString('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
    const hourPart = parseInt(now.toLocaleTimeString('en-US', { timeZone, hour: '2-digit', hour12: false }), 10);
    candidateHour = isNaN(hourPart) ? 12 : hourPart;
  } catch (e) {
    candidateTimeStr = 'Local Time';
  }

  // Calculate Melbourne Headquarters current local time
  let melbourneTimeStr = '';
  try {
    melbourneTimeStr = new Date().toLocaleTimeString('en-US', {
      timeZone: 'Australia/Melbourne',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch (e) {
    melbourneTimeStr = 'Melbourne Time';
  }

  // Check if candidate is currently in business hours (8:30 AM to 8:30 PM)
  const isBusinessHours = candidateHour >= 8 && candidateHour < 21;

  return {
    flag,
    name,
    timeZone,
    candidateTimeStr,
    melbourneTimeStr,
    isBusinessHours,
    hoursStatus: isBusinessHours 
      ? { label: 'Active Hours', color: '#10b981', bg: 'rgba(16, 185, 129, 0.15)' } 
      : { label: 'Night / Rest Time', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.15)' }
  };
}

export function calculateMatchScore(conv) {
  if (!conv) return { score: 75, badge: 'Strong Candidate', breakdown: [] };

  let score = 50; // baseline for inbound lead
  const breakdown = [];

  // 1. Lead Temperature (+20 for Hot, +10 for Warm)
  if (conv.lead_status === 'hot') {
    score += 20;
    breakdown.push({ label: 'Hot Lead Priority', points: '+20%' });
  } else if (conv.lead_status === 'warm') {
    score += 10;
    breakdown.push({ label: 'Warm Engagement', points: '+10%' });
  }

  // 2. Experience check (+15)
  const expStr = String(conv.experience_years || conv.recruiter_notes || conv.last_message || '');
  const hasExp = /(\b[3-9]\b|\b1[0-9]\b)\s*(yrs?|years?)/i.test(expStr) || /experienced|technician|specialist/i.test(expStr);
  if (hasExp) {
    score += 15;
    breakdown.push({ label: 'Verified Trade Experience', points: '+15%' });
  }

  // 3. Trade qualification or Profession defined (+10)
  if (conv.position || conv.profession) {
    score += 10;
    breakdown.push({ label: 'Target Skill Pathway', points: '+10%' });
  }

  // 4. Visa Willingness or English mentioned (+10)
  const lastMsg = String(conv.last_message || '').toLowerCase();
  if (lastMsg.includes('yes') || lastMsg.includes('ielts') || lastMsg.includes('pte') || lastMsg.includes('visa')) {
    score += 10;
    breakdown.push({ label: 'Visa & English Readiness', points: '+10%' });
  }

  // Cap at 98%
  score = Math.min(98, Math.max(60, score));

  let badge = 'High Match';
  if (score >= 90) badge = 'Top Tier Fast-Track';
  else if (score >= 80) badge = 'Strong Candidate';
  else badge = 'Qualifying Lead';

  return { score, badge, breakdown };
}

export function generateSmartReplies(conversation, lastMessageBody = '') {
  if (!conversation) return [];

  const name = conversation.name ? conversation.name.split(' ')[0] : 'there';
  const role = conversation.position || conversation.profession || 'Technician';
  const isHealthcare = /health|doctor|nurse|sonographer|physio|therapist/i.test(role);
  const isMechanic = /toyota|scania|vehicle|diesel|technician|mechanic/i.test(role);

  const replies = [];

  // Reply 1: Fast-track Interview / Screening Invite
  replies.push({
    id: 'interview_invite',
    tag: '📅 Screening Invite',
    icon: 'Calendar',
    preview: 'Invite to Melbourne screening call',
    text: `Hi ${name}! 👋 Our senior Australian recruitment team would like to schedule a 15-minute preliminary screening video call with you this week to discuss your ${role} sponsorship pathway.\n\nCould you let me know if tomorrow between 2:00 PM – 5:00 PM (Melbourne time) works for you? 🇦🇺`
  });

  // Reply 2: Skill-specific Assessment / Documentation
  if (isHealthcare) {
    replies.push({
      id: 'ahpra_check',
      tag: '🏥 AHPRA / ASMIRT Status',
      icon: 'FileCheck',
      preview: 'Request registration / English test details',
      text: `Thanks for the update, ${name}! 📄 To advance your application with our Australian healthcare employers, could you confirm:\n1. Your current registration status (AHPRA, ASMIRT, or OTC)?\n2. Have you taken your IELTS or PTE Academic test? If yes, what was your overall score?`
    });
  } else if (isMechanic) {
    replies.push({
      id: 'tra_check',
      tag: '🔧 Trade & Experience Check',
      icon: 'Briefcase',
      preview: 'Confirm dealership experience & trade cert',
      text: `Great to hear from you, ${name}! 🛠️ For our Australian ${role} dealership positions, could you confirm:\n1. How many total years of dealership experience you have?\n2. Do you have your original trade diploma or manufacturer certificates ready for TRA skills assessment?`
    });
  } else {
    replies.push({
      id: 'cv_request',
      tag: '📄 Request Updated CV',
      icon: 'FileCheck',
      preview: 'Ask for resume & passport copy',
      text: `Hi ${name}, could you please share your updated CV/Resume and a copy of your passport here on WhatsApp? Our immigration legal team will review your eligibility immediately! 🇦🇺`
    });
  }

  // Reply 3: Australian Sponsorship & Financial Breakdown
  replies.push({
    id: 'visa_guidance',
    tag: '🇦🇺 Visa & Relocation FAQ',
    icon: 'Sparkles',
    preview: 'Explain TSS 482 visa sponsorship process',
    text: `Hi ${name}, Orbit AU works with accredited Australian sponsors offering full TSS Subclass 482 and permanent employer-sponsored visas. We guide candidates end-to-end through skills assessments, English tests, and visa lodgment.\n\nAre you ready to relocate within the next 3 to 6 months if an offer is confirmed? ✈️`
  });

  return replies;
}

export function polishMessage(roughText, tone = 'warm_professional', candidateName = '') {
  const clean = roughText.trim();
  if (!clean) return '';

  const greeting = candidateName ? `Hi ${candidateName.split(' ')[0]}! 👋 ` : 'Hi there! 👋 ';

  if (tone === 'urgent') {
    return `${greeting}Following up regarding your application with Orbit AU. Could you please provide the details requested above as soon as possible so our recruitment partners can finalize your candidate file today? Thanks! ⏰`;
  }

  if (tone === 'direct') {
    return `${greeting}${clean} Please confirm so we can update your Australian visa sponsorship file accordingly.`;
  }

  // Default: Australian Warm Professional
  return `${greeting}Thank you for your response. ${clean} Looking forward to helping you take the next step towards your career in Australia! 🇦🇺`;
}

export function generateExecutiveBrief(conv) {
  if (!conv) return [];
  const name = conv.name || 'Candidate';
  const role = conv.position || conv.profession || 'Applicant';
  const status = conv.ats_status || 'Sourced';
  const temp = (conv.lead_status || 'warm').toUpperCase();

  return [
    `🎯 Profile: ${name} • ${role} • Priority: ${temp} (${status})`,
    `📍 Origin: ${conv.region || 'International'} • Target: Australian Employer Sponsorship`,
    `💡 Next Action: ${conv.human_handover_required ? 'Human recruiter takeover pending response' : 'AI qualification active; proceed to screening invite'}`
  ];
}

// ==========================================
// 1. ANTI-GHOSTING CADENCE ENGINE
// ==========================================
export function getGhostingStatus(conv) {
  if (!conv) return { isStalled: false, hoursSilent: 0, cadenceLevel: 0, cadences: [] };

  const lastAt = conv.last_message_at || conv.created_at;
  let hoursSilent = 0;
  if (lastAt) {
    try {
      const ts = new Date(lastAt).getTime();
      if (!isNaN(ts)) {
        hoursSilent = Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60)));
      }
    } catch (e) {
      hoursSilent = 0;
    }
  }

  // Treat as stalled if silent for 12+ hours
  const isStalled = hoursSilent >= 12;
  const name = conv.name ? conv.name.split(' ')[0] : 'there';
  const role = conv.position || conv.profession || 'Australian sponsorship pathway';
  const branch = conv.assigned_branch === 'migration' ? 'migration' : 'recruitment';

  let cadenceLevel = 1;
  if (hoursSilent >= 72) cadenceLevel = 3;
  else if (hoursSilent >= 24) cadenceLevel = 2;

  const cadences = [
    {
      step: 1,
      title: 'Cadence 1: Friendly Check-in (12h - 24h)',
      urgency: 'Low / Friendly',
      icon: '👋',
      badgeColor: '#3b82f6',
      recommended: hoursSilent >= 12 && hoursSilent < 24,
      subject: `Quick check-in regarding ${role}`,
      text: branch === 'migration'
        ? `Hi ${name}! 👋 Just following up on your Australian visa inquiry. Did you have any quick questions about the migration requirements or visa eligibility we can clarify for you today? 🇦🇺`
        : `Hi ${name}! 👋 Just checking in to see if you had a moment to review our note regarding the ${role} position in Australia. We're happy to answer any questions about the role or sponsorship package! 🇦🇺`
    },
    {
      step: 2,
      title: 'Cadence 2: Value Offer & Interview Slot Hold (24h - 48h)',
      urgency: 'Medium / Priority',
      icon: '⏰',
      badgeColor: '#f59e0b',
      recommended: hoursSilent >= 24 && hoursSilent < 72,
      subject: `Holding screening slot for ${name}`,
      text: branch === 'migration'
        ? `Hi ${name}! ⏰ Our senior registered migration agent is reviewing new applicant files this week for employer-sponsored and skilled visas. We have a few open consultation windows—would you like us to hold a 15-minute slot for you? 📋`
        : `Hi ${name}! ⏰ Our Australian recruitment team is finalizing shortlist interviews for Australian dealership and healthcare employers this week. Would you like us to reserve a preliminary 15-minute screening video slot for you before applications close? 🇦🇺`
    },
    {
      step: 3,
      title: 'Cadence 3: Graceful Closure / File Hold Notice (72h+)',
      urgency: 'High / Urgency',
      icon: '📦',
      badgeColor: '#ef4444',
      recommended: hoursSilent >= 72,
      subject: `Application file status update for ${name}`,
      text: branch === 'migration'
        ? `Hi ${name}, checking in one final time regarding your Australian visa inquiry. We are updating our active registry today. If you're still interested in pursuing Australian sponsorship, please let us know so we keep your file open! Otherwise, we wish you all the best. 🇦🇺`
        : `Hi ${name}, we are updating our candidate roster today and wanted to check in one last time before archiving your ${role} file. Please reply if you'd still like to proceed with Australian employer sponsorship, otherwise we'll place your profile on hold. Thanks! 🇦🇺`
    }
  ];

  return {
    isStalled,
    hoursSilent,
    cadenceLevel,
    cadences
  };
}

// ==========================================
// 2. DUAL-TIMEZONE INTERVIEW SCHEDULER
// ==========================================
export function generateDualTimezoneSlots(conv) {
  const country = getCandidateCountryInfo(conv?.phone, conv?.current_country);
  const candidateTz = country.timeZone || 'UTC';
  const candidateCountryName = country.name;
  const candidateFlag = country.flag;

  // Generate 4 optimal candidate slots over next 2 business days
  const now = new Date();
  const slots = [];

  const timeProfiles = [
    { melbHour: 10, melbMin: 0, dayOffset: 1, label: 'Tomorrow Morning' },
    { melbHour: 14, melbMin: 0, dayOffset: 1, label: 'Tomorrow Afternoon' },
    { melbHour: 11, melbMin: 30, dayOffset: 2, label: 'Day After Tomorrow (Morning)' },
    { melbHour: 15, melbMin: 30, dayOffset: 2, label: 'Day After Tomorrow (Late Arvo)' }
  ];

  timeProfiles.forEach((tp, i) => {
    const targetDate = new Date(now);
    targetDate.setDate(targetDate.getDate() + tp.dayOffset);
    targetDate.setHours(tp.melbHour, tp.melbMin, 0, 0);

    // Format in Melbourne Time
    const melbDateStr = targetDate.toLocaleDateString('en-AU', {
      timeZone: 'Australia/Melbourne',
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
    const melbTimeStr = targetDate.toLocaleTimeString('en-AU', {
      timeZone: 'Australia/Melbourne',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

    // Format in Candidate Local Time
    let candDateStr = '';
    let candTimeStr = '';
    let candHour = 12;
    try {
      candDateStr = targetDate.toLocaleDateString('en-US', {
        timeZone: candidateTz,
        weekday: 'short',
        month: 'short',
        day: 'numeric'
      });
      candTimeStr = targetDate.toLocaleTimeString('en-US', {
        timeZone: candidateTz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
      candHour = parseInt(targetDate.toLocaleTimeString('en-US', {
        timeZone: candidateTz,
        hour: '2-digit',
        hour12: false
      }), 10);
    } catch (e) {
      candDateStr = melbDateStr;
      candTimeStr = melbTimeStr;
    }

    const isWakingHours = candHour >= 8 && candHour <= 20;

    slots.push({
      id: `slot-${i + 1}`,
      period: tp.label,
      melbFull: `${melbDateStr} at ${melbTimeStr} (AEST/AEDT)`,
      melbDate: melbDateStr,
      melbTime: melbTimeStr,
      candFull: `${candDateStr} at ${candTimeStr} (${candidateCountryName})`,
      candDate: candDateStr,
      candTime: candTimeStr,
      candidateTz,
      candidateCountryName,
      candidateFlag,
      isWakingHours,
      safetyBadge: isWakingHours ? '✅ Convenient Local Time' : '⚠️ Late Night / Early Morning'
    });
  });

  return {
    candidateTz,
    candidateCountryName,
    candidateFlag,
    slots
  };
}

// ==========================================
// 3. SAMPLE RESUMES & DOCUMENT AI EXTRACTION
// ==========================================
export const CV_SAMPLE_TEMPLATES = [
  {
    id: 'diesel_tech_scania',
    title: 'Scania & Heavy Commercial Vehicle Technician',
    branch: 'recruitment',
    subtitle: '7 Yrs Dealership Experience • TRA Ready • IELTS 6.5',
    icon: '🔧',
    badge: 'Recruitment - Scania/Heavy',
    extracted: {
      position: 'Scania Heavy Vehicle Technician',
      qualification: 'Cert III in Heavy Commercial Vehicle Mechanical Technology (Equivalent)',
      experience_years: '7 years (Authorized Scania Dealership)',
      registration_status: 'TRA Stage 1 Ready',
      skills_assessment: 'TRA Migration Skills Assessment in progress',
      english_test_type: 'IELTS Academic',
      english_scores: { overall: '6.5', reading: '6.5', writing: '6.0', listening: '7.0', speaking: '6.5' },
      current_visa: 'Offshore (Seeking TSS Subclass 482)',
      relocation_preference: 'Melbourne, Victoria or Regional VIC',
      current_country: 'Philippines',
      current_city: 'Manila',
      ai_qualification: 'Pre-Qualified - High Match',
      outcome: 'Ready for Sponsor Interview'
    }
  },
  {
    id: 'automotive_tech_toyota',
    title: 'Toyota Master Automotive Diagnostic Tech',
    branch: 'recruitment',
    subtitle: '6 Yrs Toyota Dealership • Hybrid/EV Trained • PTE 62',
    icon: '🚗',
    badge: 'Recruitment - Toyota Tech',
    extracted: {
      position: 'Toyota Master Diagnostic Technician',
      qualification: 'Diploma in Automotive Technology / Toyota Pro-Tech Certified',
      experience_years: '6 years (Toyota Motor Philippines / Gulf)',
      registration_status: 'TRA Ready',
      skills_assessment: 'Trade Recognition Australia paperwork prepared',
      english_test_type: 'PTE Academic',
      english_scores: { overall: '62', reading: '60', writing: '64', listening: '61', speaking: '65' },
      current_visa: 'Offshore (Seeking Subclass 482 / 186)',
      relocation_preference: 'Melbourne, Sydney, or Brisbane Dealerships',
      current_country: 'United Arab Emirates',
      current_city: 'Dubai',
      ai_qualification: 'Pre-Qualified - High Match',
      outcome: 'Ready for Technical Screen'
    }
  },
  {
    id: 'healthcare_registered_nurse',
    title: 'Registered Nurse (Critical Care / Aged Care)',
    branch: 'recruitment',
    subtitle: '5 Yrs ICU Experience • AHPRA Stage 1 • OET Grade B',
    icon: '🏥',
    badge: 'Recruitment - Healthcare',
    extracted: {
      position: 'Registered Nurse (Critical Care & Aged Care)',
      qualification: 'Bachelor of Science in Nursing (BSN)',
      experience_years: '5 years (Tertiary Hospital ICU)',
      registration_status: 'AHPRA Initial Portfolio Assessment Submitted',
      skills_assessment: 'ANMAC Skilled Migration Assessment in review',
      english_test_type: 'OET (Occupational English Test)',
      english_scores: { overall: 'Grade B', reading: '360', writing: '350', listening: '370', speaking: '360' },
      current_visa: 'Offshore (Seeking TSS 482 / PR 186)',
      relocation_preference: 'Melbourne or Regional Victoria Hospitals',
      current_country: 'India',
      current_city: 'Kerala',
      ai_qualification: 'Pre-Qualified - High Match',
      outcome: 'Ready for Clinical Interview'
    }
  },
  {
    id: 'migration_visa_applicant',
    title: 'TSS Subclass 482 / 186 Migration Pathway Lead',
    branch: 'migration',
    subtitle: 'Full Documentation Complete • Positive Skills Assessment • Ready to Lodge',
    icon: '🦘',
    badge: 'Migration Branch',
    extracted: {
      position: 'Skilled Migration Applicant',
      qualification: 'Recognized Australian Equivalent Degree/Diploma',
      experience_years: '8 years verified professional experience',
      registration_status: 'Full Positive Skills Assessment Issued',
      skills_assessment: 'VETASSESS / Engineers Australia Positive Outcome',
      english_test_type: 'PTE Academic',
      english_scores: { overall: '71', reading: '68', writing: '74', listening: '70', speaking: '72' },
      current_visa: 'Offshore Subclass 482 / 186 Nomination Candidate',
      relocation_preference: 'Australia-wide (Accredited Sponsor)',
      current_country: 'United Kingdom',
      current_city: 'London',
      ai_qualification: 'Migration Verified - Immediate Lodgment',
      outcome: 'Ready for Legal Lodgment'
    }
  }
];

export function simulateCvExtraction(templateId = 'diesel_tech_scania') {
  const match = CV_SAMPLE_TEMPLATES.find(t => t.id === templateId) || CV_SAMPLE_TEMPLATES[0];
  return {
    template: match,
    data: match.extracted,
    confidence: '97.4%',
    parsedAt: new Date().toISOString()
  };
}

