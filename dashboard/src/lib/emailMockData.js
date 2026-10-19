// ============================================================================
// ORBIT AU: Email Marketing Automation • Outlook Mock & Seed Data
// Replicates Hostinger Account: maria@orbitmigrationadvisory.com
// Matches n8n Google Sheet Tabs: "Raw Data" and "Summary"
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
  credentialsNote: 'Password: ~@IY5/Fn2zA# (Verified & Active)',
  status: 'Online • IMAP 993 / SMTP 465 Connected',
  dailyQuota: 500,
  dailySentCount: 64,
  batchCadence: 'Daily at 5:30 AM (AEDT) • 60–64s Throttle'
};

export const INITIAL_EMAIL_MESSAGES = [
  // 1. HOT LEAD: AusMining Logistics Group (Inbound reply in Inbox)
  {
    id: 'msg_01_inbound',
    thread_id: 'thread_ausmining_01',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'j.smith@ausmininglogistics.com.au',
    sender_name: 'Jonathan Smith',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Re: Employer Sponsorship Support | AusMining Logistics Group',
    snippet: 'Hi Maria, Thanks for getting in touch. We are desperately looking for 4 diesel fitters for our Pilbara site. Do you have CVs ready for 482 visa sponsorship?',
    body_html: `
      <div style="font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,sans-serif;font-size:14px;color:#201f1e;line-height:1.6;">
        <p>Hi Maria,</p>
        <p>Thanks for getting in touch. The timing of your note is actually quite good for our team.</p>
        <p>We are currently facing severe technician shortages across our Western Australia operations in the Pilbara. Specifically, we have an immediate requirement for <strong>4 heavy diesel mechanics / fitters</strong> with verified Caterpillar and Komatsu equipment background.</p>
        <p>Do you currently have vetted overseas candidates ready for immediate employer sponsorship under the <strong>Subclass 482 (Medium-Term Stream)</strong>? Also, what is your standard timeline from candidate interview to onshore visa grant?</p>
        <p>If you have candidate summaries available, please send them across. We can schedule a 20-minute call tomorrow if that suits.</p>
        <br/>
        <p>Best regards,</p>
        <p><strong>Jonathan Smith</strong><br/>
        Fleet HR Director | AusMining Logistics Group<br/>
        Mobile: +61 419 883 104<br/>
        St Georges Terrace, Perth WA 6000</p>
      </div>
    `,
    lead_class: 'Hot',
    lead_reason: 'Prospect asked for immediate CVs for 482 visa sponsorship and requested a proposal call.',
    company: 'AusMining Logistics Group',
    contact_name: 'Jonathan Smith',
    role: 'Fleet HR Director',
    is_read: false,
    is_flagged: true,
    date: '2026-10-18T09:14:00.000Z'
  },

  // 1b. AusMining: Sent Outreach Email by Maria (Sent folder)
  {
    id: 'msg_01_outbound_main',
    thread_id: 'thread_ausmining_01',
    direction: 'outbound',
    folder: 'sent',
    sender_email: 'maria@orbitmigrationadvisory.com',
    sender_name: 'Maria | Business Development Executive',
    recipient_email: 'j.smith@ausmininglogistics.com.au',
    recipient_name: 'Jonathan Smith',
    subject: 'Employer Sponsorship Support | AusMining Logistics Group',
    snippet: 'Hi Jonathan, I’m reaching out from Orbit Migration Advisory to introduce our support for Australian employers managing international recruitment and employer-sponsored visa pathways...',
    body_html: `
      <div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
        <p>Hi Jonathan,</p>
        <p>I’m reaching out from Orbit Migration Advisory to introduce our support for Australian employers managing international recruitment and employer-sponsored visa pathways.</p>
        <p>We help employers navigate the process from overseas candidate selection and recruitment through to sponsorship, visa applications and ongoing migration requirements.</p>
        <p>For heavy equipment and logistics organisations managing workforce shortages, having the right recruitment and migration support can help reduce administrative pressure on HR teams and make international hiring easier to manage.</p>
        <p>Is AusMining Logistics Group currently recruiting internationally or considering employer sponsorship to fill hard-to-fill technical roles?</p>
        <p>If so, I’d welcome a brief conversation to understand your workforce requirements and explore whether we could assist.</p>
        <p style="margin-bottom:2px;">Kind regards,<br><strong>Maria</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
        <p style="margin-top:0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
        <p style="font-size:11px;color:#777;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory. and unauthorized possession or use may have legal consequences. If you are not the intended recipient of this message, please leave a reply with “REMOVE” in the subject line, and notify the sender. Thank You. conditions apply.</p>
      </div>
    `,
    lead_class: 'Neutral',
    lead_reason: 'Main outreach email sent via daily 5:30 AM batch.',
    company: 'AusMining Logistics Group',
    contact_name: 'Jonathan Smith',
    role: 'Fleet HR Director',
    is_read: true,
    is_flagged: false,
    date: '2026-10-17T05:31:00.000Z'
  },

  // 1c. AusMining: Sent Reply by Maria (Sent folder)
  {
    id: 'msg_01_outbound_reply',
    thread_id: 'thread_ausmining_01',
    direction: 'outbound',
    folder: 'sent',
    sender_email: 'maria@orbitmigrationadvisory.com',
    sender_name: 'Maria | Business Development Executive',
    recipient_email: 'j.smith@ausmininglogistics.com.au',
    recipient_name: 'Jonathan Smith',
    subject: 'Re: Employer Sponsorship Support | AusMining Logistics Group',
    snippet: 'Dear Jonathan, Thank you for the prompt response! We currently have 6 trade-qualified Diesel Fitters with verified Caterpillar & Komatsu equipment background...',
    body_html: `
      <div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
        <p>Dear Jonathan,</p>
        <p>Thank you for the prompt response! That fits our core expertise perfectly.</p>
        <p>We currently represent <strong>6 trade-qualified Diesel Fitters</strong> with verified Caterpillar & Komatsu equipment background whose English assessments and skills qualifications are already verified for the Subclass 482 Medium-Term stream.</p>
        <p>I have prepared their profile summaries and our standard migration timeline breakdown (typically 4–6 weeks for nomination & visa grant under priority processing). Would you have 15 minutes today at 2:00 PM WA time for a quick introductory video call?</p>
        <p style="margin-bottom:2px;">Warm regards,<br><strong>Maria</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
        <p style="margin-top:0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
      </div>
    `,
    lead_class: 'Hot',
    lead_reason: 'Maria replied proposing 2 PM WA video call with 6 diesel fitter candidate profiles.',
    company: 'AusMining Logistics Group',
    contact_name: 'Jonathan Smith',
    role: 'Fleet HR Director',
    is_read: true,
    is_flagged: true,
    date: '2026-10-18T10:30:00.000Z'
  },

  // 2. HOT LEAD: St Luke Healthcare Network (Inbound reply in Inbox)
  {
    id: 'msg_02_inbound',
    thread_id: 'thread_st_luke_02',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'sarah.jenkins@sydneyhealthcare.com.au',
    sender_name: 'Sarah Jenkins',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Re: Employer Sponsorship Support | St Luke Healthcare Network',
    snippet: 'Dear Maria, Thank you for reaching out. We have roughly 6 positions we cannot fill locally across regional Sydney and Wollongong. Can you call me at 0418 554 921 tomorrow at 10 AM?',
    body_html: `
      <div style="font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,sans-serif;font-size:14px;color:#201f1e;line-height:1.6;">
        <p>Dear Maria,</p>
        <p>Thank you for reaching out. We are indeed planning our international nurse and clinical specialist intake for Q1 2027.</p>
        <p>Our executive team is reviewing agency proposals this week. We have roughly <strong>6 positions we cannot fill locally</strong> across regional Sydney and Wollongong (Clinical Nurse Specialists and Aged Care Registered Nurses).</p>
        <p>Could you give me a call tomorrow at <strong>10:00 AM Sydney time (AEDT)</strong> on <strong>0418 554 921</strong> so we can discuss your terms, your registered migration agents, and vetting procedures?</p>
        <br/>
        <p>Kind regards,</p>
        <p><strong>Sarah Jenkins</strong><br/>
        People & Culture Manager<br/>
        St Luke Healthcare Network<br/>
        Sydney NSW</p>
      </div>
    `,
    lead_class: 'Hot',
    lead_reason: 'Provided direct mobile number and requested callback regarding 6 clinical sponsorship roles.',
    company: 'St Luke Healthcare Network',
    contact_name: 'Sarah Jenkins',
    role: 'People & Culture Manager',
    is_read: false,
    is_flagged: true,
    date: '2026-10-17T14:22:00.000Z'
  },

  // 3. WARM LEAD: Melbourne Commercial Trucks & Scania (Inbound reply in Inbox)
  {
    id: 'msg_03_inbound',
    thread_id: 'thread_melb_trucks_03',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'mark.taylor@melbournetrucks.com.au',
    sender_name: 'Mark Taylor',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Re: Managing migration requirements at Melbourne Commercial Trucks & Scania',
    snippet: 'Hello Maria, We do sponsor some Scania technicians, but our legal fees are getting quite high with our current Melbourne CBD firm. Could you email over a fee schedule for SBS renewal and 482 visa lodgement?',
    body_html: `
      <div style="font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,sans-serif;font-size:14px;color:#201f1e;line-height:1.6;">
        <p>Hello Maria,</p>
        <p>We saw your follow-up email. We currently employ and sponsor 5 Scania technicians, but our legal fees are getting quite excessive with our current Melbourne CBD firm.</p>
        <p>Could you email over a formal fee schedule for Standard Business Sponsorship (SBS) renewal, Nomination, and Subclass 482 visa lodgement? If your fees are competitive, we would be open to transferring our pending pipeline to Orbit Migration.</p>
        <br/>
        <p>Regards,</p>
        <p><strong>Mark Taylor</strong><br/>
        Operations Director<br/>
        Melbourne Commercial Trucks Pty Ltd<br/>
        Dandenong South, VIC</p>
      </div>
    `,
    lead_class: 'Warm',
    lead_reason: 'Requested fee structure and pricing for visa nomination and lodgement.',
    company: 'Melbourne Commercial Trucks & Scania',
    contact_name: 'Mark Taylor',
    role: 'Operations Director',
    is_read: true,
    is_flagged: false,
    date: '2026-10-18T11:45:00.000Z'
  },

  // 4. WARM LEAD: Sunshine Coast Aged Care Trust (Inbound reply in Inbox)
  {
    id: 'msg_04_inbound',
    thread_id: 'thread_sunshine_care_04',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'david.wilson@brisbaneagedcare.org.au',
    sender_name: 'David Wilson',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Re: Employer Sponsorship Support | Sunshine Coast Aged Care Trust',
    snippet: 'We might be interested for our next intake in January. Please send through your corporate capabilities brochure and migration agent MARN credentials.',
    body_html: `
      <div style="font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,sans-serif;font-size:14px;color:#201f1e;line-height:1.6;">
        <p>Hi Maria,</p>
        <p>Thanks for your email. We manage our direct hires currently, but we have had ongoing bottlenecks with visa lodgement timeframes.</p>
        <p>We might be interested in assistance for our next intake in January. Please send through your corporate capabilities brochure and your registered migration agent (MARN) credentials.</p>
        <br/>
        <p>Thanks,</p>
        <p><strong>David Wilson</strong><br/>
        Facility Director<br/>
        Sunshine Coast Aged Care Trust, QLD</p>
      </div>
    `,
    lead_class: 'Warm',
    lead_reason: 'Requested corporate brochure and MARN credentials for upcoming January intake.',
    company: 'Sunshine Coast Aged Care Trust',
    contact_name: 'David Wilson',
    role: 'Facility Director',
    is_read: true,
    is_flagged: false,
    date: '2026-10-17T16:05:00.000Z'
  },

  // 5. COLD LEAD: Perth Industrial Fabrications (Inbound reply in Inbox)
  {
    id: 'msg_05_inbound',
    thread_id: 'thread_perth_fab_05',
    direction: 'inbound',
    folder: 'inbox',
    sender_email: 'hrmanager@perthindustrials.com.au',
    sender_name: 'Karen Howard',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Re: Employer Sponsorship Support | Perth Industrial Fabrications',
    snippet: 'Not interested at this time. We have an existing migration agent handling our 482 visas. Please remove us from your mailing list.',
    body_html: `
      <div style="font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,sans-serif;font-size:14px;color:#201f1e;line-height:1.6;">
        <p>Maria,</p>
        <p>Not interested at this time. We have an existing migration agent handling our 482 visas under an annual retainer.</p>
        <p>Please remove our address from your outreach list.</p>
        <br/>
        <p>Karen Howard<br/>
        HR Coordinator</p>
      </div>
    `,
    lead_class: 'Cold',
    lead_reason: 'Expressed no current need and requested removal.',
    company: 'Perth Industrial Fabrications',
    contact_name: 'Karen Howard',
    role: 'HR Coordinator',
    is_read: true,
    is_flagged: false,
    date: '2026-10-18T07:12:00.000Z'
  },

  // 6. AUTO-REPLY: Adelaide Regional Dental Clinic (auto_reply folder)
  {
    id: 'msg_06_autoreply',
    thread_id: 'thread_auto_adelaide_06',
    direction: 'inbound',
    folder: 'auto_reply',
    sender_email: 'hr@adelaidedentalgroup.com.au',
    sender_name: 'Robert Chang',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Automatic reply: Employer Sponsorship Support | Adelaide Regional Dental Clinic',
    snippet: 'Thank you for contacting Adelaide Regional Dental Clinic. I am currently out of the office attending the ADA Annual Conference...',
    body_html: `
      <div style="font-family:'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,Helvetica,sans-serif;font-size:14px;color:#201f1e;line-height:1.6;">
        <p>Thank you for contacting Adelaide Regional Dental Clinic.</p>
        <p>I am currently out of the office attending the ADA Annual Conference in Melbourne and will have intermittent access to emails until Monday, 20 October 2026.</p>
        <p>For urgent administrative inquiries, please contact our clinic reception at reception@adelaidedentalgroup.com.au.</p>
      </div>
    `,
    lead_class: 'Auto Reply',
    lead_reason: 'Out of office automated responder.',
    company: 'Adelaide Regional Dental Clinic',
    contact_name: 'Robert Chang',
    role: 'Practice Principal',
    is_read: true,
    is_flagged: false,
    date: '2026-10-18T05:31:00.000Z'
  },

  // 7. BOUNCED: Outback Heavy Haulage Pty Ltd (bounced folder)
  {
    id: 'msg_07_bounced',
    thread_id: 'thread_bounce_outback_07',
    direction: 'inbound',
    folder: 'bounced',
    sender_email: 'mailer-daemon@hostinger.com',
    sender_name: 'Mail Delivery System',
    recipient_email: 'maria@orbitmigrationadvisory.com',
    recipient_name: 'Maria',
    subject: 'Undelivered Mail Returned to Sender: info@outbackhaulage.com.au',
    snippet: 'This is the mail system at host imap.hostinger.com. 550 5.1.1 Recipient address rejected: User unknown in virtual mailbox table.',
    body_html: `
      <div style="font-family:Consolas,monospace;font-size:12.5px;color:#b91c1c;line-height:1.5;background:#fee2e2;padding:16px;border-radius:8px;">
        <p><strong>This is the mail system at host imap.hostinger.com.</strong></p>
        <p>I am sorry to have to inform you that your message could not be delivered to one or more recipients. It is attached below.</p>
        <p>&lt;info@outbackhaulage.com.au&gt;: host mail.outbackhaulage.com.au [103.224.212.18] said: <strong>550 5.1.1 &lt;info@outbackhaulage.com.au&gt;: Recipient address rejected: User unknown in virtual mailbox table.</strong></p>
      </div>
    `,
    lead_class: 'Bounced',
    lead_reason: 'Permanent 550 Mailbox does not exist bounce.',
    company: 'Outback Heavy Haulage Pty Ltd',
    contact_name: 'Fleet Manager',
    role: 'Fleet Manager',
    is_read: true,
    is_flagged: false,
    date: '2026-10-18T05:30:30.000Z'
  },

  // 8. DRAFT: Draft to Brisbane City Council (drafts folder)
  {
    id: 'msg_08_draft',
    thread_id: 'thread_draft_bne_08',
    direction: 'outbound',
    folder: 'drafts',
    sender_email: 'maria@orbitmigrationadvisory.com',
    sender_name: 'Maria | Business Development Executive',
    recipient_email: 'careers@brisbanecivil.com.au',
    recipient_name: 'Brisbane Civil Engineering',
    subject: 'Employer Sponsorship & Skilled Visa Support | Brisbane Civil',
    snippet: 'Dear Hiring Team, I noticed your recent job ads for civil plant operators and project engineers across Queensland infrastructure works...',
    body_html: `
      <div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
        <p>Dear Hiring Team,</p>
        <p>I noticed your recent job listings for civil plant operators and project engineers across Queensland infrastructure projects.</p>
        <p>At Orbit Migration Advisory, we specialize in supporting civil contractors with accredited employer sponsorships and expedited 482/494 regional visa pathways.</p>
        <p>Would you have 10 minutes next week for an exploratory chat?</p>
        <p>Kind regards,<br>Maria</p>
      </div>
    `,
    lead_class: 'Neutral',
    lead_reason: 'Unsent draft for upcoming regional civil engineering campaign.',
    company: 'Brisbane Civil Engineering',
    contact_name: 'Hiring Team',
    role: 'Recruitment Lead',
    is_read: true,
    is_flagged: false,
    date: '2026-10-18T12:00:00.000Z'
  }
];

