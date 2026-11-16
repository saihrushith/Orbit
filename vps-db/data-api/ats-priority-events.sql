-- When a Top Priority mark was set (applied 2026-11-16, safe to run again except the one-off backfill at the bottom, which skips leads that already have the event).
-- Every time "Top Priority" becomes a (different) non-blank value, a 'priority' row goes into ats_lead_events with that moment; detail = the source (WhatsApp, Form, 189 visa ...).
-- The sales dashboard shows it as "Marked top priority". The mark clearing writes nothing: the latest 'priority' event of a lead that still carries the mark is its current mark.

CREATE OR REPLACE FUNCTION public.orbit_ats_priority_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    IF coalesce(NEW."Top Priority", '') <> '' AND (TG_OP = 'INSERT' OR NEW."Top Priority" IS DISTINCT FROM OLD."Top Priority") THEN
      INSERT INTO public.ats_lead_events (row_id, kind, detail) VALUES (NEW.id, 'priority', left(NEW."Top Priority", 200));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_priority_event: %', SQLERRM;
  END;
  RETURN NULL;
END
$$;
DROP TRIGGER IF EXISTS orbit_ats_priority_event_ins ON public.ats;
DROP TRIGGER IF EXISTS orbit_ats_priority_event_upd ON public.ats;
CREATE TRIGGER orbit_ats_priority_event_ins AFTER INSERT ON public.ats FOR EACH ROW
  WHEN (coalesce(NEW."Top Priority", '') <> '') EXECUTE FUNCTION public.orbit_ats_priority_event();
CREATE TRIGGER orbit_ats_priority_event_upd AFTER UPDATE OF "Top Priority" ON public.ats FOR EACH ROW
  WHEN (NEW."Top Priority" IS DISTINCT FROM OLD."Top Priority") EXECUTE FUNCTION public.orbit_ats_priority_event();

-- Marks that were already set: a WhatsApp mark was set by the first candidate message after the lead's last comment (estimated = true, worked out from the messages).
-- Marks from other sources, and WhatsApp marks with no such message, have no time and show a dash.
INSERT INTO public.ats_lead_events (at, row_id, kind, detail, estimated)
SELECT m.t, lc.id, 'priority', 'WhatsApp', true
FROM (SELECT a.id, public.orbit_phone9(a."PhoneNumber") AS p,
             greatest(coalesce((SELECT max(e.at) FROM public.ats_lead_events e WHERE e.row_id = a.id AND e.kind = 'comment'), '2026-11-04 13:17:37+05:30'::timestamptz), '2026-11-04 13:17:37+05:30'::timestamptz) AS t
      FROM public.ats a WHERE a."Top Priority" = 'WhatsApp') lc
CROSS JOIN LATERAL (SELECT min(x.created_at) AS t FROM public.messages x WHERE x.sender_type = 'candidate' AND public.orbit_phone9(x.sender_phone) = lc.p AND lc.p <> '' AND x.created_at > lc.t) m
WHERE m.t IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ats_lead_events y WHERE y.row_id = lc.id AND y.kind = 'priority');
