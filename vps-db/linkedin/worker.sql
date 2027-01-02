-- LinkedIn messages a person sends themself, with the time Orbit reminds them.
CREATE TABLE IF NOT EXISTS public.orbit_linkedin_message (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  profile_url text NOT NULL,
  body text NOT NULL,
  send_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'scheduled',
  actor text NOT NULL,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  replied_at timestamptz
);
-- The automatic sender is gone: what only it used goes too, and anything it left unsent needs a person.
ALTER TABLE public.orbit_linkedin_message DROP CONSTRAINT IF EXISTS orbit_linkedin_message_state_check;
UPDATE public.orbit_linkedin_message SET state = 'cancelled' WHERE state NOT IN ('scheduled','sent','cancelled');
ALTER TABLE public.orbit_linkedin_message ADD CONSTRAINT orbit_linkedin_message_state_check CHECK (state IN ('scheduled','sent','cancelled'));
ALTER TABLE public.orbit_linkedin_message DROP COLUMN IF EXISTS test_only, DROP COLUMN IF EXISTS person_name,
  DROP COLUMN IF EXISTS reason, DROP COLUMN IF EXISTS attempted_at, DROP COLUMN IF EXISTS shot;
DROP TABLE IF EXISTS public.orbit_linkedin_state;
CREATE UNIQUE INDEX IF NOT EXISTS orbit_linkedin_message_same ON public.orbit_linkedin_message (profile_url, send_at) WHERE state = 'scheduled';

-- Saved messages: a first message and its follow-ups, steps = [{"body": "...", "days": 2}, ...] (days after the message before it; the first has 0).
CREATE TABLE IF NOT EXISTS public.orbit_linkedin_plan (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  steps jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- step 0 is the first message, 1 and up are follow-ups. steps = the follow-ups still to come. thread = id of the first message (empty on the first).
ALTER TABLE public.orbit_linkedin_message ADD COLUMN IF NOT EXISTS step int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS steps jsonb NOT NULL DEFAULT '[]', ADD COLUMN IF NOT EXISTS thread bigint;

CREATE TABLE IF NOT EXISTS public.orbit_linkedin_lead (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  profile_url text NOT NULL,
  full_name text NOT NULL,
  company text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT '',
  custom_variable_1 text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(actor, profile_url)
);
CREATE TABLE IF NOT EXISTS public.orbit_linkedin_review_settings (
  actor text PRIMARY KEY,
  paused boolean NOT NULL DEFAULT true,
  opens time NOT NULL DEFAULT '09:30',
  closes time NOT NULL DEFAULT '18:30',
  daily_limit integer NOT NULL DEFAULT 30 CHECK(daily_limit BETWEEN 1 AND 30),
  CHECK(opens < closes)
);
ALTER TABLE public.orbit_linkedin_message
  ADD COLUMN IF NOT EXISTS lead_id bigint REFERENCES public.orbit_linkedin_lead,
  ADD COLUMN IF NOT EXISTS review_day date,
  ADD COLUMN IF NOT EXISTS reply_note text;
CREATE INDEX IF NOT EXISTS orbit_linkedin_due_actor ON public.orbit_linkedin_message(actor, send_at)
  WHERE state='scheduled';
CREATE UNIQUE INDEX IF NOT EXISTS orbit_linkedin_open_lead ON public.orbit_linkedin_message(lead_id)
  WHERE lead_id IS NOT NULL AND state='scheduled';
CREATE INDEX IF NOT EXISTS orbit_linkedin_actor_profile ON public.orbit_linkedin_message(actor, profile_url);
CREATE TABLE IF NOT EXISTS public.orbit_linkedin_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  message_id bigint NOT NULL REFERENCES public.orbit_linkedin_message,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orbit_linkedin_activity_actor ON public.orbit_linkedin_activity(actor, id DESC);

CREATE OR REPLACE FUNCTION public.orbit_linkedin_log_message() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text;
BEGIN
  IF TG_OP='INSERT' THEN event_kind:='Scheduled';
  ELSIF NEW.replied_at IS DISTINCT FROM OLD.replied_at AND NEW.replied_at IS NOT NULL THEN event_kind:='Reply recorded';
  ELSIF NEW.state IS DISTINCT FROM OLD.state THEN
    event_kind:=CASE WHEN NEW.state='sent' THEN 'Marked sent' ELSE 'Cancelled' END;
  ELSIF NEW.review_day IS DISTINCT FROM OLD.review_day AND NEW.review_day IS NOT NULL THEN event_kind:='Ready for review';
  ELSIF NEW.body IS DISTINCT FROM OLD.body OR NEW.send_at IS DISTINCT FROM OLD.send_at THEN event_kind:='Edited';
  END IF;
  IF event_kind IS NOT NULL THEN
    INSERT INTO public.orbit_linkedin_activity(actor,message_id,kind) VALUES(NEW.actor,NEW.id,event_kind);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orbit_linkedin_message_log ON public.orbit_linkedin_message;
CREATE TRIGGER orbit_linkedin_message_log AFTER INSERT OR UPDATE ON public.orbit_linkedin_message
  FOR EACH ROW EXECUTE FUNCTION public.orbit_linkedin_log_message();

-- The scheduler only releases review tasks. This function has no network access.
CREATE OR REPLACE FUNCTION public.orbit_linkedin_release_due(p_now timestamptz DEFAULT now())
RETURNS TABLE (released integer) LANGUAGE plpgsql AS $$
DECLARE
  local_time timestamp:=p_now AT TIME ZONE 'Asia/Kolkata';
  local_day date:=local_time::date;
BEGIN
  IF NOT pg_try_advisory_xact_lock(876612904) OR extract(isodow FROM local_time)=7
    OR EXISTS(SELECT FROM public.work_holidays WHERE day=local_day) THEN
    RETURN QUERY SELECT 0;
    RETURN;
  END IF;
  RETURN QUERY WITH candidates AS (
    SELECT m.id, s.daily_limit, row_number() OVER (PARTITION BY m.actor ORDER BY m.send_at,m.id) rank,
      (SELECT count(*) FROM public.orbit_linkedin_message used WHERE used.actor=m.actor AND used.review_day=local_day) used
    FROM public.orbit_linkedin_message m JOIN public.orbit_linkedin_review_settings s USING(actor)
    WHERE NOT s.paused AND local_time::time>=s.opens AND local_time::time<s.closes
      AND m.state='scheduled' AND m.send_at<=p_now AND m.review_day IS DISTINCT FROM local_day
  ), changed AS (
    UPDATE public.orbit_linkedin_message m SET review_day=local_day
    FROM candidates c WHERE m.id=c.id AND m.state='scheduled' AND c.rank+c.used<=c.daily_limit
    RETURNING m.id
  ) SELECT count(*)::integer FROM changed;
END $$;
