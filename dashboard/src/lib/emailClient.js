// ============================================================================
// ORBIT AU • EMAIL AUTOMATION CLIENT
// Interacts with Orbit DB (email_messages, email_campaign_leads, email_daily_summaries)
// with seamless LocalStorage fallback and real-time syncing.
// Hostinger Account: maria@orbitmigrationadvisory.com
// ============================================================================

import { getDb, getAccessToken, isUUID } from './dbClient';
import { loadAts } from './atsClient';
import { 
  HOSTINGER_ACCOUNT_CONFIG, 
  INITIAL_EMAIL_LEADS, 
  INITIAL_EMAIL_SUMMARIES 
} from './emailMockData';

const STORAGE_KEYS = {
  EMAIL_MESSAGES: 'orbit_email_messages_v6',   // v6: older copies held invented mails
  EMAIL_LEADS: 'orbit_email_leads_v5',
  EMAIL_SUMMARIES: 'orbit_email_summaries_v5',
  EMAIL_CONFIG: 'orbit_email_config_v5',
  READ_IDS: 'orbit_email_read_ids_v1',
  READ_THREAD_IDS: 'orbit_email_read_thread_ids_v1',
  READ_EMAILS: 'orbit_email_read_senders_v1',
  UNREAD_IDS: 'orbit_email_unread_ids_v1'
};

// Which mailbox the screen works on. '' = the office mailbox. 'dk_' = Deeksha's: the same tables with that prefix, its own copy in the browser and its own sender.
let MAILBOX = '';
let MAILBOX_ACCOUNT = null;
export function setMailbox(prefix = '', account = null) { MAILBOX = prefix; MAILBOX_ACCOUNT = prefix ? account : null; }
export const getMailbox = () => MAILBOX;
export const getAccountConfig = () => (MAILBOX_ACCOUNT ? { ...HOSTINGER_ACCOUNT_CONFIG, ...MAILBOX_ACCOUNT, incoming: { ...HOSTINGER_ACCOUNT_CONFIG.incoming, ...MAILBOX_ACCOUNT.incoming }, outgoing: { ...HOSTINGER_ACCOUNT_CONFIG.outgoing, ...MAILBOX_ACCOUNT.outgoing } } : HOSTINGER_ACCOUNT_CONFIG);
const T = (name) => MAILBOX + name;
// The mailbox the send API uses for each table prefix ('' = Maria's office mailbox).
const MAILBOX_NAMES = { dk_: 'deeksha', sl_: 'sales' };
// The built-in letters and signatures are written as Maria; another mailbox signs as itself.
const asMe = (text) => {
  if (!MAILBOX || typeof text !== 'string') return text;
  const me = getAccountConfig();
  const first = String(me.displayName || '').split(/[\s•]/)[0] || 'Deeksha';
  return text.replace(/maria@orbitmigrationadvisory\.com/g, me.email || '').replace(/\bMaria\b/g, first);
};
const skey = (name) => MAILBOX + STORAGE_KEYS[name];

/**
 * Official Main Email HTML Template (Matches n8n "Build main email" node exactly)
 */