export const INITIAL_EMAIL_LEADS = [
  {
    id: 'lead_01',
    row_number: 1,
    email: 'j.smith@ausmininglogistics.com.au',
    company: 'AusMining Logistics Group',
    contact_name: 'Jonathan Smith',
    role: 'Fleet HR Director',
    status: 'Responded',
    main_sent_date: '2026-10-17T05:31:00.000Z',
    followup_sent_date: null,
    responded_date: '2026-10-18T09:14:00.000Z',
    reply_type: 'Hot',
    reply_snippet: 'Yes we are desperately looking for 4 diesel fitters for our Pilbara site. Do you have CVs ready for 482 visa sponsorship?',
    lead_class: 'Hot',
    lead_reason: 'Prospect asked for immediate CVs for 482 visa sponsorship and requested a proposal call.',
    industry: 'Heavy Vehicle & Mining',
    state: 'WA',
    target_roles: 'Heavy Diesel Fitters, Mobile Plant Technicians'
  },
  {
    id: 'lead_02',
    row_number: 2,
    email: 'sarah.jenkins@sydneyhealthcare.com.au',
    company: 'St Luke Healthcare Network',
    contact_name: 'Sarah Jenkins',
    role: 'People & Culture Manager',
    status: 'Responded',
    main_sent_date: '2026-10-16T05:32:00.000Z',
    followup_sent_date: null,
    responded_date: '2026-10-17T14:22:00.000Z',
    reply_type: 'Hot',
    reply_snippet: 'Hi Maria, yes we currently have 6 clinical specialist vacancies and are keen to explore overseas sponsorship. Can you call me at 0418 554 921 tomorrow at 10 AM?',
    lead_class: 'Hot',
    lead_reason: 'Provided direct mobile number and requested callback regarding 6 clinical sponsorship roles.',
    industry: 'Healthcare & Hospitals',
    state: 'NSW',
    target_roles: 'Clinical Nurse Specialists, Registered Nurses'
  },
  {
    id: 'lead_03',
    row_number: 3,
    email: 'mark.taylor@melbournetrucks.com.au',
    company: 'Melbourne Commercial Trucks & Scania',
    contact_name: 'Mark Taylor',
    role: 'Operations Director',
    status: 'Responded',
    main_sent_date: '2026-10-15T05:30:00.000Z',
    followup_sent_date: '2026-10-18T05:30:00.000Z',
    responded_date: '2026-10-18T11:45:00.000Z',
    reply_type: 'Warm',
    reply_snippet: 'Thanks Maria. We manage some in-house, but what are your fee structures for nomination and lodgement?',
    lead_class: 'Warm',
    lead_reason: 'Requested fee structure and pricing for visa nomination and lodgement.',
    industry: 'Commercial Automotive',
    state: 'VIC',
    target_roles: 'Scania Heavy Vehicle Technicians'
  },
  {
    id: 'lead_04',
    row_number: 4,
    email: 'david.wilson@brisbaneagedcare.org.au',
    company: 'Sunshine Coast Aged Care Trust',
    contact_name: 'David Wilson',
    role: 'Facility Director',
    status: 'Responded',
    main_sent_date: '2026-10-16T05:34:00.000Z',
    followup_sent_date: null,
    responded_date: '2026-10-17T16:05:00.000Z',
    reply_type: 'Warm',
    reply_snippet: 'We might be interested for our next intake in January. Please send through your corporate capabilities brochure.',
    lead_class: 'Warm',
    lead_reason: 'Requested corporate brochure for upcoming January international hiring intake.',
    industry: 'Aged Care & Clinical',
    state: 'QLD',
    target_roles: 'Personal Care Assistants, Clinical Supervisors'
  },
  {
    id: 'lead_05',
    row_number: 5,
    email: 'hrmanager@perthindustrials.com.au',
    company: 'Perth Industrial Fabrications',
    contact_name: 'Karen Howard',
    role: 'HR Coordinator',
    status: 'Responded',
    main_sent_date: '2026-10-17T05:33:00.000Z',
    followup_sent_date: null,
    responded_date: '2026-10-18T07:12:00.000Z',
    reply_type: 'Cold',
    reply_snippet: 'Not interested at this time. We have an existing migration agent handling our 482 visas.',
    lead_class: 'Cold',
    lead_reason: 'Expressed no current need and confirmed existing migration agent agreement.',
    industry: 'Engineering & Fabrication',
    state: 'WA',
    target_roles: 'Metal Fabricators, Welders'
  },
  {
    id: 'lead_06',
    row_number: 6,
    email: 'hr@adelaidedentalgroup.com.au',
    company: 'Adelaide Regional Dental Clinic',
    contact_name: 'Robert Chang',
    role: 'Practice Principal',
    status: 'Auto Reply',
    main_sent_date: '2026-10-18T05:30:00.000Z',
    followup_sent_date: null,
    responded_date: '2026-10-18T05:31:00.000Z',
    reply_type: 'Auto Reply',
    reply_snippet: 'I am currently out of the clinic attending the ADA Conference until Monday Oct 20.',
    lead_class: 'Neutral',
    lead_reason: 'Out of office automated responder.',
    industry: 'Healthcare',
    state: 'SA',
    target_roles: 'Dentists, Dental Hygienists'
  },
  {
    id: 'lead_07',
    row_number: 7,
    email: 'info@outbackhaulage.com.au',
    company: 'Outback Heavy Haulage Pty Ltd',
    contact_name: 'Fleet Manager',
    role: 'Fleet Manager',
    status: 'Bounced',
    main_sent_date: '2026-10-18T05:30:00.000Z',
    followup_sent_date: null,
    responded_date: '2026-10-18T05:30:30.000Z',
    reply_type: 'Bounce',
    reply_snippet: '550 5.1.1 The email account that you tried to reach does not exist.',
    lead_class: 'Neutral',
    lead_reason: 'Permanent 550 Mailbox does not exist bounce.',
    industry: 'Logistics & Haulage',
    state: 'NT',
    target_roles: 'Road Train Operators'
  },
  {
    id: 'lead_08',
    row_number: 8,
    email: 'hr@geelongtoyota.com.au',
    company: 'Geelong Toyota Automotive Hub',
    contact_name: 'Bradley Miller',
    role: 'Service General Manager',
    status: 'Main Sent',
    main_sent_date: '2026-10-18T05:32:00.000Z',
    followup_sent_date: null,
    responded_date: null,
    reply_type: null,
    reply_snippet: null,
    lead_class: 'Neutral',
    lead_reason: 'Awaiting opening and response.',
    industry: 'Automotive Dealership',
    state: 'VIC',
    target_roles: 'Toyota Diagnostic Technicians'
  },
  {
    id: 'lead_09',
    row_number: 9,
    email: 'recruit@newcastleregionalhealth.org.au',
    company: 'Hunter New England Regional Health',
    contact_name: 'Megan O’Connor',
    role: 'Talent Acquisition Manager',
    status: 'Main Sent',
    main_sent_date: '2026-10-18T05:33:00.000Z',
    followup_sent_date: null,
    responded_date: null,
    reply_type: null,
    reply_snippet: null,
    lead_class: 'Neutral',
    lead_reason: 'Delivered successfully via Hostinger SMTP.',
    industry: 'Public Hospital Network',
    state: 'NSW',
    target_roles: 'Registered Midwives, ICU Specialists'
  },
  {
    id: 'lead_10',
    row_number: 10,
    email: 'glenn.baker@goldcoasttransport.com.au',
    company: 'Gold Coast Heavy Fleet Services',
    contact_name: 'Glenn Baker',
    role: 'Fleet Maintenance Director',
    status: 'Main Sent',
    main_sent_date: '2026-10-18T05:34:00.000Z',
    followup_sent_date: null,
    responded_date: null,
    reply_type: null,
    reply_snippet: null,
    lead_class: 'Neutral',
    lead_reason: 'Scheduled for Follow-up 1 on Day 3 if no response.',
    industry: 'Transport & Logistics',
    state: 'QLD',
    target_roles: 'Heavy Commercial Mechanics'
  }
];

