-- Sales tasks (Tasks tab of the ATS dashboard): every lead that a salesperson has to work is one row in lead_tasks.
--   owner    Vivek (Marketing), Deeksha or Harry (Migration), empty while held
--   pool     'new' (leads that came after go-live), 'existing' (older leads, fed in a few a day), 'nurses' (Deeksha's Sales team list, no automatic followups)
--   state    'queued' (waiting to be fed in), 'held' (awaiting admin assignment), 'active' (a task, due on due_date), 'closed' (see closed_reason: dead / positive / finished)
--   step     how many times "Not responding" was saved (the followup the lead is on)
-- task_events is the tracker: opened (the person opened the lead), saved (a comment was saved; opened_at = when they opened it), assigned, created, fed.
-- work_holidays: the days off besides Sunday (the admin edits them). task_drip: the days the existing leads were already fed in for each person.
-- The rules live in dashboard/src/lib/taskRules.js; the server in dashboard/api/tasks.js. The Latest Comments themselves stay in the ATS table.

CREATE TABLE IF NOT EXISTS public.lead_tasks (
  lead_id bigint PRIMARY KEY,
  owner text NOT NULL,
  pool text NOT NULL,
  state text NOT NULL,
  due_date date,
  step integer NOT NULL DEFAULT 0,
  closed_reason text,
  assigned_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_tasks_owner ON public.lead_tasks (owner, pool, state, due_date);

CREATE TABLE IF NOT EXISTS public.task_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  lead_id bigint NOT NULL,
  person text NOT NULL,
  kind text NOT NULL,
  detail text,
  opened_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_task_events_lead ON public.task_events (lead_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_task_events_at ON public.task_events (at DESC);

CREATE TABLE IF NOT EXISTS public.work_holidays (day date PRIMARY KEY, name text);

CREATE TABLE IF NOT EXISTS public.task_drip (
  person text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (person, day)
);
