# Orbit direct database service

This service replaces the three n8n database API webhooks for a configured dashboard deployment. The browser keeps using the existing Vercel endpoints and sessions. Vercel calls this service over HTTPS and the service queries PostgreSQL on the private Hostinger Docker network.

| Dashboard operation | Direct-mode behavior |
|---|---|
| Sign-in, chats, settings, sales tasks, marketing review, call tracking, reports and email records | `/data` uses the same structured query allowlist and PostgreSQL functions as Orbit Data API. |
| ATS, lead status, sales comments, appends, deletions and saved views | `/ats` uses the existing ATS SQL planners and audit tables. Two-way tabs write PostgreSQL and the existing n8n sync mirrors them. Sheet-first tabs read and write Google directly using a service account before committing the Postgres change. Deletions follow the existing two-way rules. |
| Content Studio list, create, update, approve and reject | `/content` reads and writes `content_items`. It preserves the expected-status and approval checks. |
| Google Analytics, content generation and publishing, email sends, Google Drive assets, webinars and integration jobs | Continue using their existing integrations. Meta Ads reporting reads the existing PostgreSQL data through `/data`. |

The branch has no credentials. Keep the current production Vercel configuration during preview testing. With `ORBIT_DIRECT_DB_URL` configured, all three database endpoints use the new service. When no Google credential is mounted, the service delegates Sheet-first edits and appends back to the existing n8n webhook before attempting any write. An ambiguous or failed write is never replayed automatically.

## Preview setup

1. Start from an isolated staging database populated with the relevant Orbit schema and test data. The service uses the existing ATS support tables, Orbit DB functions and `content_items`. It does not run DDL at startup. Set the Compose `PG*` variables for an application role with the permissions needed for those tables, functions and sequences. Use an existing verified non-superuser role or grant the staging role equivalents. PostgreSQL should remain reachable on the private Docker network only.
2. Configure a separate HTTPS service hostname in the DNS zone you control. The supplied Compose file attaches to the existing n8n Docker network and uses the Hostinger Traefik route on `websecure`. Set the matching network and certificate resolver in the Compose environment. The service declares no published host ports. The `/health` endpoint indicates only database reachability.
3. Copy the service `.env.example` to `.env` on the deployment host. Configure the hostname, database credentials and a new high-entropy `ORBIT_DIRECT_DB_KEY`. Keep the key out of Git.
4. For Sheet-first tabs in staging, grant the Google service account access to the staging Sheets. The current sheet mappings live in `vps-db/check-request.sheets-api.js`. Point a staging build at copies before running Sheet-first write tests against Google. Mount the credential JSON read-only using a local Compose override and set `GOOGLE_APPLICATION_CREDENTIALS` to the mounted path. Synced and database-only tabs can operate without that credential. Direct Sheet writes and Postgres commits remain separate provider operations, so check both sides before retrying an uncertain Sheet-first write.
5. From the repository root run `docker compose --env-file vps-db/direct-api/.env -f vps-db/direct-api/compose.yml up -d --build` on the staging service host. Set `ORBIT_DIRECT_DB_URL` and `ORBIT_DIRECT_DB_KEY` in the Vercel branch preview. Keep the existing session signing and integration configuration. Undo the dashboard routing change by clearing the direct URL and redeploying the relevant Vercel environment.

## Local verification

Run `npm ci --prefix dashboard` and `npm ci --prefix vps-db/direct-api`. Run `npm test --prefix vps-db/direct-api` for service validation. To also run the dashboard-to-database test, set `ORBIT_TEST_DATABASE_URL` to a disposable, empty PostgreSQL 16 database named `orbit_test`. The test applies fixture data, starts the service and real dashboard API handlers on loopback, and uses a stub for Google Sheets. Remove the disposable database after the test.
