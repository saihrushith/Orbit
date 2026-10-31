-- Meta ads, one row per ad per IST day (spend and results as Meta reports them). Filled every day by the n8n workflow
-- "Meta ad insights to Orbit DB" (upsert on ad_id + day) and read by the dashboard's Analytics tab through the data API.
CREATE TABLE IF NOT EXISTS public.meta_ad_insights (
  id bigserial PRIMARY KEY,
  day date NOT NULL,
  ad_id text NOT NULL,
  ad_name text, adset_id text, adset_name text, campaign_id text, campaign_name text,
  spend numeric NOT NULL DEFAULT 0, impressions integer NOT NULL DEFAULT 0, reach integer NOT NULL DEFAULT 0, clicks integer NOT NULL DEFAULT 0,
  chats integer NOT NULL DEFAULT 0,        -- WhatsApp conversations started (onsite_conversion.messaging_conversation_started_7d)
  form_leads integer NOT NULL DEFAULT 0,   -- instant-form leads (lead / onsite_conversion.lead_grouped)
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ad_id, day)
);
CREATE INDEX IF NOT EXISTS idx_meta_ad_insights_day ON public.meta_ad_insights (day);
