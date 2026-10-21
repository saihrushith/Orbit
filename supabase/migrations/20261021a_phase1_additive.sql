-- ============================================================================
-- ORBIT AU: Phase 1 — additive changes only (safe to run on the live database)
--
-- * Supabase Auth based team accounts (team_members) with admin approval
-- * Server-side auto follow-up bookkeeping (last_inbound_at, atomic claim)
-- * Message constraints that accept team notes
--
-- Does NOT change any existing access: n8n and its current key keep working.
-- The database lockdown is in 20261021b_phase2_lockdown.sql (optional, later).
-- Safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Team members (one row per Supabase Auth user)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.team_members (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'sales' CHECK (role IN ('admin', 'sales', 'email_lead')),
    branch TEXT NOT NULL DEFAULT 'recruitment' CHECK (branch IN ('recruitment', 'migration', 'email_marketing')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
    is_active BOOLEAN NOT NULL DEFAULT false,
    approved_at TIMESTAMPTZ,
    approved_by TEXT,
    last_active_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- New sign-ups always start as pending sales reps. Only name and branch are
-- taken from the client-supplied metadata, so nobody can self-assign a role.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.team_members (id, email, name, branch)
    VALUES (
        NEW.id,
        LOWER(NEW.email),
        COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''), SPLIT_PART(NEW.email, '@', 1)),
        CASE WHEN NEW.raw_user_meta_data->>'branch' = 'migration' THEN 'migration' ELSE 'recruitment' END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Role helpers (SECURITY DEFINER so policies can read team_members without recursion)
CREATE OR REPLACE FUNCTION public.is_approved_member()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.team_members WHERE id = auth.uid() AND status = 'approved');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.team_members WHERE id = auth.uid() AND status = 'approved' AND role = 'admin');
$$;

CREATE OR REPLACE FUNCTION public.has_email_access()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.team_members
        WHERE id = auth.uid() AND status = 'approved' AND role IN ('admin', 'email_lead')
    );
$$;

-- Lets a signed-in member record activity without granting them UPDATE on their own row
CREATE OR REPLACE FUNCTION public.touch_last_active()
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE public.team_members SET last_active_at = NOW() WHERE id = auth.uid();
$$;

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_members_select" ON public.team_members;
DROP POLICY IF EXISTS "team_members_admin_update" ON public.team_members;
DROP POLICY IF EXISTS "team_members_admin_delete" ON public.team_members;

-- Members see their own row (needed to show "pending approval"); approved members see the team
CREATE POLICY "team_members_select" ON public.team_members FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.is_approved_member());
CREATE POLICY "team_members_admin_update" ON public.team_members FOR UPDATE TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "team_members_admin_delete" ON public.team_members FOR DELETE TO authenticated
    USING (public.is_admin() AND id <> auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_members TO authenticated;

-- Admins may add settings rows (upserts such as the auto follow-up switch and
-- the WhatsApp token field in Settings need INSERT as well as UPDATE).
DROP POLICY IF EXISTS "app_settings_admin_insert" ON public.app_settings;
CREATE POLICY "app_settings_admin_insert" ON public.app_settings FOR INSERT TO authenticated
    WITH CHECK (public.is_admin());

INSERT INTO public.app_settings (key, value, description)
VALUES ('auto_followup_enabled', 'false', 'Server-side WhatsApp auto follow-up switch (admin only)')
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 5. Message constraints: allow team notes stored by the dashboard
-- ---------------------------------------------------------------------------
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_sender_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_sender_type_check
    CHECK (sender_type IN ('candidate', 'ai', 'human', 'internal_note'));
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_status_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_status_check
    CHECK (status IN ('sent', 'delivered', 'read', 'failed', 'internal'));

-- ---------------------------------------------------------------------------
-- 6. Auto follow-up bookkeeping
-- ---------------------------------------------------------------------------
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS last_inbound_at TIMESTAMPTZ;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS auto_followup_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS last_auto_followup_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_conversations_last_inbound_at ON public.conversations(last_inbound_at DESC);

UPDATE public.conversations c
SET last_inbound_at = m.last_in
FROM (
    SELECT conversation_id, MAX(created_at) AS last_in
    FROM public.messages
    WHERE sender_type = 'candidate'
    GROUP BY conversation_id
) m
WHERE m.conversation_id = c.id AND c.last_inbound_at IS NULL;

-- Same as before, plus: a candidate reply records last_inbound_at and resets the follow-up counter.
-- Team notes no longer overwrite the conversation preview.
CREATE OR REPLACE FUNCTION public.sync_conversation_last_message()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.sender_type = 'internal_note' THEN
        RETURN NEW;
    END IF;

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
        unread_count = CASE WHEN NEW.sender_type = 'candidate' THEN unread_count + 1 ELSE unread_count END,
        last_inbound_at = CASE WHEN NEW.sender_type = 'candidate' THEN NEW.created_at ELSE last_inbound_at END,
        auto_followup_count = CASE WHEN NEW.sender_type = 'candidate' THEN 0 ELSE auto_followup_count END
    WHERE id = NEW.conversation_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Atomically reserves the next follow-up for a conversation. Returns the
-- follow-up number, or NULL when another run already claimed it or the
-- conversation is outside the allowed window.
CREATE OR REPLACE FUNCTION public.claim_auto_followup(
    p_conversation_id UUID,
    p_gap_hours INT,
    p_window_hours INT
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_number INT;
BEGIN
    -- Only the scheduled job (service role) or an approved admin may claim follow-ups
    IF COALESCE(auth.role(), '') <> 'service_role' AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Not allowed to run auto follow-ups';
    END IF;

    UPDATE public.conversations
    SET auto_followup_count = auto_followup_count + 1,
        last_auto_followup_at = NOW()
    WHERE id = p_conversation_id
      AND last_inbound_at > NOW() - make_interval(hours => p_window_hours)
      AND last_message_at < NOW() - make_interval(hours => p_gap_hours)
      AND (last_auto_followup_at IS NULL OR last_auto_followup_at < NOW() - make_interval(hours => p_gap_hours))
    RETURNING auto_followup_count INTO v_number;
    RETURN v_number;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_auto_followup(UUID, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_auto_followup(UUID, INT, INT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_approved_member(), public.is_admin(), public.has_email_access(), public.touch_last_active() TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Bootstrap the first admin (run manually after that person signs up):
--
--   UPDATE public.team_members
--   SET role = 'admin', status = 'approved', is_active = true, approved_at = NOW(), approved_by = 'bootstrap'
--   WHERE email = 'you@yourcompany.com';
-- ---------------------------------------------------------------------------
