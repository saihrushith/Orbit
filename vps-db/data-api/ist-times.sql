-- Applied 2026-10-28. Keeps the lead tabs' text timestamps in IST, so the Leads -> ATS mapper (which takes the date part
-- "as written") always gets the IST day. Before this, the bot wrote UTC ("...Z") timestamps and the ATS Date was one day
-- early for chats that started 00:00-05:30 IST.
CREATE OR REPLACE FUNCTION public.orbit_ist_text_times() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb := to_jsonb(NEW); k text; v text; patch jsonb := '{}'; t timestamptz;
BEGIN
  FOREACH k IN ARRAY ARRAY['Timestamp', 'Last_Updated', 'Last_Followup_At'] LOOP
    IF j ? k THEN
      v := j ->> k;
      IF v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$' AND v !~ '[+]05:30$' THEN
        BEGIN
          t := v::timestamptz;
          patch := patch || jsonb_build_object(k, to_char(t AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.MS') || '+05:30');
        EXCEPTION WHEN others THEN NULL;
        END;
      END IF;
    END IF;
  END LOOP;
  IF patch <> '{}'::jsonb THEN NEW := jsonb_populate_record(NEW, patch); END IF;
  RETURN NEW;
END
$$;
-- One trigger per lead tab: leads, radiographer, scania_technician, toyota_technician, visa_189, visa_485, visitor_visa, working_holiday_visa
-- CREATE OR REPLACE TRIGGER orbit_ist_times BEFORE INSERT OR UPDATE ON public.<tab> FOR EACH ROW EXECUTE FUNCTION public.orbit_ist_text_times();

-- One-off: ATS rows whose Date was a day off because it was cut in UTC (chat started 00:00-05:30 IST) or Melbourne time
-- (chat started after 18:30 IST) were set to the IST day of the chat; the old values are in public.ats_date_backup.

-- Also applied 2026-10-28: the same IST trigger on the Meta/form tabs (meta_leads, working_holiday_417, skilled_migration, visa_417_form,
-- au_candidates_form, organic_form_leads; column created_time is converted too), and ATS inserts dated "tomorrow" in IST
-- (a sync-day cut in another time zone) are set to today by public.orbit_ats_date_not_future() (trigger orbit_ats_date_ist).
