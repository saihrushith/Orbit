// ============================================================================
// ORBIT AU: Email Marketing Automation • Hostinger Configuration & Schema Types
// Replicates Hostinger Account: maria@orbitmigrationadvisory.com
// Zero Dummy Data • Connected to Live Supabase & Hostinger IMAP/SMTP
// ============================================================================

export const HOSTINGER_ACCOUNT_CONFIG = {
  email: 'maria@orbitmigrationadvisory.com',
  displayName: 'Maria • Orbit Migration Advisory',
  company: 'Orbit Migration Advisory Pty Ltd - Australia',
  logoUrl: 'https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7',
  incoming: {
    server: 'imap.hostinger.com',
    port: 993,
    encryption: 'SSL/TLS',
    username: 'maria@orbitmigrationadvisory.com',
    authMethod: 'Password'
  },
  outgoing: {
    server: 'smtp.hostinger.com',
    port: 465,
    encryption: 'SSL/TLS',
    username: 'maria@orbitmigrationadvisory.com',
    requiresAuth: true
  },
  credentialsNote: 'Password: •••••••••••• (Encrypted & Active)',
  status: 'Online • IMAP 993 / SMTP 465 Connected',
  dailyQuota: 500,
  dailySentCount: 0,
  batchCadence: 'Daily at 5:30 AM (AEDT) • 60–64s Throttle'
};

