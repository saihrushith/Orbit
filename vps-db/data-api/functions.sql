-- Orbit DB functions behind the dashboard / bot data API. Bodies are single-quoted (no dollar signs) because the n8n
-- Postgres node runs this text as is. Safe to run again.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Runs one statement built by data-api/query.js; dates always come back in UTC like PostgREST did.
CREATE OR REPLACE FUNCTION public.orbit_exec(stmt text) RETURNS jsonb LANGUAGE plpgsql SET timezone TO 'UTC' AS '
DECLARE r jsonb;
BEGIN
  EXECUTE stmt INTO r;
  RETURN r;
END';

-- A message always belongs to a conversation: found by phone number, created when new.
CREATE OR REPLACE FUNCTION public.auto_link_message_conversation() RETURNS trigger LANGUAGE plpgsql AS '
DECLARE v_conv_id uuid;
BEGIN
  IF NEW.conversation_id IS NULL THEN
    SELECT id INTO v_conv_id FROM public.conversations WHERE phone = NEW.sender_phone LIMIT 1;
    IF v_conv_id IS NULL THEN
      INSERT INTO public.conversations (phone, name, business_phone_number_id, business_phone_label, last_message, last_message_at)
      VALUES (NEW.sender_phone, COALESCE(NEW.sender_name, ''+'' || NEW.sender_phone), COALESCE(NEW.business_phone_number_id, ''1332437583293252''),
        CASE WHEN NEW.business_phone_number_id = ''1326541553874195'' THEN ''Second (+61 424 035 081)'' ELSE ''Main (+61 420 746 737)'' END,
        NEW.body, COALESCE(NEW.created_at, NOW()))
      ON CONFLICT (phone) DO UPDATE SET phone = EXCLUDED.phone
      RETURNING id INTO v_conv_id;
    END IF;
    NEW.conversation_id := v_conv_id;
  END IF;
  RETURN NEW;
END';

-- Every new message refreshes its conversation (last message, unread count, follow-up clock).
CREATE OR REPLACE FUNCTION public.sync_conversation_last_message() RETURNS trigger LANGUAGE plpgsql AS '
BEGIN
  IF NEW.sender_type = ''internal_note'' THEN RETURN NEW; END IF;
  UPDATE public.conversations SET
    last_message = NEW.body,
    last_message_at = NEW.created_at,
    updated_at = NOW(),
    business_phone_number_id = COALESCE(NEW.business_phone_number_id, business_phone_number_id),
    business_phone_label = CASE WHEN COALESCE(NEW.business_phone_number_id, business_phone_number_id) = ''1326541553874195''
      THEN ''Second (+61 424 035 081)'' ELSE ''Main (+61 420 746 737)'' END,
    unread_count = CASE WHEN NEW.sender_type = ''candidate'' THEN unread_count + 1 ELSE unread_count END,
    last_inbound_at = CASE WHEN NEW.sender_type = ''candidate'' THEN NEW.created_at ELSE last_inbound_at END,
    auto_followup_count = CASE WHEN NEW.sender_type = ''candidate'' THEN 0 ELSE auto_followup_count END
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END';

DROP TRIGGER IF EXISTS trg_auto_link_message_conversation ON public.messages;
CREATE TRIGGER trg_auto_link_message_conversation BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.auto_link_message_conversation();
DROP TRIGGER IF EXISTS trg_sync_conversation_last_message ON public.messages;
CREATE TRIGGER trg_sync_conversation_last_message AFTER INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.sync_conversation_last_message();

