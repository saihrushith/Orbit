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
