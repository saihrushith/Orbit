-- Sectors, follow-ups and versions set up from the dashboard (2026-12-07). Apply after email-lists.sql,
-- email-pool.sql and email-sales-completed.sql.
-- The drafts saved in app_settings 'email_drafts_<mailbox>' are the source of truth: saving them creates a new
-- sector's table (el_m_* / el_s_*), its row in email_lists and any column a follow-up or version needs. A save that
-- cannot be set up fails as a whole.
-- Healthcare is linked to a Google Sheet, which owns its columns: it is checked, never altered.

-- Emails in a list's sequence (first email + follow-ups).
CREATE OR REPLACE FUNCTION public.email_step_count(p_list text) RETURNS integer LANGUAGE sql STABLE AS $fn$
  SELECT least(greatest(coalesce(
      (SELECT nullif(jsonb_array_length(s.value::jsonb -> 'lists' -> l.list_key -> 'steps'), 0)
       FROM public.app_settings s WHERE s.key = 'email_drafts_' || l.mailbox), l.steps), 1), 21)
  FROM public.email_lists l WHERE l.list_key = p_list
$fn$;

-- The column of a list's table holding when email number p_step went out (0 = the first email).
CREATE OR REPLACE FUNCTION public.email_step_column(p_col_map jsonb, p_step integer) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT coalesce(p_col_map ->> n, n) FROM (SELECT CASE WHEN p_step = 0 THEN 'Main Sent Date' ELSE 'Follow-up ' || p_step || ' Sent Date' END AS n) x
$fn$;

CREATE OR REPLACE FUNCTION public.email_has_column(p_table text, p_column text) RETURNS boolean LANGUAGE sql STABLE AS $fn$
  SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = p_table AND lower(column_name) = lower(p_column))
$fn$;

-- Healthcare: finished contacts move to the completed list (replied, bounced, do not contact, or every email sent,
-- the last one at least 30 minutes ago so a bounce notice for it can still be matched).
CREATE OR REPLACE FUNCTION public.email_sweep_completed() RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE cols text; moved int := 0; n int; i int; cond text := ''; last_col text;
  today text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY');
BEGIN
  n := coalesce(public.email_step_count('healthcare'), 5);
  FOR i IN 0 .. n - 1 LOOP
    last_col := public.email_step_column('{}', i);
    cond := cond || format('btrim(coalesce(t.%I, %L)) <> %L AND ', last_col, '', '');
  END LOOP;
  SELECT string_agg(quote_ident(a.column_name), ', ' ORDER BY a.ordinal_position) INTO cols
  FROM information_schema.columns a
  JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = 'email_contacts' AND c.column_name = a.column_name
  WHERE a.table_schema = 'public' AND a.table_name = 'email_contacts_completed' AND a.column_name <> 'id';

  EXECUTE format(
    'WITH gone AS (DELETE FROM public.email_contacts t WHERE lower(btrim(coalesce(t."Status", %1$L))) IN (%2$L, %3$L, %4$L, %5$L) '
    || 'OR (%6$s coalesce(public.orbit_ats_date(t.%7$I) <= (now() AT TIME ZONE %8$L) - interval %9$L, true)) RETURNING t.*), '
    || 'ins AS (INSERT INTO public.email_contacts_completed (%10$s, "Completed Reason", "Completed Date") '
    || 'SELECT %10$s, CASE lower(btrim(coalesce("Status", %1$L))) WHEN %2$L THEN %11$L WHEN %3$L THEN %12$L WHEN %4$L THEN %13$L ELSE %14$L END, %15$L FROM gone RETURNING 1) '
    || 'SELECT count(*) FROM ins',
    '', 'responded', 'bounced', 'do not contact', 'completed', cond, last_col, 'utc', '30 minutes', cols,
    'Responded', 'Bounced', 'Do not contact', 'All emails sent', today) INTO moved;
  RETURN moved;
END $fn$;

-- Every other list: with a shared completed table (sales@) finished contacts move there; without one they are
-- marked Completed where they are.
CREATE OR REPLACE FUNCTION public.email_sweep_lists() RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE l record; cols text; steps int; last_col text; sent text; n int; moved int := 0;
  today text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY');