-- The scheduled follow-up job claims a conversation before messaging it (so two runs never send twice).
-- Whoever sends (the n8n job or /api/auto-followup) must claim here first, so the rules live in one place:
-- a candidate who has written an "@" anywhere (their email) is complete and is never followed up.
CREATE OR REPLACE FUNCTION public.claim_auto_followup(p_conversation_id uuid, p_gap_hours integer, p_window_hours integer) RETURNS integer LANGUAGE plpgsql AS '
DECLARE v_number int;
BEGIN
  UPDATE public.conversations c
  SET auto_followup_count = auto_followup_count + 1, last_auto_followup_at = NOW()
  WHERE c.id = p_conversation_id
    AND c.last_inbound_at > NOW() - make_interval(hours => p_window_hours)
    AND c.last_message_at < NOW() - make_interval(hours => p_gap_hours)
    AND (c.last_auto_followup_at IS NULL OR c.last_auto_followup_at < NOW() - make_interval(hours => p_gap_hours))
    AND NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.conversation_id = c.id AND m.sender_type = ''candidate'' AND m.body ~ ''\S@\S'')
    AND NOT (coalesce(c.email, '''') ~ ''\S@\S'' AND lower(btrim(c.email)) <> ''mkleads@gmail.com'')
  RETURNING auto_followup_count INTO v_number;
  RETURN v_number;
END';

-- Logins: passwords are stored as bcrypt hashes and checked here, never returned.
CREATE TABLE IF NOT EXISTS public.auth_setup_codes (email text PRIMARY KEY, code_hash text NOT NULL, expires_at timestamptz NOT NULL);

CREATE OR REPLACE FUNCTION public.orbit_auth_verify(p_email text, p_password text) RETURNS jsonb LANGUAGE sql AS '
  SELECT to_jsonb(t) FROM (SELECT id, email, name, role, branch, status, is_active FROM public.team_members
    WHERE lower(email) = lower(trim(p_email)) AND role <> ''salesforce_only''
      AND password_hash IS NOT NULL AND password_hash = crypt(p_password, password_hash)) t';

CREATE OR REPLACE FUNCTION public.orbit_auth_verify_salesforce(p_email text, p_password text) RETURNS jsonb LANGUAGE sql AS '
  SELECT to_jsonb(t) FROM (SELECT id, email, name, role, branch, status, is_active FROM public.team_members
    WHERE lower(email) = lower(trim(p_email)) AND role = ''salesforce_only''
      AND password_hash IS NOT NULL AND password_hash = crypt(p_password, password_hash)) t';

CREATE OR REPLACE FUNCTION public.orbit_auth_signup(p_email text, p_name text, p_password text, p_role text, p_branch text) RETURNS jsonb LANGUAGE plpgsql AS '
DECLARE v jsonb;
BEGIN
  IF length(p_password) < 8 THEN RAISE EXCEPTION ''Password must be at least 8 characters''; END IF;
  INSERT INTO public.team_members (email, name, role, branch, status, is_active, password_hash)
  VALUES (lower(trim(p_email)), trim(p_name), p_role, p_branch, ''pending'', false, crypt(p_password, gen_salt(''bf'')))
  RETURNING to_jsonb(team_members) - ''password_hash'' INTO v;
  RETURN v;
END';

CREATE OR REPLACE FUNCTION public.orbit_auth_change_password(p_id uuid, p_old text, p_new text) RETURNS boolean LANGUAGE plpgsql AS '
BEGIN
  IF length(p_new) < 8 THEN RAISE EXCEPTION ''Password must be at least 8 characters''; END IF;
  UPDATE public.team_members SET password_hash = crypt(p_new, gen_salt(''bf'')) WHERE id = p_id AND password_hash IS NOT NULL AND password_hash = crypt(p_old, password_hash);
  RETURN FOUND;
END';

-- One-time code (valid 7 days) that lets a person who has no password yet choose their own.
CREATE OR REPLACE FUNCTION public.orbit_auth_make_setup_code(p_email text) RETURNS text LANGUAGE plpgsql AS '
DECLARE code text := encode(gen_random_bytes(9), ''hex'');
BEGIN
  INSERT INTO public.auth_setup_codes (email, code_hash, expires_at) VALUES (lower(trim(p_email)), crypt(code, gen_salt(''bf'')), now() + interval ''7 days'')
  ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at;
  RETURN code;
END';

CREATE OR REPLACE FUNCTION public.orbit_auth_use_setup_code(p_email text, p_code text, p_new text) RETURNS boolean LANGUAGE plpgsql AS '
BEGIN
  IF length(p_new) < 8 THEN RAISE EXCEPTION ''Password must be at least 8 characters''; END IF;
  PERFORM 1 FROM public.auth_setup_codes WHERE email = lower(trim(p_email)) AND expires_at > now() AND code_hash = crypt(p_code, code_hash);
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.team_members SET password_hash = crypt(p_new, gen_salt(''bf'')) WHERE lower(email) = lower(trim(p_email));
  DELETE FROM public.auth_setup_codes WHERE email = lower(trim(p_email));
  RETURN true;
END';

-- The email workflow saves its log rows here: one object or an array, merged on a key column (merge = true) or
-- skipped when the key already exists (merge = false). A blank message_id is treated as "none" so two mails never clash.
CREATE OR REPLACE FUNCTION public.orbit_save(tbl text, keycol text, input jsonb, merge boolean) RETURNS void LANGUAGE plpgsql AS '
DECLARE cols text; sets text; rows jsonb;
BEGIN
  rows := CASE WHEN jsonb_typeof(input) = ''array'' THEN input ELSE jsonb_build_array(input) END;
  rows := (SELECT coalesce(jsonb_agg(CASE WHEN r ->> ''message_id'' = '''' THEN r - ''message_id'' ELSE r END), ''[]''::jsonb) FROM jsonb_array_elements(rows) r);
  SELECT string_agg(quote_ident(k), '', '' ORDER BY k) INTO cols FROM (
    SELECT DISTINCT k FROM jsonb_array_elements(rows) r, jsonb_object_keys(r) k
    WHERE EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = ''public'' AND c.table_name = tbl AND c.column_name = k)) s;
  IF cols IS NULL THEN RETURN; END IF;
  SELECT string_agg(format(''%I = EXCLUDED.%I'', k, k), '', '' ORDER BY k) INTO sets FROM (
    SELECT DISTINCT k FROM jsonb_array_elements(rows) r, jsonb_object_keys(r) k
    WHERE k <> keycol AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = ''public'' AND c.table_name = tbl AND c.column_name = k)) s;
  EXECUTE format(''INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, %L) ON CONFLICT (%I) %s'',
    tbl, cols, cols, tbl, rows, keycol, CASE WHEN merge AND sets IS NOT NULL THEN ''DO UPDATE SET '' || sets ELSE ''DO NOTHING'' END);
