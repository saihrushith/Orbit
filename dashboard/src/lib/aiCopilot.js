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
