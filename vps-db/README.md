# Orbit database (Hostinger VPS)

Postgres 16 that replaces the Google Sheets. One table per sheet tab, with exactly the tab's columns.

- VPS: `srv2003019.hstgr.cloud` (KVM 2), Docker project **orbit-db**
- Database / user: `orbit` / `orbit`. Password is in `vps-db/.env` (gitignored, never commit it)
- From n8n (same Docker network): host `orbit-db`, port `5432`, SSL off
- From the VPS itself: `127.0.0.1:5432`. Not reachable from the internet; use an SSH tunnel for desktop tools.

## Importing the sheets (one time)

1. In n8n, add a **Postgres** credential named `Orbit DB` with the details above.
2. Import `import-sheets-workflow.json`, open each Postgres node and select `Orbit DB`.
3. Run it. The **Summary** node lists every table with sheet rows vs rows copied and its columns.

Each table is rebuilt from its tab's header row: same column names, same order, plus an `id` key
(`row_id` if the sheet already has an `id` column). A table that already has rows is skipped, so running
it again never overwrites data. Postgres limits column names to 63 bytes; the two long Meta form
questions get a shorter name (see `LONG_HEADER_NAMES` in `sheet-sources.js`).

## Keeping it in sync until cutover

`mirror-sheets-workflow.json` runs every 20 seconds: ATS every run, and the other tabs take turns (one per run,
each about every 7 minutes) so Google reads stay steady. It makes each table an exact copy of its tab: same
columns, edits, new and deleted rows, and `id` = the sheet row number. Unchanged tabs are skipped. If a tab
comes back empty or with under half its rows, or can't be read, the table is kept and the run fails, so it
shows in n8n's Executions list. Until cutover the sheets are the source: treat the database as read-only,
because edits made in it are overwritten on the next change to that tab.
Each successful check is recorded in `sync_status`; the dashboard shows "Google Sheet checked Ns ago" and
warns if no check has succeeded for 2 minutes.

## ATS sheet in the dashboard

The dashboard's **ATS** portal shows the `ats` table as a spreadsheet. Everyone with an approved team
account can open it; each person's filters, sort and column widths are saved to their own account.

Path of an edit: browser → `dashboard/api/ats.js` (checks the login) → n8n webhook `orbit-ats`
(`ats-api-workflow.json`, protected by the `X-Orbit-Key` secret) → re-reads the sheet row to confirm it is
still the same candidate and that nobody else changed the cell → writes the **Google Sheet** → updates
**Postgres** → logs it in `ats_edit_log`. If Google rejects the write, nothing is saved. New rows are
appended to the sheet and stored with the row number Google reports. Rows can't be deleted from the app.
The workflow creates its two support tables (`ats_user_views`, `ats_edit_log`) on first use.

Setup: in n8n create a **Header Auth** credential `Orbit ATS key` (name `X-Orbit-Key`, value =
`ORBIT_ATS_WEBHOOK_KEY` from `vps-db/.env`), import `ats-api-workflow.json`, select the credentials, activate.
In Vercel set `ORBIT_ATS_WEBHOOK_KEY` to the same value and redeploy.

## Deploying the ATS workflow changes

- Keep the existing workflow IDs, webhook paths, and credential references when applying generated changes to n8n. Compare the live workflows first because the files in `office-workflows` describe node changes against the repository’s migration baseline.
- The ATS API workflow enforces the branch of a scoped edit inside the Postgres write. Apply the updated `ats-api-workflow.json` together with the dashboard release. Whole-row deletion requires an admin in the dashboard.
- The Leads → ATS workflow keeps the existing per-table cutoff in `orbit_lead_watermark`. A source without a known cutoff records its current high ID on first run, so historical enquiries are not replayed. Subsequent accepted rows are tracked by source table and row ID in `orbit_lead_processed`. ATS inserts and progress are committed together.
- Apply the updated `sync-sheets-workflow.json` so repeated submissions stay distinct in the source lead tabs. The existing ATS insert trigger assigns one task per new ATS row when sales tasks are enabled.

## Files

- `build-schema.js`: the starting tables (deployed before the import) and the table list. `node build-schema.js`
  regenerates `schema.sql` and the schema embedded in `docker-compose.yml`.
- `sheet-sources.js`: which spreadsheet/tab feeds which table, and short names for over-long headers.
- `build-import-workflow.js` / `build-mirror-workflow.js` / `build-ats-api-workflow.js`: regenerate
  `import-sheets-workflow.json` / `mirror-sheets-workflow.json` / `ats-api-workflow.json` (run with `node`).
- `docker-compose.yml`: what is deployed. The starting schema runs only on the first start (empty volume).

## Dashboard, WhatsApp bot and email data (replaces Supabase)

The chat, email-log and team tables that used to live in Supabase are now in Orbit DB (`data-api/tables.sql`, functions and
triggers in `data-api/functions.sql`).

- **Dashboard:** the browser talks to Vercel (`/api/auth` for sign-in, `/api/db` for data); Vercel talks to the private n8n
  webhook `orbit-data` ("Orbit Data API" workflow, built from `data-api/query.js` + `data-api/prepare.js` by `data-api/build.js`),
  which runs one checked statement through `orbit_exec`. Only whitelisted tables/columns are reachable; `password_hash` never is.
- **WhatsApp bot / email workflow:** their Postgres nodes call `orbit_insert` (messages) and `orbit_save` (email tables) directly.
  The bot also reads and writes its lead tabs in the database: reads select the whole table with blanks as `''` and the row's `_orbit_id` as `row_number`; writes call `orbit_lead_save` (update by Phone, else insert) and `orbit_row_update` (by `_orbit_id`); errors go to `whatsapp_errors` through `orbit_insert`. The sync copies those tables to the sheets. Only "Lookup Candidate in Sheet" still reads a sheet (the AU Candidates Google Form).
- **Email contact lists** (`data-api/email-pool.sql`, database only): `email_contacts_all` is the whole pool, `email_contacts` the working list the
  office email automation mails, `email_contacts_completed` the finished ones. At 2:30 AM IST on a working day the automation calls
  `email_pool_take(100)` (next 100 pool rows, skipping bad, duplicate and already-contacted addresses); a daily 8 PM IST workflow calls
  `email_sweep_completed()` (replied / bounced / do not contact / all 4 follow-ups sent move to completed). Replies and bounces still
  update a contact after it moved (completed rows are matched with a negative `row_number`).
- **Logins:** `team_members.password_hash` (bcrypt via pgcrypto). Someone with no password yet gets a one-time setup code:
  `SELECT public.orbit_auth_make_setup_code('person@example.com')`, then uses "I have a setup code" on the sign-in screen.
- **Live screens** poll every few seconds instead of using a realtime socket.
