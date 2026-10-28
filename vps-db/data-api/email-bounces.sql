-- A contact marked Bounced because the send failed (or the address was rejected before sending) gets no bounce
-- notice from a mail server. This gives it one entry in the Bounced folder of email_messages, so the folder, the
-- KPI tiles and the daily table all count every bounce the same way. A contact whose bounce notice already
-- names the address gets nothing extra.
CREATE OR REPLACE FUNCTION public.orbit_failed_bounce_note() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  em text := lower(btrim(coalesce(NEW."Email", '')));
  d timestamptz;
BEGIN
  IF em = '' OR lower(coalesce(NEW."Status", '')) <> 'bounced' THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.email_messages m WHERE m.folder = 'bounced'
             AND position(em in lower(coalesce(m.sender_email, '') || ' ' || coalesce(m.subject, '') || ' ' || coalesce(m.body_text, ''))) > 0) THEN
    RETURN NULL;
  END IF;
  BEGIN d := NULLIF(NEW."Bounce Date", '')::timestamptz; EXCEPTION WHEN others THEN d := NULL; END;
  INSERT INTO public.email_messages (thread_id, direction, folder, sender_email, sender_name, recipient_email, subject, body_text,
    lead_class, lead_reason, company, contact_name, is_read, message_id, date)
  VALUES ('failed-' || md5(em), 'inbound', 'bounced', 'delivery-failed@orbit.local', 'Orbit send check', 'maria@orbitmigrationadvisory.com',
    'Delivery failed: ' || em, 'The mail to ' || em || ' could not be sent, or the address was rejected before sending. ' || coalesce(NEW."Validation Detail", ''),
    'Bounced', 'Failed send', NEW."Company Name", NEW."Full name ", false, 'failed-bounce-' || md5(em), coalesce(d, now()))
  ON CONFLICT (message_id) DO NOTHING;
  RETURN NULL;
END
$$;

CREATE OR REPLACE TRIGGER orbit_failed_bounce AFTER INSERT OR UPDATE OF "Status" ON public.email_contacts
  FOR EACH ROW EXECUTE FUNCTION public.orbit_failed_bounce_note();
CREATE OR REPLACE TRIGGER orbit_failed_bounce AFTER INSERT OR UPDATE OF "Status" ON public.email_contacts_completed
  FOR EACH ROW EXECUTE FUNCTION public.orbit_failed_bounce_note();

-- One-off: the contacts already marked Bounced that have no notice.
INSERT INTO public.email_messages (thread_id, direction, folder, sender_email, sender_name, recipient_email, subject, body_text,
  lead_class, lead_reason, company, contact_name, is_read, message_id, date)
SELECT DISTINCT ON (c.em) 'failed-' || md5(c.em), 'inbound', 'bounced', 'delivery-failed@orbit.local', 'Orbit send check', 'maria@orbitmigrationadvisory.com',
  'Delivery failed: ' || c.em, 'The mail to ' || c.em || ' could not be sent, or the address was rejected before sending. ' || coalesce(c.detail, ''),
  'Bounced', 'Failed send', c.company, c.name, false, 'failed-bounce-' || md5(c.em),
  coalesce((CASE WHEN c.bd ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN c.bd::timestamptz END), now())
FROM (
  SELECT lower(btrim("Email")) AS em, "Bounce Date" AS bd, "Validation Detail" AS detail, "Company Name" AS company, "Full name " AS name FROM public.email_contacts WHERE lower("Status") = 'bounced'
  UNION ALL
  SELECT lower(btrim("Email")), "Bounce Date", "Validation Detail", "Company Name", "Full name " FROM public.email_contacts_completed WHERE lower("Status") = 'bounced'
) c
WHERE c.em <> '' AND NOT EXISTS (SELECT 1 FROM public.email_messages m WHERE m.folder = 'bounced'
  AND position(c.em in lower(coalesce(m.sender_email, '') || ' ' || coalesce(m.subject, '') || ' ' || coalesce(m.body_text, ''))) > 0)
ORDER BY c.em
ON CONFLICT (message_id) DO NOTHING;
