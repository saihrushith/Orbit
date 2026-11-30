-- Deeksha's mailbox in the same shape as the old email system, so the Outlook-style screen, the Google Sheet and the analytics work the same way.
--   dk_email_messages / dk_email_campaign_leads / dk_email_daily_summaries   same columns as email_messages / email_campaign_leads / email_daily_summaries
--   dk_email_contacts                                                        same columns as email_contacts (the "Sheet6" tab of the Google Sheet)
-- The automation engine (mail_* tables, mail_plan / mail_record_sent / mail_record_reply) mirrors every email and reply into these tables.
-- Sheet functions: dk_sheet_import (new contacts typed in the sheet), dk_sheet_status (the automation columns for the rows of the sheet), dk_tab_values (output tabs).

CREATE TABLE IF NOT EXISTS public.dk_email_messages (LIKE public.email_messages INCLUDING ALL);
CREATE TABLE IF NOT EXISTS public.dk_email_campaign_leads (LIKE public.email_campaign_leads INCLUDING ALL);
CREATE TABLE IF NOT EXISTS public.dk_email_daily_summaries (LIKE public.email_daily_summaries INCLUDING ALL);
CREATE TABLE IF NOT EXISTS public.dk_email_contacts (LIKE public.email_contacts INCLUDING ALL);
CREATE INDEX IF NOT EXISTS idx_dk_email_contacts_email ON public.dk_email_contacts (lower(btrim("Email")));
CREATE INDEX IF NOT EXISTS idx_dk_email_messages_date ON public.dk_email_messages (date DESC);

