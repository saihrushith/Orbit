-- ============================================================================
-- ORBIT AU • EMAIL MARKETING & OUTREACH AUTOMATION (OUTLOOK REPLICA)
-- Supabase SQL Migration Script: Tables, Indexes, Realtime, RLS & Seed Data
-- Integrates Hostinger IMAP/SMTP (maria@orbitmigrationadvisory.com) & n8n
-- ============================================================================

-- 1. Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Clean Drop (Optional / Safe)
DROP TABLE IF EXISTS public.email_messages CASCADE;
DROP TABLE IF EXISTS public.email_campaign_leads CASCADE;
DROP TABLE IF EXISTS public.email_daily_summaries CASCADE;
DROP TABLE IF EXISTS public.email_account_config CASCADE;

-- 3. Table: email_account_config (Hostinger IMAP/SMTP configuration)
CREATE TABLE public.email_account_config (
    id VARCHAR(50) PRIMARY KEY DEFAULT 'hostinger_maria',
    email VARCHAR(255) NOT NULL DEFAULT 'maria@orbitmigrationadvisory.com',
    display_name VARCHAR(150) DEFAULT 'Maria • Orbit Migration Advisory',
    company_name VARCHAR(150) DEFAULT 'Orbit Migration Advisory Pty Ltd - Australia',
    imap_server VARCHAR(150) DEFAULT 'imap.hostinger.com',
    imap_port INTEGER DEFAULT 993,
    imap_encryption VARCHAR(20) DEFAULT 'SSL/TLS',
    smtp_server VARCHAR(150) DEFAULT 'smtp.hostinger.com',
    smtp_port INTEGER DEFAULT 465,
    smtp_encryption VARCHAR(20) DEFAULT 'SSL/TLS',
    smtp_auth_required BOOLEAN DEFAULT true,
    status VARCHAR(50) DEFAULT 'Connected',
    daily_quota INTEGER DEFAULT 500,
    daily_sent_count INTEGER DEFAULT 64,
    last_sync_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Table: email_campaign_leads (Matches n8n Google Sheet "Raw Data" columns)
CREATE TABLE public.email_campaign_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    row_number INTEGER,
    email VARCHAR(255) UNIQUE NOT NULL,
    company VARCHAR(255),
    contact_name VARCHAR(255),
    role VARCHAR(150),
    status VARCHAR(50) DEFAULT 'Ready' CHECK (status IN ('Ready', 'Main Sent', 'Follow Up Sent', 'Responded', 'Bounced', 'Auto Reply', 'Invalid', 'Do Not Contact', 'Opt-Out')),
    main_sent_date TIMESTAMPTZ,
    followup_sent_date TIMESTAMPTZ,
    responded_date TIMESTAMPTZ,
    reply_type VARCHAR(50),
    reply_snippet TEXT,
    auto_reply_date TIMESTAMPTZ,
    bounce_date TIMESTAMPTZ,
    lead_class VARCHAR(30) DEFAULT 'Neutral' CHECK (lead_class IN ('Hot', 'Warm', 'Cold', 'Neutral')),
    lead_reason TEXT,
    assigned_to VARCHAR(255) DEFAULT 'maria@orbitmigrationadvisory.com',
    industry VARCHAR(100) DEFAULT 'Healthcare & Aged Care',
    state VARCHAR(50) DEFAULT 'NSW',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 5. Table: email_messages (Stores all threads: Sent outreach, incoming replies, and manual responses)
CREATE TABLE public.email_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id VARCHAR(150) NOT NULL,
    lead_id UUID REFERENCES public.email_campaign_leads(id) ON DELETE SET NULL,
    direction VARCHAR(20) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    folder VARCHAR(30) NOT NULL DEFAULT 'inbox' CHECK (folder IN ('inbox', 'sent', 'drafts', 'bounced', 'auto_reply', 'trash')),
    sender_email VARCHAR(255) NOT NULL,
    sender_name VARCHAR(255),
    recipient_email VARCHAR(255) NOT NULL,
    recipient_name VARCHAR(255),
    subject VARCHAR(500) NOT NULL,
    body_html TEXT,
    body_text TEXT,
    lead_class VARCHAR(30) DEFAULT 'Neutral' CHECK (lead_class IN ('Hot', 'Warm', 'Cold', 'Bounced', 'Auto Reply', 'Neutral', 'Do Not Contact')),
    lead_reason TEXT,
    company VARCHAR(255),
    contact_name VARCHAR(255),
    is_read BOOLEAN DEFAULT false,
    is_flagged BOOLEAN DEFAULT false,
    message_id VARCHAR(255),
    in_reply_to VARCHAR(255),
    headers JSONB DEFAULT '{}'::jsonb,
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 6. Table: email_daily_summaries (Matches n8n Google Sheet "Summary" tab metrics)
CREATE TABLE public.email_daily_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    summary_date DATE UNIQUE NOT NULL,
    total_sent INTEGER DEFAULT 0,
    bounced INTEGER DEFAULT 0,
    automated_reply INTEGER DEFAULT 0,
    hot INTEGER DEFAULT 0,
    warm INTEGER DEFAULT 0,
    cold INTEGER DEFAULT 0,
    delivery_rate NUMERIC(5,2) DEFAULT 0,
    response_rate NUMERIC(5,2) DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 7. High-Performance Indexes
CREATE INDEX IF NOT EXISTS idx_email_msg_thread ON public.email_messages(thread_id);
CREATE INDEX IF NOT EXISTS idx_email_msg_folder ON public.email_messages(folder);
CREATE INDEX IF NOT EXISTS idx_email_msg_lead_class ON public.email_messages(lead_class);
CREATE INDEX IF NOT EXISTS idx_email_msg_date ON public.email_messages(date DESC);
CREATE INDEX IF NOT EXISTS idx_email_msg_sender ON public.email_messages(sender_email);
CREATE INDEX IF NOT EXISTS idx_email_msg_recipient ON public.email_messages(recipient_email);
CREATE INDEX IF NOT EXISTS idx_email_leads_status ON public.email_campaign_leads(status);
CREATE INDEX IF NOT EXISTS idx_email_leads_class ON public.email_campaign_leads(lead_class);

-- 8. Enable Row Level Security (RLS) & Public Policies for App and n8n Webhook
ALTER TABLE public.email_account_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_campaign_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_daily_summaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read/write email_account_config" ON public.email_account_config FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon read/write email_campaign_leads" ON public.email_campaign_leads FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon read/write email_messages" ON public.email_messages FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon read/write email_daily_summaries" ON public.email_daily_summaries FOR ALL USING (true) WITH CHECK (true);

-- 9. Real-Time Publications (Enables live instant push in the Outlook dashboard!)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'email_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.email_messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'email_campaign_leads'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.email_campaign_leads;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'email_daily_summaries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.email_daily_summaries;
  END IF;
END $$;

-- 10. Seed Account Configuration
INSERT INTO public.email_account_config (
    id, email, display_name, company_name, imap_server, imap_port, imap_encryption, smtp_server, smtp_port, smtp_encryption, smtp_auth_required, status, daily_quota, daily_sent_count
) VALUES (
    'hostinger_maria',
    'maria@orbitmigrationadvisory.com',
    'Maria • Orbit Migration Advisory',
    'Orbit Migration Advisory Pty Ltd - Australia',
    'imap.hostinger.com',
    993,
    'SSL/TLS',
    'smtp.hostinger.com',
    465,
    'SSL/TLS',
    true,
    'Connected',
    500,
    64
) ON CONFLICT (id) DO UPDATE SET updated_at = now();

-- 11. Seed Daily Summaries (Reflecting n8n Google Sheet "Summary" tab)
INSERT INTO public.email_daily_summaries (summary_date, total_sent, bounced, automated_reply, hot, warm, cold, delivery_rate, response_rate, notes)
VALUES
    ('2026-10-18', 64, 2, 3, 5, 8, 4, 96.88, 26.56, 'Batch 5:30 AM completed. High response on 482 visa sponsorship outreach.'),
    ('2026-10-17', 58, 1, 2, 4, 6, 5, 98.28, 25.86, 'Automotive & Heavy Equipment outreach wave.'),
    ('2026-10-16', 60, 3, 4, 6, 7, 3, 95.00, 26.67, 'Healthcare & Aged Care facility HR directors focus.'),
    ('2026-10-15', 52, 2, 2, 3, 5, 6, 96.15, 26.92, 'Follow-up wave 1 initiated.'),
    ('2026-10-14', 55, 1, 3, 5, 9, 2, 98.18, 29.09, 'Peak engagement day for NSW regional clinics.')
ON CONFLICT (summary_date) DO NOTHING;

-- 12. Seed Campaign Leads (Raw Data Tab representation)
INSERT INTO public.email_campaign_leads (
    row_number, email, company, contact_name, role, status, main_sent_date, followup_sent_date, responded_date, reply_type, reply_snippet, lead_class, lead_reason, industry, state
) VALUES
    (1, 'j.smith@ausmininglogistics.com.au', 'AusMining Logistics Group', 'Jonathan Smith', 'Fleet HR Director', 'Responded', '2026-10-17 05:31:00+00', NULL, '2026-10-18 09:14:00+00', 'Hot', 'Yes we are desperately looking for 4 diesel fitters for our Pilbara site. Do you have CVs ready for 482 visa sponsorship?', 'Hot', 'Prospect asked for immediate CVs for 482 visa sponsorship and requested a proposal call.', 'Heavy Vehicle & Mining', 'WA'),
    (2, 'sarah.jenkins@sydneyhealthcare.com.au', 'St Luke Healthcare Network', 'Sarah Jenkins', 'People & Culture Manager', 'Responded', '2026-10-16 05:32:00+00', NULL, '2026-10-17 14:22:00+00', 'Hot', 'Hi Maria, yes we currently have 6 clinical specialist vacancies and are keen to explore overseas sponsorship. Can you call me at 0418 554 921 tomorrow at 10 AM?', 'Hot', 'Provided mobile number and requested callback regarding 6 clinical sponsorship roles.', 'Healthcare & Hospitals', 'NSW'),
    (3, 'mark.taylor@melbournetrucks.com.au', 'Melbourne Commercial Trucks & Scania', 'Mark Taylor', 'Operations Director', 'Responded', '2026-10-15 05:30:00+00', '2026-10-18 05:30:00+00', '2026-10-18 11:45:00+00', 'Warm', 'Thanks Maria. We manage some in-house, but what are your fee structures for nomination and lodgement?', 'Warm', 'Requested fee structure and pricing for visa nomination and lodgement.', 'Commercial Automotive', 'VIC'),
    (4, 'david.wilson@brisbaneagedcare.org.au', 'Sunshine Coast Aged Care Trust', 'David Wilson', 'Facility Director', 'Responded', '2026-10-16 05:34:00+00', NULL, '2026-10-17 16:05:00+00', 'Warm', 'We might be interested for our next intake in January. Please send through your corporate capabilities brochure.', 'Warm', 'Requested corporate brochure for upcoming January international hiring intake.', 'Aged Care & Clinical', 'QLD'),
    (5, 'hrmanager@perthindustrials.com.au', 'Perth Industrial Fabrications', 'Karen Howard', 'HR Coordinator', 'Responded', '2026-10-17 05:33:00+00', NULL, '2026-10-18 07:12:00+00', 'Cold', 'Not interested at this time. We have an existing migration agent handling our 482 visas.', 'Cold', 'Expressed no current need and confirmed existing migration agent agreement.', 'Engineering & Fabrication', 'WA'),
    (6, 'hr@adelaidedentalgroup.com.au', 'Adelaide Regional Dental Clinic', 'Robert Chang', 'Practice Principal', 'Auto Reply', '2026-10-18 05:30:00+00', NULL, '2026-10-18 05:31:00+00', 'Auto Reply', 'I am currently out of the clinic attending the ADA Conference until Monday Oct 20.', 'Neutral', 'Out of office automated responder.', 'Healthcare', 'SA'),
    (7, 'info@outbackhaulage.com.au', 'Outback Heavy Haulage Pty Ltd', 'Fleet Manager', 'Fleet Manager', 'Bounced', '2026-10-18 05:30:00+00', NULL, '2026-10-18 05:30:30+00', 'Bounce', '550 5.1.1 The email account that you tried to reach does not exist.', 'Bounced', 'Permanent 550 Mailbox does not exist bounce.', 'Logistics & Haulage', 'NT')
ON CONFLICT (email) DO NOTHING;

-- 13. Seed Messages (Full Outlook message threads)
INSERT INTO public.email_messages (
    thread_id, direction, folder, sender_email, sender_name, recipient_email, recipient_name, subject, body_html, body_text, lead_class, lead_reason, company, contact_name, is_read, date
) VALUES
    -- Thread 1: Hot Lead AusMining Logistics (Inbound Reply)
    ('thread_ausmining_01', 'inbound', 'inbox', 'j.smith@ausmininglogistics.com.au', 'Jonathan Smith', 'maria@orbitmigrationadvisory.com', 'Maria', 'Re: Employer Sponsorship Support | AusMining Logistics Group', 
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;color:#201f1e;line-height:1.5;">
    <p>Hi Maria,</p>
    <p>Thanks for getting in touch. The timing is actually quite good for us.</p>
    <p>We are currently facing severe technician shortages across our Western Australia operations. Specifically, we are looking for <strong>4 heavy diesel mechanics / technicians</strong> with experience on Caterpillar and Komatsu equipment.</p>
    <p>Do you currently have vetted candidates ready for immediate employer sponsorship under subclass 482? Also, what is your standard timeline from candidate interview to onshore visa grant?</p>
    <p>Looking forward to your reply.</p>
    <p>Best regards,<br><strong>Jonathan Smith</strong><br>Fleet HR Director | AusMining Logistics Group<br>Mobile: +61 419 883 104<br>Perth, WA</p>
    </div>',
    'Hi Maria, Thanks for getting in touch. The timing is actually quite good for us. We are looking for 4 heavy diesel mechanics for 482 visa sponsorship...',
    'Hot', 'Prospect asked for immediate CVs for 482 visa sponsorship and requested a proposal call.', 'AusMining Logistics Group', 'Jonathan Smith', false, '2026-10-18 09:14:00+00'),

    -- Thread 1: Sent Outreach by Maria (Sent folder)
    ('thread_ausmining_01', 'outbound', 'sent', 'maria@orbitmigrationadvisory.com', 'Maria | Orbit Migration Advisory', 'j.smith@ausmininglogistics.com.au', 'Jonathan Smith', 'Employer Sponsorship Support | AusMining Logistics Group',
    '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
    <p>Hi Jonathan,</p>
    <p>I’m reaching out from Orbit Migration Advisory to introduce our support for Australian employers managing international recruitment and employer-sponsored visa pathways.</p>
    <p>We help employers navigate the process from overseas candidate selection and recruitment through to sponsorship, visa applications and ongoing migration requirements.</p>
    <p>For heavy equipment and logistics organisations managing workforce shortages, having the right recruitment and migration support can help reduce administrative pressure on HR teams and make international hiring easier to manage.</p>
    <p>Is AusMining Logistics Group currently recruiting internationally or considering employer sponsorship to fill hard-to-fill technical roles?</p>
    <p>If so, I’d welcome a brief conversation to understand your workforce requirements and explore whether we could assist.</p>
    <p style="margin-bottom:2px;">Kind regards,<br>Maria | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
    <p style="margin-top:0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
    <p style="font-size:11px;color:#777;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory.</p>
    </div>',
    'Hi Jonathan, I’m reaching out from Orbit Migration Advisory to introduce our support for Australian employers managing international recruitment...',
    'Neutral', 'Main outreach email sent via daily 5:30 AM batch.', 'AusMining Logistics Group', 'Jonathan Smith', true, '2026-10-17 05:31:00+00'),

    -- Thread 2: Hot Lead St Luke Healthcare (Inbound Reply)
    ('thread_st_luke_02', 'inbound', 'inbox', 'sarah.jenkins@sydneyhealthcare.com.au', 'Sarah Jenkins', 'maria@orbitmigrationadvisory.com', 'Maria', 'Re: Employer Sponsorship Support | St Luke Healthcare Network',
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;color:#201f1e;line-height:1.5;">
    <p>Dear Maria,</p>
    <p>Thank you for reaching out. We are indeed planning our international nurse and clinical specialist intake for Q1 2027.</p>
    <p>Our executive team is reviewing agency proposals this week. We have roughly 6 positions we cannot fill locally across regional Sydney and Wollongong.</p>
    <p>Could you give me a call tomorrow at <strong>10:00 AM Sydney time (AEDT)</strong> on <strong>0418 554 921</strong> so we can discuss terms, your registered migration agents, and vetting procedures?</p>
    <p>Kind regards,<br><strong>Sarah Jenkins</strong><br>People & Culture Manager<br>St Luke Healthcare Network</p>
    </div>',
    'Dear Maria, Thank you for reaching out. We have roughly 6 positions we cannot fill locally. Could you give me a call tomorrow at 10:00 AM on 0418 554 921?',
    'Hot', 'Provided mobile number and requested callback regarding 6 clinical sponsorship roles.', 'St Luke Healthcare Network', 'Sarah Jenkins', false, '2026-10-17 14:22:00+00'),

    -- Thread 3: Warm Lead Melbourne Commercial Trucks (Inbound Reply)
    ('thread_melb_trucks_03', 'inbound', 'inbox', 'mark.taylor@melbournetrucks.com.au', 'Mark Taylor', 'maria@orbitmigrationadvisory.com', 'Maria', 'Re: Managing migration requirements at Melbourne Commercial Trucks & Scania',
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;color:#201f1e;line-height:1.5;">
    <p>Hello Maria,</p>
    <p>We saw your follow-up email. We do sponsor some Scania technicians, but our legal fees are getting quite high with our current Melbourne CBD firm.</p>
    <p>Could you email over a fee schedule for Standard Business Sponsorship (SBS) renewal, Nomination, and Subclass 482 visa lodgement? If your fees are competitive, we would be open to transferring our pending pipeline.</p>
    <p>Regards,<br><strong>Mark Taylor</strong><br>Operations Director</p>
    </div>',
    'Hello Maria, We do sponsor some Scania technicians. Could you email over a fee schedule for SBS renewal and 482 visa lodgement?',
    'Warm', 'Requested fee structure and pricing for visa nomination and lodgement.', 'Melbourne Commercial Trucks & Scania', 'Mark Taylor', true, '2026-10-18 11:45:00+00'),

    -- Thread 4: Auto-Reply (Out of office)
    ('thread_auto_adelaide_04', 'inbound', 'auto_reply', 'hr@adelaidedentalgroup.com.au', 'Robert Chang', 'maria@orbitmigrationadvisory.com', 'Maria', 'Automatic reply: Employer Sponsorship Support | Adelaide Regional Dental Clinic',
    '<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;color:#201f1e;line-height:1.5;">
    <p>Thank you for contacting Adelaide Regional Dental Clinic.</p>
    <p>I am currently out of the office attending the ADA Annual Conference in Melbourne and will have intermittent access to emails until Monday, 20 October 2026.</p>
    <p>For urgent administrative inquiries, please contact our clinic reception at reception@adelaidedentalgroup.com.au.</p>
    </div>',
    'Thank you for contacting Adelaide Regional Dental Clinic. I am currently out of the office attending the ADA Annual Conference...',
    'Auto Reply', 'Out of office automated responder.', 'Adelaide Regional Dental Clinic', 'Robert Chang', true, '2026-10-18 05:31:00+00'),

    -- Thread 5: Bounced Delivery Notice
    ('thread_bounce_outback_05', 'inbound', 'bounced', 'mailer-daemon@hostinger.com', 'Mail Delivery System', 'maria@orbitmigrationadvisory.com', 'Maria', 'Undelivered Mail Returned to Sender: info@outbackhaulage.com.au',
    '<div style="font-family:monospace;font-size:12px;color:#c00;line-height:1.4;">
    <p><strong>This is the mail system at host imap.hostinger.com.</strong></p>
    <p>I am sorry to have to inform you that your message could not be delivered to one or more recipients. It is attached below.</p>
    <p>&lt;info@outbackhaulage.com.au&gt;: host mail.outbackhaulage.com.au[103.224.212.18] said: 550 5.1.1 &lt;info@outbackhaulage.com.au&gt;: Recipient address rejected: User unknown in virtual mailbox table.</p>
    </div>',
    'Undelivered Mail Returned to Sender: info@outbackhaulage.com.au 550 5.1.1 Recipient address rejected: User unknown',
    'Bounced', 'Permanent 550 Mailbox does not exist bounce.', 'Outback Heavy Haulage Pty Ltd', 'Fleet Manager', true, '2026-10-18 05:30:30+00'),

    -- Thread 6: Sent Response by Maria
    ('thread_ausmining_01', 'outbound', 'sent', 'maria@orbitmigrationadvisory.com', 'Maria | Orbit Migration Advisory', 'j.smith@ausmininglogistics.com.au', 'Jonathan Smith', 'Re: Employer Sponsorship Support | AusMining Logistics Group',
    '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
    <p>Dear Jonathan,</p>
    <p>Thank you for the prompt response! That fits our core expertise perfectly.</p>
    <p>We currently have <strong>6 trade-qualified Diesel Fitters</strong> with verified Caterpillar & Komatsu equipment background whose English assessments and skills qualifications are already verified for the Subclass 482 Medium-Term stream.</p>
    <p>I have prepared their profile summaries and our standard migration timeline breakdown (typically 4–6 weeks for nomination & visa grant under priority processing). Would you have 15 minutes today at 2:00 PM WA time for a quick introductory video call?</p>
    <p style="margin-bottom:2px;">Warm regards,<br>Maria | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
    <p style="margin-top:0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
    </div>',
    'Dear Jonathan, Thank you for the prompt response! We currently have 6 trade-qualified Diesel Fitters ready for Subclass 482...',
    'Hot', 'Maria sent follow-up proposing 2 PM WA call with candidate profiles.', 'AusMining Logistics Group', 'Jonathan Smith', true, '2026-10-18 10:30:00+00');

-- 14. Output Success Notice
SELECT 'Orbit AU Email Marketing & Outlook Supabase Schema successfully deployed!' AS deployment_status;