export const buildMainEmailHtml = (...args) => asMe(rawBuildMainEmailHtml(...args));
function rawBuildMainEmailHtml(contactName = 'there', company = 'your organisation') {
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
export const buildFollowupEmailHtml = (...args) => asMe(rawBuildFollowupEmailHtml(...args));
function rawBuildFollowupEmailHtml(contactName = 'there', company = 'your organisation', n = 1, mainSentDate = null, toEmail = '') {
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
export const buildMainEmailText = (...args) => asMe(rawBuildMainEmailText(...args));
function rawBuildMainEmailText(contactName = 'there', company = 'your organisation') {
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
export const buildFollowupEmailText = (...args) => asMe(rawBuildFollowupEmailText(...args));
function rawBuildFollowupEmailText(contactName = 'there', company = 'your organisation', n = 1) {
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
export function enrichEmailMessage(msg, includeBody = true) {
  if (!msg) return msg;
  const copy = { ...msg };

  const isOutbound = copy.direction === 'outbound' || 
    copy.folder === 'sent' || 
    (copy.sender_email && copy.sender_email.includes(getAccountConfig().email || 'maria@orbit'));

  const contact = copy.contact_name || (copy.recipient_name && !copy.recipient_name.includes('@') ? copy.recipient_name : 'there');
  const comp = copy.company || 'your organisation';

  // Smart sequence stage detection from subject if not explicitly populated
  // the stage the automation saved with the mail (headers) is used first; the subject guess below is only for older mails
  if (!copy.sequence_stage && copy.headers && typeof copy.headers === 'object' && copy.headers.sequence_stage) {
    copy.sequence_stage = String(copy.headers.sequence_stage);
    if (copy.headers.followup_number !== undefined) copy.followup_number = Number(copy.headers.followup_number) || 0;
    copy.is_followup = Number(copy.followup_number) >= 1;
  }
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

  if (includeBody === false) return copy;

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
    const raw = localStorage.getItem(skey('READ_IDS'));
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
    const raw = localStorage.getItem(skey('READ_THREAD_IDS'));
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
    const raw = localStorage.getItem(skey('READ_EMAILS'));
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
    const raw = localStorage.getItem(skey('UNREAD_IDS'));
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
    localStorage.setItem(skey('READ_IDS'), JSON.stringify(Array.from(readSet)));
    if (unreadSet) {
      localStorage.setItem(skey('UNREAD_IDS'), JSON.stringify(Array.from(unreadSet)));
    }
    if (readThreadSet) {
      localStorage.setItem(skey('READ_THREAD_IDS'), JSON.stringify(Array.from(readThreadSet)));
    }
    if (readEmailsSet) {
      localStorage.setItem(skey('READ_EMAILS'), JSON.stringify(Array.from(readEmailsSet)));
    }
  } catch (e) {
    console.warn('Error saving read email IDs:', e);
  }
}

function readStatusOverrides() {
  return {
    readIds: getStoredReadEmailIds(), readThreadIds: getStoredReadThreadIds(),
    readEmails: getStoredReadEmails(), unreadIds: getStoredUnreadEmailIds()
  };
}

function withReadStatus(msg, { readIds, readThreadIds, readEmails, unreadIds }) {
  if (!msg) return msg;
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

export function applyReadStatus(msg) {
  return withReadStatus(msg, readStatusOverrides());
}

export function getLocalEmailMessages() {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(skey('EMAIL_MESSAGES'));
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
  return [];
}

export function saveLocalEmailMessages(messages) {
  try {
    localStorage.setItem(skey('EMAIL_MESSAGES'), JSON.stringify(messages));
  } catch (e) {
    console.warn('Error saving local email messages:', e);
  }
}

export function getLocalEmailLeads() {
  try {
    const raw = localStorage.getItem(skey('EMAIL_LEADS'));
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
    localStorage.setItem(skey('EMAIL_LEADS'), JSON.stringify(leads));
  } catch (e) {
    console.warn('Error saving local email leads:', e);
  }
}

export function getLocalEmailSummaries() {
  try {
    const raw = localStorage.getItem(skey('EMAIL_SUMMARIES'));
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
    localStorage.setItem(skey('EMAIL_SUMMARIES'), JSON.stringify(summaries));
  } catch (e) {
    console.warn('Error saving local email summaries:', e);
  }
}

// --- Email contacts and daily totals, read from Orbit DB (the Google Sheet is only the backup) ---
const num = (v) => Number(v) || 0;

export async function fetchSummaryTotals() {
  if (MAILBOX) return []; // the daily totals come from the mailbox's own summary table (fetchEmailSummaries)
  try {
    const { rows } = await loadAts('email_summary');
    return rows.map(r => ({
      summary_date: r['Date'] || '',
      total_sent: num(r['Total Mails Sent']),
      bounced: num(r['Bounced']),
      automated_reply: num(r['Automated Reply']),
      hot: num(r['Hot']),
      warm: num(r['Warm']),
      cold: num(r['Cold']),
      notes: r['Last Updated'] || ''
    })).filter(s => s.summary_date);
  } catch (e) {
    console.warn('Error fetching email summaries:', e);
    return [];
  }
}

// Every row of a table through the database client, page by page (a mailbox's contacts are not in the ATS sheet service).
async function dbRows(table) {
  const db = getDb();
  const out = [];
  for (let from = 0; from < 20 * 1000; from += 1000) {
    const { data, error } = await db.from(table).select('*').order('id', { ascending: true }).range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

export async function fetchEmailContacts() {
  try {
    // Contacts being mailed, plus the ones whose sequence is finished (replied, bounced, all follow-ups sent): both count in the analytics.
    const [active, done] = MAILBOX
      ? [{ rows: await dbRows(T('email_contacts')) }, { rows: [] }]
      : await Promise.all([loadAts('email_contacts'), loadAts('email_contacts_completed').catch(() => ({ rows: [] }))]);
    const rows = [...active.rows, ...done.rows];
    return rows.map((r, idx) => {
      const email = String(r['Email'] || '').trim().toLowerCase();
      if (!email || !email.includes('@')) return null;
      const name = r['Full name '] ?? r['Full name'] ?? '';
      return {
        id: 'lead_' + idx,
        row_number: idx + 2,
        email,
        contact_name: name || ((r['First Name'] || '') + ' ' + (r['Last Name'] || '')).trim(),
        role: r['Designation'] || r['Job Title'] || 'Director Of Operations',
        company: r['Company Name'] || 'Beyond Care',
        industry: r['Industry'] || 'Hospitals and Health Care',
        state: r['State'] || 'NSW',
        status: r['Status'] || 'Not Responded',
        main_sent_date: r['Main Sent Date'] || null,
        followup_1_sent_date: r['Follow-up 1 Sent Date'] || null,
        followup_2_sent_date: r['Follow-up 2 Sent Date'] || null,
        followup_3_sent_date: r['Follow-up 3 Sent Date'] || null,
        followup_4_sent_date: r['Follow-up 4 Sent Date'] || null,
        followups_sent: Object.keys(r).filter(k => /^Follow-up \d+ Sent Date$/.test(k) && r[k]).length,
        followup_sent_date: r['Follow-up 1 Sent Date'] || r['Follow-up 2 Sent Date'] || r['Follow-up 3 Sent Date'] || r['Follow-up 4 Sent Date'] || null,
        responded_date: r['Responded Date'] || null,
        original_message_id: r['Original Message ID'] || '',
        last_message_id: r['Last Message ID'] || '',
        reply_type: r['Reply Type'] || null,
        reply_snippet: r['Reply Snippet'] || '',
        auto_reply_date: r['Auto Reply Date'] || null,
        bounce_date: r['Bounce Date'] || null,
        lead_class: r['Lead Class'] || 'Neutral',
        lead_reason: r['Lead Reason'] || 'Outreach sent',
        completed: idx >= active.rows.length,
        completed_reason: r['Completed Reason'] || ''
      };
    }).filter(Boolean);
  } catch (e) {
    console.warn('Error fetching email contacts:', e);
    return [];
  }
}

// --- Orbit DB / Live Fetching ---

/**
 * Fetch email messages for a folder.
 * Only mails that really exist (the email_messages table) are returned. The dashboard no longer invents sent mails
 * from the lead sheet or adds sample mails, and the browser copy is only used when the database cannot be reached.
 */
const PAGE_SIZE = 1000; // the API returns at most 1000 rows per request

function inFolder(list, folder) {
  if (!folder || folder === 'all') return list;
  if (folder === 'sent') return list.filter(m => m.folder === 'sent' || m.direction === 'outbound');
  if (folder === 'inbox') return list.filter(m => m.folder === 'inbox' || (m.direction === 'inbound' && m.folder !== 'bounced' && m.folder !== 'auto_reply' && m.folder !== 'trash'));
  if (['hot', 'warm', 'cold'].includes(folder)) return list.filter(m => (m.lead_class || '').toLowerCase() === folder);
  return list.filter(m => m.folder === folder);
}

const MAIL_LIST_COLUMNS = 'id,thread_id,direction,folder,sender_email,sender_name,recipient_email,recipient_name,subject,body_text,lead_class,company,contact_name,is_read,message_id,headers,date';

export async function fetchEmailBodies(ids, table = T('email_messages')) {
  const db = getDb();
  if (!db || !ids.length) return [];
  const rows = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await db.from(table).select('id,body_html,body_text').in('id', ids.slice(offset, offset + 100));
    if (error) throw error;
    rows.push(...data);
  }
  return rows;
}

export async function fetchEmailMessages(folder = 'inbox', { deferBodies = false } = {}) {
  const orbitDb = getDb();
  if (orbitDb) {
    try {
      const rows = [];
      const table = T('email_messages');
      for (let from = 0; from < 50 * PAGE_SIZE; from += PAGE_SIZE) {
        const { data, error } = await orbitDb.from(table).select(deferBodies ? MAIL_LIST_COLUMNS : '*')
          .order('date', { ascending: false }).order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        rows.push(...data);
        if (data.length < PAGE_SIZE) break;
      }
      const readStatus = readStatusOverrides();
      // Delivery reports use addresses from the text of bounce and auto-reply notices.
      const noticeIds = deferBodies ? rows.filter(row => ['bounced', 'auto_reply'].includes(row.folder) && !row.body_text).map(row => row.id) : [];
      const notices = new Map((noticeIds.length ? await fetchEmailBodies(noticeIds, table) : []).map(row => [row.id, row]));
      const messages = rows.map(row => {
        const notice = notices.get(row.id);
        const summary = notice ? { ...row, body_text: enrichEmailMessage({ ...row, ...notice }).body_text } : row;
        return withReadStatus(enrichEmailMessage(summary, !deferBodies), readStatus);
      });
      if (!deferBodies) saveLocalEmailMessages(messages);
      return inFolder(messages, folder);
    } catch (e) {
      console.warn('Orbit DB email_messages fetch error, using the last saved copy:', e);
    }
  }
  return inFolder(getLocalEmailMessages(), folder);
}

// Every mail's metadata for the numbers on the Analytics tab (no bodies, nothing saved to the browser).
export async function fetchEmailMessagesForAnalytics() {
  const orbitDb = getDb();
  if (!orbitDb) return [];
  const rows = [];
  for (let from = 0; from < 50 * PAGE_SIZE; from += PAGE_SIZE) {
    const { data, error } = await orbitDb.from(T('email_messages'))
      .select('id,thread_id,direction,folder,sender_email,recipient_email,subject,lead_class,headers,date,message_id')
      .order('date', { ascending: false }).order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows.map(enrichEmailMessage);
}

/**
 * Fetch all leads from the email campaign (matches Raw Data sheet)
 */
export async function fetchEmailLeads() {
  const orbitDb = getDb();
  if (orbitDb) {
    try {
      const { data, error } = await orbitDb
        .from(T('email_campaign_leads'))
        .select('*')
        .order('row_number', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        saveLocalEmailLeads(data);
        return data;
      }
    } catch (e) {
      console.warn('Orbit DB email_campaign_leads fetch error, using fallback:', e);
    }
  }

  // Fallback: the email contacts table
  const sheetLeads = await fetchEmailContacts();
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
  const orbitDb = getDb();
  if (orbitDb) {
    try {
      const { data, error } = await orbitDb
        .from(T('email_daily_summaries'))
        .select('*')
        .order('summary_date', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        saveLocalEmailSummaries(data);
        return data;
      }
    } catch (e) {
      console.warn('Orbit DB email_daily_summaries fetch error, using fallback:', e);
    }
  }

  // Fallback: the daily totals table
  const sheetSummaries = await fetchSummaryTotals();
  if (sheetSummaries && sheetSummaries.length > 0) {
    saveLocalEmailSummaries(sheetSummaries);
    return sheetSummaries;
  }

  return getLocalEmailSummaries();
}

// The names and sizes of the attached files, kept with the sent message (the files themselves are not stored).
const attachmentNames = (attachments) => (attachments || []).map(({ name, size }) => ({ name, size }));

/**
 * Sends one email through /api/send-email. The server holds the SMTP password
 * and checks that the caller is a signed-in admin or email lead.
 * Throws if the message was not accepted by the mail server.
 */
export async function fetchOutreachDeliveryActivity(mailbox, { signal } = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const response = await fetch('/api/send-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ mailbox, action: 'deliveryActivity' }), signal
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.error || 'Delivery history unavailable.');
  return result;
}

// The Custom engine page: customCandidates, customJobs, customQueue, customCancel, customPool.
export async function outreachCustom(mailbox, action, data = {}) {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const response = await fetch('/api/send-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...data, mailbox, action })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.error || 'The Custom engine is unavailable.');
  return result;
}

// Keep the same request ID if a network error prevents the browser from learning the outcome.
const pendingSendIds = new Map();
async function mailAttempt(message) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(message)));
  const key = 'orbit-mail-attempt-' + Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  let id = pendingSendIds.get(key);
  try { id ||= sessionStorage.getItem(key); } catch { /* private mode */ }
  id ||= crypto.randomUUID();
  pendingSendIds.set(key, id);
  try { sessionStorage.setItem(key, id); } catch { /* private mode */ }
  return { id, clear: () => {
    pendingSendIds.delete(key);
    try { sessionStorage.removeItem(key); } catch { /* private mode */ }
  } };
}

// A test of a cold-email draft (Drafts page): sent from the mailbox exactly like the automation sends it (bare sender
// address, same subject and HTML, nothing marked as a test) and not saved in the mailbox's Sent folder.
export async function sendOutreachTest({ mailbox, to, subject, html }) {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const message = { to, subject, html, exact: true, mailbox: mailbox === 'sales' ? 'sales' : undefined };
  const attempt = await mailAttempt(message);
  let res;
  try {
    res = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...message, requestId: attempt.id })
    });
  } catch (netErr) {
    throw new Error(`Could not reach the server. The email was not sent. (${netErr.message})`);
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new Error(payload.error || `Email was not sent (HTTP ${res.status}).`);
  attempt.clear();
  return payload;
}

async function dispatchEmail({ to, subject, html, text, inReplyTo, cc, attachments = [] }) {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  const message = { to, subject, html, text, inReplyTo, cc: cc || undefined,
    attachments: attachments.length ? attachments : undefined, mailbox: MAILBOX_NAMES[MAILBOX] };
  const attempt = await mailAttempt(message);
  let res;
  try {
    res = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...message, requestId: attempt.id })
    });
  } catch (netErr) {
    throw new Error(`Could not reach the server. The email was not sent. (${netErr.message})`);
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) {
    throw new Error(payload.error || `Email was not sent (HTTP ${res.status}).`);
  }
  attempt.clear();
  return payload;
}

