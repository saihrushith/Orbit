-- Customers (the Converted comment) and the two ATS columns that follow the task.
--
-- 1. lead_tasks gets converted_at / converted_by / converted_note. A task whose closed_reason is 'converted' is a customer: the Customers tab of the Sales team portal lists them.
-- 2. The ATS column "Assigned To" (also the lead's initiator: who the lead is with) shows the task's owner, except that Positive handovers from Deeksha to Harry keep Deeksha.
--    A lead that is covered during a leave keeps showing its real owner. Typing a name in the cell still hands the lead over (orbit_assign_from_ats).
-- 3. The ATS column "Candidate Follow-up Date" shows the next followup date of the task (DD-MM-YYYY, IST): after a Followup - Not Responding, a picked date or a handover.
--    It is cleared when the task ends (closed, converted, no date) but only if it still holds the date the task set, so a date typed by hand is never wiped.
--    A new lead's first-contact day is not a followup, so it stays blank until the lead has a followup.

ALTER TABLE public.lead_tasks ADD COLUMN IF NOT EXISTS converted_at timestamptz;
ALTER TABLE public.lead_tasks ADD COLUMN IF NOT EXISTS converted_by text;
ALTER TABLE public.lead_tasks ADD COLUMN IF NOT EXISTS converted_note text;
CREATE INDEX IF NOT EXISTS idx_lead_tasks_converted ON public.lead_tasks (converted_at DESC) WHERE closed_reason = 'converted';

CREATE OR REPLACE FUNCTION public.orbit_ats_from_task() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  d date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  cur_who text; cur_fu text; new_who text; new_fu text; fu text; old_fu text;
BEGIN
  BEGIN
    SELECT "Assigned To", "Candidate Follow-up Date" INTO cur_who, cur_fu FROM public.ats WHERE id = NEW.lead_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF NEW.state = 'active' AND NEW.due_date IS NOT NULL AND (NEW.step > 0 OR NEW.pool = 'positive' OR NEW.due_date > d) THEN fu := to_char(NEW.due_date, 'DD-MM-YYYY'); END IF;
    IF TG_OP = 'UPDATE' AND OLD.due_date IS NOT NULL THEN old_fu := to_char(OLD.due_date, 'DD-MM-YYYY'); END IF;
    new_who := CASE
      WHEN NEW.owner = 'Harry' AND NEW.assigned_by = 'Deeksha (positive handover)' THEN 'Deeksha'
      WHEN coalesce(NEW.assigned_by, '') LIKE '% (on leave)' THEN cur_who
      ELSE NEW.owner
    END;
    new_fu := CASE WHEN fu IS NOT NULL THEN fu WHEN old_fu IS NOT NULL AND cur_fu = old_fu THEN '' ELSE cur_fu END;
    IF new_who IS DISTINCT FROM cur_who OR new_fu IS DISTINCT FROM cur_fu THEN
      UPDATE public.ats SET "Assigned To" = new_who, "Candidate Follow-up Date" = new_fu WHERE id = NEW.lead_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_from_task: %', SQLERRM; -- a problem here must never stop a task change
  END;
  RETURN NULL;
END
$fn$;

DROP TRIGGER IF EXISTS orbit_ats_from_task_t ON public.lead_tasks;
CREATE TRIGGER orbit_ats_from_task_t AFTER INSERT OR UPDATE OF owner, due_date, state, step, pool, assigned_by ON public.lead_tasks FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_from_task();
