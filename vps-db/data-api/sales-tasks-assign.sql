-- Sales tasks: a lead gets its owner the moment it is added to the ATS (no one has to open the Tasks screen first).
-- Same rules as dashboard/src/lib/taskRules.js (assignNewLead, firstDueDay), all in IST:
--   Sales team                     -> Deeksha, Nurses list (no automatic followups)
--   Social selling, Linkedin Leads Deeksha -> Deeksha (any time)
--   Linkedin Leads                 -> Harry (any time)
--   Marketing / Scania / Toyota / Orbit AU Website -> Vivek
--   everything else (Migration)    -> Deeksha from 6:30 PM to 9:30 AM, Harry otherwise
--   due: the day it arrived, or the next working day (Sunday and work_holidays are off)
-- Only runs once the tasks are switched on (app_settings tasks_last_event_id exists). The Tasks screen still picks up anything missed.

CREATE OR REPLACE FUNCTION public.orbit_task_owner(p_reference text, p_at timestamptz)
RETURNS TABLE (task_owner text, task_pool text, task_due date) LANGUAGE plpgsql STABLE AS $fn$
DECLARE
  ref text := trim(coalesce(p_reference, ''));
  ist timestamp := (p_at AT TIME ZONE 'Asia/Kolkata');
  mins int := extract(hour FROM ist)::int * 60 + extract(minute FROM ist)::int;
  d date := ist::date;
BEGIN
  IF lower(regexp_replace(ref, '\s+', ' ', 'g')) = 'sales team' THEN
    RETURN QUERY SELECT 'Deeksha'::text, 'nurses'::text, NULL::date;
    RETURN;
  END IF;
  WHILE extract(dow FROM d) = 0 OR EXISTS (SELECT 1 FROM public.work_holidays h WHERE h.day = d) LOOP d := d + 1; END LOOP;
  IF lower(regexp_replace(ref, '\s+', ' ', 'g')) IN ('social selling', 'linkedin leads deeksha') THEN
    RETURN QUERY SELECT 'Deeksha'::text, 'new'::text, d;
  ELSIF lower(regexp_replace(ref, '\s+', ' ', 'g')) = 'linkedin leads' THEN
    RETURN QUERY SELECT 'Harry'::text, 'new'::text, d;
  ELSIF ref ~* 'marketing|scania|toyota|^orbit au website$' THEN
    RETURN QUERY SELECT 'Vivek'::text, 'new'::text, d;
  ELSIF mins >= 18 * 60 + 30 OR mins < 9 * 60 + 30 THEN
    RETURN QUERY SELECT 'Deeksha'::text, 'new'::text, d;
  ELSE
    RETURN QUERY SELECT 'Harry'::text, 'new'::text, d;
  END IF;
END
$fn$;

-- A configured IST date holds only the leads received from 18:00 until midnight that day.
CREATE OR REPLACE FUNCTION public.orbit_hold_sales_arrival(p_at timestamptz)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
  -- 'on' = every new arrival is held until the admin assigns it (until the setting is cleared, user 2026-12-01);
  -- an IST date = only that evening from 18:00
  SELECT EXISTS (
      SELECT 1 FROM public.app_settings
      WHERE key = 'sales_arrival_hold_day'
        AND (value = 'on'
             OR (value = to_char(p_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
                 AND (p_at AT TIME ZONE 'Asia/Kolkata')::time >= time '18:00'))
    );
$fn$;

CREATE OR REPLACE FUNCTION public.orbit_assign_new_lead() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  r record;
  made bigint;
  held boolean := public.orbit_hold_sales_arrival(now());
BEGIN
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'tasks_last_event_id') THEN RETURN NULL; END IF;
    SELECT * INTO r FROM public.orbit_task_owner(NEW."References", now());
    INSERT INTO public.lead_tasks (lead_id, owner, pool, state, due_date, step, created_at)
      VALUES (NEW.id, CASE WHEN held THEN '' ELSE r.task_owner END, r.task_pool,
              CASE WHEN held THEN 'held' ELSE 'active' END,
              CASE WHEN held THEN NULL ELSE r.task_due END, 0, now())
      ON CONFLICT (lead_id) DO NOTHING;
    GET DIAGNOSTICS made = ROW_COUNT;
    IF made > 0 AND NOT held THEN
      INSERT INTO public.task_events (lead_id, person, kind, detail) VALUES (NEW.id, r.task_owner, 'created', r.task_pool);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_assign_new_lead: %', SQLERRM; -- a problem here must never stop a write to the ATS table
  END;
  RETURN NULL;
END
$fn$;

DROP TRIGGER IF EXISTS orbit_assign_new_lead_t ON public.ats;
CREATE TRIGGER orbit_assign_new_lead_t AFTER INSERT ON public.ats FOR EACH ROW EXECUTE FUNCTION public.orbit_assign_new_lead();