BEGIN
  FOR l IN SELECT * FROM public.email_lists WHERE list_key <> 'healthcare' LOOP
    steps := public.email_step_count(l.list_key);
    last_col := public.email_step_column(l.col_map, steps - 1);
    CONTINUE WHEN NOT public.email_has_column(l.table_name, last_col);
    sent := format('(btrim(coalesce(t.%1$I, %2$L)) <> %2$L AND coalesce(public.orbit_ats_date(t.%1$I) <= (now() AT TIME ZONE %3$L) - interval %4$L, true))',
      last_col, '', 'utc', '30 minutes');
    IF l.done_table IS NULL OR NOT public.email_has_column(l.done_table, 'List') THEN
      EXECUTE format('UPDATE public.%I t SET "Status" = %L WHERE lower(btrim(coalesce(t."Status", %L))) = %L AND %s',
        l.table_name, 'Completed', '', 'not responded', sent);
      CONTINUE;
    END IF;
    SELECT string_agg(quote_ident(a.column_name), ', ' ORDER BY a.ordinal_position) INTO cols
      FROM information_schema.columns a
      JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = l.done_table AND c.column_name = a.column_name
      WHERE a.table_schema = 'public' AND a.table_name = l.table_name AND a.column_name <> 'id';
    EXECUTE format(
      'WITH gone AS (DELETE FROM public.%I t WHERE lower(btrim(coalesce(t."Status", %L))) IN (%L, %L, %L, %L) OR %s RETURNING t.*), '
      || 'ins AS (INSERT INTO public.%I (%s, "List", "Completed Reason", "Completed Date") SELECT %s, %L, '
      || 'CASE lower(btrim(coalesce("Status", %L))) WHEN %L THEN %L WHEN %L THEN %L WHEN %L THEN %L ELSE %L END, %L FROM gone RETURNING 1) '
      || 'SELECT count(*) FROM ins',
      l.table_name, '', 'responded', 'bounced', 'do not contact', 'completed', sent,
      l.done_table, cols, cols, l.label,
      '', 'responded', 'Responded', 'bounced', 'Bounced', 'do not contact', 'Do not contact', 'All ' || steps || ' emails sent', today) INTO n;
    moved := moved + n;
  END LOOP;
  RETURN moved;
END $fn$;

-- Sets up what saved drafts need.
CREATE OR REPLACE FUNCTION public.email_provision_lists() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE box text := replace(NEW.key, 'email_drafts_', ''); cfg jsonb := NEW.value::jsonb; before jsonb := '{}';
  item record; l public.email_lists%ROWTYPE; g record; tbl text; target text; col text; name text; n int; old_n int; i int; versions int;
  map jsonb; defs text[]; seen text[];
  std constant text[] := ARRAY['Email', 'Status', 'Version', 'Main Sent Date', 'Responded Date', 'Reply Type', 'Reply Snippet',
    'Auto Reply Date', 'Bounce Date', 'Lead Class', 'Lead Reason', 'Original Message ID', 'Last Message ID', 'Valid/Invalid'];
