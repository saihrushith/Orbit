-- Email contact lists (database only; the sheets can be added later).
--   email_contacts            the working list the email automation reads (contacts being mailed)
--   email_contacts_all        the whole pool of contacts. Rows stay here for good; "Picked Date" says when one was moved to the working list
--   email_contacts_completed  contacts whose sequence is finished (replied, bounced, do-not-contact, or all 4 follow-ups sent)
-- Each working day the automation calls email_pool_take(100); email_sweep_completed() runs every few minutes.
-- The new tables have the same columns as email_contacts (and the hidden _orbit_id the dashboard's sheet screen treats as
-- "edit in the database"), plus their own columns at the end.

CREATE TABLE IF NOT EXISTS public.email_contacts_all (LIKE public.email_contacts INCLUDING DEFAULTS INCLUDING IDENTITY);
ALTER TABLE public.email_contacts_all ADD COLUMN IF NOT EXISTS "Picked Date" text;
CREATE TABLE IF NOT EXISTS public.email_contacts_completed (LIKE public.email_contacts INCLUDING DEFAULTS INCLUDING IDENTITY);
ALTER TABLE public.email_contacts_completed ADD COLUMN IF NOT EXISTS "Completed Reason" text;
ALTER TABLE public.email_contacts_completed ADD COLUMN IF NOT EXISTS "Completed Date" text;
DO $fn$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.email_contacts_all'::regclass AND contype = 'p') THEN
    ALTER TABLE public.email_contacts_all ADD PRIMARY KEY (id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.email_contacts_completed'::regclass AND contype = 'p') THEN
    ALTER TABLE public.email_contacts_completed ADD PRIMARY KEY (id);
  END IF;
END $fn$;
CREATE INDEX IF NOT EXISTS email_contacts_all_email_idx ON public.email_contacts_all (lower(btrim("Email")));
CREATE INDEX IF NOT EXISTS email_contacts_completed_email_idx ON public.email_contacts_completed (lower(btrim("Email")));
CREATE INDEX IF NOT EXISTS email_contacts_email_idx ON public.email_contacts (lower(btrim("Email")));

-- Moves the next n contacts of the pool (in the order they were added) to the working list. Skips an address that is
-- already in the working list or the completed list, a second row of the same address, and an address that is not an
-- email; those rows get a "Picked Date" starting with "Skipped" so they are never looked at again. Returns how many were added.
CREATE OR REPLACE FUNCTION public.email_pool_take(n integer DEFAULT 100) RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE cols text; added int := 0; today text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY');
BEGIN
  SELECT string_agg(quote_ident(a.column_name), ', ' ORDER BY a.ordinal_position) INTO cols
  FROM information_schema.columns a
  JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = 'email_contacts' AND c.column_name = a.column_name
  WHERE a.table_schema = 'public' AND a.table_name = 'email_contacts_all' AND a.column_name NOT IN ('id', '_orbit_id', 'Picked Date');

  UPDATE public.email_contacts_all p SET "Picked Date" = 'Skipped: not an email address'
  WHERE btrim(coalesce(p."Picked Date", '')) = '' AND p."Email" !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$';

  UPDATE public.email_contacts_all p SET "Picked Date" = 'Skipped: already in the contact lists'
  WHERE btrim(coalesce(p."Picked Date", '')) = ''
    AND (EXISTS (SELECT 1 FROM public.email_contacts c WHERE lower(btrim(c."Email")) = lower(btrim(p."Email")))
      OR EXISTS (SELECT 1 FROM public.email_contacts_completed c WHERE lower(btrim(c."Email")) = lower(btrim(p."Email"))));

  -- the same address twice in the pool: the first one is kept, the rest are skipped
  UPDATE public.email_contacts_all p SET "Picked Date" = 'Skipped: duplicate in the pool'
  WHERE btrim(coalesce(p."Picked Date", '')) = ''
    AND EXISTS (SELECT 1 FROM public.email_contacts_all q WHERE q.id < p.id AND lower(btrim(q."Email")) = lower(btrim(p."Email")));

  EXECUTE format(
    'WITH pick AS (SELECT id FROM public.email_contacts_all WHERE btrim(coalesce("Picked Date", %L)) = %L ORDER BY id LIMIT %s), ' ||
    'marked AS (UPDATE public.email_contacts_all SET "Picked Date" = %L WHERE id IN (SELECT id FROM pick) RETURNING id), ' ||
    'ins AS (INSERT INTO public.email_contacts (%s) SELECT %s FROM public.email_contacts_all WHERE id IN (SELECT id FROM marked) ORDER BY id RETURNING 1) ' ||
    'SELECT count(*) FROM ins', '', '', greatest(n, 0), today, cols, cols) INTO added;
  RETURN added;
END$fn$;

-- Moves contacts whose sequence is finished to the completed list (the same day): replied, bounced, do not contact, or
-- Main + all 4 follow-ups sent (the last one at least 30 minutes ago, so a bounce notice for it can still be matched).
-- An automatic reply never moves a contact: its Status stays Not Responded and the follow-ups go on. Returns how many moved.
CREATE OR REPLACE FUNCTION public.email_sweep_completed() RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE cols text; moved int := 0; today text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY');
BEGIN
  SELECT string_agg(quote_ident(a.column_name), ', ' ORDER BY a.ordinal_position) INTO cols
  FROM information_schema.columns a
  JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = 'email_contacts' AND c.column_name = a.column_name
  WHERE a.table_schema = 'public' AND a.table_name = 'email_contacts_completed' AND a.column_name <> 'id';

  EXECUTE format(
    'WITH gone AS (DELETE FROM public.email_contacts t WHERE ' ||
      'lower(btrim(coalesce(t."Status", %1$L))) IN (%2$L, %3$L, %4$L) OR ' ||
      '(btrim(coalesce(t."Main Sent Date", %1$L)) <> %1$L AND btrim(coalesce(t."Follow-up 1 Sent Date", %1$L)) <> %1$L AND btrim(coalesce(t."Follow-up 2 Sent Date", %1$L)) <> %1$L ' ||
       'AND btrim(coalesce(t."Follow-up 3 Sent Date", %1$L)) <> %1$L AND btrim(coalesce(t."Follow-up 4 Sent Date", %1$L)) <> %1$L ' ||
       'AND coalesce(public.orbit_ats_date(t."Follow-up 4 Sent Date") <= (now() AT TIME ZONE %5$L) - interval %6$L, true)) ' ||
      'RETURNING t.*), ' ||
    'ins AS (INSERT INTO public.email_contacts_completed (%7$s, "Completed Reason", "Completed Date") ' ||
      'SELECT %7$s, CASE lower(btrim(coalesce("Status", %1$L))) WHEN %2$L THEN %8$L WHEN %3$L THEN %9$L WHEN %4$L THEN %10$L ELSE %11$L END, %12$L FROM gone RETURNING 1) ' ||
    'SELECT count(*) FROM ins',
    '', 'responded', 'bounced', 'do not contact', 'utc', '30 minutes', cols, 'Responded', 'Bounced', 'Do not contact', 'All 4 follow-ups sent', today) INTO moved;
  RETURN moved;
END$fn$;
