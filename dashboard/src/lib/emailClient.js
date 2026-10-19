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
  EMAIL_MESSAGES: 'orbit_email_messages_v5',
  EMAIL_LEADS: 'orbit_email_leads_v5',
  EMAIL_SUMMARIES: 'orbit_email_summaries_v5',
  EMAIL_CONFIG: 'orbit_email_config_v5',
  READ_IDS: 'orbit_email_read_ids_v1',
  READ_THREAD_IDS: 'orbit_email_read_thread_ids_v1',
  READ_EMAILS: 'orbit_email_read_senders_v1',
  UNREAD_IDS: 'orbit_email_unread_ids_v1'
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
 * Official Follow-Up Email HTML Templates (Matches n8n "Build follow-up email" node exactly)
 */
export function buildFollowupEmailHtml(contactName = 'there', company = 'your organisation', n = 1, mainSentDate = null, toEmail = '') {
  const firstName = (contactName || 'there').split(' ')[0].trim() || 'there';
  const comp = (company || 'your organisation').trim();
  const F1 = firstName;
  const CO = comp;

  const sig = '<p style="margin:16px 0 2px 0;">Kind regards,<br>Maria | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>';
  const sigMain = '<p style="margin:16px 0 2px 0;">Kind regards,<br>Maria | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>';
  const sigFinal = '<p style="margin:16px 0 2px 0;">Kind regards,<br>Maria | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd – Australia</p>';
  const LOGO = '<p style="margin:4px 0 16px 0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>';
  const DISC = '<p style="font-size:11px;color:#777;line-height:1.4;border-top:1px solid #e1dfdd;padding-top:10px;margin-top:16px;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory. and unauthorized possession or use may have legal consequences. If you are not the intended recipient of this message, please leave a reply with “REMOVE” in the subject line, and notify the sender. Thank You. conditions apply.</p>';

  const BODY = [
    // 0: Main
    `<p style="margin:0 0 14px 0;">Hi ${F1},</p>
<p style="margin:0 0 14px 0;">I’m reaching out from Orbit Migration Advisory to introduce our support for Australian healthcare providers managing international recruitment and employer-sponsored visa pathways.</p>
<p style="margin:0 0 14px 0;">We help employers navigate the process from overseas candidate selection and recruitment through to sponsorship, visa applications and ongoing migration requirements.</p>
<p style="margin:0 0 14px 0;">For hospitals and healthcare organisations managing workforce shortages, having the right recruitment and migration support can help reduce administrative pressure on HR teams and make international hiring easier to manage.</p>
<p style="margin:0 0 14px 0;">Is ${CO} currently recruiting internationally or considering employer sponsorship to fill hard-to-fill healthcare roles?</p>
<p style="margin:0 0 14px 0;">If so, I’d welcome a brief conversation to understand your workforce requirements and explore whether we could assist.</p>
${sigMain}${LOGO}${DISC}`,

    // 1: Follow-up 1 (Day 4)
    `<p style="margin:0 0 14px 0;">Hi ${F1},</p>
<p style="margin:0 0 14px 0;">I wanted to follow up on my earlier email.</p>
<p style="margin:0 0 14px 0;">When an Australian healthcare employer considers sponsoring an overseas professional, understanding the applicable sponsorship, nomination and visa requirements is an important part of the process.</p>
<p style="margin:0 0 14px 0;">I was curious whether ${CO} currently manages these matters internally or works with an external migration specialist when required.</p>
<p style="margin:0 0 14px 0;">Would you be the right person to speak with about employer-sponsored migration at ${CO}?</p>
${sig}`,

    // 2: Follow-up 2 (Day 8)
    `<p style="margin:0 0 14px 0;">Hi ${F1},</p>
<p style="margin:0 0 14px 0;">I wanted to touch base on another aspect of employer-sponsored migration.</p>
<p style="margin:0 0 14px 0;">For healthcare organisations with overseas employees, questions can arise around visa extensions, changing circumstances, sponsorship requirements and potential permanent residency pathways.</p>
<p style="margin:0 0 14px 0;">Having access to appropriate migration advice can help employers and employees understand their options and the requirements that may apply to their individual circumstances.</p>
<p style="margin:0 0 14px 0;">Does your HR team currently have an external migration adviser to assist with these matters when needed?</p>
${sig}`,

    // 3: Follow-up 3 (Day 13)
    `<p style="margin:0 0 14px 0;">Hi ${F1},</p>
<p style="margin:0 0 14px 0;">I appreciate that employer-sponsored migration involves more than the initial visa application. Keeping track of documentation, sponsorship obligations and relevant changes can also require ongoing attention from HR teams.</p>
<p style="margin:0 0 14px 0;">I wanted to understand how ${CO} currently manages these responsibilities.</p>
<p style="margin:0 0 14px 0;">Does your team handle sponsorship and migration matters entirely in-house, or do you bring in external expertise for specific cases?</p>
<p style="margin:0 0 14px 0;">A brief reply would be appreciated.</p>
${sig}`,

    // 4: Follow-up 4 (Day 18 - Final)
    `<p style="margin:0 0 14px 0;">Hi ${F1},</p>
<p style="margin:0 0 14px 0;">I haven't been able to connect with you, so I'll make this my final follow-up.</p>
<p style="margin:0 0 14px 0;">If ${CO} ever needs support with:</p>
<ul style="margin:8px 0 14px 20px;line-height:1.6;">
<li>Employer sponsorship</li>
<li>Nomination applications</li>
<li>Australian visa applications</li>
<li>Visa lodgement and processing</li>
<li>Permanent Residency (PR) applications</li>
<li>Visa pathway assessments</li>
<li>Migration assistance for overseas employees or candidates</li>
</ul>
<p style="margin:0 0 14px 0;">—we'd be happy to assist.</p>
<p style="margin:0 0 14px 0;">You don't need to have a large number of applications for us to be useful. Even if you have one employee or candidate with a migration question, we're happy to discuss the situation and explain the possible options.</p>
<p style="margin:0 0 14px 0;">If this could be useful for your team, just reply “Interested” and I'll get back to you.</p>
<p style="margin:0 0 14px 0;">Otherwise, I'll close the loop for now.</p>
<p style="margin:0 0 14px 0;">Thanks, ${F1}.</p>
${sigFinal}`
  ];

  const SUBJ = [
    `Employer Sponsorship Support | ${CO}`,
    `Re: Employer Sponsorship Support | ${CO}`,
    `Re: Visa pathways for your overseas employees`,
    `Re: Managing migration requirements at ${CO}`,
    `RE: Should I close the loop, ${F1}?`
  ];

  const stage = Math.min(Math.max(1, Number(n) || 1), 4);
  let inner = BODY[stage];

  // Include quoted thread history
  const rule = '<div style="border-top:1px solid #cbd5e1;margin:22px 0 14px 0;"></div>';
  const formattedSent = mainSentDate ? new Date(mainSentDate).toLocaleDateString('en-AU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Earlier this week';

  inner += rule
    + `<p style="margin:0 0 12px 0;font-size:12px;color:#475569;background:#f8fafc;padding:8px 12px;border-left:3px solid #94a3b8;border-radius:2px;"><b>From:</b> Maria &lt;maria@orbitmigrationadvisory.com&gt;<br><b>Sent:</b> ${formattedSent}<br><b>To:</b> ${toEmail || contactName}<br><b>Subject:</b> ${SUBJ[0]}</p>`
    + BODY[0];

  return `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;max-width:680px;">${inner}</div>`;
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
 * Official Follow-Up Plain Text Templates
 */
export function buildFollowupEmailText(contactName = 'there', company = 'your organisation', n = 1) {
  const firstName = (contactName || 'there').split(' ')[0].trim() || 'there';
  const comp = (company || 'your organisation').trim();
  if (n === 1) {
    return `Hi ${firstName},

I wanted to follow up on my earlier email.

When an Australian healthcare employer considers sponsoring an overseas professional, understanding the applicable sponsorship, nomination and visa requirements is an important part of the process.

I was curious whether ${comp} currently manages these matters internally or works with an external migration specialist when required.

Would you be the right person to speak with about employer-sponsored migration at ${comp}?

Kind regards,
Maria | Business Development Executive,
Orbit Migration Advisory Pty Ltd - Australia.`;
  } else if (n === 2) {
    return `Hi ${firstName},

I wanted to touch base on another aspect of employer-sponsored migration.

For healthcare organisations with overseas employees, questions can arise around visa extensions, changing circumstances, sponsorship requirements and potential permanent residency pathways.

Having access to appropriate migration advice can help employers and employees understand their options and the requirements that may apply to their individual circumstances.

Does your HR team currently have an external migration adviser to assist with these matters when needed?

Kind regards,
Maria | Business Development Executive,
Orbit Migration Advisory Pty Ltd - Australia.`;
  } else if (n === 3) {
    return `Hi ${firstName},

I appreciate that employer-sponsored migration involves more than the initial visa application. Keeping track of documentation, sponsorship obligations and relevant changes can also require ongoing attention from HR teams.

I wanted to understand how ${comp} currently manages these responsibilities.

Does your team handle sponsorship and migration matters entirely in-house, or do you bring in external expertise for specific cases?

A brief reply would be appreciated.

Kind regards,
Maria | Business Development Executive,
Orbit Migration Advisory Pty Ltd - Australia.`;
  } else {
    return `Hi ${firstName},

I haven't been able to connect with you, so I'll make this my final follow-up.

If ${comp} ever needs support with:
- Employer sponsorship
- Nomination applications
- Australian visa applications
- Visa lodgement and processing
- Permanent Residency (PR) applications
- Visa pathway assessments
- Migration assistance for overseas employees or candidates

—we'd be happy to assist.

You don't need to have a large number of applications for us to be useful. Even if you have one employee or candidate with a migration question, we're happy to discuss the situation and explain the possible options.

If this could be useful for your team, just reply “Interested” and I'll get back to you.

Otherwise, I'll close the loop for now.

Thanks, ${firstName}.

Kind regards,
Maria | Business Development Executive,
Orbit Migration Advisory Pty Ltd – Australia`;
  }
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

  const contact = copy.contact_name || (copy.recipient_name && !copy.recipient_name.includes('@') ? copy.recipient_name : 'there');
  const comp = copy.company || 'your organisation';

  // Smart sequence stage detection from subject if not explicitly populated
  const subj = String(copy.subject || '').toLowerCase();
  if (!copy.sequence_stage || copy.sequence_stage === 'Fresh Outreach' || copy.sequence_stage === 'Outreach') {
    if (subj.includes('close the loop') || subj.includes('final follow-up') || subj.includes('final follow up')) {
      copy.sequence_stage = 'Follow-Up 4';
      copy.followup_number = 4;
      copy.is_followup = true;
    } else if (subj.includes('managing migration')) {
      copy.sequence_stage = 'Follow-Up 3';
      copy.followup_number = 3;
      copy.is_followup = true;
    } else if (subj.includes('visa pathways')) {
      copy.sequence_stage = 'Follow-Up 2';
      copy.followup_number = 2;
      copy.is_followup = true;
    } else if (subj.includes('employer sponsorship support') && (subj.startsWith('re:') || copy.is_followup)) {
      copy.sequence_stage = 'Follow-Up 1';
      copy.followup_number = 1;
      copy.is_followup = true;
    } else if (isOutbound && !copy.sequence_stage) {
      copy.sequence_stage = 'Fresh Outreach';
      copy.followup_number = 0;
      copy.is_followup = false;
    }
  }

  // Only heal synthetic stub entries (e.g. from Google Sheets) where both body_html and body_text are completely missing
  const hasExistingBody = Boolean((copy.body_html && copy.body_html.trim().length > 0) || (copy.body_text && copy.body_text.trim().length > 0));

  if (!hasExistingBody && isOutbound) {
    if (copy.sequence_stage && copy.sequence_stage.includes('Follow-Up')) {
      const num = parseInt(copy.sequence_stage.replace(/\D/g, '') || '1', 10);
      copy.body_html = buildFollowupEmailHtml(contact, comp, num, copy.date, copy.recipient_email);
      copy.body_text = buildFollowupEmailText(contact, comp, num);
    } else {
      copy.body_html = buildMainEmailHtml(contact, comp);
      copy.body_text = buildMainEmailText(contact, comp);
    }
  } else if (!copy.body_html && copy.body_text) {
    const paras = copy.body_text.split(/\n\s*\n/).filter(Boolean);
    if (paras.length > 0) {
      copy.body_html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">${paras.map(p => `<p style="margin:0 0 14px 0;">${p.replace(/\n/g, '<br/>')}</p>`).join('')}</div>`;
    } else {
      copy.body_html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;"><p>${copy.body_text}</p></div>`;
    }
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

// --- Local Storage Helpers & Read Tracking ---
export function getStoredReadEmailIds() {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(STORAGE_KEYS.READ_IDS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch (e) {
    console.warn('Error reading read email IDs:', e);
  }
  return new Set();
}

export function getStoredReadThreadIds() {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(STORAGE_KEYS.READ_THREAD_IDS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch (e) {
    console.warn('Error reading read thread IDs:', e);
  }
  return new Set();
}

export function getStoredReadEmails() {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(STORAGE_KEYS.READ_EMAILS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch (e) {
    console.warn('Error reading read emails:', e);
  }
  return new Set();
}

export function getStoredUnreadEmailIds() {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(STORAGE_KEYS.UNREAD_IDS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch (e) {
    console.warn('Error reading unread email IDs:', e);
  }
  return new Set();
}

export function saveStoredReadEmailIds(readSet, unreadSet = null, readThreadSet = null, readEmailsSet = null) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEYS.READ_IDS, JSON.stringify(Array.from(readSet)));
    if (unreadSet) {
      localStorage.setItem(STORAGE_KEYS.UNREAD_IDS, JSON.stringify(Array.from(unreadSet)));
    }
    if (readThreadSet) {
      localStorage.setItem(STORAGE_KEYS.READ_THREAD_IDS, JSON.stringify(Array.from(readThreadSet)));
    }
    if (readEmailsSet) {
      localStorage.setItem(STORAGE_KEYS.READ_EMAILS, JSON.stringify(Array.from(readEmailsSet)));
    }
  } catch (e) {
    console.warn('Error saving read email IDs:', e);
  }
}

export function applyReadStatus(msg) {
  if (!msg) return msg;
  const readIds = getStoredReadEmailIds();
  const readThreadIds = getStoredReadThreadIds();
  const readEmails = getStoredReadEmails();
  const unreadIds = getStoredUnreadEmailIds();

  const sender = String(msg.sender_email || '').trim().toLowerCase();
  const recipient = String(msg.recipient_email || '').trim().toLowerCase();

  if (unreadIds.has(msg.id) || (sender && unreadIds.has(sender))) {
    return { ...msg, is_read: false };
  }
  if (
    readIds.has(msg.id) ||
    (msg.thread_id && readThreadIds.has(msg.thread_id)) ||
    (sender && readEmails.has(sender)) ||
    (recipient && readEmails.has(recipient))
  ) {
    return { ...msg, is_read: true };
  }
  const isOutbound = msg.direction === 'outbound' || msg.folder === 'sent';
  return {
    ...msg,
    is_read: msg.is_read !== undefined ? msg.is_read : isOutbound
  };
}

export function getLocalEmailMessages() {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEYS.EMAIL_MESSAGES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(enrichEmailMessage).map(applyReadStatus);
        }
      }
    }
  } catch (e) {
    console.warn('Error reading local email messages:', e);
  }
  return INITIAL_EMAIL_MESSAGES.map(enrichEmailMessage).map(applyReadStatus);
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
        followup_1_sent_date: getVal(25) || null,
        followup_2_sent_date: getVal(26) || null,
        followup_3_sent_date: getVal(27) || null,
        followup_4_sent_date: getVal(28) || null,
        followup_sent_date: getVal(25) || getVal(26) || getVal(27) || getVal(28) || null,
        responded_date: getVal(29) || null,
        original_message_id: getVal(30) || '',
        last_message_id: getVal(31) || '',
        reply_type: getVal(32) || null,
        reply_snippet: getVal(33) || '',
        auto_reply_date: getVal(34) || null,
        bounce_date: getVal(35) || null,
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
  let fetchedFromSupabase = null;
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
        fetchedFromSupabase = data.map(enrichEmailMessage);
      }
    } catch (e) {
      console.warn('Supabase email_messages fetch error, using fallback:', e);
    }
  }

  // Derive sent messages directly from sheet leads where main_sent_date or followups exist
  const sheetLeads = await fetchGoogleSheetLeads();
  const derivedSent = [];
  
  sheetLeads.forEach(l => {
    const contactName = l.contact_name || l.email.split('@')[0];
    const company = l.company || 'Beyond Care';

    // 1. Fresh Main Email
    if (l.main_sent_date) {
      derivedSent.push(enrichEmailMessage({
        id: 'msg_main_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        thread_id: 'thread_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        direction: 'outbound',
        folder: 'sent',
        sequence_stage: 'Fresh Outreach',
        sender_email: 'maria@orbitmigrationadvisory.com',
        sender_name: 'Maria | Business Development Executive',
        recipient_email: l.email,
        recipient_name: contactName,
        subject: `Employer Sponsorship Support | ${company}`,
        snippet: `Hi ${contactName.split(' ')[0]}, I’m reaching out from Orbit Migration Advisory to introduce our support for Australian healthcare providers...`,
        body_html: buildMainEmailHtml(contactName, company),
        body_text: buildMainEmailText(contactName, company),
        lead_class: l.lead_class || 'Neutral',
        lead_reason: 'Main outreach email sent via n8n batch (Hostinger SMTP)',
        company: company,
        contact_name: contactName,
        is_read: true,
        date: l.main_sent_date
      }));
    }

    // 2. Follow-Up 1
    const fu1Date = l.followup_1_sent_date || (l.status === 'Follow Up 1 Sent' || l.status === 'Follow Up Sent' ? l.followup_sent_date || l.updated_at || l.main_sent_date : null);
    if (fu1Date) {
      derivedSent.push(enrichEmailMessage({
        id: 'msg_fu1_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        thread_id: 'thread_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        direction: 'outbound',
        folder: 'sent',
        sequence_stage: 'Follow-Up 1',
        is_followup: true,
        followup_number: 1,
        sender_email: 'maria@orbitmigrationadvisory.com',
        sender_name: 'Maria | Business Development Executive',
        recipient_email: l.email,
        recipient_name: contactName,
        subject: `Re: Employer Sponsorship Support | ${company}`,
        snippet: `Hi ${contactName.split(' ')[0]}, I wanted to follow up on my earlier email...`,
        body_html: buildFollowupEmailHtml(contactName, company, 1, l.main_sent_date, l.email),
        body_text: buildFollowupEmailText(contactName, company, 1),
        lead_class: l.lead_class || 'Neutral',
        lead_reason: 'Follow-up 1 sent through Maria via Hostinger SMTP',
        company: company,
        contact_name: contactName,
        is_read: true,
        date: fu1Date
      }));
    }

    // 3. Follow-Up 2
    const fu2Date = l.followup_2_sent_date || (l.status === 'Follow Up 2 Sent' ? l.followup_sent_date || l.updated_at : null);
    if (fu2Date) {
      derivedSent.push(enrichEmailMessage({
        id: 'msg_fu2_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        thread_id: 'thread_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        direction: 'outbound',
        folder: 'sent',
        sequence_stage: 'Follow-Up 2',
        is_followup: true,
        followup_number: 2,
        sender_email: 'maria@orbitmigrationadvisory.com',
        sender_name: 'Maria | Business Development Executive',
        recipient_email: l.email,
        recipient_name: contactName,
        subject: `Re: Visa pathways for your overseas employees`,
        snippet: `Hi ${contactName.split(' ')[0]}, I wanted to touch base on another aspect of employer-sponsored migration...`,
        body_html: buildFollowupEmailHtml(contactName, company, 2, l.main_sent_date, l.email),
        body_text: buildFollowupEmailText(contactName, company, 2),
        lead_class: l.lead_class || 'Neutral',
        lead_reason: 'Follow-up 2 sent through Maria via Hostinger SMTP',
        company: company,
        contact_name: contactName,
        is_read: true,
        date: fu2Date
      }));
    }

    // 4. Follow-Up 3
    const fu3Date = l.followup_3_sent_date || (l.status === 'Follow Up 3 Sent' ? l.followup_sent_date || l.updated_at : null);
    if (fu3Date) {
      derivedSent.push(enrichEmailMessage({
        id: 'msg_fu3_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        thread_id: 'thread_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        direction: 'outbound',
        folder: 'sent',
        sequence_stage: 'Follow-Up 3',
        is_followup: true,
        followup_number: 3,
        sender_email: 'maria@orbitmigrationadvisory.com',
        sender_name: 'Maria | Business Development Executive',
        recipient_email: l.email,
        recipient_name: contactName,
        subject: `Re: Managing migration requirements at ${company}`,
        snippet: `Hi ${contactName.split(' ')[0]}, I appreciate that employer-sponsored migration involves more than the initial visa application...`,
        body_html: buildFollowupEmailHtml(contactName, company, 3, l.main_sent_date, l.email),
        body_text: buildFollowupEmailText(contactName, company, 3),
        lead_class: l.lead_class || 'Neutral',
        lead_reason: 'Follow-up 3 sent through Maria via Hostinger SMTP',
        company: company,
        contact_name: contactName,
        is_read: true,
        date: fu3Date
      }));
    }

    // 5. Follow-Up 4
    const fu4Date = l.followup_4_sent_date || (l.status === 'Follow Up 4 Sent' ? l.followup_sent_date || l.updated_at : null);
    if (fu4Date) {
      derivedSent.push(enrichEmailMessage({
        id: 'msg_fu4_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        thread_id: 'thread_' + l.email.replace(/[^a-zA-Z0-9]/g, '_'),
        direction: 'outbound',
        folder: 'sent',
        sequence_stage: 'Follow-Up 4',
        is_followup: true,
        followup_number: 4,
        sender_email: 'maria@orbitmigrationadvisory.com',
        sender_name: 'Maria | Business Development Executive',
        recipient_email: l.email,
        recipient_name: contactName,
        subject: `RE: Should I close the loop, ${contactName}?`,
        snippet: `Hi ${contactName.split(' ')[0]}, I haven't been able to connect with you, so I'll make this my final follow-up...`,
        body_html: buildFollowupEmailHtml(contactName, company, 4, l.main_sent_date, l.email),
        body_text: buildFollowupEmailText(contactName, company, 4),
        lead_class: l.lead_class || 'Neutral',
        lead_reason: 'Follow-up 4 (Final) sent through Maria via Hostinger SMTP',
        company: company,
        contact_name: contactName,
        is_read: true,
        date: fu4Date
      }));
    }
  });

  // Combine live Supabase, local cache, and derivedSent without dropping local read state
  const localMessages = getLocalEmailMessages() || [];
  const combinedMap = new Map();

  // 1. First add derived sent emails from Google Sheets
  derivedSent.forEach(m => combinedMap.set(m.id, applyReadStatus(m)));

  // 2. Add live Supabase messages
  if (Array.isArray(fetchedFromSupabase)) {
    fetchedFromSupabase.forEach(m => {
      combinedMap.set(m.id, applyReadStatus(m));
    });
  }

  // 3. Merge local cached messages (preserves read status, manual replies, custom drafts)
  localMessages.forEach(m => {
    if (combinedMap.has(m.id) && m.id.startsWith('msg_main_')) return;
    const existing = combinedMap.get(m.id);
    const isRead = m.is_read || (existing && existing.is_read);
    const mergedMsg = existing ? { ...existing, ...m, is_read: isRead } : m;
    const enriched = applyReadStatus(enrichEmailMessage(mergedMsg));
    combinedMap.set(enriched.id, enriched);
  });

  // 4. Always ensure seed inbound prospect replies (INITIAL_EMAIL_MESSAGES) are in the pool
  INITIAL_EMAIL_MESSAGES.forEach(seed => {
    if (!combinedMap.has(seed.id)) {
      const enriched = applyReadStatus(enrichEmailMessage(seed));
      combinedMap.set(enriched.id, enriched);
    } else {
      const existing = combinedMap.get(seed.id);
      combinedMap.set(seed.id, applyReadStatus(existing));
    }
  });

  const merged = Array.from(combinedMap.values()).map(applyReadStatus);
  saveLocalEmailMessages(merged);

  if (folder === 'all') return merged;
  if (folder === 'sent') return merged.filter(m => m.folder === 'sent' || m.direction === 'outbound');
  if (folder === 'inbox') return merged.filter(m => m.folder === 'inbox' || (m.direction === 'inbound' && m.folder !== 'bounced' && m.folder !== 'auto_reply' && m.folder !== 'trash'));
  if (['hot', 'warm', 'cold'].includes(folder)) {
    return merged.filter(m => (m.lead_class || '').toLowerCase() === folder);
  }
  return merged.filter(m => m.folder === folder);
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