export const INITIAL_EMAIL_SUMMARIES = [
  {
    summary_date: '2026-10-18',
    total_sent: 64,
    bounced: 2,
    automated_reply: 3,
    hot: 5,
    warm: 8,
    cold: 4,
    delivery_rate: 96.88,
    response_rate: 26.56,
    notes: 'Batch 5:30 AM completed. High response on 482 visa sponsorship outreach.'
  },
  {
    summary_date: '2026-10-17',
    total_sent: 58,
    bounced: 1,
    automated_reply: 2,
    hot: 4,
    warm: 6,
    cold: 5,
    delivery_rate: 98.28,
    response_rate: 25.86,
    notes: 'Automotive & Heavy Equipment outreach wave.'
  },
  {
    summary_date: '2026-10-16',
    total_sent: 60,
    bounced: 3,
    automated_reply: 4,
    hot: 6,
    warm: 7,
    cold: 3,
    delivery_rate: 95.00,
    response_rate: 26.67,
    notes: 'Healthcare & Aged Care facility HR directors focus.'
  },
  {
    summary_date: '2026-10-15',
    total_sent: 52,
    bounced: 2,
    automated_reply: 2,
    hot: 3,
    warm: 5,
    cold: 6,
    delivery_rate: 96.15,
    response_rate: 26.92,
    notes: 'Follow-up wave 1 initiated.'
  },
  {
    summary_date: '2026-10-14',
    total_sent: 55,
    bounced: 1,
    automated_reply: 3,
    hot: 5,
    warm: 9,
    cold: 2,
    delivery_rate: 98.18,
    response_rate: 29.09,
    notes: 'Peak engagement day for NSW regional clinics.'
  }
];
