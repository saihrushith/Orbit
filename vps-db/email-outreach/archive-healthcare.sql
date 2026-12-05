DO $fn$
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
       'AND btrim(coalesce(t."Follow-up 3 Sent Date", %1$L)) <> %1$L ' ||
       'AND coalesce(public.orbit_ats_date(t."Follow-up 3 Sent Date") <= (now() AT TIME ZONE %5$L) - interval %6$L, true)) ' ||
      'RETURNING t.*), ' ||
    'ins AS (INSERT INTO public.email_contacts_completed (%7$s, "Completed Reason", "Completed Date") ' ||
      'SELECT %7$s, CASE lower(btrim(coalesce("Status", %1$L))) WHEN %2$L THEN %8$L WHEN %3$L THEN %9$L WHEN %4$L THEN %10$L ELSE %11$L END, %12$L FROM gone RETURNING 1) ' ||
    'SELECT count(*) FROM ins',
    '', 'responded', 'bounced', 'do not contact', 'utc', '30 minutes', cols, 'Responded', 'Bounced', 'Do not contact', 'All 3 follow-ups sent', today) INTO moved;
END$fn$;
