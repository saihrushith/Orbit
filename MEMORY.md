# Marketing migration

Maria and Sales@ use their own SMTP and IMAP workers. Their sheet directory and contact operations use the restricted orbit-outreach-sheets service on Hostinger. Mark II uses its own API and worker. Traefik and the Docker network are shared infrastructure. Keep them running.

## Healthcare cutover

The shared Google Sheets workflow still owns Sheet6, Summary, Contact Pool and Completed Contact. The direct synchronizer is disabled by default. It uses the existing PostgreSQL sync state and the same four tab mappings. Do not run two writers.

1. Enable Google Sheets API in the Google Cloud project. Give a dedicated service account Editor access only to the Healthcare spreadsheet. Store its base64-encoded JSON privately as HEALTHCARE_GOOGLE_JSON_BASE64 in the Hostinger orbit-outreach-sheets project. Base64 is not encryption.
2. Set HEALTHCARE_SYNC_MODE=verify and redeploy that project. Check the logs for successful plans. Verify mode reads only. Check for missing tabs, unsafe changes and unexpected row counts.
3. With owner approval remove only these four mappings from the shared workflow, preserve its other jobs and wait for running syncs to finish. Set HEALTHCARE_SYNC_MODE=live and redeploy. Verify both directions on an agreed non-recipient row, then check sync_status and sync_dirty. No email tests.
4. To roll back, disable the direct sync, wait for it to stop, then restore the four mappings in the shared workflow. Keep shared infrastructure and all mail workers running.

## ATS database and Google Sheets

Migration and Marketing share public.ats. Admins open Database in either workspace. The schema view queries PostgreSQL metadata on refresh and shows declared foreign keys. It does not infer joins from similar names. The live registry included 46 tabs across 18 spreadsheet IDs at rollout. The repository workflow builder lists only 40. Never replace the shared workflow from that stale list.

The orbit-ats-database service uses the studio/database route. It has no Google credential at rollout. Database metadata works independently. Keep DIRECT_SYNC_TABLES empty until migration. Use ATS_GOOGLE_JSON_BASE64 in this Docker project's environment only, keeping the existing PG and API settings. Share only approved files with the service account. Never put credentials in Vercel client variables.

For a new source, choose Add sheet, fetch tabs and headers, use a stable unique key, review normalization and enable write-back per column. Confirm the preview only on an approved source. A new key creates a lead even if another source contains the same person. Existing registered tabs are blocked from this importer. Sheet row removal or key changes require review. Pause affects future runs. ATS edits go back only to linked rows and selected fields. Avoid formulas in mapped columns. The worker checks again one minute after finishing a cycle.

For an existing table, test a copy and compare the tab ID, headers, baseline and permissions before changing ownership. With owner approval remove that job from its previous scheduler and drain pending runs before setting DIRECT_SYNC_TABLES to a comma-separated list of those table names. Keep the standalone Healthcare runner disabled if this service owns those tables. Do not run both. For rollback remove the table from direct sync and drain before restoring the original job. Reconcile conflicting cells and check sync_status. This covers Sheets data only. Google Analytics, Gmail and Drive automation require separate integration and permissions.

## Google credentials in ATS

Use Database → Google credentials as an administrator in Migration or Marketing. Both use the same Orbit Database Sync account. Upload or paste the original JSON privately in the dashboard. The server discards external endpoints and checks the Google signature before encrypting the key using AES-256-GCM. Keep the existing Hostinger ATS_VAULT_KEY across deployments and back it up separately from PostgreSQL. A replacement encryption key cannot decrypt the saved record. The dashboard key takes precedence over the legacy environment credential. Never expose either key in chat, logs or version control.

Google sign-in is distinct from permissions on an individual file. Test a spreadsheet ID and a numeric GA4 property ID separately. Drive and GA4 metadata probes are read-only. They do not migrate workflows. Keep DIRECT_SYNC_TABLES empty until the old scheduler has handed off ownership. Gmail requires separate authorization.

## Drive OAuth

Each real admin may set up a Google Web application for Orbit Outreach in ATS → Database → Google Drive. Use the exact redirect URI https://orbit-plum-sigma.vercel.app/api/ats. Enable Sheets and Drive, and grant the sign-in email access under Audience if the project is in testing. External apps in testing may require reauthorization after seven days. OAuth tokens and the client are encrypted per admin with ATS_VAULT_KEY. Keep that key across releases. Disconnect pauses the owner's Drive sources and clears the stored refresh token. Revoke the provider grant in Google Account if necessary. The original service account and existing registered tables remain separate. Previewing a file does not authorize importing its rows. Use a disposable file for live OAuth checks.

## Registered tab checks

Database → Connections → Check registered access checks file-level edit permission, tab IDs, titles and previous sync timestamps. It never writes. The service account is preferred. If it cannot verify editor access, ATS_REGISTERED_GOOGLE_EMAIL selects exactly one connected admin account by verified Google email. The scheduler uses the same selection before reading a document and never retries a write through another credential. Protected ranges may still prevent edits. DIRECT_SYNC_TABLES remains the independent handoff switch. Do not enable a table until its existing job is removed and drained.

## Shared n8n setup and retired portal

Leads to ATS, ATS to Reports, and ATS to Salesforce Recruitment share the same PostgreSQL helper functions. Keep their Prepare database queries identical to setupSql() in vps-db/sync/consumers.js. Setup uses a transaction-scoped advisory lock and skips DDL when the helpers are current. Apply only the reviewed node parameters to existing workflows. The historical workflow exports can omit newer live changes.

Careers Sync retries transport errors at Website login once and retries Read careers sheet and Site list up to twice, with five seconds between attempts. Keep website and Salesforce mutations out of automatic retries. An invalid session still stops planning.

Orbit Outreach replaces the LinkedIn dashboard. Do not use old LinkedIn grants for Outreach access or send legacy reminders. Existing LinkedIn profile fields and historical records remain separate.
