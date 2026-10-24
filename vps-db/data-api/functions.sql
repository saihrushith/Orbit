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
CREATE OR REPLACE FUNCTION public.claim_auto_followup(p_conversation_id uuid, p_gap_hours integer, p_window_hours integer) RETURNS integer LANGUAGE plpgsql AS '
DECLARE v_number int;
BEGIN
  UPDATE public.conversations
  SET auto_followup_count = auto_followup_count + 1, last_auto_followup_at = NOW()
  WHERE id = p_conversation_id
    AND last_inbound_at > NOW() - make_interval(hours => p_window_hours)
    AND last_message_at < NOW() - make_interval(hours => p_gap_hours)
    AND (last_auto_followup_at IS NULL OR last_auto_followup_at < NOW() - make_interval(hours => p_gap_hours))
  RETURNING auto_followup_count INTO v_number;
  RETURN v_number;
END';

-- Logins: passwords are stored as bcrypt hashes and checked here, never returned.
CREATE TABLE IF NOT EXISTS public.auth_setup_codes (email text PRIMARY KEY, code_hash text NOT NULL, expires_at timestamptz NOT NULL);

CREATE OR REPLACE FUNCTION public.orbit_auth_verify(p_email text, p_password text) RETURNS jsonb LANGUAGE sql AS '
  SELECT to_jsonb(t) FROM (SELECT id, email, name, role, branch, status, is_active FROM public.team_members
    WHERE lower(email) = lower(trim(p_email)) AND password_hash IS NOT NULL AND password_hash = crypt(p_password, password_hash)) t';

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
CREATE OR REPLACE FUNCTION public.orbit_ats_tidy(apply boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE r public.ats%ROWTYPE; kp public.ats%ROWTYPE; rk text; res jsonb := '[]'; n int := 0; nc text;
BEGIN
  FOR r IN SELECT * FROM public.ats ORDER BY id LOOP
    rk := right(regexp_replace(coalesce(r."PhoneNumber", ''), '[^0-9]', '', 'g'), 9);
    IF length(rk) < 8 THEN CONTINUE; END IF;
    SELECT * INTO kp FROM public.ats k WHERE k.id < r.id
      AND right(regexp_replace(coalesce(k."PhoneNumber", ''), '[^0-9]', '', 'g'), 9) = rk
      AND (
        (btrim(coalesce(k."Position", '')) <> '' AND lower(btrim(k."Position")) = lower(btrim(coalesce(r."Position", ''))))
        OR ((btrim(coalesce(k."Position", '')) = '' OR btrim(coalesce(r."Position", '')) = '')
            AND (lower(btrim(coalesce(k."References", ''))) = lower(btrim(coalesce(r."References", ''))) OR btrim(coalesce(k."References", '')) = '' OR btrim(coalesce(r."References", '')) = ''))
      )
      ORDER BY k.id LIMIT 1;
    IF NOT FOUND THEN CONTINUE; END IF;
    n := n + 1;
    res := res || jsonb_build_array(jsonb_build_object('removed', r.id, 'kept', kp.id, 'name', r."Full Name", 'phone', r."PhoneNumber", 'position', r."Position", 'removed_ref', r."References", 'kept_ref', kp."References"));
    IF apply THEN
      nc := nullif(btrim(coalesce(kp."New Comments", '')), '');
      IF nullif(btrim(coalesce(r."New Comments", '')), '') IS NOT NULL AND (nc IS NULL OR position(btrim(r."New Comments") in nc) = 0) THEN
        nc := CASE WHEN nc IS NULL THEN btrim(r."New Comments") ELSE nc || chr(10) || btrim(r."New Comments") END;
      END IF;
      UPDATE public.ats SET
        "Full Name" = coalesce(nullif(nullif(btrim("Full Name"), ''), '.'), r."Full Name"),
        "Email" = coalesce(nullif(btrim("Email"), ''), r."Email"),
        "Position" = coalesce(nullif(btrim("Position"), ''), r."Position"),
        "References" = CASE WHEN lower(btrim(coalesce("References", ''))) IN ('', 'marketing leads') AND nullif(btrim(coalesce(r."References", '')), '') IS NOT NULL THEN r."References" ELSE "References" END,
        "Region" = coalesce(nullif(btrim("Region"), ''), r."Region"),
        "Status" = CASE WHEN coalesce(nullif(btrim("Status"), ''), 'Sourced') = 'Sourced' AND nullif(btrim(coalesce(r."Status", '')), '') IS NOT NULL THEN r."Status" ELSE "Status" END,
        "New Comments" = nc,
        "Latest Comments" = coalesce(nullif(btrim("Latest Comments"), ''), r."Latest Comments"),
        "Screening Date" = coalesce(nullif(btrim("Screening Date"), ''), r."Screening Date"),
        "Candidate Follow-up Date" = coalesce(nullif(btrim("Candidate Follow-up Date"), ''), r."Candidate Follow-up Date")
      WHERE id = kp.id;
      INSERT INTO public.sync_archive (table_name, orbit_id, row_data, reason) VALUES ('ats', r._orbit_id, to_jsonb(r) - 'id', 'duplicate of ATS row ' || kp._orbit_id);
      DELETE FROM public.ats WHERE id = r.id;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('merged', n, 'rows', res);
END$function$;
