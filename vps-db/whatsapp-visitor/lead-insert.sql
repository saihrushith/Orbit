-- Applied 2026-11-27. Used by the WhatsApp Visitor Visa (081) workflow so a returning lead can have a second row.
-- orbit_lead_insert: always adds a new row (any given text columns). orbit_lead_save_latest: updates only the NEWEST
-- row with that Phone (orbit_lead_save updates every row with the phone), or adds one when there is none.
CREATE OR REPLACE FUNCTION public.orbit_lead_insert(tbl text, input jsonb) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE every text[];
BEGIN
  SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO every FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = tbl AND c.data_type = 'text' AND c.column_name NOT IN ('_orbit_id');
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s', tbl,
    (SELECT string_agg(quote_ident(c), ', ') FROM unnest(every) c),
    (SELECT string_agg(format('%L', coalesce(input ->> c, '')), ', ') FROM unnest(every) c));
  RETURN 1;
EXCEPTION WHEN OTHERS THEN   -- a failed lead row must never roll back the chat state saved in the same query
  RAISE WARNING 'orbit_lead_insert %: %', tbl, SQLERRM; RETURN -1;
END $f$;

CREATE OR REPLACE FUNCTION public.orbit_lead_save_latest(tbl text, input jsonb) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE given text[]; every text[]; sets text; n integer; phone text := coalesce(input ->> 'Phone', '');
BEGIN
  SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO every FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = tbl AND c.data_type = 'text' AND c.column_name NOT IN ('_orbit_id');
  SELECT array_agg(k) INTO given FROM jsonb_object_keys(input) k WHERE k = ANY (every);
  IF given IS NULL THEN RETURN 0; END IF;
  IF phone <> '' THEN
    SELECT string_agg(format('%I = %L', k, input ->> k), ', ') INTO sets FROM unnest(given) k;
    EXECUTE format('UPDATE public.%I SET %s WHERE id = (SELECT max(id) FROM public.%I WHERE "Phone" = %L)', tbl, sets, tbl, phone);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RETURN n; END IF;
  END IF;
  RETURN public.orbit_lead_insert(tbl, input);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'orbit_lead_save_latest %: %', tbl, SQLERRM; RETURN -1;
END $f$;

CREATE TABLE IF NOT EXISTS public.visitor_chat_state (phone text PRIMARY KEY, state jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