END';

-- The WhatsApp bot writes its lead tabs here instead of to Google Sheets (the sync copies them to the sheets).
-- orbit_lead_save: update the row with this Phone (only the keys given), or add one (columns not given become '').
CREATE OR REPLACE FUNCTION public.orbit_lead_save(tbl text, input jsonb) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE given text[]; every text[]; sets text; n integer; phone text := coalesce(input ->> 'Phone', '');
BEGIN
  SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO every FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = tbl AND c.data_type = 'text' AND c.column_name NOT IN ('_orbit_id');
  SELECT array_agg(k) INTO given FROM jsonb_object_keys(input) k WHERE k = ANY (every);
  IF given IS NULL THEN RETURN 0; END IF;
  IF phone <> '' THEN
    SELECT string_agg(format('%I = %L', k, input ->> k), ', ') INTO sets FROM unnest(given) k;
    EXECUTE format('UPDATE public.%I SET %s WHERE "Phone" = %L', tbl, sets, phone);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RETURN n; END IF;
  END IF;
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s', tbl,
    (SELECT string_agg(quote_ident(c), ', ') FROM unnest(every) c),
    (SELECT string_agg(format('%L', coalesce(input ->> c, '')), ', ') FROM unnest(every) c));
  RETURN 1;
END $f$;

-- orbit_row_update: change the given columns of one row, found by its _orbit_id (what the bot reads as row_number).
CREATE OR REPLACE FUNCTION public.orbit_row_update(tbl text, oid text, input jsonb) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE sets text; n integer;
BEGIN
  SELECT string_agg(format('%I = %L', k, input ->> k), ', ') INTO sets FROM jsonb_object_keys(input) k
    WHERE EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = tbl AND c.column_name = k AND c.data_type = 'text' AND k <> '_orbit_id');
  IF sets IS NULL THEN RETURN 0; END IF;
  EXECUTE format('UPDATE public.%I SET %s WHERE "_orbit_id" = %L', tbl, sets, oid);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $f$;

-- Merges duplicate ATS rows (run after every Leads -> ATS run). Same person = same phone (last 9 digits) and the same
-- position; when both rows name the same position the Reference may differ (the same lead can arrive from two sources).
-- When one row has no position, the References must also agree (or be blank). The removed row is archived in sync_archive.
-- ATS clean-up: one row per phone number (last 9 digits). Runs every minute from the Leads -> ATS workflow, so a duplicate
-- from any source (a lead sheet, the bot, a pasted row, a sheet edit) is merged within a minute.
--   * a row whose Latest Comments say "Repeated Lead" is deleted (unless every row of that phone says so)
--   * the oldest row (by Date, then row number) survives and keeps its Reference, Position and Status
--   * New Comments and Latest Comments of the others are added after it, lines already there are skipped
--   * Screening Date and Candidate Follow-up Date: the latest one; blank name / email / region are filled from the others
--   * every removed row is archived in sync_archive; report rows of a removed row's Reference are removed too
CREATE OR REPLACE FUNCTION public.orbit_ats_date(s text) RETURNS timestamp LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE m text[]; h int; t text := btrim(coalesce(s, ''));
BEGIN
  IF t = '' THEN RETURN NULL; END IF;
  m := regexp_match(t, '^([0-9]{1,2})[/.-]([0-9]{1,2})[/.-]([0-9]{4})(?:[,[:space:]T]+([0-9]{1,2}):([0-9]{2}))?');
  IF m IS NOT NULL THEN
    h := coalesce(m[4]::int, 0);
    IF t ~* '[0-9][[:space:]]*pm' AND h < 12 THEN h := h + 12; END IF;
    IF t ~* '[0-9][[:space:]]*am' AND h = 12 THEN h := 0; END IF;
    RETURN make_timestamp(m[3]::int, m[2]::int, m[1]::int, h, coalesce(m[5]::int, 0), 0);
  END IF;
  m := regexp_match(t, '^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:[T[:space:]]+([0-9]{1,2}):([0-9]{2}))?');
  IF m IS NOT NULL THEN RETURN make_timestamp(m[1]::int, m[2]::int, m[3]::int, coalesce(m[4]::int, 0), coalesce(m[5]::int, 0), 0); END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END$fn$;

