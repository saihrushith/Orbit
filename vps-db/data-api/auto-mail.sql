-- Deeksha's first-contact emails: every Migration lead with an email address gets one email, written from the sales team's templates by Position.
-- The queue is this table (one row per lead, so a lead can never be emailed twice); api/_lib/autoMail.js sends one row at a time.
-- A lead is eligible when its Reference is not Marketing / Scania / Toyota / Orbit AU Website (those are the Marketing dashboard) and not "Sales Team",
-- and it has an email address in Email or AlternateEmail. The same rule is in src/lib/atsScope.js (scopeOfReference) and is re-checked when the email is sent.
-- Re-runnable. The trigger only queues new leads once api/_lib/autoMail.js has been switched on (app_settings key auto_mail exists).

CREATE TABLE IF NOT EXISTS public.auto_emails (
  lead_id bigint PRIMARY KEY,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  is_new boolean NOT NULL DEFAULT false,      -- true: arrived after the automation was switched on (sent at once, any hour); false: the backlog (paced over days)
  queued_at timestamptz NOT NULL DEFAULT now(),
  at timestamptz,                             -- when it was sent, or the send failed
  template_id text,
  subject text,
  position text,
  reference text,
  message_id text,
  error text,
  attempts int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS auto_emails_next ON public.auto_emails (status, is_new, lead_id);
CREATE INDEX IF NOT EXISTS auto_emails_at ON public.auto_emails (at);

CREATE OR REPLACE FUNCTION public.orbit_auto_mail_address(p_email text, p_alt text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT (regexp_match(lower(coalesce(p_email, '') || ' ' || coalesce(p_alt, '')), '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'))[1]
$fn$;

CREATE OR REPLACE FUNCTION public.orbit_auto_mail_eligible(p_ref text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $fn$
  SELECT trim(coalesce(p_ref, '')) !~* 'marketing|scania|toyota|^orbit au website$'
     AND lower(regexp_replace(trim(coalesce(p_ref, '')), '\s+', ' ', 'g')) <> 'sales team'
$fn$;

-- Queues the leads that exist now (the backlog). Returns how many were added.
CREATE OR REPLACE FUNCTION public.orbit_auto_mail_seed() RETURNS bigint LANGUAGE plpgsql AS $fn$
DECLARE made bigint;
BEGIN
  INSERT INTO public.auto_emails (lead_id, email, is_new, position, reference)
  SELECT a.id, public.orbit_auto_mail_address(a."Email", a."AlternateEmail"), false, a."Position", a."References"
  FROM public.ats a
  WHERE public.orbit_auto_mail_eligible(a."References") AND public.orbit_auto_mail_address(a."Email", a."AlternateEmail") IS NOT NULL
  ON CONFLICT (lead_id) DO NOTHING;
  GET DIAGNOSTICS made = ROW_COUNT;
  RETURN made;
END
$fn$;

-- A new lead (or a lead that gets an email address or a Migration Reference later) is queued at once.
CREATE OR REPLACE FUNCTION public.orbit_auto_mail_enqueue() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE addr text;
BEGIN
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'auto_mail') THEN RETURN NULL; END IF;
    addr := public.orbit_auto_mail_address(NEW."Email", NEW."AlternateEmail");
    IF addr IS NOT NULL AND public.orbit_auto_mail_eligible(NEW."References") THEN
      INSERT INTO public.auto_emails (lead_id, email, is_new, position, reference) VALUES (NEW.id, addr, TG_OP = 'INSERT', NEW."Position", NEW."References")
      ON CONFLICT (lead_id) DO NOTHING;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_auto_mail_enqueue: %', SQLERRM; -- a problem here must never stop a write to the ATS table
  END;
  RETURN NULL;
END
$fn$;

DROP TRIGGER IF EXISTS orbit_auto_mail_enqueue_t ON public.ats;
CREATE TRIGGER orbit_auto_mail_enqueue_t AFTER INSERT OR UPDATE OF "Email", "AlternateEmail", "References" ON public.ats FOR EACH ROW EXECUTE FUNCTION public.orbit_auto_mail_enqueue();