CREATE OR REPLACE FUNCTION public.dk_ist_iso(p timestamptz DEFAULT now()) RETURNS text LANGUAGE sql STABLE AS $fn$
  SELECT to_char(p AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS') || '+05:30'
$fn$;

CREATE OR REPLACE FUNCTION public.dk_bump_summary(p_sent integer, p_bounced integer, p_auto integer, p_hot integer, p_warm integer, p_cold integer) RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  INSERT INTO public.dk_email_daily_summaries (summary_date, total_sent, bounced, automated_reply, hot, warm, cold)
    VALUES (today, p_sent, p_bounced, p_auto, p_hot, p_warm, p_cold)
    ON CONFLICT (summary_date) DO UPDATE SET total_sent = public.dk_email_daily_summaries.total_sent + p_sent, bounced = public.dk_email_daily_summaries.bounced + p_bounced,
      automated_reply = public.dk_email_daily_summaries.automated_reply + p_auto, hot = public.dk_email_daily_summaries.hot + p_hot,
      warm = public.dk_email_daily_summaries.warm + p_warm, cold = public.dk_email_daily_summaries.cold + p_cold, updated_at = now();
  UPDATE public.dk_email_daily_summaries SET
    delivery_rate = CASE WHEN total_sent > 0 THEN round(100.0 * (total_sent - bounced) / total_sent, 2) ELSE 0 END,
    response_rate = CASE WHEN total_sent > 0 THEN round(100.0 * (hot + warm + cold) / total_sent, 2) ELSE 0 END
    WHERE summary_date = today;
END
$fn$;

-- the sheet row of a contact exists (a contact added in the dashboard also appears in the sheet)
CREATE OR REPLACE FUNCTION public.dk_ensure_contact(p_email text, p_name text, p_company text, p_role text) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.dk_email_contacts WHERE lower(btrim("Email")) = lower(p_email)) THEN
    INSERT INTO public.dk_email_contacts ("Date", "Full name ", "Designation", "Email", "Company Name")
      VALUES (to_char(now() AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY'), p_name, p_role, lower(p_email), p_company);
  END IF;
END
$fn$;

CREATE OR REPLACE FUNCTION public.dk_mirror_sent(p jsonb) RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  c record;
  step integer := (p->>'step')::integer;
  iso text := public.dk_ist_iso();
  final boolean := coalesce((p->>'final')::boolean, false);
BEGIN
  SELECT m.id, m.email, m.name, m.company, m.role, a.from_email, a.from_name INTO c
    FROM public.mail_contacts m JOIN public.mail_accounts a ON a.id = m.account_id WHERE m.id = (p->>'id')::bigint;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM public.dk_ensure_contact(c.email, c.name, c.company, c.role);
  INSERT INTO public.dk_email_messages (thread_id, direction, folder, sender_email, sender_name, recipient_email, recipient_name, subject, body_text, company, contact_name, is_read, message_id, date)
    VALUES ('thread_' || regexp_replace(lower(c.email), '[^a-z0-9]+', '_', 'g'), 'outbound', 'sent', c.from_email, c.from_name, c.email, c.name, p->>'subject', p->>'body', c.company, c.name, true, p->>'message_id', now());
  INSERT INTO public.dk_email_campaign_leads (email, company, contact_name, role, status, main_sent_date, followup_sent_date, lead_class, lead_reason, assigned_to)
    VALUES (c.email, c.company, c.name, c.role, CASE WHEN step = 0 THEN 'Main Sent' ELSE 'Follow Up Sent' END, CASE WHEN step = 0 THEN now() END, CASE WHEN step > 0 THEN now() END,
      'Neutral', CASE WHEN step = 0 THEN 'Outreach sent' ELSE 'Follow-up email sent' END, c.from_email)
    ON CONFLICT (email) DO UPDATE SET status = EXCLUDED.status, followup_sent_date = coalesce(EXCLUDED.followup_sent_date, public.dk_email_campaign_leads.followup_sent_date),
      main_sent_date = coalesce(public.dk_email_campaign_leads.main_sent_date, EXCLUDED.main_sent_date), lead_reason = EXCLUDED.lead_reason, updated_at = now();
  UPDATE public.dk_email_contacts SET
    "Status" = CASE WHEN final THEN 'Completed' ELSE 'Not Responded' END,
    "Main Sent Date" = CASE WHEN step = 0 THEN iso ELSE "Main Sent Date" END,
    "Follow-up 1 Sent Date" = CASE WHEN step = 1 THEN iso ELSE "Follow-up 1 Sent Date" END,
    "Follow-up 2 Sent Date" = CASE WHEN step = 2 THEN iso ELSE "Follow-up 2 Sent Date" END,
    "Follow-up 3 Sent Date" = CASE WHEN step = 3 THEN iso ELSE "Follow-up 3 Sent Date" END,
    "Follow-up 4 Sent Date" = CASE WHEN step = 4 THEN iso ELSE "Follow-up 4 Sent Date" END,
    "Last Message ID" = coalesce(nullif(p->>'message_id', ''), "Last Message ID"),
    "Original Message ID" = CASE WHEN step = 0 THEN coalesce(nullif(p->>'message_id', ''), "Original Message ID") ELSE "Original Message ID" END,
    "Lead Reason" = CASE WHEN step = 0 THEN 'Outreach sent' ELSE 'Follow-up email sent' END,
    "Lead Class" = coalesce(nullif("Lead Class", ''), 'Neutral'),
    "Valid/Invalid" = coalesce(nullif("Valid/Invalid", ''), 'Valid')
    WHERE lower(btrim("Email")) = lower(c.email);
  PERFORM public.dk_bump_summary(1, 0, 0, 0, 0, 0);
END
$fn$;

-- 2026-11-30: recipient falls back to the reply mailbox while mail_accounts.from_email is unset; v_ names avoid column clashes
CREATE OR REPLACE FUNCTION public.dk_mirror_reply(p jsonb, cid bigint)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  c record;
  v_cls text := p->>'class';
  v_iso text := public.dk_ist_iso();
  v_label text := CASE p->>'class' WHEN 'hot' THEN 'Hot' WHEN 'warm' THEN 'Warm' WHEN 'cold' THEN 'Cold' ELSE 'Neutral' END;
  v_folder text := CASE p->>'class' WHEN 'bounce' THEN 'bounced' WHEN 'auto' THEN 'auto_reply' ELSE 'inbox' END;
  v_email text := lower(trim(p->>'from_email'));
  v_status text := CASE p->>'class' WHEN 'bounce' THEN 'Bounced' WHEN 'unsubscribe' THEN 'Unsubscribed' WHEN 'auto' THEN NULL ELSE 'Responded' END;
  v_reason text := coalesce(nullif(left(p->>'reason', 300), ''), CASE p->>'class' WHEN 'hot' THEN 'Interested in the offer' WHEN 'cold' THEN 'Not interested' WHEN 'warm' THEN 'Replied, interest unclear' WHEN 'unsubscribe' THEN 'Asked to stop emails' WHEN 'bounce' THEN 'Address rejected the email' ELSE 'Automatic reply' END);
  -- the account's sender address is not set while the mailbox automation is off: fall back to the mailbox the replies arrive in
  v_to text := coalesce((SELECT a.from_email FROM public.mail_accounts a WHERE a.name = coalesce(p->>'account', 'Deeksha')), 'migrationassistant12@orbitsi.com');
BEGIN
  SELECT m.email, m.name, m.company INTO c FROM public.mail_contacts m WHERE m.id = cid;
  IF FOUND THEN v_email := lower(trim(c.email)); END IF;
  INSERT INTO public.dk_email_messages (thread_id, direction, folder, sender_email, sender_name, recipient_email, subject, body_text, company, contact_name, lead_class, lead_reason, is_read, message_id, date)
    VALUES ('thread_' || regexp_replace(v_email, '[^a-z0-9]+', '_', 'g'), 'inbound', v_folder, p->>'from_email', coalesce(c.name, p->>'from_email'), v_to,
      p->>'subject', p->>'body', c.company, c.name, v_label, v_reason, false, nullif(p->>'message_id', ''), now());
  IF cid IS NOT NULL THEN
    UPDATE public.dk_email_campaign_leads l SET status = coalesce(v_status, l.status), responded_date = now(), reply_type = v_cls, reply_snippet = left(coalesce(p->>'body', ''), 300), lead_class = v_label, lead_reason = v_reason,
      auto_reply_date = CASE WHEN v_cls = 'auto' THEN now() ELSE l.auto_reply_date END, bounce_date = CASE WHEN v_cls = 'bounce' THEN now() ELSE l.bounce_date END, updated_at = now() WHERE lower(l.email) = v_email;
    UPDATE public.dk_email_contacts SET
      "Status" = coalesce(v_status, "Status"), "Responded Date" = CASE WHEN v_cls IN ('auto', 'bounce') THEN "Responded Date" ELSE v_iso END,
      "Reply Type" = CASE v_cls WHEN 'bounce' THEN 'Bounced' WHEN 'auto' THEN 'Auto Reply' WHEN 'unsubscribe' THEN 'Unsubscribe' ELSE 'Reply' END,
      "Reply Snippet" = left(coalesce(p->>'body', ''), 300), "Auto Reply Date" = CASE WHEN v_cls = 'auto' THEN v_iso ELSE "Auto Reply Date" END,
      "Bounce Date" = CASE WHEN v_cls = 'bounce' THEN v_iso ELSE "Bounce Date" END, "Lead Class" = v_label, "Lead Reason" = v_reason
      WHERE lower(btrim("Email")) = v_email;
  END IF;
  PERFORM public.dk_bump_summary(0, CASE WHEN v_cls = 'bounce' THEN 1 ELSE 0 END, CASE WHEN v_cls = 'auto' THEN 1 ELSE 0 END, CASE WHEN v_cls = 'hot' THEN 1 ELSE 0 END, CASE WHEN v_cls = 'warm' THEN 1 ELSE 0 END, CASE WHEN v_cls = 'cold' THEN 1 ELSE 0 END);
END
$function$;

-- the engine functions now also write the old-shaped tables
CREATE OR REPLACE FUNCTION public.mail_record_sent(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF coalesce((p->>'failed')::boolean, false) THEN
    UPDATE public.mail_contacts SET status = 'invalid', next_due = NULL, notes = left(coalesce(p->>'error', 'Send failed'), 500) WHERE id = (p->>'id')::bigint;
    UPDATE public.dk_email_contacts SET "Status" = 'Invalid', "Valid/Invalid" = 'Invalid', "Validation Detail" = left(coalesce(p->>'error', 'Send failed'), 300)
      WHERE lower(btrim("Email")) = (SELECT email FROM public.mail_contacts WHERE id = (p->>'id')::bigint);
    RETURN jsonb_build_object('ok', false, 'failed', true);
  END IF;
  UPDATE public.mail_contacts SET
    status = CASE WHEN coalesce((p->>'final')::boolean, false) THEN 'completed' ELSE 'active' END,
    step = (p->>'step')::integer + 1, last_sent_at = now(), next_due = nullif(p->>'next_due', '')::date
  WHERE id = (p->>'id')::bigint;
  INSERT INTO public.mail_messages (account_id, contact_id, direction, step, subject, body, message_id)
    VALUES ((p->>'account_id')::bigint, (p->>'id')::bigint, 'out', (p->>'step')::integer, p->>'subject', p->>'body', p->>'message_id');
  INSERT INTO public.mail_daily (account_id, day, sent) VALUES ((p->>'account_id')::bigint, today, 1)
    ON CONFLICT (account_id, day) DO UPDATE SET sent = public.mail_daily.sent + 1;
  UPDATE public.mail_accounts SET connected_at = now() WHERE id = (p->>'account_id')::bigint;
  PERFORM public.dk_mirror_sent(p);
  RETURN jsonb_build_object('ok', true);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mail_record_reply(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  acct bigint;
  cid bigint;
  today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  cls text := p->>'class';
BEGIN
  SELECT id INTO acct FROM public.mail_accounts WHERE name = coalesce(p->>'account', 'Deeksha');
  IF acct IS NULL THEN RETURN jsonb_build_object('ok', false); END IF;
  SELECT id INTO cid FROM public.mail_contacts WHERE account_id = acct AND email = lower(trim(p->>'from_email'));
  IF cid IS NULL AND cls = 'bounce' THEN
    SELECT c.id INTO cid FROM public.mail_contacts c WHERE c.account_id = acct AND c.last_sent_at IS NOT NULL
      AND position(lower(c.email) IN lower(coalesce(p->>'body', '') || ' ' || coalesce(p->>'subject', ''))) > 0
      ORDER BY c.last_sent_at DESC LIMIT 1;
  END IF;
  INSERT INTO public.mail_messages (account_id, contact_id, direction, subject, body, message_id, class)
    VALUES (acct, cid, 'in', p->>'subject', p->>'body', p->>'message_id', cls);
  IF cid IS NOT NULL THEN
    UPDATE public.mail_contacts SET reply_class = cls, reply_at = now(), status = coalesce(nullif(p->>'status_after', ''), status), next_due = CASE WHEN nullif(p->>'status_after', '') IS NULL THEN next_due ELSE NULL END
      WHERE id = cid;
  END IF;
  INSERT INTO public.mail_daily (account_id, day, replies, bounces) VALUES (acct, today, CASE WHEN cls = 'bounce' THEN 0 ELSE 1 END, CASE WHEN cls = 'bounce' THEN 1 ELSE 0 END)
    ON CONFLICT (account_id, day) DO UPDATE SET replies = public.mail_daily.replies + CASE WHEN cls = 'bounce' THEN 0 ELSE 1 END, bounces = public.mail_daily.bounces + CASE WHEN cls = 'bounce' THEN 1 ELSE 0 END;
  UPDATE public.mail_accounts SET connected_at = now() WHERE id = acct;
  PERFORM public.dk_mirror_reply(p, cid);
  RETURN jsonb_build_object('ok', true, 'contact_id', cid);
END
$fn$;

-- New contacts typed or pasted in the Google Sheet (an array of rows keyed by the sheet's headings): add the new emails.
CREATE OR REPLACE FUNCTION public.dk_sheet_import(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  cols text;
  fresh jsonb;
  acct bigint;
  n integer;
BEGIN
  SELECT id INTO acct FROM public.mail_accounts WHERE name = 'Deeksha';
  SELECT coalesce(jsonb_agg(r), '[]'::jsonb) INTO fresh FROM (
    SELECT DISTINCT ON (lower(btrim(x->>'Email'))) x AS r FROM jsonb_array_elements(p) x
    WHERE btrim(coalesce(x->>'Email', '')) ~* '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$'
      AND NOT EXISTS (SELECT 1 FROM public.dk_email_contacts c WHERE lower(btrim(c."Email")) = lower(btrim(x->>'Email')))
  ) t;
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'dk_email_contacts' AND column_name NOT IN ('id', '_orbit_id');
  EXECUTE format('INSERT INTO public.dk_email_contacts (%1$s) SELECT %1$s FROM jsonb_populate_recordset(NULL::public.dk_email_contacts, $1)', cols) USING fresh;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO public.mail_contacts (account_id, email, name, company, role)
    SELECT acct, lower(btrim(r->>'Email')), coalesce(nullif(btrim(r->>'Full name '), ''), btrim(concat_ws(' ', r->>'First Name', r->>'Last Name'))), r->>'Company Name', r->>'Designation'
    FROM jsonb_array_elements(fresh) r ON CONFLICT (account_id, email) DO NOTHING;
  RETURN jsonb_build_object('added', n);
END
$fn$;

-- The automation columns (Status to Lead Reason) for the given emails: [{email, v:[...15 values...]}]
CREATE OR REPLACE FUNCTION public.dk_sheet_status(p jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_build_object('email', lower(btrim("Email")), 'v', jsonb_build_array(coalesce("Status", ''), coalesce("Main Sent Date", ''), coalesce("Follow-up 1 Sent Date", ''), coalesce("Follow-up 2 Sent Date", ''),
    coalesce("Follow-up 3 Sent Date", ''), coalesce("Follow-up 4 Sent Date", ''), coalesce("Responded Date", ''), coalesce("Original Message ID", ''), coalesce("Last Message ID", ''), coalesce("Reply Type", ''),
    coalesce("Reply Snippet", ''), coalesce("Auto Reply Date", ''), coalesce("Bounce Date", ''), coalesce("Lead Class", ''), coalesce("Lead Reason", '')))), '[]'::jsonb)
  FROM public.dk_email_contacts WHERE lower(btrim("Email")) IN (SELECT jsonb_array_elements_text(p))
$fn$;

-- The output tabs: 'Completed Contact' and 'Summary' as a header row plus rows.
CREATE OR REPLACE FUNCTION public.dk_tab_values(p_tab text) RETURNS jsonb LANGUAGE plpgsql STABLE AS $fn$
BEGIN
  IF p_tab = 'Summary' THEN
    RETURN (SELECT jsonb_build_array(jsonb_build_array('Date', 'Total Mails Sent', 'Bounced', 'Automated Reply', 'Hot', 'Warm', 'Cold', 'Last Updated')) ||
      coalesce(jsonb_agg(jsonb_build_array(summary_date::text, total_sent::text, bounced::text, automated_reply::text, hot::text, warm::text, cold::text, public.dk_ist_iso(updated_at)) ORDER BY summary_date), '[]'::jsonb)
      FROM public.dk_email_daily_summaries);
  END IF;
  RETURN (SELECT jsonb_build_array(jsonb_build_array('Date', 'Full name', 'Email', 'Company Name', 'Designation', 'Status', 'Main Sent Date', 'Responded Date', 'Reply Type', 'Lead Class', 'Lead Reason')) ||
    coalesce(jsonb_agg(jsonb_build_array(coalesce("Date", ''), coalesce("Full name ", ''), coalesce("Email", ''), coalesce("Company Name", ''), coalesce("Designation", ''), coalesce("Status", ''), coalesce("Main Sent Date", ''),
      coalesce("Responded Date", ''), coalesce("Reply Type", ''), coalesce("Lead Class", ''), coalesce("Lead Reason", '')) ORDER BY id), '[]'::jsonb)
    FROM public.dk_email_contacts WHERE "Status" IN ('Responded', 'Bounced', 'Invalid', 'Completed', 'Unsubscribed'));
END
$fn$;
