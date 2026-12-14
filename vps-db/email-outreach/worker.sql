CREATE TABLE IF NOT EXISTS public.orbit_outreach_delivery (
  mailbox text NOT NULL CHECK (mailbox IN ('maria', 'sales')),
  recipient text NOT NULL,
  step smallint NOT NULL,
  list_table text NOT NULL,
  list_row bigint NOT NULL,
  message_id text NOT NULL UNIQUE,
  state text NOT NULL CHECK (state IN ('sending', 'sent', 'needs_review')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  error_code text,
  envelope jsonb NOT NULL,
  PRIMARY KEY (mailbox, recipient, step)
);
CREATE TABLE IF NOT EXISTS public.orbit_outreach_inbox_cursor (
  mailbox text PRIMARY KEY CHECK (mailbox IN ('maria', 'sales')),
  uid_validity text NOT NULL,
  last_uid bigint NOT NULL CHECK (last_uid >= 0)
);
CREATE TABLE IF NOT EXISTS public.orbit_outreach_manual_delivery (
  mailbox text NOT NULL CHECK (mailbox IN ('maria','sales')),
  request_id uuid NOT NULL,
  actor text NOT NULL,
  message_id text NOT NULL UNIQUE,
  state text NOT NULL CHECK (state IN ('sending','sent','needs_review')),
  envelope jsonb NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  PRIMARY KEY (mailbox, request_id)
);

ALTER TABLE public.orbit_outreach_delivery DROP CONSTRAINT IF EXISTS orbit_outreach_delivery_step_check;
ALTER TABLE public.orbit_outreach_delivery ADD COLUMN IF NOT EXISTS verification_code text;
ALTER TABLE public.orbit_outreach_manual_delivery ADD COLUMN IF NOT EXISTS error_code text;
CREATE TABLE IF NOT EXISTS public.orbit_outreach_run_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mailbox text NOT NULL CHECK (mailbox IN ('maria','sales')),
  event_at timestamptz NOT NULL DEFAULT now(),
  event_code text NOT NULL
);
CREATE INDEX IF NOT EXISTS orbit_outreach_run_events_mailbox_time ON public.orbit_outreach_run_events (mailbox, id DESC);

CREATE TABLE IF NOT EXISTS public.orbit_outreach_classifier_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  model text NOT NULL,
  encrypted_api_key text NOT NULL
);

-- Custom engine: emails picked by hand on the dashboard, sent one at a time ahead of the campaign.
CREATE TABLE IF NOT EXISTS public.orbit_outreach_custom_send (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mailbox text NOT NULL CHECK (mailbox IN ('maria','sales')),
  job_id uuid NOT NULL,
  actor text NOT NULL,
  actor_name text,
  list_key text NOT NULL,
  list_table text NOT NULL,
  list_row bigint NOT NULL,
  recipient text NOT NULL,
  step smallint NOT NULL CHECK (step BETWEEN 0 AND 20),
  extra boolean NOT NULL DEFAULT true,
  send_after timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','sent','skipped','cancelled')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS orbit_outreach_custom_send_once ON public.orbit_outreach_custom_send (mailbox, recipient, step) WHERE state = 'queued';
CREATE INDEX IF NOT EXISTS orbit_outreach_custom_send_due ON public.orbit_outreach_custom_send (mailbox, send_after, id) WHERE state = 'queued';
CREATE INDEX IF NOT EXISTS orbit_outreach_custom_send_job ON public.orbit_outreach_custom_send (mailbox, job_id);

-- Whoever may use the delivery ledger (the worker's role) may use the queue.
DO $$
DECLARE g record;
BEGIN
  FOR g IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
           WHERE table_schema = 'public' AND table_name = 'orbit_outreach_delivery' AND grantee <> current_user LOOP
    EXECUTE format('GRANT %s ON public.orbit_outreach_custom_send TO %s', g.privilege_type,
      CASE WHEN g.grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(g.grantee) END);
  END LOOP;
END $$;
