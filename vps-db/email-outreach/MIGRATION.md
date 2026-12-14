# Maria and sales@ migration

The worker can schedule messages, sync the inbox, and record sends and replies in the Orbit database. Production must use one live campaign sender per mailbox. The shadow CLI reads a JSON snapshot from standard input and prints counts. It has no mailbox or database connections.

```sh
node --test vps-db/email-outreach/worker.test.mjs
node vps-db/email-outreach/shadow.mjs < snapshot.json
```

The snapshot accepts the mailbox key (`maria` or `sales`), a timestamp (`now`), rows from `email_list_rows` and the saved `drafts` object. Use anonymized addresses with consistent replacements across duplicates. The planner preserves due dates and caps. In the live workflow, selection among eligible rows is randomized, so compare eligibility and counts before comparing the eventual send order.

| Workflow path | Replacement and verification |
| --- | --- |
| Timer, working day, read drafts, read contacts, find eligible rows | `planner.mjs` computes the date in IST and accounts for holidays, recorded send dates, draft gaps and first-send budgets. Compare dry runs against captured executions. |
| Contact pool replenishment and completed-list processing | Preserve existing pool replenishment and completion rules per mailbox. Compare active and completed row counts before enabling writes. |
| Route, validate recipient, render, claim, send, append Sent, record | Reuse the shared outreach renderer and existing contact IDs. The worker claims a database delivery row before SMTP. An unknown result is held for reconciliation and is never retried automatically. |
| IMAP trigger, extract sender, match replies | `incoming.mjs` normalizes messages and determines row updates. The worker persists inbox messages and IMAP checkpoints, and writes matched reply status before calling the classifier. |
| Classify lead and parse output | `classifier.mjs` uses the current classification criteria with an explicitly configured OpenAI model. Verify model availability and permissions with the deployment credential. |
| Inbox, activity, list writes, summaries | Connect the worker to the existing Hostinger database and preserve dashboard records, lead fields, tracking IDs and any sheet mirror feeds. Verify both directions of synchronization. |

Before cutover, verify SMTP and IMAP with controlled recipients and check idempotency across timeouts, crashes and overlapping worker runs. Each mailbox needs its existing SMTP and IMAP credentials provisioned as Hostinger secrets. Verify that the chosen OpenAI credential supports the configured model. Leave the existing sender active while running shadow comparisons. Switch one mailbox at a time after the legacy sender has drained, and reconcile the last sends before rolling back.


## Controlled verification

Build from the repository root with `docker build -f vps-db/email-outreach/Dockerfile -t orbit-email-outreach .`. Apply `worker.sql` using the database migration account. Provision `maria.env` and `sales.env` on Hostinger using `.env.example`, and attach the compose services to the existing database network. The supplied compose file exposes no public ports. Configure authenticated HTTPS ingress per mailbox before setting the dashboard URLs. Run `node service.mjs --verify` inside the container with that environment. This authenticates to SMTP and opens the IMAP Inbox in read-only mode without sending an email. Set the Vercel mail worker URL and key for each mailbox only once its HTTPS endpoint and credential are verified. The environment variables are `ORBIT_MAIL_WORKER_MARIA_URL`, `ORBIT_MAIL_WORKER_MARIA_KEY`, `ORBIT_MAIL_WORKER_SALES_URL` and `ORBIT_MAIL_WORKER_SALES_KEY`.

On an uncertain SMTP outcome, reconcile the ledger Message-ID against the mailbox/provider logs before taking any action. The two ledger tables retain the envelope, state and claim time. A stopped process can leave an attempt in `sending`, which also blocks re-sending that attempt. The worker updates the dashboard's Sent records in the same database transaction as confirmed delivery and campaign progress.

The worker includes Maria pool refill, completed-list processing and summary writes. These jobs and any existing Google Sheet mirrors still require parity checks against the production database before replacing the live workflows. The worker stores attachment metadata for sent mail. The dashboard displays recent attempts and held deliveries. Confirm outcomes with the mailbox provider before any operator recovery.

## Enter mailbox credentials in Orbit

Set the same 32-byte, hex-encoded `ORBIT_OUTREACH_CREDENTIAL_KEY` in the Vercel server environment and both Hostinger workers. Admins can then use **Mailbox connection** in Maria and sales@ to enter or rotate SMTP and IMAP credentials. The dashboard only returns connection metadata and a flag indicating whether a credential exists. Workers load encrypted connection settings at startup. Restart the relevant worker after a change and run `node service.mjs --verify` before enabling campaign sending. The environment-file credentials are available for bootstrap.

## Monitor before cutover

Use `ORBIT_OUTREACH_MONITOR=1` with `ORBIT_OUTREACH_ENABLE=0` to serve read-only activity. The worker does not send mail or update the Inbox in this mode. Point `ORBIT_MAIL_MONITOR_MARIA_URL` or `ORBIT_MAIL_MONITOR_SALES_URL` at the appropriate worker and configure the matching worker API key on Vercel. The `ORBIT_MAIL_WORKER_*_URL` settings route manual sends. Set those only when moving manual sending to Orbit. Monitor mode does not run SMTP and IMAP verification. Use `--verify` and a controlled send-and-reply check before transferring the scheduled campaign. The Mail operations view reports the Orbit worker mode and gives admins the matching n8n workflow link.

## Custom engine (email dashboards)

Picked emails wait in `orbit_outreach_custom_send` and go one at a time, ahead of the campaign. To update the server, from the repository root: pull, apply the schema (safe to re-run), then rebuild the two workers. Apply the schema first: the new table is what the workers and the dashboard page use.

```sh
git pull
docker exec -i "$(docker ps -qf name=orbit-db)" sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < vps-db/email-outreach/worker.sql
docker compose -f vps-db/email-outreach/compose.yml up -d --build outreach-maria outreach-sales
docker compose -f vps-db/email-outreach/compose.yml logs --tail 20 outreach-maria outreach-sales
```
