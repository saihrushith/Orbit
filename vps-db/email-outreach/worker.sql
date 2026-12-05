CREATE TABLE IF NOT EXISTS public.orbit_outreach_delivery (
  mailbox text NOT NULL CHECK (mailbox IN ('maria', 'sales')),
  recipient text NOT NULL,
  step smallint NOT NULL CHECK (step BETWEEN 0 AND 5),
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
