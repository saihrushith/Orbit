# Orbit LinkedIn Outreach

Admins can open **LinkedIn Outreach** from the Orbit workspace menu. Each admin has their own lead list, review queue, activity, and reply notes. Saved sequences are shared by admins.

Import CSV with `Full Name` and `LinkedIn Profile URL`. Optional headers are `Company`, `Role`, and `Custom Variable 1`. The importer skips duplicates within an account. Select up to 25 leads and schedule a draft or saved sequence. Supported draft fields are `{{firstName}}`, `{{fullName}}`, `{{company}}`, `{{role}}`, and `{{customVariable1}}`.

Queues start paused. Start or resume a queue in the workspace, set its opening and closing times in IST, and choose the review limit per day. The scheduler checks every five minutes. Database rules apply the configured hours, Monday through Saturday, and Orbit holidays. An eligible draft becomes available to review. Opening a profile or copying a draft does not send it. After sending in LinkedIn, mark the action sent in Orbit. Saving a reply note cancels the pending follow-up in that sequence. The lead list shows the latest 500 contacts and activity shows the latest 100 events.

## n8n scheduler and optional adapter

Import [n8n-review-scheduler.json](n8n-review-scheduler.json), then select the Orbit PostgreSQL credential on **Release due reviews in Orbit**. The linked database must have the migration from `worker.sql`. Run **Run review check** on an isolated test database before activating the schedule. Its single output is the number of review tasks released.

The disconnected, disabled HTTP Request node is a template for a separate approved integration. It accepts an action ID, action type, LinkedIn profile URL, reviewed draft, reviewer and approval time. Send a stable approval-specific idempotency key in the request header. Bind a credential from n8n and validate the authorized integration's contract before enabling it. Keep any future outbound adapter off the automatic review queue path.

## Local checks

Run `npm ci && npm test` in this directory. From `dashboard`, run `npx vitest run src/components/LinkedInPortal.test.jsx src/lib/portalAccess.test.js` and `npm run build`.
