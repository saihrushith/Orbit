-- The comment log of the sales team (applied 2026-11-16): one row per lead, one column per step of the contact cycle.
-- first_contact = the comment(s) saved when the lead was at its first contact, followup1..followup4 = the ones saved at each followup.
-- Several comments saved at the same step are joined with " | ". Written by api/tasks.js when a comment is saved; read on the Log view of the sales dashboard.
CREATE TABLE IF NOT EXISTS public.lead_followups (
  lead_id bigint PRIMARY KEY,
  owner text,
  first_contact text,
  followup1 text,
  followup2 text,
  followup3 text,
  followup4 text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_followups_owner ON public.lead_followups (owner, updated_at DESC);