export async function saveHostingerSmtpPassword(password) {
  const clean = String(password || '').trim();
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('orbit_hostinger_smtp_password', clean);
  }
  const supabase = getSupabaseInstance();
  if (supabase && clean) {
    try {
      await supabase.from('app_settings').upsert([
        {
          key: 'hostinger_smtp_password',
          value: clean,
          description: 'Hostinger SMTP Password for maria@orbitmigrationadvisory.com'
        }
      ], { onConflict: 'key' });
    } catch (e) {
      console.warn('Could not save hostinger_smtp_password to Supabase:', e);
    }
  }
}

export function getLocalHostingerSmtpPassword() {
  if (typeof localStorage !== 'undefined') {
    const val = localStorage.getItem('orbit_hostinger_smtp_password');
    if (val && val.trim()) return val.trim();
  }
  return '~@IY5/Fn2zA#';
}

export async function fetchRemoteHostingerSmtpPassword() {
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'hostinger_smtp_password')
        .maybeSingle();
      if (data && data.value) {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('orbit_hostinger_smtp_password', data.value.trim());
        }
        return data.value.trim();
      }
    } catch (e) {
      console.warn('Could not fetch hostinger_smtp_password from Supabase:', e);
    }
  }
  return getLocalHostingerSmtpPassword();
}

