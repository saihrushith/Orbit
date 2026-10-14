-- ============================================================================
-- ORBIT AU WHATSAPP COMMAND CENTER & LEAD CRM
-- Complete Supabase Database Schema, Indexes, Triggers, Realtime & Seed Data
-- ============================================================================

-- 1. Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Drop existing tables if re-running (CASCADE handles child foreign keys)
DROP TABLE IF EXISTS public.messages CASCADE;
DROP TABLE IF EXISTS public.conversations CASCADE;
DROP TABLE IF EXISTS public.app_settings CASCADE;

-- 3. Create Conversations Table
CREATE TABLE public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone VARCHAR(30) UNIQUE NOT NULL,
    business_phone_number_id VARCHAR(50) DEFAULT '1332437583293252',
    business_phone_label VARCHAR(60) DEFAULT 'Main (+61 420 746 737)',
    name VARCHAR(120),
    email VARCHAR(160),
    profession VARCHAR(100),
    registration_status VARCHAR(100),
    registration_eta VARCHAR(100),
    english_test_type VARCHAR(50),
    english_scores JSONB DEFAULT '{}'::jsonb,
    english_eta VARCHAR(100),
    relocation_preference VARCHAR(100),
    lead_status VARCHAR(20) DEFAULT 'warm' CHECK (lead_status IN ('hot', 'warm', 'cold')),
    lead_source VARCHAR(100) DEFAULT 'Organic/Direct',
    campaign VARCHAR(150),
    ai_qualification VARCHAR(80) DEFAULT 'Under Review',
    human_handover_required BOOLEAN DEFAULT false,
    recruiter_notes TEXT DEFAULT '',
    outcome VARCHAR(100) DEFAULT 'In progress',
    -- ATS & Salesforce Integration Fields (matching Google Sheets & Salesforce)
    alternate_email VARCHAR(160) DEFAULT 'mkleads@gmail.com',
    region VARCHAR(100) DEFAULT 'Australia',
    position VARCHAR(120),
    ats_references VARCHAR(100) DEFAULT 'Marketing Leads',
    ats_status VARCHAR(60) DEFAULT 'Sourced',
    screening_date VARCHAR(80),
    candidate_followup_date VARCHAR(40),
    latest_comments TEXT DEFAULT '',
    new_comments TEXT DEFAULT '',
    salesforce_id VARCHAR(60),
    current_country VARCHAR(100),
    current_city VARCHAR(100),
    qualification VARCHAR(150),
    experience_years VARCHAR(60),
    skills_assessment VARCHAR(100),
    current_visa VARCHAR(100),
    visa_expiry VARCHAR(50),
    meeting_time_melbourne VARCHAR(100),
    -- Sales Team Round-Robin Allocation Fields
    assigned_to_user_id VARCHAR(80),
    assigned_to_name VARCHAR(120),
    assigned_to_email VARCHAR(160),
    assigned_branch VARCHAR(40) DEFAULT 'recruitment',
    assigned_at TIMESTAMPTZ,
    custom_fields JSONB DEFAULT '{}'::jsonb,
    last_message TEXT DEFAULT '',
    last_message_at TIMESTAMPTZ DEFAULT NOW(),
    unread_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safe migration columns if conversations table already exists
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS alternate_email VARCHAR(160) DEFAULT 'mkleads@gmail.com';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS region VARCHAR(100) DEFAULT 'Australia';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS position VARCHAR(120);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS ats_references VARCHAR(100) DEFAULT 'Marketing Leads';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS ats_status VARCHAR(60) DEFAULT 'Sourced';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS screening_date VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS candidate_followup_date VARCHAR(40);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS latest_comments TEXT DEFAULT '';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS new_comments TEXT DEFAULT '';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS salesforce_id VARCHAR(60);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS current_country VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS current_city VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS qualification VARCHAR(150);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS experience_years VARCHAR(60);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS skills_assessment VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS current_visa VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS visa_expiry VARCHAR(50);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS meeting_time_melbourne VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assigned_to_user_id VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assigned_to_name VARCHAR(120);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assigned_to_email VARCHAR(160);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assigned_branch VARCHAR(40) DEFAULT 'recruitment';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS custom_fields JSONB DEFAULT '{}'::jsonb;

