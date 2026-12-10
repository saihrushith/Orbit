-- ATS column "Assigned To": type Vivek, Deeksha, Harry or Marketing (not case sensitive, the first name is enough) and the lead is handed over (Marketing = the admin Marketing tab).
-- It follows the same rules as the Assign button in the Tasks screen (taskRules.js assignValues):
--   - a lead with no task gets one for that person; an open lead moves and is due the next working day (Sunday and work_holidays are off, IST)
--   - a closed lead is opened again as a new lead, except a Positive or Converted one, which only changes owner
--   - a Nurses-list lead joins the normal list
--   - the lead shows in the person's Assigned tab (assigned_by = 'ATS sheet') and the tracker logs an 'assigned' event
-- It runs whenever the cell changes, from the sheet or from the ATS dashboard. A blank cell or a name that is not one of the three does nothing.
-- The header "Assigned To" must exist in the ATS sheet first: the sync engine creates the database column from it.

CREATE OR REPLACE FUNCTION public.orbit_assign_from_ats() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  who text;
  t record;
  d date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  BEGIN
    IF TG_OP = 'UPDATE' AND NEW."Assigned To" IS NOT DISTINCT FROM OLD."Assigned To" THEN RETURN NULL; END IF;
    who := initcap(substring(lower(btrim(coalesce(NEW."Assigned To", ''))) from '^(vivek|deeksha|harry|marketing)\M'));
    IF who IS NULL OR who = '' THEN RETURN NULL; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'tasks_last_event_id') THEN RETURN NULL; END IF;
    WHILE extract(dow FROM d) = 0 OR EXISTS (SELECT 1 FROM public.work_holidays h WHERE h.day = d) LOOP d := d + 1; END LOOP;
    SELECT * INTO t FROM public.lead_tasks WHERE lead_id = NEW.id;
    IF FOUND AND t.state = 'held' THEN
      UPDATE public.ats SET "Assigned To" = '' WHERE id = NEW.id AND coalesce("Assigned To", '') <> '';
      RETURN NULL;
    END IF;
    IF NOT FOUND THEN
      IF TG_OP = 'INSERT' AND public.orbit_hold_sales_arrival(now()) THEN RETURN NULL; END IF;
      INSERT INTO public.lead_tasks (lead_id, owner, pool, state, due_date, step, assigned_by, created_at)
        VALUES (NEW.id, who, 'new', 'active', d, 0, 'ATS sheet', now()) ON CONFLICT (lead_id) DO NOTHING;
      INSERT INTO public.task_events (lead_id, person, kind, detail) VALUES (NEW.id, who, 'assigned', 'new task by ATS sheet');
    ELSIF t.owner <> who THEN
      -- Ignore the sheet value written by the task trigger for an automatic Positive handover.
      IF pg_trigger_depth() > 1 AND who = 'Deeksha' AND t.owner = 'Harry' AND t.assigned_by = 'Deeksha (positive handover)' THEN RETURN NULL; END IF;
      IF t.state = 'closed' AND t.closed_reason IN ('positive', 'converted') THEN
        UPDATE public.lead_tasks SET owner = who, assigned_by = 'ATS sheet', updated_at = now() WHERE lead_id = NEW.id;
      ELSIF t.state = 'closed' THEN
        UPDATE public.lead_tasks SET owner = who, assigned_by = 'ATS sheet', updated_at = now(), state = 'active', due_date = d, pool = 'new', closed_reason = NULL WHERE lead_id = NEW.id;
      ELSIF t.pool = 'nurses' THEN
        UPDATE public.lead_tasks SET owner = who, assigned_by = 'ATS sheet', updated_at = now(), state = 'active', due_date = d, pool = 'new' WHERE lead_id = NEW.id;
      ELSE
        UPDATE public.lead_tasks SET owner = who, assigned_by = 'ATS sheet', updated_at = now(), state = 'active', due_date = d WHERE lead_id = NEW.id;
      END IF;
      INSERT INTO public.task_events (lead_id, person, kind, detail) VALUES (NEW.id, who, 'assigned', 'from ' || t.owner || ' by ATS sheet');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_assign_from_ats: %', SQLERRM; -- a problem here must never stop a write to the ATS table
  END;
  RETURN NULL;
END
$fn$;

DROP TRIGGER IF EXISTS orbit_assign_from_ats_t ON public.ats;
CREATE TRIGGER orbit_assign_from_ats_t AFTER INSERT OR UPDATE ON public.ats FOR EACH ROW EXECUTE FUNCTION public.orbit_assign_from_ats();