/**
 * Send an email reply from Outlook interface:
 * Saves to Sent Items folder, persists to Supabase if connected,
 * dispatches via Hostinger SMTP, and updates local cache.
 */
export async function sendEmailReply({
  threadId,
  recipientEmail,
  recipientName,
  cc = '',
  subject,
  bodyHtml,
  bodyText,
  leadClass = 'Neutral',
  company = '',
  contactName = '',
  inReplyTo = null,
  isFollowup = false,
  sequenceStage = 'Direct Reply'
}) {
  const now = new Date().toISOString();
  const currentMessages = getLocalEmailMessages();

  // Determine stage
  const effectiveStage = sequenceStage || (isFollowup ? 'Follow-Up' : 'Direct Reply');

  const newMsg = {
    id: `msg_reply_${Date.now()}`,
    thread_id: threadId || `thread_${Date.now()}`,
    direction: 'outbound',
    folder: 'sent',
    sequence_stage: effectiveStage,
    is_followup: Boolean(isFollowup),
    sender_email: HOSTINGER_ACCOUNT_CONFIG.email,
    sender_name: HOSTINGER_ACCOUNT_CONFIG.displayName,
    recipient_email: recipientEmail,
    recipient_name: recipientName || contactName || recipientEmail,
    cc: cc || undefined,
    subject: subject.startsWith('Re:') ? subject : `Re: ${subject}`,
    snippet: (bodyText || bodyHtml.replace(/<[^>]+>/g, '')).slice(0, 150) + '...',
    body_html: bodyHtml,
    body_text: bodyText || bodyHtml.replace(/<[^>]+>/g, ''),
    lead_class: leadClass,
    lead_reason: isFollowup 
      ? `Follow-up (${effectiveStage}) sent through Maria's email via Hostinger SMTP.`
      : `Direct email reply sent through Maria's email via Hostinger SMTP.`,
    company: company,
    contact_name: contactName || recipientName,
    is_read: true,
    is_flagged: false,
    in_reply_to: inReplyTo,
    date: now
  };

  // 1. Dispatch real email via Vercel Serverless Hostinger SMTP endpoint
  let smtpDeliveryResult = null;
  try {
    const localPwd = getLocalHostingerSmtpPassword();
    const reqHeaders = { 'Content-Type': 'application/json' };
    if (localPwd) reqHeaders['x-smtp-password'] = localPwd;

    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({
        to: recipientEmail,
        subject: newMsg.subject,
        html: newMsg.body_html,
        text: newMsg.body_text,
        inReplyTo: inReplyTo,
        cc: cc || undefined,
        senderName: HOSTINGER_ACCOUNT_CONFIG.displayName
      })
    });
    if (res.ok) {
      smtpDeliveryResult = await res.json();
      if (smtpDeliveryResult?.messageId) {
        newMsg.message_id = smtpDeliveryResult.messageId;
      }
    } else {
      const errJson = await res.json().catch(() => ({}));
      console.warn('Hostinger SMTP delivery notice:', errJson);
      smtpDeliveryResult = errJson;
    }
  } catch (netErr) {
    console.warn('Network error dispatching to /api/send-email:', netErr);
  }

  // 2. Save message to local storage
  const updated = [newMsg, ...currentMessages];
  saveLocalEmailMessages(updated);

  // 3. Only if this is an automated follow-up sequence, update follow-up metrics on the lead
  if (isFollowup) {
    const currentLeads = getLocalEmailLeads();
    const updatedLeads = currentLeads.map(l => {
      if (l.email?.toLowerCase() === recipientEmail.toLowerCase()) {
        return {
          ...l,
          status: effectiveStage.includes('Follow-Up') ? `${effectiveStage} Sent` : l.status,
          followup_sent_date: now,
          updated_at: now
        };
      }
      return l;
    });
    saveLocalEmailLeads(updatedLeads);
  }

  // 4. Persist to Supabase database so sent emails appear on all devices/refreshes
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      const payload = {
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
        headers: {
          sequence_stage: newMsg.sequence_stage,
          is_followup: Boolean(isFollowup)
        },
        date: now
      };

      const { data: inserted, error: insertErr } = await supabase.from('email_messages').insert([payload]).select();
      if (insertErr) {
        console.error('Supabase email_messages insert error:', insertErr);
      } else if (inserted && inserted[0]) {
        newMsg.id = inserted[0].id;
        // Update local cache with real database ID
        const cached = getLocalEmailMessages();
        const updatedWithId = cached.map(m => m.id === newMsg.id || m.date === now ? { ...m, id: inserted[0].id } : m);
        saveLocalEmailMessages(updatedWithId);
      }

      if (isFollowup) {
        await supabase
          .from('email_campaign_leads')
          .update({
            status: effectiveStage.includes('Follow-Up') ? `${effectiveStage} Sent` : 'Follow Up Sent',
            followup_sent_date: now,
            updated_at: now
          })
          .eq('email', recipientEmail);
      }
    } catch (e) {
      console.error('Error saving sent reply to Supabase:', e);
    }
  }

  newMsg.smtpResult = smtpDeliveryResult;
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
  const currentMessages = getLocalEmailMessages();
  const currentLeads = getLocalEmailLeads();

  const isExistingLead = currentLeads.some(l => l.email?.toLowerCase() === recipientEmail.toLowerCase() && l.main_sent_date);
  const prevOutbound = currentMessages.filter(m => 
    (m.direction === 'outbound' || m.folder === 'sent') && 
    m.recipient_email?.toLowerCase() === recipientEmail.toLowerCase()
  );

  const isFollowup = isExistingLead || prevOutbound.length > 0 || subject.toLowerCase().startsWith('re:');
  const fuNum = isFollowup ? Math.min(Math.max(1, prevOutbound.length + 1), 4) : 0;
  const stage = isFollowup ? `Follow-Up ${fuNum}` : 'Fresh Outreach';

  const newMsg = {
    id: `msg_compose_${Date.now()}`,
    thread_id: `thread_${recipientEmail.replace(/[^a-zA-Z0-9]/g, '_')}`,
    direction: 'outbound',
    folder: 'sent',
    sequence_stage: stage,
    is_followup: isFollowup,
    followup_number: fuNum || undefined,
    sender_email: HOSTINGER_ACCOUNT_CONFIG.email,
    sender_name: HOSTINGER_ACCOUNT_CONFIG.displayName,
    recipient_email: recipientEmail,
    recipient_name: recipientName || recipientEmail,
    subject: subject,
    snippet: (bodyText || bodyHtml.replace(/<[^>]+>/g, '')).slice(0, 150) + '...',
    body_html: bodyHtml,
    body_text: bodyText || bodyHtml.replace(/<[^>]+>/g, ''),
    lead_class: 'Neutral',
    lead_reason: isFollowup ? `Follow-up email (${stage}) initiated via Outlook interface.` : 'Direct fresh outreach initiated via Outlook interface.',
    company: company,
    contact_name: recipientName,
    is_read: true,
    is_flagged: false,
    date: now
  };

  // 1. Dispatch real email via Vercel Serverless Hostinger SMTP endpoint
  let smtpDeliveryResult = null;
  try {
    const localPwd = getLocalHostingerSmtpPassword();
    const reqHeaders = { 'Content-Type': 'application/json' };
    if (localPwd) reqHeaders['x-smtp-password'] = localPwd;

    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({
        to: recipientEmail,
        subject: newMsg.subject,
        html: newMsg.body_html,
        text: newMsg.body_text,
        senderName: HOSTINGER_ACCOUNT_CONFIG.displayName
      })
    });
    if (res.ok) {
      smtpDeliveryResult = await res.json();
      if (smtpDeliveryResult?.messageId) {
        newMsg.message_id = smtpDeliveryResult.messageId;
      }
    } else {
      const errJson = await res.json().catch(() => ({}));
      console.warn('Hostinger SMTP delivery notice:', errJson);
      smtpDeliveryResult = errJson;
    }
  } catch (netErr) {
    console.warn('Network error dispatching to /api/send-email:', netErr);
  }

  const updated = [newMsg, ...currentMessages];
  saveLocalEmailMessages(updated);

  // If this email is a follow-up to a lead, update the lead's follow-up record immediately
  if (isFollowup) {
    const updatedLeads = currentLeads.map(l => {
      if (l.email?.toLowerCase() === recipientEmail.toLowerCase()) {
        const stageNum = fuNum >= 1 && fuNum <= 4 ? fuNum : 1;
        return {
          ...l,
          status: `Follow Up ${stageNum} Sent`,
          [`followup_${stageNum}_sent_date`]: now,
          followup_sent_date: now,
          updated_at: now
        };
      }
      return l;
    });
    saveLocalEmailLeads(updatedLeads);
  }

  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      const payload = {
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
        lead_reason: newMsg.lead_reason,
        company: company,
        contact_name: recipientName,
        is_read: true,
        headers: {
          sequence_stage: newMsg.sequence_stage,
          is_followup: Boolean(isFollowup)
        },
        date: now
      };

      const { data: inserted, error: insertErr } = await supabase.from('email_messages').insert([payload]).select();
      if (insertErr) {
        console.error('Supabase compose insert error:', insertErr);
      } else if (inserted && inserted[0]) {
        newMsg.id = inserted[0].id;
        const cached = getLocalEmailMessages();
        const updatedWithId = cached.map(m => m.id === newMsg.id || m.date === now ? { ...m, id: inserted[0].id } : m);
        saveLocalEmailMessages(updatedWithId);
      }

      if (isFollowup) {
        const stageNum = fuNum >= 1 && fuNum <= 4 ? fuNum : 1;
        await supabase
          .from('email_campaign_leads')
          .update({
            status: `Follow Up ${stageNum} Sent`,
            [`followup_${stageNum}_sent_date`]: now,
            followup_sent_date: now,
            updated_at: now
          })
          .eq('email', recipientEmail);
      }
    } catch (e) {
      console.error('Error saving composed email to Supabase:', e);
    }
  }

  newMsg.smtpResult = smtpDeliveryResult;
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
 * Mark an email as read or unread (100% persistent across reloads and refreshes)
 */
