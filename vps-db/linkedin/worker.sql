-- LinkedIn messages scheduled from the dashboard. One account, one message at a time.
CREATE TABLE IF NOT EXISTS public.orbit_linkedin_message (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  profile_url text NOT NULL,
  person_name text,
  body text NOT NULL,
  send_at timestamptz NOT NULL,
  -- a test opens the profile, writes the message and stops before Send
  test_only boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'scheduled'
    CHECK (state IN ('scheduled','sending','sent','tested','failed','needs_review','missed','cancelled')),
  reason text,
  actor text NOT NULL,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  attempted_at timestamptz,
  finished_at timestamptz,
  replied_at timestamptz,
  shot bytea
);
CREATE UNIQUE INDEX IF NOT EXISTS orbit_linkedin_message_once ON public.orbit_linkedin_message (profile_url, send_at, test_only) WHERE state IN ('scheduled','sending');
CREATE INDEX IF NOT EXISTS orbit_linkedin_message_due ON public.orbit_linkedin_message (send_at, id) WHERE state = 'scheduled';

CREATE TABLE IF NOT EXISTS public.orbit_linkedin_state (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  signed_in boolean NOT NULL DEFAULT false,
  paused_reason text,
  daily_cap smallint NOT NULL DEFAULT 15 CHECK (daily_cap BETWEEN 1 AND 25),
  replies_checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.orbit_linkedin_state (id) VALUES (true) ON CONFLICT DO NOTHING;
