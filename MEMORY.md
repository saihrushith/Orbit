# Marketing migration

Maria and Sales@ use their own SMTP and IMAP workers. Their sheet directory and contact operations use the restricted orbit-outreach-sheets service on Hostinger. Mark II uses its own API and worker. Traefik and the Docker network are shared infrastructure. Keep them running.

## Healthcare cutover

The shared Google Sheets workflow still owns Sheet6, Summary, Contact Pool and Completed Contact. The direct synchronizer is disabled by default. It uses the existing PostgreSQL sync state and the same four tab mappings. Do not run two writers.

1. Enable Google Sheets API in the Google Cloud project. Give a dedicated service account Editor access only to the Healthcare spreadsheet. Store its base64-encoded JSON privately as HEALTHCARE_GOOGLE_JSON_BASE64 in the Hostinger orbit-outreach-sheets project. Base64 is not encryption.
2. Set HEALTHCARE_SYNC_MODE=verify and redeploy that project. Check the logs for successful plans. Verify mode reads only. Check for missing tabs, unsafe changes and unexpected row counts.
3. With owner approval remove only these four mappings from the shared workflow, preserve its other jobs and wait for running syncs to finish. Set HEALTHCARE_SYNC_MODE=live and redeploy. Verify both directions on an agreed non-recipient row, then check sync_status and sync_dirty. No email tests.
4. To roll back, disable the direct sync, wait for it to stop, then restore the four mappings in the shared workflow. Keep shared infrastructure and all mail workers running.
