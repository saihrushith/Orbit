-- The ATS Date of a lead that started as a WhatsApp chat is the IST day of the candidate's first message
-- (public.orbit_first_message_time, see lead-first-message-time.sql), so the dashboard, the Lead analytics tab, the sheets
-- and the reports all count the lead on the same day.
-- Before: each Leads -> ATS path dated the lead its own way (a date cut from the text as written, the profession-answer time, or a wrong lead-tab
-- Timestamp), so a lead who started at 04:03 IST on 31 Oct was dated 30 Oct, and 23 leads created by the 31 Oct trigger
-- mistake (see lead-first-message-time.sql) were dated 09/10/2026.
-- Applied 2026-10-31. Old Dates of the corrected rows are in public.ats_date_backup3.

CREATE TABLE IF NOT EXISTS public.ats_date_backup3 (id bigserial PRIMARY KEY, ats_id bigint, old_date text, new_date text, reason text, fixed_at timestamptz DEFAULT now());

-- New ATS rows: WhatsApp-born sources (not Meta form leads) get the first-message day when the written Date is within 3 days of it.
-- Other Dates (manual entries, other sources, much older or newer) are left as written.
CREATE OR REPLACE FUNCTION public.orbit_ats_date_first_message() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE first timestamptz; cd date; d date;
BEGIN
  IF NEW."References" IS NULL OR NEW."References" NOT IN ('Marketing Leads', 'Migration Leads', 'Scania Leads', 'Toyota Leads')
     OR coalesce(NEW."New Comments", '') ~* 'meta form' THEN
    RETURN NEW;
  END IF;
  first := public.orbit_first_message_time(NEW."PhoneNumber");
  IF first IS NULL THEN RETURN NEW; END IF;
  cd := (first AT TIME ZONE 'Asia/Kolkata')::date;
  d := CASE WHEN NEW."Date" ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' THEN to_date(NEW."Date", 'DD/MM/YYYY')
            WHEN NEW."Date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN NEW."Date"::date END;
  IF d IS NULL OR abs(d - cd) <= 3 THEN
    NEW."Date" := CASE WHEN NEW."Date" ~ '^[0-9]{4}-' THEN to_char(cd, 'YYYY-MM-DD') ELSE to_char(cd, 'DD/MM/YYYY') END;
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE TRIGGER orbit_ats_date_first_message BEFORE INSERT ON public.ats FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_date_first_message();

-- One-off: the rows already in the ATS (chats since 16 Oct, which are after the 15 Oct import of older chats).
INSERT INTO public.ats_date_backup3 (ats_id, old_date, new_date, reason)
SELECT x.id, x."Date",
  CASE WHEN x."Date" ~ '^[0-9]{4}-' THEN to_char(x.cd, 'YYYY-MM-DD') ELSE to_char(x.cd, 'DD/MM/YYYY') END,
  CASE WHEN x.id >= 3757 AND x."Date" = '09/10/2026' THEN 'created by the 31 Oct trigger mistake' ELSE 'moved to the first-message day' END
FROM (
  SELECT a.id, a."Date",
    (public.orbit_first_message_time(a."PhoneNumber") AT TIME ZONE 'Asia/Kolkata')::date AS cd,
    CASE WHEN a."Date" ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$' THEN to_date(a."Date", 'DD/MM/YYYY') WHEN a."Date" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN a."Date"::date END AS d
  FROM public.ats a
  WHERE a."References" IN ('Marketing Leads', 'Migration Leads', 'Scania Leads', 'Toyota Leads') AND coalesce(a."New Comments", '') !~* 'meta form' AND a.id >= 3000
) x
WHERE x.cd >= date '2026-10-16' AND x.d IS NOT NULL AND x.d <> x.cd AND (abs(x.d - x.cd) <= 3 OR (x.id >= 3757 AND x."Date" = '09/10/2026'));

UPDATE public.ats a SET "Date" = b.new_date FROM public.ats_date_backup3 b
WHERE b.ats_id = a.id AND b.fixed_at > now() - interval '5 minutes' AND a."Date" = b.old_date;