export async function markEmailReadStatus(messageId, isRead = true, threadId = null, extraIdentifiers = {}) {
  if (!messageId) return [];

  // Update dedicated persistent Sets first
  const readIds = getStoredReadEmailIds();
  const readThreadIds = getStoredReadThreadIds();
  const readEmails = getStoredReadEmails();
  const unreadIds = getStoredUnreadEmailIds();

  const senderEmail = String(extraIdentifiers?.sender_email || '').trim().toLowerCase();

  if (isRead) {
    readIds.add(messageId);
    unreadIds.delete(messageId);
    if (threadId) readThreadIds.add(threadId);
    if (senderEmail) {
      readEmails.add(senderEmail);
      unreadIds.delete(senderEmail);
    }
  } else {
    unreadIds.add(messageId);
    readIds.delete(messageId);
    if (threadId) readThreadIds.delete(threadId);
    if (senderEmail) {
      readEmails.delete(senderEmail);
      unreadIds.add(senderEmail);
    }
  }
  saveStoredReadEmailIds(readIds, unreadIds, readThreadIds, readEmails);

  // Update full message array in localStorage
  const currentMessages = getLocalEmailMessages();
  const updated = currentMessages.map(m => {
    const isMatch = m.id === messageId || 
      (threadId && m.thread_id === threadId) ||
      (senderEmail && String(m.sender_email || '').toLowerCase() === senderEmail);
    if (isMatch) {
      return { ...m, is_read: isRead };
    }
    return m;
  });
  saveLocalEmailMessages(updated);

  // Sync to Supabase in background across multiple matching keys
  const supabase = getSupabaseInstance();
  if (supabase) {
    try {
      if (isUUID(messageId)) {
        await supabase.from('email_messages').update({ is_read: isRead }).eq('id', messageId);
      }
      if (threadId) {
        await supabase.from('email_messages').update({ is_read: isRead }).eq('thread_id', threadId);
      }
      if (senderEmail) {
        await supabase.from('email_messages').update({ is_read: isRead }).eq('sender_email', senderEmail);
      }
    } catch (e) {
      console.warn('Error syncing read status to Supabase:', e);
    }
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