/**
 * Send an email reply from Outlook interface:
 * Saves to Sent Items folder, persists to Orbit DB if connected,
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
  sequenceStage = 'Direct Reply',
  attachments = []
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
    sender_email: getAccountConfig().email,
    sender_name: getAccountConfig().displayName,
    recipient_email: recipientEmail,
    recipient_name: recipientName || contactName || recipientEmail,
    cc: cc || undefined,
    subject: subject.startsWith('Re:') ? subject : `Re: ${subject}`,
    snippet: (bodyText || bodyHtml.replace(/<[^>]+>/g, '')).slice(0, 150) + '...',
    body_html: bodyHtml,
    body_text: bodyText || bodyHtml.replace(/<[^>]+>/g, ''),
    lead_class: leadClass,
    lead_reason: isFollowup 
      ? `Follow-up (${effectiveStage}) sent through ${getAccountConfig().displayName.split(/[\s•]/)[0]}'s email via Hostinger SMTP.`
      : `Direct email reply sent through ${getAccountConfig().displayName.split(/[\s•]/)[0]}'s email via Hostinger SMTP.`,
    company: company,
    contact_name: contactName || recipientName,
    is_read: true,
    is_flagged: false,
    in_reply_to: inReplyTo,
    headers: { attachments: attachmentNames(attachments) },
    date: now
  };

  // 1. Send via the server. Throws on failure, so nothing below records an unsent email as sent.
  const smtpDeliveryResult = await dispatchEmail({
    to: recipientEmail,
    subject: newMsg.subject,
    html: newMsg.body_html,
    text: newMsg.body_text,
    inReplyTo,
    cc,
    attachments
  });
  if (smtpDeliveryResult.message) {
    const recorded = smtpDeliveryResult.message;
    saveLocalEmailMessages([recorded, ...currentMessages.filter(message => message.id !== recorded.id)]);
    return recorded;
  }
  newMsg.message_id = smtpDeliveryResult.messageId;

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

  // 4. Persist to Orbit DB database so sent emails appear on all devices/refreshes
  const orbitDb = getDb();
  if (orbitDb) {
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
          is_followup: Boolean(isFollowup),
          attachments: attachmentNames(attachments)
        },
        date: now
      };

      const { data: inserted, error: insertErr } = await orbitDb.from(T('email_messages')).insert([payload]).select();
      if (insertErr) {
        console.error('Orbit DB email_messages insert error:', insertErr);
      } else if (inserted && inserted[0]) {
        newMsg.id = inserted[0].id;
        // Update local cache with real database ID
        const cached = getLocalEmailMessages();
        const updatedWithId = cached.map(m => m.id === newMsg.id || m.date === now ? { ...m, id: inserted[0].id } : m);
        saveLocalEmailMessages(updatedWithId);
      }

      if (isFollowup) {
        await orbitDb
          .from(T('email_campaign_leads'))
          .update({
            status: effectiveStage.includes('Follow-Up') ? `${effectiveStage} Sent` : 'Follow Up Sent',
            followup_sent_date: now,
            updated_at: now
          })
          .eq('email', recipientEmail);
      }
    } catch (e) {
      console.error('Error saving sent reply to Orbit DB:', e);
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
  company = '',
  attachments = []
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
    sender_email: getAccountConfig().email,
    sender_name: getAccountConfig().displayName,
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
    headers: { attachments: attachmentNames(attachments) },
    date: now
  };

  // 1. Send via the server. Throws on failure, so nothing below records an unsent email as sent.
  const smtpDeliveryResult = await dispatchEmail({
    to: recipientEmail,
    subject: newMsg.subject,
    html: newMsg.body_html,
    text: newMsg.body_text,
    attachments
  });
  if (smtpDeliveryResult.message) {
    const recorded = smtpDeliveryResult.message;
    saveLocalEmailMessages([recorded, ...currentMessages.filter(message => message.id !== recorded.id)]);
    return recorded;
  }
  newMsg.message_id = smtpDeliveryResult.messageId;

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

  const orbitDb = getDb();
  if (orbitDb) {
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
          is_followup: Boolean(isFollowup),
          attachments: attachmentNames(attachments)
        },
        date: now
      };

      const { data: inserted, error: insertErr } = await orbitDb.from(T('email_messages')).insert([payload]).select();
      if (insertErr) {
        console.error('Orbit DB compose insert error:', insertErr);
      } else if (inserted && inserted[0]) {
        newMsg.id = inserted[0].id;
        const cached = getLocalEmailMessages();
        const updatedWithId = cached.map(m => m.id === newMsg.id || m.date === now ? { ...m, id: inserted[0].id } : m);
        saveLocalEmailMessages(updatedWithId);
      }

      if (isFollowup) {
        const stageNum = fuNum >= 1 && fuNum <= 4 ? fuNum : 1;
        await orbitDb
          .from(T('email_campaign_leads'))
          .update({
            status: `Follow Up ${stageNum} Sent`,
            [`followup_${stageNum}_sent_date`]: now,
            followup_sent_date: now,
            updated_at: now
          })
          .eq('email', recipientEmail);
      }
    } catch (e) {
      console.error('Error saving composed email to Orbit DB:', e);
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

  const orbitDb = getDb();
  if (orbitDb) {
    try {
      await orbitDb
        .from(T('email_messages'))
        .update({ lead_class: newClass, lead_reason: reason })
        .eq('id', messageId);
    } catch (e) {
      console.warn('Error updating message classification on Orbit DB:', e);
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

  // Sync to Orbit DB in background across multiple matching keys
  const orbitDb = getDb();
  if (orbitDb) {
    try {
      if (isUUID(messageId)) {
        await orbitDb.from(T('email_messages')).update({ is_read: isRead }).eq('id', messageId);
      }
      if (threadId) {
        await orbitDb.from(T('email_messages')).update({ is_read: isRead }).eq('thread_id', threadId);
      }
      if (senderEmail) {
        await orbitDb.from(T('email_messages')).update({ is_read: isRead }).eq('sender_email', senderEmail);
      }
    } catch (e) {
      console.warn('Error syncing read status to Orbit DB:', e);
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

  const orbitDb = getDb();
  if (orbitDb) {
    try {
      await orbitDb
        .from(T('email_messages'))
        .update({ folder: 'trash' })
        .eq('id', messageId);
    } catch {}
  }
  return updated;
}
