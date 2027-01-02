# Orbit Outreach

This service is independent of the legacy campaigns. It uses a separate Postgres schema, a single worker leader, Hostinger IMAP and SMTP, and the authenticated Orbit dashboard proxy. Do not re-enable the legacy n8n senders.

## Installation

1. Use a dedicated database and non-superuser login. The login must own that database for initial schema creation. Apply schema.sql once with psql -v ON_ERROR_STOP=1. Never apply the test fixtures to a real database.
2. In vps-db/orbit-outreach create a private .env file with permissions 0600. Set DATABASE_URL to the dedicated Postgres connection, DB_NETWORK to its Docker network, MAIL_DOMAINS to the allowed comma-separated sender domains, MAIL_KEY to a new random 32-byte hex value, OUTREACH_TOKEN to a different random 32-byte hex value, SYNC=off and DELIVERY=off. Back up MAIL_KEY privately alongside the database backup. Changing it without re-encryption prevents mailbox access.
3. Run docker compose -p orbit-outreach up -d --build. The service binds to localhost port 8097. Route HTTPS POST /outreach through the existing reverse proxy to this port, or join its private network and route to the service on 8080. Limit body size to 3.5 MB and avoid request body logging. A POST without a bearer token must return 403.
4. In the Orbit Vercel project set server-only OUTREACH_URL to that full HTTPS endpoint and OUTREACH_TOKEN to the matching secret. For isolated preview testing use a separate database, token and endpoint and set OUTREACH_STAGE=sandbox for that preview only. Redeploy the dashboard. Never use the live token in preview.
5. Log in as an approved Outreach member and check settings, test queue, imports and sender verification. Verify that an unrelated team account cannot access the service. Import mailbox credentials only from a private local file. Enable the chosen accounts and turn on SYNC with delivery still off. Inspect initial inbox backfill, contact suppression and account errors.
6. Before enabling sending, confirm the sender identity, recipient consent records, opt-out process and applicable Australian rules. Check provider limits. Review time zones, signature and daily capacity. Use a controlled recipient and a dedicated test account with explicit owner approval before enabling a real campaign. Both SYNC and DELIVERY must be on. Saving the first valid sequence enables automatic sending unless an operator paused it.

## Operations

- The worker checks each healthy sender about every five minutes on eligible days and fills unused first-email capacity. Late imports are eligible on the same day. Daily limits reset at midnight Asia/Kolkata. Saving a draft leaves sending unchanged. Publishing updates pending steps by version letter and recalculates the next gap from the last acceptance. A shorter gap can make the next step due immediately. The sender mailbox stays fixed. Claimed messages finish with the version already submitted. Removing a trailing step cancels it if pending. Completed contacts stay finished.
- Turn off a version to stop new assignments while continuing existing conversations. Keep the letter until all pending and claimed messages finish. Each follow-up replies to the most recent accepted message, references the first and quotes earlier versions newest first. Working days and sending hours use Asia/Kolkata. Testing uses minutes, with the same sender limits and separate approval checks.
- Pause stops future claims. A submission already handed to the mail server may complete. Inspect uncertain messages against provider records before reconciliation. Do not retry them blindly. The inbox monitor continues when paused.
- Disable delivery and restart the service before rollback. Preserve database state, message IDs, suppressions and encryption key. Switch back to the previous dashboard deployment without dropping tables.
- Browser CI runs only on a disposable database with test data. The local harness replaces Orbit login. No real email provider is called. Calendar calculations and reporting use India time.

## Single campaign safeguards

The worker upgrades the existing schema in place on startup. Keep the same data and key volumes. Previous settings without a launch time cannot dispatch. Only untouched initial configurations switch to automatic mode. Operator pauses on configured campaigns survive upgrades, imports and saves. Use Schedule to set a start in India time and a conservative shared recipient budget per sending domain after accounting for any mail sent outside Orbit. Set the sender identity and visible opt-out instructions in Drafts. Campaign email preserves the authored footer and includes one-click unsubscribe headers. Do not assume a provider plan. New independent manual mail observes the manual hold and sender limits. The launch check is independent of the delivery flags.

Record documented consent on Sheet for selected addresses. No import, membership or priority automatically grants permission. Missing permission holds first messages and follow-ups. Human replies, manual stops and opt-outs remain suppressed across all senders. Automatic replies are logged without stopping a sequence. Keep the public production unsubscribe URL available for at least 30 days after the last mailing. GET is confirmation only. POST uses a random revocable recipient token. Check the provider signs both unsubscribe headers and test alignment and delivery before launch.

Check Overview for blocked jobs and domain holds. Compare uncertain IDs with provider records in Mail operations before recording a resolution. Review never requeues, credits an acceptance or schedules another step. Release the domain only once the incident is resolved. Delivery attempts in the previous 24 hours remain counted. Outcomes use unique contacted addresses. Hot and Warm are heuristic labels, Qualified and Meeting are operator decisions. Human review is required.

## Outreach test workspace

Configure TEST_DATABASE_URL for the API with a dedicated PostgreSQL database named orbit_testing. The runtime role must be able to create the schema there. Deploy testing.mjs and schema.sql beside the service. Use a separate credential and a persistent database volume. Without this setting, testing requests return 503. Test requests use a distinct operation and require the usual Outreach access.

Open Outreach and select Test workspace. Approve only personal test addresses. The list is shared by Outreach users and empty on a new installation. Approval is separate from contact import and permission evidence. Tests use live Hostinger senders. No mailbox credentials are copied to the testing database. Test sends use real quota, sender spacing and reputation. For automatic tests, set the schedule, add contacts with permission and publish within Testing. Testing uses minute gaps with the same calendar rules. Changing workspaces does not pause either worker.

Matched replies are routed by mailbox, thread reference and participant. Unthreaded mail stays in Live. Use the test unsubscribe link to stop mail in Testing. A test record of provider usage contains only a sender ID, recipient count and time in the operational database. Test contacts, threads, drafts, queue, events and analytics stay in orbit_testing. Disable testing mailboxes or pause the test campaign and manual mail separately to hold testing.


## Custom queue

The Custom engine schedules the next eligible step only. It reserves a normal delivery row, uses India time and bypasses weekday, holiday, gap and fresh-selection restrictions. Launch gates, pause, consent, suppression, test approval, sender health, mailbox spacing, total limits and rolling domain budgets remain enforced. Extra first emails do not consume ordinary fresh slots. Each batch accepts 1–1,000 contacts within 60 days and at most 3,000 can wait in one workspace.

Cancelling returns pending contacts to ordinary automation and releases new reservations. To prevent future mail, stop the contact instead. Accepted and in-flight messages are never recalled. Publishing updates the underlying draft and normal due time without changing the custom reservation. Personalization uses the current contact values at claim and saves the values used for that delivery. Historical sends from before this upgrade use the original enrollment snapshot.
