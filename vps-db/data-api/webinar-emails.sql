-- Webinar emails (dashboard Email > Webinar, api/_lib/webinar.js): one row per address per campaign, queued when someone presses Send,
-- sent one by one by the n8n workflow "Webinar emails (sender)" with 60 to 64 seconds between two emails.
CREATE TABLE IF NOT EXISTS public.webinar_emails (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campaign text NOT NULL,
  email text NOT NULL,
  name text,
  status text NOT NULL DEFAULT 'queued',   -- queued | sending | sent | failed
  queued_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  error text,
  message_id text,
  UNIQUE (campaign, email)
);
CREATE INDEX IF NOT EXISTS idx_webinar_emails_status ON public.webinar_emails (campaign, status, id);
ALTER TABLE public.webinar_emails ADD COLUMN IF NOT EXISTS subject text;  -- the subject and the email exactly as sent (Send log > View)
ALTER TABLE public.webinar_emails ADD COLUMN IF NOT EXISTS html text;