BEGIN
  IF TG_OP = 'UPDATE' THEN before := OLD.value::jsonb; END IF;
  FOR item IN SELECT key AS list_key, value AS v FROM jsonb_each(coalesce(cfg -> 'lists', '{}'::jsonb)) LOOP
    n := least(coalesce(jsonb_array_length(item.v -> 'steps'), 0), 21);
    versions := coalesce(jsonb_array_length(item.v -> 'versions'), 1);
    SELECT * INTO l FROM public.email_lists WHERE list_key = item.list_key AND mailbox = box;

    IF item.list_key ~ ('^' || CASE box WHEN 'sales' THEN 's' ELSE 'm' END || '_[a-z0-9_]{1,30}$') THEN
      tbl := 'el_' || item.list_key;
      IF l.list_key IS NULL THEN
        -- the contact file's columns first, in its order; then whatever else the sender needs
        map := coalesce(item.v -> 'colMap', '{}'::jsonb);
        defs := '{}'; seen := ARRAY['id', '_orbit_id'];
        FOR col IN
          SELECT x.c FROM (
            SELECT value AS c, ordinality AS o FROM jsonb_array_elements_text(coalesce(item.v -> 'columns', '[]'::jsonb)) WITH ORDINALITY
            UNION ALL
            SELECT coalesce(map ->> s, s), 1000 + o FROM unnest(std) WITH ORDINALITY AS u(s, o)
          ) x ORDER BY x.o
        LOOP
          name := btrim(left(btrim(col), 60));
          -- 'email' in a file is the sender's Email unless that is mapped to another column
          name := coalesce((SELECT s FROM unnest(std) AS s WHERE lower(s) = lower(name) AND NOT map ? s), name);
          CONTINUE WHEN name = '' OR lower(name) = ANY (seen);
          seen := seen || lower(name);
          defs := defs || format('%I text', name);
        END LOOP;
        EXECUTE format('CREATE TABLE IF NOT EXISTS public.%I (id bigint GENERATED BY DEFAULT AS IDENTITY (START WITH 2) PRIMARY KEY, %s, '
          || '_orbit_id text DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 16))', tbl, array_to_string(defs, ', '));
        FOR g IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
                 WHERE table_schema = 'public' AND table_name = 'email_universities' AND grantee <> current_user LOOP
          EXECUTE format('GRANT %s ON public.%I TO %s', g.privilege_type, tbl,
            CASE WHEN g.grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(g.grantee) END);
        END LOOP;
        INSERT INTO public.email_lists (list_key, mailbox, label, table_name, col_map, pos, steps)
          VALUES (item.list_key, box, item.list_key, tbl, map,
            (SELECT coalesce(max(pos), 0) + 1 FROM public.email_lists WHERE mailbox = box), greatest(n, 1));
        SELECT * INTO l FROM public.email_lists WHERE list_key = item.list_key;
      END IF;
      UPDATE public.email_lists SET label = coalesce(nullif(btrim(item.v ->> 'label'), ''), item.list_key) WHERE list_key = item.list_key;
      FOR col IN SELECT jsonb_array_elements_text(coalesce(item.v -> 'columns', '[]'::jsonb)) LOOP
        name := btrim(left(btrim(col), 60));
        IF name <> '' AND lower(name) NOT IN ('id', '_orbit_id') AND NOT public.email_has_column(tbl, name) THEN
          EXECUTE format('ALTER TABLE public.%I ADD COLUMN %I text', tbl, name);
        END IF;
      END LOOP;
    END IF;
    CONTINUE WHEN l.list_key IS NULL OR n = 0;

    old_n := coalesce(jsonb_array_length(before -> 'lists' -> item.list_key -> 'steps'), 0);
    FOREACH target IN ARRAY array_remove(ARRAY[l.table_name, l.done_table], NULL) LOOP
      FOR i IN 0 .. n - 1 LOOP
        name := CASE WHEN i = 0 THEN 'Version' ELSE public.email_step_column(l.col_map, i) END;
        CONTINUE WHEN public.email_has_column(target, name);
        IF target IN ('email_contacts', 'email_contacts_completed') THEN
          -- the Google Sheet owns these columns
          CONTINUE WHEN i = 0 AND versions < 2;
          RAISE EXCEPTION 'The Healthcare sheet has no "%" column. Add that header to the sheet first.', name;
        END IF;
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN %I text', target, name);
      END LOOP;
    END LOOP;

    -- A longer sequence must not restart people who already had the old last email.
    IF old_n > 0 AND n > old_n THEN
      EXECUTE format('UPDATE public.%I SET "Status" = %L WHERE lower(btrim(coalesce("Status", %L))) = %L AND btrim(coalesce(%I, %L)) <> %L',
        l.table_name, 'Completed', '', 'not responded', public.email_step_column(l.col_map, old_n - 1), '', '');
    END IF;
    UPDATE public.email_lists SET steps = n WHERE list_key = item.list_key;
  END LOOP;
  RETURN NULL;
END $fn$;

DROP TRIGGER IF EXISTS email_provision_lists ON public.app_settings;
CREATE TRIGGER email_provision_lists AFTER INSERT OR UPDATE OF value ON public.app_settings
  FOR EACH ROW WHEN (NEW.key IN ('email_drafts_maria', 'email_drafts_sales'))
  EXECUTE FUNCTION public.email_provision_lists();

ALTER TABLE IF EXISTS public.orbit_outreach_delivery DROP CONSTRAINT IF EXISTS orbit_outreach_delivery_step_check;
