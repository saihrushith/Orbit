-- email_pool_take(n): moves up to n contacts from email_contacts_all (the pool) into email_contacts.
-- Daily cap: contacts already picked today (IST, "Picked Date" = DD/MM/YYYY) count against n, so stopping and
-- restarting the Email Marketing automation on the same day cannot take a second batch of 100.
-- Applied to the live DB on 2026-10-30. The workflow also caps first emails at 100 per IST day in "Find rows to send".
CREATE OR REPLACE FUNCTION public.email_pool_take(n integer DEFAULT 100)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$
DECLARE cols text; added int := 0; taken int := 0; today text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY');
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

  UPDATE public.email_contacts_all p SET "Picked Date" = 'Skipped: duplicate in the pool'
  WHERE btrim(coalesce(p."Picked Date", '')) = ''
    AND EXISTS (SELECT 1 FROM public.email_contacts_all q WHERE q.id < p.id AND lower(btrim(q."Email")) = lower(btrim(p."Email")));

  SELECT count(*) INTO taken FROM public.email_contacts_all WHERE btrim(coalesce("Picked Date", '')) = today;
  n := greatest(n - taken, 0);
  IF n = 0 THEN RETURN 0; END IF;

  EXECUTE format(
    'WITH pick AS (SELECT id FROM public.email_contacts_all WHERE btrim(coalesce("Picked Date", %L)) = %L ORDER BY id LIMIT %s), ' ||
    'marked AS (UPDATE public.email_contacts_all SET "Picked Date" = %L WHERE id IN (SELECT id FROM pick) RETURNING id), ' ||
    'ins AS (INSERT INTO public.email_contacts (%s) SELECT %s FROM public.email_contacts_all WHERE id IN (SELECT id FROM marked) ORDER BY id RETURNING 1) ' ||
    'SELECT count(*) FROM ins', '', '', greatest(n, 0), today, cols, cols) INTO added;
  RETURN added;
END$function$;
