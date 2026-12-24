# Orbit Outreach

This service is independent of the legacy campaigns. It uses a separate Postgres schema, a single worker leader, Hostinger IMAP and SMTP, and the authenticated Orbit dashboard proxy. Do not re-enable the legacy n8n senders.

## Installation

1. Use a dedicated database and non-superuser login. The login must own that database for initial schema creation. Apply schema.sql once with psql -v ON_ERROR_STOP=1. Never apply the test fixtures to a real database.
2. In vps-db/orbit-outreach create a private .env file with permissions 0600. Set DATABASE_URL to the dedicated Postgres connection, DB_NETWORK to its Docker network, MAIL_DOMAINS to the allowed comma-separated sender domains, MAIL_KEY to a new random 32-byte hex value, OUTREACH_TOKEN to a different random 32-byte hex value, SYNC=off and DELIVERY=off. Back up MAIL_KEY privately alongside the database backup. Changing it without re-encryption prevents mailbox access.
3. Run docker compose -p orbit-outreach up -d --build. The service binds to localhost port 8097. Route HTTPS POST /outreach through the existing reverse proxy to this port, or join its private network and route to the service on 8080. Limit body size to 3.5 MB and avoid request body logging. A POST without a bearer token must return 403.
4. In the Orbit Vercel project set server-only OUTREACH_URL to that full HTTPS endpoint and OUTREACH_TOKEN to the matching secret. For isolated preview testing use a separate database, token and endpoint and set OUTREACH_STAGE=sandbox for that preview only. Redeploy the dashboard. Never use the live token in preview.
5. Log in as an approved Outreach member and check settings, test queue, imports and sender verification. Verify that an unrelated team account cannot access the service. Import mailbox credentials only from a private local file. Enable the chosen accounts and turn on SYNC with delivery still off. Inspect initial inbox backfill, contact suppression and account errors.
6. Before enabling sending, confirm the sender identity, recipient consent records, opt-out process and applicable Australian rules. Check provider limits. Review time zones, signature and daily capacity. Use a controlled recipient and a dedicated test account with explicit owner approval before enabling a real campaign. Both SYNC and DELIVERY must be on and the saved campaign must be resumed for sending.

## Operations

- The service evaluates a daily contact cutoff of 00:30 Asia/Kolkata. Imports after cutoff wait until the next day. The daily selection is made on the first eligible worker cycle after cutoff. Saving a new draft creates a version for future enrollments. Existing sequences retain their copy. Calendar and safety controls apply to pending sends.
- Pause stops future claims. A submission already handed to the mail server may complete. Inspect uncertain messages against provider records before reconciliation. Do not retry them blindly. The inbox monitor continues when paused.
- Disable delivery and restart the service before rollback. Preserve database state, message IDs, suppressions and encryption key. Switch back to the previous dashboard deployment without dropping tables.
- Browser CI runs only on a disposable database with test data. The local harness replaces Orbit login. No real email provider is called. Calendar calculations use recipient time and reporting uses India time.
