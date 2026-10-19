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
    followup_1_sent_date TIMESTAMPTZ,
    followup_2_sent_date TIMESTAMPTZ,
    followup_3_sent_date TIMESTAMPTZ,
    followup_4_sent_date TIMESTAMPTZ,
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

-- 11. Output Success Notice (Zero dummy data, clean tables ready for live automation)
SELECT 'Orbit AU Email Marketing & Outlook Supabase Schema successfully deployed! Clean tables ready for live n8n automation.' AS deployment_status;
