-- ============================================================================
-- ORBIT AU: Phase 2 — database lockdown (run only when ready)
--
-- * Removes all anonymous (anon key) access to data
-- * Row Level Security: only approved team members can read/write data;
--   email tables are limited to admins and the email lead
--
-- BEFORE running this, every n8n Supabase node must use the service_role key,
-- otherwise the WhatsApp and email workflows lose database access.
-- Requires 20261021a_phase1_additive.sql. Safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 2. Remove anonymous access everywhere
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    public.conversations, public.messages, public.app_settings, public.team_members
TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Replace the old "USING (true)" policies
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname, tablename FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('conversations', 'messages', 'app_settings',
                            'email_account_config', 'email_campaign_leads',
                            'email_messages', 'email_daily_summaries')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
    END LOOP;
END $$;

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "conversations_members" ON public.conversations FOR ALL TO authenticated
    USING (public.is_approved_member()) WITH CHECK (public.is_approved_member());
CREATE POLICY "messages_members" ON public.messages FOR ALL TO authenticated
    USING (public.is_approved_member()) WITH CHECK (public.is_approved_member());

-- Settings: members read, admins write
CREATE POLICY "app_settings_read" ON public.app_settings FOR SELECT TO authenticated
    USING (public.is_approved_member());
CREATE POLICY "app_settings_admin_write" ON public.app_settings FOR ALL TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Email tables exist only if supabase_email_schema.sql was applied
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['email_account_config', 'email_campaign_leads', 'email_messages', 'email_daily_summaries']
    LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.has_email_access()) WITH CHECK (public.has_email_access())',
                t || '_email_team', t
            );
        END IF;
    END LOOP;
END $$;