-- Indexes for fast lookup by phone number and sort by last activity & creation date
CREATE INDEX IF NOT EXISTS idx_conversations_phone ON public.conversations(phone);
CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON public.conversations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_last_message_at ON public.conversations(last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_lead_status ON public.conversations(lead_status);
CREATE INDEX IF NOT EXISTS idx_conversations_ats_status ON public.conversations(ats_status);
CREATE INDEX IF NOT EXISTS idx_conversations_biz_phone ON public.conversations(business_phone_number_id);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned_rep ON public.conversations(assigned_to_user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_branch ON public.conversations(assigned_branch);

-- 4. Create Messages Table
CREATE TABLE public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE,
    business_phone_number_id VARCHAR(50),
    sender_phone VARCHAR(30) NOT NULL,
    sender_type VARCHAR(20) NOT NULL CHECK (sender_type IN ('candidate', 'ai', 'human')),
    sender_name VARCHAR(120),
    body TEXT NOT NULL,
    message_id VARCHAR(120), -- Meta WhatsApp message ID (wamid.HBg...)
    status VARCHAR(20) DEFAULT 'delivered' CHECK (status IN ('sent', 'delivered', 'read', 'failed')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast retrieval of message history per conversation
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender_phone ON public.messages(sender_phone);

-- 5. Auto-Link Trigger: If conversation_id is missing, automatically find or create it by phone!
CREATE OR REPLACE FUNCTION public.auto_link_message_conversation()
RETURNS TRIGGER AS $$
DECLARE
    v_conv_id UUID;
BEGIN
    IF NEW.conversation_id IS NULL THEN
        SELECT id INTO v_conv_id FROM public.conversations WHERE phone = NEW.sender_phone LIMIT 1;
        
        IF v_conv_id IS NULL THEN
            INSERT INTO public.conversations (
                phone, 
                name, 
                business_phone_number_id,
                business_phone_label,
                last_message, 
                last_message_at
            ) VALUES (
                NEW.sender_phone, 
                COALESCE(NEW.sender_name, '+' || NEW.sender_phone),
                COALESCE(NEW.business_phone_number_id, '1332437583293252'),
                CASE 
                    WHEN NEW.business_phone_number_id = '1326541553874195' THEN 'Second (+61 424 035 081)'
                    ELSE 'Main (+61 420 746 737)'
                END,
                NEW.body, 
                COALESCE(NEW.created_at, NOW())
            ) RETURNING id INTO v_conv_id;
        END IF;
        
        NEW.conversation_id := v_conv_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_link_message_conversation ON public.messages;
CREATE TRIGGER trg_auto_link_message_conversation
BEFORE INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.auto_link_message_conversation();

-- 6. Trigger to automatically update Conversation last_message and last_message_at
CREATE OR REPLACE FUNCTION public.sync_conversation_last_message()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.conversations
    SET 
        last_message = NEW.body,
        last_message_at = NEW.created_at,
        updated_at = NOW(),
        business_phone_number_id = COALESCE(NEW.business_phone_number_id, business_phone_number_id),
        business_phone_label = CASE 
            WHEN COALESCE(NEW.business_phone_number_id, business_phone_number_id) = '1326541553874195' THEN 'Second (+61 424 035 081)'
            ELSE 'Main (+61 420 746 737)'
        END,
        unread_count = CASE 
            WHEN NEW.sender_type = 'candidate' THEN unread_count + 1 
            ELSE unread_count 
        END
    WHERE id = NEW.conversation_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_conversation_last_message ON public.messages;
CREATE TRIGGER trg_sync_conversation_last_message
AFTER INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.sync_conversation_last_message();

-- 7. Create App Settings Table (for team credentials, webhook URLs, and config)
CREATE TABLE IF NOT EXISTS public.app_settings (
    key VARCHAR(80) PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert Default Master Team Credentials and config
INSERT INTO public.app_settings (key, value, description) VALUES
    ('master_password', 'orbit2026', 'Master access passcode for Orbit AU WhatsApp Dashboard'),
    ('team_name', 'Orbit AU Recruitment Team', 'Display name for team in dashboard'),
    ('whatsapp_phone_number_id', '1332437583293252', 'Meta WhatsApp Line 1 Phone Number ID'),
    ('whatsapp_phone_number_id_2', '1326541553874195', 'Meta WhatsApp Line 2 Phone Number ID'),
    ('whatsapp_access_token', '', 'Meta WhatsApp Permanent System User Access Token')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

-- 8. Explicit Permissions Grant to anon & authenticated roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

-- 9. Enable Row Level Security (RLS) & Grant Policies
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Allow anon and authenticated roles full read, insert, update, delete
CREATE POLICY "Allow public read access to conversations" ON public.conversations FOR SELECT TO anon, authenticated, service_role USING (true);
CREATE POLICY "Allow public insert to conversations" ON public.conversations FOR INSERT TO anon, authenticated, service_role WITH CHECK (true);
CREATE POLICY "Allow public update to conversations" ON public.conversations FOR UPDATE TO anon, authenticated, service_role USING (true);
CREATE POLICY "Allow public delete to conversations" ON public.conversations FOR DELETE TO anon, authenticated, service_role USING (true);

CREATE POLICY "Allow public read access to messages" ON public.messages FOR SELECT TO anon, authenticated, service_role USING (true);
CREATE POLICY "Allow public insert to messages" ON public.messages FOR INSERT TO anon, authenticated, service_role WITH CHECK (true);
CREATE POLICY "Allow public update to messages" ON public.messages FOR UPDATE TO anon, authenticated, service_role USING (true);
CREATE POLICY "Allow public delete to messages" ON public.messages FOR DELETE TO anon, authenticated, service_role USING (true);

CREATE POLICY "Allow public read access to app_settings" ON public.app_settings FOR SELECT TO anon, authenticated, service_role USING (true);
CREATE POLICY "Allow public update to app_settings" ON public.app_settings FOR UPDATE TO anon, authenticated, service_role USING (true);

-- 8. Enable Realtime Publications (Enables instant push to frontend)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'conversations'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;
END $$;

-- 9. Realistic Initial Seed Data (Modeled on Orbit AU Recruitment & WhatsApp workflow)
DO $$
DECLARE
    c1_id UUID := gen_random_uuid();
    c2_id UUID := gen_random_uuid();
    c3_id UUID := gen_random_uuid();
    c4_id UUID := gen_random_uuid();
    c5_id UUID := gen_random_uuid();
    c6_id UUID := gen_random_uuid();
BEGIN
    -- Conversation 1: Dr. Priya Sharma (Hot Lead - Occupational Therapist)
    INSERT INTO public.conversations (
        id, phone, name, email, profession, registration_status, registration_eta, 
        english_test_type, english_scores, relocation_preference, lead_status, 
        lead_source, campaign, ai_qualification, human_handover_required, 
        recruiter_notes, outcome, last_message, last_message_at, unread_count
    ) VALUES (
        c1_id, '61424035081', 'Dr. Priya Sharma', 'priya.sharma@healthmail.com',
        'Occupational Therapist', 'Already registered', 'Completed',
        'OET', '{"reading": "A", "writing": "B", "speaking": "A", "listening": "A"}'::jsonb,
        'Open to anywhere', 'hot', 'Meta/WhatsApp Ads', 'Healthcare Australia Outreach',
        'Highly Qualified', false, 'Candidate holds OTC assessment and AHPRA registration. Ready for immediate hospital sponsorship interview.',
        'Completed - Needs consultant review', 'Thanks, Priya! 🙏 Our recruitment team will go through your details and be in touch soon.',
        NOW() - INTERVAL '12 minutes', 0
    );

    INSERT INTO public.messages (conversation_id, sender_phone, sender_type, sender_name, body, created_at) VALUES
    (c1_id, '61424035081', 'candidate', 'Priya', 'Hi! I saw your post regarding Occupational Therapist roles in Australia.', NOW() - INTERVAL '25 minutes'),
    (c1_id, '61424035081', 'ai', 'Shelly Rose', 'Hi! 👋 Shelly here from Orbit AU. We help healthcare professionals find roles in Australia. Which best describes you?' || E'\n' || '1. Occupational Therapist' || E'\n' || '2. Speech Pathologist' || E'\n' || '3. Sonographer' || E'\n' || 'Or just type your profession if it isn''t listed.', NOW() - INTERVAL '24 minutes'),
    (c1_id, '61424035081', 'candidate', 'Priya', '1. Occupational Therapist', NOW() - INTERVAL '22 minutes'),
    (c1_id, '61424035081', 'ai', 'Shelly Rose', 'Thanks, Occupational Therapist.' || E'\n\n' || 'Have you started your OTC (Occupational Therapy Council) skills assessment yet?' || E'\n' || '1. Completed' || E'\n' || '2. In progress' || E'\n' || '3. Not started' || E'\n' || '4. Not sure', NOW() - INTERVAL '21 minutes'),
    (c1_id, '61424035081', 'candidate', 'Priya', 'Completed! Already have Ahpra registration as well.', NOW() - INTERVAL '19 minutes'),
    (c1_id, '61424035081', 'ai', 'Shelly Rose', 'That''s a good head start.' || E'\n\n' || 'Have you taken an English test yet?' || E'\n' || '1. IELTS' || E'\n' || '2. OET' || E'\n' || '3. PTE' || E'\n' || '4. Another test' || E'\n' || '5. Not yet', NOW() - INTERVAL '18 minutes'),
    (c1_id, '61424035081', 'candidate', 'Priya', 'Yes, OET with straight As in Reading, Speaking, Listening and B in Writing.', NOW() - INTERVAL '16 minutes'),
    (c1_id, '61424035081', 'ai', 'Shelly Rose', 'Great.' || E'\n\n' || 'Could I get your full name? It helps our consultant know who they''re speaking with.', NOW() - INTERVAL '15 minutes'),
    (c1_id, '61424035081', 'candidate', 'Priya', 'Dr. Priya Sharma, email is priya.sharma@healthmail.com', NOW() - INTERVAL '13 minutes'),
    (c1_id, '61424035081', 'ai', 'Shelly Rose', 'Thanks, Priya! 🙏 Our recruitment team will go through your details and be in touch soon.', NOW() - INTERVAL '12 minutes');

    -- Conversation 2: Nitish Annaya (Warm Lead - Speech Pathologist)
    INSERT INTO public.conversations (
        id, phone, name, email, profession, registration_status, registration_eta, 
        english_test_type, english_scores, relocation_preference, lead_status, 
        lead_source, campaign, ai_qualification, human_handover_required, 
        recruiter_notes, outcome, last_message, last_message_at, unread_count
    ) VALUES (
        c2_id, '919876543210', 'Nitish Annaya', 'nitish.annaya@gmail.com',
        'Speech Pathologist', 'Application in progress', 'December 2026',
        'PTE', '{"reading": "74", "writing": "72", "speaking": "78", "listening": "75"}'::jsonb,
        'Preferred location', 'warm', 'Organic/Direct', '',
        'Under Review', false, 'SPA assessment submitted last month. Waiting for final outcome.',
        'In progress', 'What is your English level? Completed PTE with 76 overall band.',
        NOW() - INTERVAL '45 minutes', 1
    );

    INSERT INTO public.messages (conversation_id, sender_phone, sender_type, sender_name, body, created_at) VALUES
    (c2_id, '919876543210', 'candidate', 'Nitish Annaya', 'Hello Shelly, inquiring about Speech Pathology openings in Sydney or Melbourne.', NOW() - INTERVAL '1 hour'),
    (c2_id, '919876543210', 'ai', 'Shelly Rose', 'Hi! 👋 Shelly here from Orbit AU. Have you started your Speech Pathology Australia (SPA) skills assessment yet?' || E'\n' || '1. Completed' || E'\n' || '2. In progress' || E'\n' || '3. Not started' || E'\n' || '4. Not sure', NOW() - INTERVAL '55 minutes'),
    (c2_id, '919876543210', 'candidate', 'Nitish Annaya', '2. In progress, expecting result around December.', NOW() - INTERVAL '50 minutes'),
    (c2_id, '919876543210', 'ai', 'Shelly Rose', 'Good, glad it''s underway. Have you taken an English test yet?' || E'\n' || '1. IELTS' || E'\n' || '2. OET' || E'\n' || '3. PTE' || E'\n' || '4. Another test' || E'\n' || '5. Not yet', NOW() - INTERVAL '48 minutes'),
    (c2_id, '919876543210', 'candidate', 'Nitish Annaya', 'What is your English level? Completed PTE with 76 overall band.', NOW() - INTERVAL '45 minutes');

    -- Conversation 3: David Miller (Hot Lead - Scania Heavy Vehicle Technician)
    INSERT INTO public.conversations (
        id, phone, name, email, profession, registration_status, registration_eta, 
        english_test_type, relocation_preference, lead_status, lead_source, 
        campaign, ai_qualification, human_handover_required, recruiter_notes, 
        outcome, last_message, last_message_at, unread_count
    ) VALUES (
        c3_id, '447700900123', 'David Miller', 'd.miller.tech@autoengine.co.uk',
        'Scania Heavy Vehicle Technician', 'Completed', 'VETASSESS trade assessment approved',
        'IELTS', 'Open to anywhere', 'hot', 'Meta/WhatsApp Ads', 'Scania Tech Australia Drive',
        'Priority Hot Lead', false, 'Certified diesel technician with 9 years Scania workshop experience. Trade assessment approved.',
        'Completed - Needs consultant review', 'Wonderful David, our technical recruiter will review your certifications today.',
        NOW() - INTERVAL '2 hours', 0
    );

    INSERT INTO public.messages (conversation_id, sender_phone, sender_type, sender_name, body, created_at) VALUES
    (c3_id, '447700900123', 'candidate', 'David Miller', 'Hi, I am a certified Scania technician in UK looking to move to Perth under employer sponsorship.', NOW() - INTERVAL '2 hours 15 minutes'),
    (c3_id, '447700900123', 'ai', 'Shelly Rose', 'Hi David! 👋 Orbit AU works with authorized Scania service centres across Australia. Do you have your trade assessment or certificate of proficiency ready?', NOW() - INTERVAL '2 hours 10 minutes'),
    (c3_id, '447700900123', 'candidate', 'David Miller', 'Yes, fully certified VETASSESS Heavy Commercial Vehicle Mechanic. English is native UK.', NOW() - INTERVAL '2 hours 5 minutes'),
    (c3_id, '447700900123', 'ai', 'Shelly Rose', 'Wonderful David, our technical recruiter will review your certifications today.', NOW() - INTERVAL '2 hours');

    -- Conversation 4: +91 77808 17188 (Needs Human Handover - Sonographer)
    INSERT INTO public.conversations (
        id, phone, name, email, profession, registration_status, 
        lead_status, lead_source, ai_qualification, human_handover_required, 
        recruiter_notes, outcome, last_message, last_message_at, unread_count
    ) VALUES (
        c4_id, '917780817188', '+91 77808 17188', null,
        'Sonographer', 'Not started',
        'hot', 'Meta/WhatsApp Ads', 'Needs Human Handover', true,
        'Candidate asked about ASAR accreditation vs overseas hospital visa sponsorship rules. Handover flagged.',
        'Human Handover Required', 'Can you clarify if ASAR requires 2000 supervised ultrasound hours before application?',
        NOW() - INTERVAL '3 hours', 1
    );

    INSERT INTO public.messages (conversation_id, sender_phone, sender_type, sender_name, body, created_at) VALUES
    (c4_id, '917780817188', 'candidate', '+91 77808 17188', 'Hello, looking for Sonographer vacancies in Australia.', NOW() - INTERVAL '3 hours 15 minutes'),
    (c4_id, '917780817188', 'ai', 'Shelly Rose', 'Hi! 👋 Shelly here from Orbit AU. Have you completed your ASMIRT skills assessment or ASAR accreditation yet?' || E'\n' || '1. Completed' || E'\n' || '2. In progress' || E'\n' || '3. Not started' || E'\n' || '4. Not sure', NOW() - INTERVAL '3 hours 10 minutes'),
    (c4_id, '917780817188', 'candidate', '+91 77808 17188', 'Can you clarify if ASAR requires 2000 supervised ultrasound hours before application?', NOW() - INTERVAL '3 hours');

    -- Conversation 5: +91 73072 75983 (Cold Lead - Unresponsive / Opted Out)
    INSERT INTO public.conversations (
        id, phone, name, email, profession, registration_status, 
        lead_status, lead_source, ai_qualification, human_handover_required, 
        recruiter_notes, outcome, last_message, last_message_at, unread_count
    ) VALUES (
        c5_id, '917307275983', '+91 73072 75983', null,
        'Physiotherapist', 'Not started',
        'cold', 'Organic/Direct', 'Disqualified/Inactive', false,
        'Candidate is not pursuing relocation currently.',
        'Ended - Candidate declined', 'Of course. Thanks for letting me know. We won''t continue the recruitment conversation.',
        NOW() - INTERVAL '1 day', 0
    );

    INSERT INTO public.messages (conversation_id, sender_phone, sender_type, sender_name, body, created_at) VALUES
    (c5_id, '917307275983', 'candidate', '+91 73072 75983', 'Hi, I received a message regarding Australian registration.', NOW() - INTERVAL '1 day 2 hours'),
    (c5_id, '917307275983', 'ai', 'Shelly Rose', 'Hi! 👋 Shelly here from Orbit AU. Are you actively looking for roles in Australia currently?', NOW() - INTERVAL '1 day 1 hour'),
    (c5_id, '917307275983', 'candidate', '+91 73072 75983', 'Not right now, please do not contact.', NOW() - INTERVAL '1 day 30 minutes'),
    (c5_id, '917307275983', 'ai', 'Shelly Rose', 'Of course. Thanks for letting me know. We won''t continue the recruitment conversation.', NOW() - INTERVAL '1 day');

    -- Conversation 6: HEROOOO 😂 (Warm Lead - 189 Visa Candidate)
    INSERT INTO public.conversations (
        id, phone, name, email, profession, registration_status, 
        lead_status, lead_source, ai_qualification, human_handover_required, 
        recruiter_notes, outcome, last_message, last_message_at, unread_count
    ) VALUES (
        c6_id, '919494883759', 'HEROOOO 😂', 'hero.candidate@gmail.com',
        'Biomedical Engineer', 'In progress',
        'warm', 'Meta/WhatsApp Ads', '189 Visa Expression of Interest', false,
        'Submitting 189 visa EOI with 85 points.',
        'In progress', 'endhii msgs delete chesav',
        NOW() - INTERVAL '4 hours', 0
    );

    INSERT INTO public.messages (conversation_id, sender_phone, sender_type, sender_name, body, created_at) VALUES
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'em delete chesav msgs', NOW() - INTERVAL '4 hours 10 minutes'),
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'ayyyy barre', NOW() - INTERVAL '4 hours 8 minutes'),
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'ayyy barre dhana', NOW() - INTERVAL '4 hours 7 minutes'),
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'em chesthunnav', NOW() - INTERVAL '4 hours 6 minutes'),
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'ninne', NOW() - INTERVAL '4 hours 5 minutes'),
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'ayyyy', NOW() - INTERVAL '4 hours 4 minutes'),
    (c6_id, '919494883759', 'candidate', 'HEROOOO', 'endhii msgs delete chesav', NOW() - INTERVAL '4 hours');

END $$;
