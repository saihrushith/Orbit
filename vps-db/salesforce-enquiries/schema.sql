CREATE TABLE IF NOT EXISTS public.orbit_salesforce_enquiries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_code text UNIQUE,
  salesforce_id text UNIQUE CHECK (salesforce_id IS NULL OR salesforce_id ~ '^[[:alnum:]]{15}([[:alnum:]]{3})?$'),
  values jsonb NOT NULL,
  remote_modified timestamptz,
  checked_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  sync_state text NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('pending','sending','synced','failed','conflict')),
  sync_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.orbit_salesforce_enquiries ADD COLUMN IF NOT EXISTS pending_values jsonb;

CREATE TABLE IF NOT EXISTS public.orbit_salesforce_enquiry_requests (
  id uuid PRIMARY KEY,
  enquiry_id bigint NOT NULL REFERENCES public.orbit_salesforce_enquiries(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.orbit_salesforce_enquiry_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);

CREATE OR REPLACE FUNCTION public.orbit_enquiry_save(p jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  key uuid := (p->>'requestId')::uuid;
  row_id bigint := (p->>'id')::bigint;
  immediate boolean := coalesce((p->>'immediate')::boolean, false);
  item public.orbit_salesforce_enquiries%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('orbit_salesforce_enquiry_request'), hashtext(key::text));
  SELECT e.* INTO item
  FROM public.orbit_salesforce_enquiry_requests r
  JOIN public.orbit_salesforce_enquiries e ON e.id = r.enquiry_id
  WHERE r.id = key;
  IF FOUND THEN RETURN jsonb_build_object('success', true, 'row', to_jsonb(item)); END IF;

  IF row_id IS NULL THEN
    INSERT INTO public.orbit_salesforce_enquiries(values, pending_values, sync_state)
    VALUES (p->'values', CASE WHEN immediate THEN p->'values' END, CASE WHEN immediate THEN 'sending' ELSE 'pending' END)
    RETURNING * INTO item;
  ELSE
    UPDATE public.orbit_salesforce_enquiries e
    SET values = CASE WHEN immediate THEN e.values ELSE p->'values' END,
        pending_values = CASE WHEN immediate THEN p->'values' END,
        sync_state = CASE WHEN immediate THEN 'sending' ELSE 'pending' END,
        sync_error = NULL, revision = revision + 1, updated_at = now()
    WHERE e.id = row_id AND e.revision = (p->>'revision')::int
      AND (e.sync_state IN ('synced', 'failed') OR (e.sync_state = 'conflict' AND e.salesforce_id IS NOT NULL))
    RETURNING * INTO item;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'status', 409, 'error', 'This enquiry changed or is already syncing. Refresh before editing.');
    END IF;
  END IF;
  INSERT INTO public.orbit_salesforce_enquiry_requests(id, enquiry_id) VALUES (key, item.id);
  RETURN jsonb_build_object('success', true, 'row', to_jsonb(item), 'claimed', immediate);
END $$;

CREATE OR REPLACE FUNCTION public.orbit_enquiry_sync_result(p jsonb) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  row_id bigint := (p->>'id')::bigint;
  changes jsonb := p->'values';
  stamp timestamptz := (p->>'modified')::timestamptz;
  crm_id text := p->>'salesforceId';
BEGIN
  IF p->>'status' = 'pull' THEN
    UPDATE public.orbit_salesforce_enquiries
    SET values = changes, remote_modified = stamp, checked_at = now(),
        revision = revision + (values IS DISTINCT FROM changes)::int,
        updated_at = CASE WHEN values IS DISTINCT FROM changes THEN now() ELSE updated_at END
    WHERE id = row_id AND salesforce_id = crm_id AND sync_state = 'synced'
      AND (remote_modified IS NULL OR stamp >= remote_modified);
  ELSIF p->>'status' = 'synced' THEN
    UPDATE public.orbit_salesforce_enquiries
    SET salesforce_id = crm_id, values = changes, pending_values = NULL, remote_modified = stamp, checked_at = now(),
        revision = revision + 1, updated_at = now(), sync_state = 'synced', sync_error = NULL
    WHERE id = row_id AND sync_state = 'sending';
  ELSIF p->>'status' = 'accepted' THEN
    -- The CRM committed the write but its resulting record still needs to be read.
    UPDATE public.orbit_salesforce_enquiries
    SET salesforce_id = crm_id, values = coalesce(pending_values, values), pending_values = NULL, checked_at = NULL, updated_at = now(), sync_state = 'synced', sync_error = NULL
    WHERE id = row_id AND sync_state = 'sending';
  ELSIF p->>'status' IN ('failed', 'conflict') THEN
    UPDATE public.orbit_salesforce_enquiries
    SET sync_state = p->>'status', sync_error = left(p->>'error', 300), updated_at = now(),
        values = coalesce(changes, values), remote_modified = coalesce(stamp, remote_modified),
        pending_values = NULL
    WHERE id = row_id AND sync_state = 'sending';
  END IF;
END $$;
