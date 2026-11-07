-- Call and WhatsApp activity tracking (admin-only page in the sales analytics; see dashboard/api/track.js).
-- A device is one Android phone or one Chrome browser an admin set up for a salesperson. Its token (only the hash is kept) lets it send events.
-- An event is one call, WhatsApp call or WhatsApp message on the salesperson's work SIM / work WhatsApp: number, direction, time, duration. Never message text.
CREATE TABLE IF NOT EXISTS public.track_devices (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
  person_name text NOT NULL, kind text NOT NULL, token_hash text NOT NULL UNIQUE, work_sim text, work_whatsapp text,
  last_seen_at timestamptz, revoked boolean NOT NULL DEFAULT false);

CREATE TABLE IF NOT EXISTS public.track_events (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now(),
  device_id bigint NOT NULL, person_name text NOT NULL, kind text NOT NULL, direction text NOT NULL, phone text NOT NULL, phone9 text NOT NULL,
  started_at timestamptz NOT NULL, duration_sec integer NOT NULL DEFAULT 0, missed boolean NOT NULL DEFAULT false,
  UNIQUE (device_id, kind, started_at, phone9));
CREATE INDEX IF NOT EXISTS idx_track_events_started ON public.track_events (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_track_events_phone9 ON public.track_events (phone9, started_at DESC);

-- The text of WhatsApp messages (from the Chrome extension), admin-only.
ALTER TABLE public.track_events ADD COLUMN IF NOT EXISTS body text;
