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
  CHECK ((step=0 AND gap_days=0) OR (step>0 AND gap_days BETWEEN 1 AND 90))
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
COMMIT;
