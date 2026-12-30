-- Separate storage for Orbit Outreach only. No access to Maria, Sales or Mark II.
BEGIN;
CREATE SCHEMA orbit_outreach;
REVOKE ALL ON SCHEMA orbit_outreach FROM PUBLIC;
SET LOCAL search_path = orbit_outreach, pg_catalog;

CREATE TABLE sector (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name)<>'')
);
CREATE UNIQUE INDEX sector_name ON sector(lower(btrim(name)));
CREATE TABLE contact (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email=lower(btrim(email)) AND email<>''),
  company_key text NOT NULL CHECK (company_key<>''),
  zone text NOT NULL DEFAULT 'Australia/Sydney',
  fields jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE contact ADD COLUMN priority_after timestamptz;
CREATE INDEX contact_priority ON contact(priority_after,id) WHERE priority_after IS NOT NULL;
CREATE TABLE membership (
  sector_id bigint REFERENCES sector,
  contact_id bigint REFERENCES contact,
  PRIMARY KEY(sector_id,contact_id)
);
CREATE INDEX membership_contact ON membership(contact_id);
CREATE TABLE suppression (
  email text PRIMARY KEY CHECK (email=lower(btrim(email))),
  reason text NOT NULL CHECK (reason IN ('reply','opt_out','hard_bounce','manual')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mailbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  address text NOT NULL UNIQUE CHECK (address=lower(btrim(address))),
  display_name text NOT NULL,
  secret_ref text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  next_send_at timestamptz,
  CHECK (NOT enabled OR verified_at IS NOT NULL)
);
CREATE TABLE sequence_version (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject text NOT NULL CHECK (btrim(subject)<>'' AND subject !~ '[[:cntrl:]]'),
  signature text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE template (
  version_id bigint REFERENCES sequence_version,
  step integer CHECK (step>=0),
  gap_days integer NOT NULL,
  body text NOT NULL CHECK (btrim(body)<>''),
  PRIMARY KEY(version_id,step),
  CONSTRAINT template_gap_range CHECK ((step=0 AND gap_days=0) OR (step>0 AND gap_days BETWEEN 0 AND 90))
);
CREATE TABLE enrollment (
  contact_id bigint PRIMARY KEY REFERENCES contact,
  mailbox_id bigint NOT NULL REFERENCES mailbox,
  company_key text NOT NULL,
  version_id bigint NOT NULL REFERENCES sequence_version,
  merge_snapshot jsonb NOT NULL,
  stopped_at timestamptz,
  UNIQUE(company_key,mailbox_id),
  UNIQUE(contact_id,version_id,mailbox_id)
);
CREATE TABLE delivery (
  contact_id bigint NOT NULL,
  version_id bigint NOT NULL,
  mailbox_id bigint NOT NULL,
  step integer NOT NULL,
  due_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','claimed','accepted','uncertain','failed','cancelled')),
  message_id text NOT NULL UNIQUE,
  accepted_at timestamptz,
  PRIMARY KEY(contact_id,step),
  FOREIGN KEY(contact_id,version_id,mailbox_id) REFERENCES enrollment(contact_id,version_id,mailbox_id),
  FOREIGN KEY(version_id,step) REFERENCES template(version_id,step),
  CHECK ((state='accepted')=(accepted_at IS NOT NULL))
);
CREATE INDEX pending_by_sender ON delivery(mailbox_id,due_at) WHERE state='pending';
CREATE INDEX accepted_by_sender ON delivery(mailbox_id,accepted_at) WHERE state='accepted';
CREATE TABLE inbox (
  mailbox_id bigint REFERENCES mailbox,
  folder text NOT NULL,
  uid_validity bigint NOT NULL,
  uid bigint NOT NULL,
  contact_id bigint REFERENCES contact,
  received_at timestamptz NOT NULL,
  message_id text,
  in_reply_to text,
  subject text,
  body_text text,
  PRIMARY KEY(mailbox_id,folder,uid_validity,uid)
);
CREATE INDEX inbox_recent ON inbox(received_at DESC,mailbox_id,uid DESC);
CREATE INDEX inbox_thread ON inbox(mailbox_id,in_reply_to);
ALTER TABLE mailbox ADD COLUMN last_uid bigint, ADD COLUMN validity bigint, ADD COLUMN checked_at timestamptz, ADD COLUMN issue text;
ALTER TABLE inbox ADD COLUMN sender text, ADD COLUMN recipients text, ADD COLUMN seen boolean DEFAULT false;
ALTER TABLE delivery ADD COLUMN claimed_at timestamptz, ADD COLUMN detail text;
CREATE TABLE config (id boolean PRIMARY KEY DEFAULT true CHECK(id), value jsonb NOT NULL, version_id bigint REFERENCES sequence_version, revision int NOT NULL DEFAULT 0, paused boolean NOT NULL DEFAULT false);
INSERT INTO config(value) VALUES('{}');
CREATE TABLE daily (day date, mailbox_id bigint REFERENCES mailbox, allowance int NOT NULL, PRIMARY KEY(day, mailbox_id));
CREATE TABLE manual (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, mailbox_id bigint REFERENCES mailbox NOT NULL,
 recipient text NOT NULL, cc text, bcc text, subject text NOT NULL, body text NOT NULL,
 reply_to text, message_id text NOT NULL UNIQUE, due_at timestamptz DEFAULT now(),
 state text NOT NULL DEFAULT 'pending',claimed_at timestamptz,accepted_at timestamptz,detail text);
CREATE INDEX manual_ready ON manual(mailbox_id,due_at) WHERE state='pending';
CREATE TABLE event (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, happened_at timestamptz DEFAULT now(), info text NOT NULL);
CREATE INDEX inbox_contact ON inbox(contact_id);
CREATE INDEX inbox_sender ON inbox(sender, received_at DESC);
CREATE INDEX contact_queue ON contact(zone,id);
CREATE INDEX delivery_day ON delivery(accepted_at) WHERE state='accepted';
ALTER TABLE inbox ADD COLUMN IF NOT EXISTS rating text, ADD COLUMN IF NOT EXISTS trashed boolean NOT NULL DEFAULT false;
ALTER TABLE manual ADD COLUMN IF NOT EXISTS files jsonb NOT NULL DEFAULT '[]';
COMMIT;
