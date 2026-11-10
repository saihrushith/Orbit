-- "Top Priority" now says WHERE the priority came from, never just 'Yes' (applied 2026-11-06, safe to run again):
--   'WhatsApp'  a candidate messaged after the lead's latest comment.
--   a source    the same person arrived again through another feed (a duplicate): 'Form', 'WhatsApp', '189 visa', 'Visitor Visa', 'Old sheet' ...
-- It clears when Latest Comments changes (the team has answered); see orbit_ats_clear_priority in ats-priority-category.sql.
-- A lead that only just reached the ATS (under an hour) is not a duplicate: the bot writes one contact into two tabs within seconds.
-- Duplicates that arrived before this was applied are not marked: nothing recorded when they arrived.

-- Which feed a lead table belongs to.
CREATE OR REPLACE FUNCTION public.orbit_source_label(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN t IN ('leads', 'radiographer', 'scania_technician', 'toyota_technician', 'raw_data', 'nurses', 'family_visa') THEN 'WhatsApp'
    WHEN t IN ('meta_leads', 'working_holiday_417', 'visa_417_form', 'skilled_migration', 'rn_eoi', 'au_candidates_form', 'organic_form_leads') THEN 'Form'
    WHEN t = 'visa_189' THEN '189 visa'
    WHEN t = 'visa_485' THEN '485 visa'
    WHEN t = 'visitor_visa' THEN 'Visitor Visa'
    WHEN t = 'working_holiday_visa' THEN 'Working Holiday Visa'
    WHEN t IN ('annie_leads', 'durgaprasad_leads') THEN 'Old sheet'
    WHEN t = 'au_university' THEN 'University'
    ELSE initcap(replace(t, '_', ' '))
  END
$$;

-- A problem in these triggers must never stop a message or a lead write, so each only logs a warning.

-- 1. A candidate message on a lead that already has a comment -> Top Priority = WhatsApp.
CREATE OR REPLACE FUNCTION public.orbit_ats_top_priority() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    IF NEW.sender_type = 'candidate' AND public.orbit_phone9(NEW.sender_phone) <> '' THEN
      UPDATE public.ats SET "Top Priority" = 'WhatsApp'
      WHERE public.orbit_phone9("PhoneNumber") = public.orbit_phone9(NEW.sender_phone)
        AND coalesce("Latest Comments", '') <> '' AND "Top Priority" IS DISTINCT FROM 'WhatsApp';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_top_priority: %', SQLERRM;
  END;
  RETURN NULL;
END
$$;

-- 2. A new row in a lead table for a person who is already in the ATS (for over an hour) -> Top Priority = that feed.
CREATE OR REPLACE FUNCTION public.orbit_ats_duplicate_lead() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p text;
BEGIN
  BEGIN
    p := public.orbit_phone9(to_jsonb(NEW) ->> TG_ARGV[0]);
    IF p <> '' THEN
      UPDATE public.ats a SET "Top Priority" = public.orbit_source_label(TG_TABLE_NAME)
      WHERE public.orbit_phone9(a."PhoneNumber") = p
        AND a."Top Priority" IS DISTINCT FROM public.orbit_source_label(TG_TABLE_NAME)
        AND coalesce((SELECT max(e.at) FROM public.ats_lead_events e WHERE e.row_id = a.id AND e.kind = 'added'), '-infinity'::timestamptz) < now() - interval '1 hour';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_duplicate_lead: %', SQLERRM;
  END;
  RETURN NULL;
END
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('leads', 'Phone'), ('radiographer', 'Phone'), ('scania_technician', 'Phone'), ('toyota_technician', 'Phone'), ('raw_data', 'Phone'),
    ('nurses', 'Phone'), ('family_visa', 'Phone'), ('meta_leads', 'phone_number'), ('working_holiday_417', 'phone_number'),
    ('visa_417_form', 'phone_number'), ('skilled_migration', 'phone_number'), ('rn_eoi', 'phone_number'), ('au_candidates_form', 'phone_number'),
    ('organic_form_leads', 'Contact Number'), ('marketing_organic_leads', 'Contact Number'), ('visa_189', 'Phone'), ('visa_485', 'Phone'), ('visitor_visa', 'Phone'),
    ('working_holiday_visa', 'Phone'), ('annie_leads', 'Phone No'), ('durgaprasad_leads', 'Mobile Number '), ('au_university', 'Mobile NO')
  ) AS v(t, c)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS orbit_ats_duplicate_t ON public.%I', r.t);
    EXECUTE format('CREATE TRIGGER orbit_ats_duplicate_t AFTER INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_duplicate_lead(%L)', r.t, r.c);
  END LOOP;
END
$$;

-- Existing data: the old 'Yes' (message after a comment) becomes WhatsApp.
UPDATE public.ats SET "Top Priority" = 'WhatsApp' WHERE "Top Priority" = 'Yes';
