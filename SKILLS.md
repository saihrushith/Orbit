# Orbit outreach maintenance

- Work only on Maria and Sales@ here. Mark II has a separate repository. Leave Deeksha and Webinar unchanged.
- Run the dashboard tests and production build from dashboard. Run node --test *.test.mjs ../sync/*.test.js in vps-db/direct-api.
- Use version and directory requests for production smoke checks. Never send real mail, change campaigns or edit active workflows without owner approval.
- For a new outreach service release, run sh vps-db/direct-api/package-outreach.sh from the repository root. Update the SHA-256 and both volume references in outreach-compose.yml. Preserve the private environment and previous release for rollback. Deploy only orbit-outreach-sheets, upload the archive with authenticated POST to /orbit-direct-db/outreach/bootstrap and expect 201. Verify health, both directories and negative access checks before releasing the dashboard.
- Keep credentials in server configuration. Never post keys, mailbox contents or contact data in chat or logs.

## ATS database service

- The outreach restrictions above apply to outreach work. For ATS changes use the existing Migration and Marketing workspace with server-side admin checks. Never grant recruiter demo accounts access to schema metadata.
- Package via sh vps-db/direct-api/package-database.sh. Update database-compose.yml with the archive digest and both volume references. Keep the previous release for rollback. Deploy only orbit-ats-database and upload to /orbit-direct-db/studio/bootstrap. Verify the authenticated catalog without dumping its contents. Keep secrets out of source control.
- Test the mapping round trip using PGLITE_MODULE pointing to the absolute path of an installed @electric-sql/pglite module entry. Run node --test database.test.mjs from vps-db/direct-api. Use a disposable spreadsheet before production cutover.