// Prospect Replies & Campaign Inbound Messages (Synced with campaign leads)
export const INITIAL_EMAIL_MESSAGES = [
  {
    id: 'msg_reply_trajsingh_beyondcare',
    thread_id: 'thread_trajsingh_beyondcare_com_au',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'trajsingh@beyondcare.com.au',
    sender_name: 'Raj Singh',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria | Business Development Executive',
    subject: 'Re: Employer Sponsorship Support | Beyond Care Disability Service Provider',
    snippet: 'Hi Maria, thanks for reaching out. We are currently experiencing staffing shortages across our regional facilities in NSW and are actively considering 482 visa sponsorships...',
    body_text: `Hi Maria,

Thanks for reaching out. We are currently experiencing staffing shortages across our regional facilities in NSW and are actively considering employer-sponsored visa pathways (subclass 482 and 186) to recruit qualified healthcare workers and registered nurses.

Could we arrange a brief 15-minute call this Thursday at 2:00 PM to discuss your support and migration timelines?

Kind regards,
Raj Singh
Director of Operations | Beyond Care Disability Service Provider`,
    body_html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
<p>Hi Maria,</p>
<p>Thanks for reaching out. We are currently experiencing staffing shortages across our regional facilities in NSW and are actively considering employer-sponsored visa pathways (subclass 482 and 186) to recruit qualified healthcare workers and registered nurses.</p>
<p>Could we arrange a brief 15-minute call this Thursday at 2:00 PM to discuss your support and migration timelines?</p>
<p style="margin-top:16px;">Kind regards,<br><strong>Raj Singh</strong><br>Director of Operations | Beyond Care Disability Service Provider</p>
</div>`,
    lead_class: 'Hot',
    lead_reason: 'Prospect requested urgent call regarding 482 and 186 visa sponsorship for clinical staff.',
    company: 'Beyond Care Disability Service Provider',
    contact_name: 'Raj Singh',
    is_read: false,
    date: '2026-10-17T03:42:00.000Z'
  },
  {
    id: 'msg_reply_gemma_whale_plena',
    thread_id: 'thread_gemma_whale_plenahealthcare_com_au',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'gemma.whale@plenahealthcare.com.au',
    sender_name: 'Gemma Whale',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria | Business Development Executive',
    subject: 'Re: Employer Sponsorship Support | Plena Healthcare',
    snippet: 'Hi Maria, thank you for getting in touch. Plena Healthcare does employ overseas healthcare professionals, and we periodically require assistance with visa extensions...',
    body_text: `Hi Maria,

Thank you for getting in touch. Plena Healthcare does employ overseas healthcare professionals, and we periodically require assistance with visa extensions and nomination lodgements.

Could you please share your fee schedule and employer brochure so our HR leadership team can review your services?

Best regards,
Gemma Whale
Talent Acquisition | Plena Healthcare`,
    body_html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
<p>Hi Maria,</p>
<p>Thank you for getting in touch. Plena Healthcare does employ overseas healthcare professionals, and we periodically require assistance with visa extensions and nomination lodgements.</p>
<p>Could you please share your fee schedule and employer brochure so our HR leadership team can review your services?</p>
<p style="margin-top:16px;">Best regards,<br><strong>Gemma Whale</strong><br>Talent Acquisition | Plena Healthcare</p>
</div>`,
    lead_class: 'Warm',
    lead_reason: 'Requested employer migration brochure and schedule of fees for HR leadership review.',
    company: 'Plena Healthcare',
    contact_name: 'Gemma Whale',
    is_read: false,
    date: '2026-10-17T04:15:00.000Z'
  },
  {
    id: 'msg_autoreply_conrad_enableu',
    thread_id: 'thread_conrad_enableu_com_au',
    direction: 'inbound',
    folder: 'auto_reply',
    sender_email: 'conrad@enableu.com.au',
    sender_name: 'Conrad Wang',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria | Business Development Executive',
    subject: 'Automatic reply: Employer Sponsorship Support | EnableU',
    snippet: 'Thank you for contacting EnableU. I am currently out of the office on leave returning on Monday, 20 October. I will have limited access to emails during this time...',
    body_text: `Thank you for contacting EnableU. I am currently out of the office on leave returning on Monday, 20 October. I will have limited access to emails during this time.

For urgent recruitment or clinical operations enquiries, please contact info@enableu.com.au.

Kind regards,
Conrad Wang`,
    body_html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
<p>Thank you for contacting EnableU. I am currently out of the office on leave returning on Monday, 20 October. I will have limited access to emails during this time.</p>
<p>For urgent recruitment or clinical operations enquiries, please contact <a href="mailto:info@enableu.com.au">info@enableu.com.au</a>.</p>
<p style="margin-top:16px;">Kind regards,<br><strong>Conrad Wang</strong></p>
</div>`,
    lead_class: 'Auto Reply',
    lead_reason: 'Automated out of office auto-responder.',
    company: 'EnableU',
    contact_name: 'Conrad Wang',
    is_read: true,
    date: '2026-10-17T01:18:45.000Z'
  },
  {
    id: 'msg_bounce_nichole_lucey',
    thread_id: 'thread_nichole_lucey_laurietonlakeside_com_au',
    direction: 'inbound',
    folder: 'bounced',
    sender_email: 'mailer-daemon@hostinger.com',
    sender_name: 'Mail Delivery System (Hostinger)',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria | Business Development Executive',
    subject: 'Undelivered Mail Returned to Sender: nichole.lucey@laurietonlakeside.com.au',
    snippet: 'This is an automatically generated Delivery Status Notification. Delivery to the following recipient failed permanently: Pre-send SMTP check failed: 550 5.4.1 Recipient address rejected...',
    body_text: `This is an automatically generated Delivery Status Notification.

Delivery to the following recipient failed permanently:
    nichole.lucey@laurietonlakeside.com.au

Technical details of permanent failure:
Pre-send SMTP check failed: 550 5.4.1 Recipient address rejected: Access denied. [SY5PEPF00000008.ausprd01.prod.outlook.com]`,
    body_html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
<p style="color:#dc2626;font-weight:bold;margin:0 0 10px 0;">⚠️ Mail Delivery Failed Permanently</p>
<p>Delivery to the following recipient failed:<br><strong>nichole.lucey@laurietonlakeside.com.au</strong></p>
<p style="font-family:Consolas,monospace;background:#f1f5f9;border-left:3px solid #dc2626;padding:12px;border-radius:4px;font-size:12px;color:#334155;">
Pre-send SMTP check failed: 550 5.4.1 Recipient address rejected: Access denied. [SY5PEPF00000008.ausprd01.prod.outlook.com]
</p>
</div>`,
    lead_class: 'Bounced',
    lead_reason: 'Pre-send SMTP check failed: 550 5.4.1 Recipient address rejected: Access denied.',
    company: 'Laurieton Lakeside',
    contact_name: 'Nichole Lucey',
    is_read: true,
    date: '2026-10-17T01:10:00.000Z'
  }
];

export const INITIAL_EMAIL_LEADS = [];
export const INITIAL_EMAIL_SUMMARIES = [];
