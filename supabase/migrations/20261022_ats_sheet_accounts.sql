-- ============================================================================
-- ORBIT AU: "ATS Sheet only" accounts
--
-- People who register with the "ATS Sheet only" branch get role 'ats'. After an admin
-- approves them they can open the ATS Sheet portal and nothing else: no Sales Workspace,
-- no round-robin leads, and no access to WhatsApp conversations or messages.
-- The role still comes from the server (the branch only picks this lower-access role),
-- so nobody can sign themselves up as an admin or sales rep this way.
-- Safe to run more than once.
-- ============================================================================

ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_role_check;
ALTER TABLE public.team_members ADD CONSTRAINT team_members_role_check
    CHECK (role IN ('admin', 'sales', 'email_lead', 'ats'));

ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_branch_check;
ALTER TABLE public.team_members ADD CONSTRAINT team_members_branch_check
    CHECK (branch IN ('recruitment', 'migration', 'email_marketing', 'ats'));

-- New sign-ups: pending sales reps as before, or pending ATS Sheet users for the 'ats' branch.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    requested TEXT := NEW.raw_user_meta_data->>'branch';
BEGIN
    INSERT INTO public.team_members (id, email, name, role, branch)
    VALUES (
        NEW.id,
        LOWER(NEW.email),
        COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''), SPLIT_PART(NEW.email, '@', 1)),
        CASE WHEN requested = 'ats' THEN 'ats' ELSE 'sales' END,
        CASE WHEN requested IN ('migration', 'ats') THEN requested ELSE 'recruitment' END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

-- Approved members can read team, conversation and message data. ATS Sheet users only need
-- their own profile row (allowed separately), so they are left out here.
CREATE OR REPLACE FUNCTION public.is_approved_member()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.team_members WHERE id = auth.uid() AND status = 'approved' AND role <> 'ats');
$$;
