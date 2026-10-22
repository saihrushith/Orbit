// ============================================================================
// ORBIT AU: Branch definitions and lead-to-branch classification
// Pure module (no browser APIs) so it can be shared with the serverless functions.
// ============================================================================

export const BRANCHES = {
  recruitment: {
    id: 'recruitment',
    name: 'Recruitment Branch (Toyota, Scania & Healthcare)',
    shortName: 'Recruitment',
    phoneLine: '+61 420 746 737', // Line 1 / Main in n8n
    businessPhoneNumberId: '1332437583293252',
    focus: 'Toyota Technicians, Scania Heavy Vehicle & Healthcare / Clinical Specialists',
    subsectors: ['Toyota Technicians', 'Scania Technicians', 'Healthcare & Clinical'],
    color: '#00a884',
    badgeBg: 'rgba(0, 168, 132, 0.15)',
    icon: '💼'
  },
  migration: {
    id: 'migration',
    name: 'Migration Branch (Visas)',
    shortName: 'Migration',
    phoneLine: '+61 424 035 081', // Line 2 / Second number in n8n
    businessPhoneNumberId: '1326541553874195',
    focus: 'Australian Visas (189, 190, 485, 482, Working Holiday & Visitor Visas)',
    subsectors: ['189 Skilled Visa', '190 State Nominated', '485 Graduate', 'Working Holiday'],
    color: '#3b82f6',
    badgeBg: 'rgba(59, 130, 246, 0.15)',
    icon: '🦘'
  },
  email_marketing: {
    id: 'email_marketing',
    name: 'Email Marketing & Outreach Branch (Maria • Orbit Advisory)',
    shortName: 'Email Automation',
    email: 'maria@orbitmigrationadvisory.com',
    incomingServer: 'imap.hostinger.com:993 (SSL)',
    outgoingServer: 'smtp.hostinger.com:465 (SSL)',
    focus: 'Employer Sponsorship, Direct Corporate Outreach & Lead Qualification',
    subsectors: ['Employer Sponsorship', 'Direct Executive Outreach', 'Follow-Up Sequences'],
    color: '#0078d4', // Outlook Signature Blue
    badgeBg: 'rgba(0, 120, 212, 0.15)',
    icon: '📧'
  },
  // Not a lead branch: these accounts can only open the ATS Sheet (role 'ats'), and get no leads.
  ats: {
    id: 'ats',
    name: 'ATS Sheet only',
    shortName: 'ATS Sheet',
    focus: 'Works in the shared ATS Sheet (synced with the Google Sheet)',
    subsectors: [],
    color: '#188038',
    badgeBg: 'rgba(24, 128, 56, 0.15)',
    icon: '📊'
  }
};

// WhatsApp Business phone number IDs that the dashboard is allowed to send from
export const ALLOWED_BUSINESS_PHONE_IDS = Object.values(BRANCHES).map(b => b.businessPhoneNumberId).filter(Boolean);

export function determineLeadBranch(lead) {
  if (!lead) return 'recruitment';

  // 1. WhatsApp phone line ID (Line 1 = Recruitment / Line 2 = Migration)
  if (lead.business_phone_number_id === '1332437583293252') return 'recruitment';
  if (lead.business_phone_number_id === '1326541553874195') return 'migration';

  // 2. Keyword matching across candidate details
  const haystack = [
    lead.position,
    lead.qualification,
    lead.profession,
    lead.current_visa,
    lead.sectorTag,
    lead.ats_references,
    lead.last_message,
    lead.name
  ].filter(Boolean).join(' ').toLowerCase();

  // Migration keywords (Visas: 189, 190, 485, 482, WHV, Visitor)
  if (
    haystack.includes('visa') ||
    haystack.includes('189') ||
    haystack.includes('190') ||
    haystack.includes('485') ||
    haystack.includes('482') ||
    haystack.includes('holiday') ||
    haystack.includes('migration') ||
    haystack.includes('visitor') ||
    haystack.includes('whv') ||
    haystack.includes('pr pathway')
  ) {
    return 'migration';
  }

  // Recruitment keywords (Toyota, Scania, Healthcare)
  if (
    haystack.includes('toyota') ||
    haystack.includes('scania') ||
    haystack.includes('technician') ||
    haystack.includes('mechanic') ||
    haystack.includes('diesel') ||
    haystack.includes('heavy vehicle') ||
    haystack.includes('health') ||
    haystack.includes('therap') ||
    haystack.includes('nurse') ||
    haystack.includes('speech') ||
    haystack.includes('podiatr') ||
    haystack.includes('clinical') ||
    haystack.includes('occupational')
  ) {
    return 'recruitment';
  }

  return 'recruitment';
}