-- a followed by the lines of b that a does not have yet
CREATE OR REPLACE FUNCTION public.orbit_merge_text(a text, b text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE acc text := btrim(coalesce(a, '')); seen text[]; l text; added text[] := '{}'; brk text := '[' || chr(13) || chr(10) || ']+';
BEGIN
  IF btrim(coalesce(b, '')) = '' THEN RETURN a; END IF;
  seen := ARRAY(SELECT btrim(x) FROM regexp_split_to_table(acc, brk) x WHERE btrim(x) <> '');
  FOR l IN SELECT btrim(x) FROM regexp_split_to_table(b, brk) x LOOP
    IF l <> '' AND NOT (l = ANY(seen)) THEN added := added || l; seen := seen || l; END IF;
  END LOOP;
  IF array_length(added, 1) IS NULL THEN RETURN a; END IF;
  RETURN CASE WHEN acc = '' THEN '' ELSE acc || chr(10) END || array_to_string(added, chr(10));
END$fn$;

-- the later of two dates written as text (blank loses; text that is not a date loses to one that is)
CREATE OR REPLACE FUNCTION public.orbit_latest_date(a text, b text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE ta timestamp := public.orbit_ats_date(a); tb timestamp := public.orbit_ats_date(b);
BEGIN
  IF btrim(coalesce(b, '')) = '' THEN RETURN a; END IF;
  IF btrim(coalesce(a, '')) = '' THEN RETURN b; END IF;
  IF tb IS NOT NULL AND (ta IS NULL OR tb > ta) THEN RETURN b; END IF;
  RETURN a;
END$fn$;

CREATE OR REPLACE FUNCTION public.orbit_ats_tidy(apply boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  k text; ids bigint[]; keep bigint[]; o public.ats%ROWTYPE; sv public.ats%ROWTYPE; rid bigint;
  nm text; em text; alt text; reg text; pos text; ref text; st text; nc text; lc text; sd text; fu text;
  merged int := 0; repeated int := 0; groups int := 0; res jsonb := '[]'; rtab text;
  rtables text[] := ARRAY['report_health_care', 'report_blank', 'report_migration', 'report_organic_migration', 'report_scania', 'report_toyota'];
  blank constant text := '';
BEGIN
  FOR k IN
    SELECT x.k FROM (SELECT right(regexp_replace(coalesce("PhoneNumber", ''), '[^0-9]', '', 'g'), 9) AS k FROM public.ats) x
    WHERE length(x.k) >= 8 GROUP BY x.k HAVING count(*) > 1 ORDER BY x.k
  LOOP
    groups := groups + 1;
    ids := ARRAY(SELECT id FROM public.ats WHERE right(regexp_replace(coalesce("PhoneNumber", ''), '[^0-9]', '', 'g'), 9) = k
                 ORDER BY public.orbit_ats_date("Date") NULLS LAST, id);
    keep := ARRAY(SELECT id FROM public.ats WHERE id = ANY(ids) AND coalesce("Latest Comments", '') NOT ILIKE '%repeated lead%'
                  ORDER BY array_position(ids, id));
    IF coalesce(array_length(keep, 1), 0) = 0 THEN keep := ids; END IF;   -- every row says repeated: still one row stays

    -- 1. rows marked "Repeated Lead" go
    FOR rid IN SELECT id FROM unnest(ids) id WHERE NOT (id = ANY(keep)) LOOP
      SELECT * INTO o FROM public.ats WHERE id = rid;
      repeated := repeated + 1;
      res := res || jsonb_build_array(jsonb_build_object('removed', o.id, 'kept', keep[1], 'why', 'repeated lead', 'name', o."Full Name", 'phone', o."PhoneNumber"));
      IF apply THEN
        FOREACH rtab IN ARRAY rtables LOOP
          IF to_regclass('public.' || quote_ident(rtab)) IS NOT NULL THEN
            EXECUTE format('DELETE FROM public.%I WHERE right(regexp_replace(coalesce("PhoneNumber", %L), %L, %L, %L), 9) = %L AND lower(btrim(coalesce("References", %L))) = lower(btrim(%L)) AND lower(btrim(coalesce("References", %L))) <> lower(btrim(coalesce((SELECT "References" FROM public.ats WHERE id = %s), %L)))',
              rtab, blank, '[^0-9]', blank, 'g', k, blank, coalesce(o."References", blank), blank, keep[1], blank);
          END IF;
        END LOOP;
        INSERT INTO public.sync_archive (table_name, orbit_id, row_data, reason) VALUES ('ats', o._orbit_id, to_jsonb(o) - 'id', 'repeated lead, phone ' || k);
        DELETE FROM public.ats WHERE id = o.id;
      END IF;
    END LOOP;

    -- 2. the oldest remaining row survives, the others are merged into it
    IF coalesce(array_length(keep, 1), 0) < 2 THEN CONTINUE; END IF;
    SELECT * INTO sv FROM public.ats WHERE id = keep[1];
    nm := sv."Full Name"; em := sv."Email"; alt := sv."AlternateEmail"; reg := sv."Region"; pos := sv."Position"; ref := sv."References";
    st := sv."Status"; nc := sv."New Comments"; lc := sv."Latest Comments"; sd := sv."Screening Date"; fu := sv."Candidate Follow-up Date";
    FOR i IN 2 .. array_length(keep, 1) LOOP
      SELECT * INTO o FROM public.ats WHERE id = keep[i];
      IF btrim(coalesce(nm, '')) IN ('', '.') THEN nm := o."Full Name"; END IF;
      IF btrim(coalesce(em, '')) = '' THEN em := o."Email"; END IF;
      IF btrim(coalesce(alt, '')) = '' THEN alt := o."AlternateEmail"; END IF;
      IF btrim(coalesce(reg, '')) = '' THEN reg := o."Region"; END IF;
      IF btrim(coalesce(pos, '')) = '' THEN pos := o."Position"; END IF;
      IF btrim(coalesce(ref, '')) = '' THEN ref := o."References"; END IF;
      IF btrim(coalesce(st, '')) = '' THEN st := o."Status"; END IF;
      nc := public.orbit_merge_text(nc, o."New Comments");
      lc := public.orbit_merge_text(lc, o."Latest Comments");
      sd := public.orbit_latest_date(sd, o."Screening Date");
      fu := public.orbit_latest_date(fu, o."Candidate Follow-up Date");
      merged := merged + 1;
      res := res || jsonb_build_array(jsonb_build_object('removed', o.id, 'kept', sv.id, 'why', 'duplicate', 'name', o."Full Name", 'phone', o."PhoneNumber",
        'removed_ref', o."References", 'kept_ref', sv."References", 'removed_pos', o."Position", 'kept_pos', sv."Position"));
    END LOOP;
    IF apply THEN
      UPDATE public.ats SET "Full Name" = nm, "Email" = em, "AlternateEmail" = alt, "Region" = reg, "Position" = pos, "References" = ref, "Status" = st,
        "New Comments" = nc, "Latest Comments" = lc, "Screening Date" = sd, "Candidate Follow-up Date" = fu WHERE id = sv.id;
      FOR i IN 2 .. array_length(keep, 1) LOOP
        SELECT * INTO o FROM public.ats WHERE id = keep[i];
        FOREACH rtab IN ARRAY rtables LOOP
          IF to_regclass('public.' || quote_ident(rtab)) IS NOT NULL THEN
            EXECUTE format('DELETE FROM public.%I WHERE right(regexp_replace(coalesce("PhoneNumber", %L), %L, %L, %L), 9) = %L AND lower(btrim(coalesce("References", %L))) = lower(btrim(%L)) AND lower(btrim(coalesce("References", %L))) <> lower(btrim(%L))',
              rtab, blank, '[^0-9]', blank, 'g', k, blank, coalesce(o."References", blank), blank, coalesce(ref, blank));
          END IF;
        END LOOP;
        INSERT INTO public.sync_archive (table_name, orbit_id, row_data, reason) VALUES ('ats', o._orbit_id, to_jsonb(o) - 'id', 'duplicate of ATS row ' || sv._orbit_id);
        DELETE FROM public.ats WHERE id = o.id;
      END LOOP;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('merged', merged + repeated, 'duplicates_merged', merged, 'repeated_deleted', repeated, 'groups', groups, 'rows', res);
END$fn$;
