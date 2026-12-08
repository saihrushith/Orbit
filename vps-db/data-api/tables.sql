-- Tables the dashboard and the WhatsApp / email workflows used to keep in Supabase, recreated in Orbit DB.
-- Applied 23 Oct 2026 (data copied from Supabase by a one-off workflow). Safe to run again.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS public.app_settings (key varchar(80) PRIMARY KEY, value text NOT NULL, description text, updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.conversations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone varchar(30) NOT NULL UNIQUE,
 business_phone_number_id varchar(50) DEFAULT '1332437583293252', business_phone_label varchar(60) DEFAULT 'Main (+61 420 746 737)',
 name varchar(120), email varchar(160), profession varchar(100), registration_status varchar(100), registration_eta varchar(100),
 english_test_type varchar(50), english_scores jsonb DEFAULT '{}'::jsonb, english_eta varchar(100), relocation_preference varchar(100),
 lead_status varchar(20) DEFAULT 'warm' CHECK (lead_status IN ('hot','warm','cold')), lead_source varchar(100) DEFAULT 'Organic/Direct', campaign varchar(150),
 ai_qualification varchar(80) DEFAULT 'Under Review', human_handover_required bool DEFAULT false, recruiter_notes text DEFAULT '',
 outcome varchar(100) DEFAULT 'In progress', alternate_email varchar(160) DEFAULT 'mkleads@gmail.com', region varchar(100) DEFAULT 'Australia',
 position varchar(120), ats_references varchar(100) DEFAULT 'Marketing Leads', ats_status varchar(60) DEFAULT 'Sourced', screening_date varchar(80),
 candidate_followup_date varchar(40), latest_comments text DEFAULT '', new_comments text DEFAULT '', salesforce_id varchar(60),
 current_country varchar(100), current_city varchar(100), qualification varchar(150), experience_years varchar(60), skills_assessment varchar(100),
 current_visa varchar(100), visa_expiry varchar(50), meeting_time_melbourne varchar(100), custom_fields jsonb DEFAULT '{}'::jsonb,
 last_message text DEFAULT '', last_message_at timestamptz DEFAULT now(), unread_count int4 DEFAULT 0, created_at timestamptz DEFAULT now(),
 updated_at timestamptz DEFAULT now(), last_inbound_at timestamptz, auto_followup_count int4 NOT NULL DEFAULT 0, last_auto_followup_at timestamptz);
