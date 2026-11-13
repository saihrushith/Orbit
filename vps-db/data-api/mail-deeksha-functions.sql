-- Functions the n8n workflow "Email automation - Deeksha" calls (the dashboard never does). Everything in IST.
--   mail_plan(account, batch)   who gets an email now: [] unless it is a working day, past the send time, not paused and under today's cap
--   mail_record_sent(payload)   after an email went out: move the contact on, log the message, count it today
--   mail_record_reply(payload)  after a reply arrived: log it, set the contact's reply type and status, count it today

CREATE OR REPLACE FUNCTION public.mail_plan(p_account text DEFAULT 'Deeksha', p_batch integer DEFAULT 3) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  a record;
  ist timestamp := (now() AT TIME ZONE 'Asia/Kolkata');
  today date := ist::date;
  sent_today integer;
  sending_days integer;
  cap integer;
  take integer;
  result jsonb;
BEGIN
  SELECT * INTO a FROM public.mail_accounts WHERE name = p_account;
  IF NOT FOUND OR a.paused THEN RETURN '[]'::jsonb; END IF;
  IF extract(isodow FROM today) > 5 OR EXISTS (SELECT 1 FROM public.work_holidays h WHERE h.day = today) THEN RETURN '[]'::jsonb; END IF;
  IF to_char(ist, 'HH24:MI') < a.send_time THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(max(d.sent), 0) INTO sent_today FROM public.mail_daily d WHERE d.account_id = a.id AND d.day = today;
  SELECT count(*) INTO sending_days FROM public.mail_daily d WHERE d.account_id = a.id AND d.sent > 0 AND d.day < today;
  cap := LEAST(a.daily_cap, a.ramp_start + a.ramp_step * sending_days);
  take := LEAST(p_batch, cap - sent_today);
  IF take <= 0 THEN RETURN '[]'::jsonb; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO result FROM (
    SELECT c.id, c.email, c.name, c.company, c.role, c.step, t.subject, t.body, a.from_name, a.from_email, a.id AS account_id, a.gaps,
      (SELECT coalesce(jsonb_agg(h.day::text), '[]'::jsonb) FROM public.work_holidays h) AS holidays
    FROM public.mail_contacts c
    JOIN public.mail_templates t ON t.account_id = c.account_id AND t.step = c.step AND t.active AND t.subject <> '' AND t.body <> ''
    WHERE c.account_id = a.id AND c.step < 5 AND (c.status = 'queued' OR (c.status = 'active' AND c.next_due <= today))
    ORDER BY (c.status = 'active') DESC, c.next_due NULLS LAST, c.id
    LIMIT take
  ) r;
  RETURN result;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mail_record_sent(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  UPDATE public.mail_contacts SET
    status = CASE WHEN coalesce((p->>'final')::boolean, false) THEN 'completed' ELSE 'active' END,
    step = (p->>'step')::integer + 1,
    last_sent_at = now(),
    next_due = nullif(p->>'next_due', '')::date
  WHERE id = (p->>'id')::bigint;
  INSERT INTO public.mail_messages (account_id, contact_id, direction, step, subject, body, message_id)
    VALUES ((p->>'account_id')::bigint, (p->>'id')::bigint, 'out', (p->>'step')::integer, p->>'subject', p->>'body', p->>'message_id');
  INSERT INTO public.mail_daily (account_id, day, sent) VALUES ((p->>'account_id')::bigint, today, 1)
    ON CONFLICT (account_id, day) DO UPDATE SET sent = public.mail_daily.sent + 1;
  UPDATE public.mail_accounts SET connected_at = now() WHERE id = (p->>'account_id')::bigint;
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
    -- a bounce comes from the mail server; the address that failed is somewhere in the text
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
  RETURN jsonb_build_object('ok', true, 'contact_id', cid);
END
$fn$;
