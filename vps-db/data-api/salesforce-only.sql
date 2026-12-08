BEGIN;

ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_role_check;
ALTER TABLE public.team_members ADD CONSTRAINT team_members_role_check
  CHECK (role IN ('admin', 'sales', 'email_lead', 'ats', 'salesforce_only', 'custom'));

-- The original login must never issue a session for this role, including from older app deployments.
CREATE OR REPLACE FUNCTION public.orbit_auth_verify(p_email text, p_password text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(t) FROM (
    SELECT id, email, name, role, branch, status, is_active FROM public.team_members
    WHERE lower(email) = lower(trim(p_email)) AND role <> 'salesforce_only'
      AND password_hash IS NOT NULL AND password_hash = crypt(p_password, password_hash)
  ) t
$$;

CREATE OR REPLACE FUNCTION public.orbit_auth_verify_salesforce(p_email text, p_password text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(t) FROM (
    SELECT id, email, name, role, branch, status, is_active FROM public.team_members
    WHERE lower(email) = lower(trim(p_email)) AND role = 'salesforce_only'
      AND password_hash IS NOT NULL AND password_hash = crypt(p_password, password_hash)
  ) t
$$;

COMMIT;