CREATE TABLE IF NOT EXISTS public.messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
 business_phone_number_id varchar(50), sender_phone varchar(30) NOT NULL,
 sender_type varchar(20) NOT NULL CHECK (sender_type IN ('candidate','ai','human','internal_note')), sender_name varchar(120), body text NOT NULL,
 message_id varchar(120), status varchar(20) DEFAULT 'delivered' CHECK (status IN ('sent','delivered','read','failed','internal')), created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.email_account_config (
 id varchar(50) PRIMARY KEY DEFAULT 'hostinger_maria', email varchar(255) NOT NULL DEFAULT 'maria@orbitmigrationadvisory.com',
 display_name varchar(150) DEFAULT 'Maria • Orbit Migration Advisory', company_name varchar(150) DEFAULT 'Orbit Migration Advisory Pty Ltd - Australia',
 imap_server varchar(150) DEFAULT 'imap.hostinger.com', imap_port int4 DEFAULT 993, imap_encryption varchar(20) DEFAULT 'SSL/TLS',
 smtp_server varchar(150) DEFAULT 'smtp.hostinger.com', smtp_port int4 DEFAULT 465, smtp_encryption varchar(20) DEFAULT 'SSL/TLS', smtp_auth_required bool DEFAULT true,
 status varchar(50) DEFAULT 'Connected', daily_quota int4 DEFAULT 500, daily_sent_count int4 DEFAULT 64, last_sync_at timestamptz DEFAULT now(),
 created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.email_campaign_leads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), row_number int4, email varchar(255) NOT NULL UNIQUE, company varchar(255), contact_name varchar(255), role varchar(150),
 status varchar(50) DEFAULT 'Ready' CHECK (status IN ('Ready','Main Sent','Follow Up Sent','Responded','Bounced','Auto Reply','Invalid','Do Not Contact','Opt-Out')),
 main_sent_date timestamptz, followup_sent_date timestamptz, responded_date timestamptz, reply_type varchar(50), reply_snippet text, auto_reply_date timestamptz, bounce_date timestamptz,
 lead_class varchar(30) DEFAULT 'Neutral' CHECK (lead_class IN ('Hot','Warm','Cold','Neutral')), lead_reason text,
 assigned_to varchar(255) DEFAULT 'maria@orbitmigrationadvisory.com', industry varchar(100) DEFAULT 'Healthcare & Aged Care', state varchar(50) DEFAULT 'NSW',
 created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.email_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), thread_id varchar(150) NOT NULL, lead_id uuid REFERENCES public.email_campaign_leads(id) ON DELETE SET NULL,
 direction varchar(20) NOT NULL CHECK (direction IN ('inbound','outbound')),
 folder varchar(30) NOT NULL DEFAULT 'inbox' CHECK (folder IN ('inbox','sent','drafts','bounced','auto_reply','trash')),
 sender_email varchar(255) NOT NULL, sender_name varchar(255), recipient_email varchar(255) NOT NULL, recipient_name varchar(255), subject varchar(500) NOT NULL,
 body_html text, body_text text, lead_class varchar(30) DEFAULT 'Neutral' CHECK (lead_class IN ('Hot','Warm','Cold','Bounced','Auto Reply','Neutral','Do Not Contact')),
 lead_reason text, company varchar(255), contact_name varchar(255), is_read bool DEFAULT false, is_flagged bool DEFAULT false, message_id varchar(255), in_reply_to varchar(255),
 headers jsonb DEFAULT '{}'::jsonb, date timestamptz DEFAULT now(), created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.email_daily_summaries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), summary_date date NOT NULL UNIQUE, total_sent int4 DEFAULT 0, bounced int4 DEFAULT 0, automated_reply int4 DEFAULT 0,
 hot int4 DEFAULT 0, warm int4 DEFAULT 0, cold int4 DEFAULT 0, delivery_rate numeric DEFAULT 0, response_rate numeric DEFAULT 0, notes text,
 created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.team_members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, name text NOT NULL,
 role text NOT NULL DEFAULT 'sales' CHECK (role IN ('admin','sales','email_lead','ats','salesforce_only','custom')),
 branch text NOT NULL DEFAULT 'recruitment' CHECK (branch IN ('recruitment','migration','email_marketing','ats')),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended')), is_active bool NOT NULL DEFAULT false,
 approved_at timestamptz, approved_by text, last_active_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), password_hash text);
CREATE UNIQUE INDEX IF NOT EXISTS email_messages_message_id_uniq ON public.email_messages (message_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_phone ON public.messages (sender_phone);
CREATE INDEX IF NOT EXISTS idx_conversations_last_inbound_at ON public.conversations (last_inbound_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON public.conversations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message_at ON public.conversations (last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_lead_status ON public.conversations (lead_status);
CREATE INDEX IF NOT EXISTS idx_conversations_ats_status ON public.conversations (ats_status);
CREATE INDEX IF NOT EXISTS idx_conversations_biz_phone ON public.conversations (business_phone_number_id);
CREATE INDEX IF NOT EXISTS idx_email_leads_status ON public.email_campaign_leads (status);
CREATE INDEX IF NOT EXISTS idx_email_leads_class ON public.email_campaign_leads (lead_class);
CREATE INDEX IF NOT EXISTS idx_email_msg_thread ON public.email_messages (thread_id);
CREATE INDEX IF NOT EXISTS idx_email_msg_folder ON public.email_messages (folder);
CREATE INDEX IF NOT EXISTS idx_email_msg_lead_class ON public.email_messages (lead_class);
CREATE INDEX IF NOT EXISTS idx_email_msg_date ON public.email_messages (date DESC);
CREATE INDEX IF NOT EXISTS idx_email_msg_sender ON public.email_messages (sender_email);
CREATE INDEX IF NOT EXISTS idx_email_msg_recipient ON public.email_messages (recipient_email);

-- Every click on a phone number's copy button in the ATS sheet (admins see the time to the next Latest Comments edit).
CREATE TABLE IF NOT EXISTS public.ats_phone_copies (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),
 table_name text NOT NULL, row_id bigint NOT NULL, phone text, user_id text, user_email text, user_name text);
CREATE INDEX IF NOT EXISTS idx_ats_phone_copies_row ON public.ats_phone_copies (table_name, row_id, at DESC);

-- Each person's named filters per dashboard screen (api/saved-filters.js only ever reads and writes the signed-in person's rows).
CREATE TABLE IF NOT EXISTS public.saved_filters (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id text NOT NULL, scope text NOT NULL,
 name text NOT NULL, value jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id, scope, name));
