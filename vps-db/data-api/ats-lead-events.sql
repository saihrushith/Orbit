-- Sales analytics (admin tab of the ATS dashboard): one event per new ATS row ('added') and per change of Latest Comments ('comment'),
-- recorded by a trigger so every source counts: the dashboard, edits made in the Google Sheet, and the n8n workflows.
-- by_name is filled for edits made in the dashboard (from ats_edit_log); a change that came from the sheet or a workflow has none.
-- estimated = the 'added' time is the lead's first WhatsApp message (old leads), not the moment the row was created.

CREATE TABLE IF NOT EXISTS public.ats_lead_events (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),
  row_id bigint NOT NULL, kind text NOT NULL, by_name text, estimated boolean NOT NULL DEFAULT false);
CREATE INDEX IF NOT EXISTS idx_ats_lead_events_kind_at ON public.ats_lead_events (kind, at DESC);
CREATE INDEX IF NOT EXISTS idx_ats_lead_events_row ON public.ats_lead_events (row_id, at DESC);

CREATE OR REPLACE FUNCTION public.orbit_ats_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.ats_lead_events (row_id, kind) VALUES (NEW.id, 'added');
  ELSIF coalesce(NEW."Latest Comments", '') <> '' AND NEW."Latest Comments" IS DISTINCT FROM OLD."Latest Comments" THEN
    INSERT INTO public.ats_lead_events (row_id, kind, by_name)
    SELECT NEW.id, 'comment', (SELECT coalesce(nullif(l.user_name, ''), l.user_email) FROM public.ats_edit_log l
      WHERE l.table_name = 'ats' AND l.row_id = NEW.id AND l.action = 'edit' AND l.column_name = 'Latest Comments'
        AND l.at BETWEEN now() - interval '20 seconds' AND now() + interval '1 second' ORDER BY l.at DESC LIMIT 1);
  END IF;
  RETURN NULL;
END
$$;
DROP TRIGGER IF EXISTS orbit_ats_events_t ON public.ats;
CREATE TRIGGER orbit_ats_events_t AFTER INSERT OR UPDATE ON public.ats FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_events();

-- Past data (run once). Comment changes: from the dashboard edit log. Added times: the lead's first WhatsApp message where there is one.
INSERT INTO public.ats_lead_events (at, row_id, kind, by_name)
SELECT l.at, l.row_id, 'comment', coalesce(nullif(l.user_name, ''), l.user_email) FROM public.ats_edit_log l
WHERE l.table_name = 'ats' AND l.action = 'edit' AND l.column_name = 'Latest Comments' AND coalesce(l.new_value, '') <> '' AND l.row_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.ats a WHERE a.id = l.row_id)
  AND NOT EXISTS (SELECT 1 FROM public.ats_lead_events e WHERE e.kind = 'comment' AND e.row_id = l.row_id AND e.at = l.at);
INSERT INTO public.ats_lead_events (at, row_id, kind, estimated)
SELECT t.first, t.id, 'added', true FROM (SELECT a.id, public.orbit_first_message_time(a."PhoneNumber") AS first FROM public.ats a) t
WHERE t.first IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ats_lead_events e WHERE e.kind = 'added' AND e.row_id = t.id);
