-- ============================================================================
-- ORBIT AU: keep the "Email Outreach" branch chosen at sign-up
--
-- The sign-up screen offers Recruitment, Migration, Email Outreach and ATS Sheet only,
-- but the trigger saved Email Outreach sign-ups as Recruitment. They now keep the
-- email_marketing branch (still as pending sales reps; the role is unchanged).
-- Safe to run more than once.
-- ============================================================================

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
        CASE WHEN requested IN ('migration', 'email_marketing', 'ats') THEN requested ELSE 'recruitment' END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;
