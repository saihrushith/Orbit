-- Email automation for one mailbox at a time (first one: Deeksha's), separate from the office and personal email workflows.
--   mail_accounts   the mailbox: sender, daily cap with a warm-up ramp, send time (IST), gaps between emails, the pause switch
--   mail_templates  the drafts: step 0 = main email, 1 to 4 = follow-ups (subject and body with {{first_name}} {{name}} {{company}} {{role}})
--   mail_contacts   who is mailed, where each one is in the sequence, and how they answered
--   mail_messages   every email sent and every reply received
--   mail_daily      sent / replies / bounces per day (the dashboard's chart and the daily cap)
-- The n8n workflow "Email automation - Deeksha" reads and writes these tables; the dashboard (api/mail.js) edits them.

CREATE TABLE IF NOT EXISTS public.mail_accounts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  from_name text,
  from_email text,
  daily_cap integer NOT NULL DEFAULT 100,
  ramp_start integer NOT NULL DEFAULT 20,
  ramp_step integer NOT NULL DEFAULT 10,
  send_time text NOT NULL DEFAULT '05:30',
  gaps text NOT NULL DEFAULT '3,3,4,7',
  paused boolean NOT NULL DEFAULT true,
  connected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mail_templates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL,
  step integer NOT NULL,
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, step)
);

CREATE TABLE IF NOT EXISTS public.mail_contacts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL,
  email text NOT NULL,
  name text,
  company text,
  role text,
  status text NOT NULL DEFAULT 'queued',
  step integer NOT NULL DEFAULT 0,
  last_sent_at timestamptz,
  next_due date,
  reply_class text,
  reply_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, email)
);
CREATE INDEX IF NOT EXISTS idx_mail_contacts_due ON public.mail_contacts (account_id, status, next_due);

CREATE TABLE IF NOT EXISTS public.mail_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL,
  contact_id bigint,
  direction text NOT NULL,
  step integer,
  subject text,
  body text,
  at timestamptz NOT NULL DEFAULT now(),
  message_id text,
  class text
);
CREATE INDEX IF NOT EXISTS idx_mail_messages_account_at ON public.mail_messages (account_id, direction, at DESC);

CREATE TABLE IF NOT EXISTS public.mail_daily (
  account_id bigint NOT NULL,
  day date NOT NULL,
  sent integer NOT NULL DEFAULT 0,
  replies integer NOT NULL DEFAULT 0,
  bounces integer NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, day)
);

-- Deeksha's mailbox starts paused until the drafts are in and the SMTP and IMAP credentials are connected in n8n.
INSERT INTO public.mail_accounts (name, from_name) VALUES ('Deeksha', 'Deeksha Divakar') ON CONFLICT (name) DO NOTHING;
