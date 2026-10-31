-- A lead's time is the time of the candidate's first message, not the moment they picked a profession.
-- The bot writes the lead-tab row (and its "Timestamp") only after the profession answer, which can be hours or days after
-- the first message; the Leads -> ATS mapper then dated the ATS lead from that later time.
-- Now every lead tab keeps the earlier of the written Timestamp and the first message of that phone (conversations / messages),
-- in IST text like the other lead-tab timestamps. It never moves a time later (chats imported on 2026-10-15 carry import times).
-- Applied 2026-10-31 (a first run used the shadowed parameter and was reverted from the backups the same minute).
-- Existing rows were corrected once: 555 lead-tab rows got the first message time, 64 of them on another IST day; only 1 ATS Date needed to move (the 28 Oct clean-up had already dated ATS by the chat); old values are in public.lead_time_backup (lead tabs) and
-- public.ats_date_backup2 (ATS Date of the rows that moved to another day).

CREATE TABLE IF NOT EXISTS public.lead_time_backup (id bigserial PRIMARY KEY, tab text, row_id bigint, phone text, old_timestamp text, new_timestamp text, fixed_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS public.ats_date_backup2 (id bigserial PRIMARY KEY, ats_id bigint, old_date text, new_date text, phone text, fixed_at timestamptz DEFAULT now());

-- The parameter is p_phone on purpose: a parameter named phone is shadowed by conversations.phone inside the query.
DROP FUNCTION IF EXISTS public.orbit_first_message_time(text);
CREATE FUNCTION public.orbit_first_message_time(p_phone text) RETURNS timestamptz LANGUAGE sql STABLE AS $$
  SELECT least(min(c.created_at), min(m.created_at))
  FROM public.conversations c LEFT JOIN public.messages m ON m.conversation_id = c.id
  WHERE length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')) >= 8
    AND right(regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 9)
$$;

CREATE OR REPLACE FUNCTION public.orbit_lead_first_message_time() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb := to_jsonb(NEW); written timestamptz; first timestamptz;
BEGIN
  first := public.orbit_first_message_time(j ->> 'Phone');
  IF first IS NULL THEN RETURN NEW; END IF;
  BEGIN
    written := CASE WHEN j ->> 'Timestamp' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' THEN (j ->> 'Timestamp')::timestamptz END;
  EXCEPTION WHEN others THEN written := NULL;
  END;
  IF written IS NULL OR written > first THEN
    NEW := jsonb_populate_record(NEW, jsonb_build_object('Timestamp', to_char(first AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || '+05:30'));
  END IF;
  RETURN NEW;
END
$$;

DO $do$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['leads', 'radiographer', 'scania_technician', 'toyota_technician', 'visa_189', 'visa_485', 'visitor_visa', 'working_holiday_visa'] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER orbit_first_message_time BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.orbit_lead_first_message_time()', tab);
    -- the rows whose Timestamp is later than the first message
    EXECUTE format($q$INSERT INTO public.lead_time_backup (tab, row_id, phone, old_timestamp, new_timestamp)
      SELECT %L, t.id, t."Phone", t."Timestamp", to_char(x.f AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || '+05:30'
      FROM public.%I t CROSS JOIN LATERAL (SELECT public.orbit_first_message_time(t."Phone") AS f) x
      WHERE x.f IS NOT NULL AND t."Timestamp" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' AND t."Timestamp"::timestamptz > x.f$q$, tab, tab);
    EXECUTE format($q$UPDATE public.%I t SET "Timestamp" = b.new_timestamp FROM public.lead_time_backup b
      WHERE b.tab = %L AND b.row_id = t.id AND b.fixed_at > now() - interval '5 minutes' AND t."Timestamp" = b.old_timestamp$q$, tab, tab);
  END LOOP;
END
$do$;

-- ATS leads that moved to another IST day: their Date follows the lead (same format the row already uses).
INSERT INTO public.ats_date_backup2 (ats_id, old_date, new_date, phone)
SELECT DISTINCT ON (a.id) a.id, a."Date",
  CASE WHEN a."Date" ~ '^[0-9]{2}/' THEN to_char(d.nd, 'DD/MM/YYYY') ELSE to_char(d.nd, 'YYYY-MM-DD') END, b.phone
FROM public.lead_time_backup b
CROSS JOIN LATERAL (SELECT (b.new_timestamp::timestamptz AT TIME ZONE 'Asia/Kolkata')::date AS nd, (b.old_timestamp::timestamptz AT TIME ZONE 'Asia/Kolkata')::date AS od) d
JOIN public.ats a ON right(regexp_replace(coalesce(a."PhoneNumber", ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(coalesce(b.phone, ''), '[^0-9]', '', 'g'), 9)
WHERE b.fixed_at > now() - interval '5 minutes' AND d.nd <> d.od
  AND (CASE WHEN a."Date" ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' THEN to_date(a."Date", 'DD/MM/YYYY') WHEN a."Date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN a."Date"::date END) = d.od
ORDER BY a.id;

UPDATE public.ats a SET "Date" = k.new_date FROM public.ats_date_backup2 k
WHERE k.ats_id = a.id AND k.fixed_at > now() - interval '5 minutes' AND a."Date" = k.old_date;
