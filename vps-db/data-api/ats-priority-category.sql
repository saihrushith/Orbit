-- Two ATS columns the sales team works from (also headers R1:S1 of the ATS sheet, so the two-way sync carries them both ways):
--   "Top Priority" = 'WhatsApp' (the source, see ats-top-priority-source.sql) when the lead has a Latest Comments entry and then messaged on WhatsApp again. It clears when Latest Comments
--                    changes (the team has answered), unless that same write also sets Top Priority.
--   "Category"     = Hot / Warm / Cold, the dashboard's lead status of the lead's chat (conversations.lead_status), kept in step by triggers.
-- Applied 2026-11-05. Safe to run again.

ALTER TABLE public.ats ADD COLUMN IF NOT EXISTS "Top Priority" text;
ALTER TABLE public.ats ADD COLUMN IF NOT EXISTS "Category" text;

-- Last 9 digits of a phone number (how the dashboard matches chats to leads); '' when there are fewer than 8 digits.
CREATE OR REPLACE FUNCTION public.orbit_phone9(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g')) >= 8 THEN right(regexp_replace(p, '[^0-9]', '', 'g'), 9) ELSE '' END
$$;
CREATE INDEX IF NOT EXISTS ats_phone9_idx ON public.ats (public.orbit_phone9("PhoneNumber"));

-- A problem in these triggers must never stop a message or an ATS write, so each only logs a warning.

-- 1. A candidate message on a lead that already has a comment -> Top Priority.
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
DROP TRIGGER IF EXISTS orbit_ats_top_priority_t ON public.messages;
CREATE TRIGGER orbit_ats_top_priority_t AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_top_priority();

-- 2. A new Latest Comments entry -> the lead has been attended to, Top Priority clears.
CREATE OR REPLACE FUNCTION public.orbit_ats_clear_priority() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(NEW."Latest Comments", '') <> '' AND NEW."Top Priority" IS NOT DISTINCT FROM OLD."Top Priority" THEN
    NEW."Top Priority" := NULL;
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS orbit_ats_clear_priority_t ON public.ats;
CREATE TRIGGER orbit_ats_clear_priority_t BEFORE UPDATE OF "Latest Comments" ON public.ats FOR EACH ROW
  WHEN (NEW."Latest Comments" IS DISTINCT FROM OLD."Latest Comments") EXECUTE FUNCTION public.orbit_ats_clear_priority();

-- 3. Category follows the chat's lead status whenever it changes (or the chat is created).
CREATE OR REPLACE FUNCTION public.orbit_ats_category_from_chat() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    IF public.orbit_phone9(NEW.phone) <> '' AND NEW.lead_status IS NOT NULL THEN
      UPDATE public.ats SET "Category" = initcap(NEW.lead_status)
      WHERE public.orbit_phone9("PhoneNumber") = public.orbit_phone9(NEW.phone) AND "Category" IS DISTINCT FROM initcap(NEW.lead_status);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_category_from_chat: %', SQLERRM;
  END;
  RETURN NULL;
END
$$;
DROP TRIGGER IF EXISTS orbit_ats_category_from_chat_t ON public.conversations;
CREATE TRIGGER orbit_ats_category_from_chat_t AFTER INSERT OR UPDATE OF lead_status, phone ON public.conversations FOR EACH ROW
  EXECUTE FUNCTION public.orbit_ats_category_from_chat();

-- 4. A new lead (or a changed phone number) takes the Category of the chat it belongs to.
CREATE OR REPLACE FUNCTION public.orbit_ats_category_for_lead() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    IF public.orbit_phone9(NEW."PhoneNumber") <> '' THEN
      SELECT initcap(c.lead_status) INTO NEW."Category" FROM public.conversations c
      WHERE public.orbit_phone9(c.phone) = public.orbit_phone9(NEW."PhoneNumber") AND c.lead_status IS NOT NULL
      ORDER BY c.last_message_at DESC NULLS LAST LIMIT 1;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_category_for_lead: %', SQLERRM;
  END;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS orbit_ats_category_for_lead_t ON public.ats;
CREATE TRIGGER orbit_ats_category_for_lead_t BEFORE INSERT OR UPDATE OF "PhoneNumber" ON public.ats FOR EACH ROW
  EXECUTE FUNCTION public.orbit_ats_category_for_lead();

-- Existing data (run once). Category from each chat; Top Priority where a candidate message is newer than the lead's last recorded comment.
UPDATE public.ats a SET "Category" = initcap(c.lead_status)
FROM (SELECT DISTINCT ON (public.orbit_phone9(phone)) public.orbit_phone9(phone) AS p, lead_status FROM public.conversations
      WHERE public.orbit_phone9(phone) <> '' AND lead_status IS NOT NULL ORDER BY public.orbit_phone9(phone), last_message_at DESC NULLS LAST) c
WHERE public.orbit_phone9(a."PhoneNumber") = c.p AND a."Category" IS DISTINCT FROM initcap(c.lead_status);

-- Comment times are recorded since 2026-11-04 13:17 IST, so a comment with no recorded time is older than that moment:
-- the lead's comment time is its last recorded comment, or that moment if there is none or it is older.
WITH lm AS (SELECT public.orbit_phone9(sender_phone) AS p, max(created_at) AS t FROM public.messages
            WHERE sender_type = 'candidate' AND public.orbit_phone9(sender_phone) <> '' GROUP BY 1),
     lc AS (SELECT a.id, greatest(coalesce((SELECT max(e.at) FROM public.ats_lead_events e WHERE e.row_id = a.id AND e.kind = 'comment'),
                                           '2026-11-04 13:17:37+05:30'::timestamptz), '2026-11-04 13:17:37+05:30'::timestamptz) AS t
            FROM public.ats a WHERE coalesce(a."Latest Comments", '') <> '')
UPDATE public.ats a SET "Top Priority" = 'WhatsApp' FROM lc, lm
WHERE lc.id = a.id AND lm.p = public.orbit_phone9(a."PhoneNumber") AND lm.t > lc.t AND a."Top Priority" IS DISTINCT FROM 'WhatsApp';
