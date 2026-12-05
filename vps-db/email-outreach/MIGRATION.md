# Maria and sales@ migration

The new modules run scheduling and reply processing outside n8n. The shadow CLI reads a JSON snapshot from standard input and prints counts. It has no mailbox or database connections.

```sh
node --test vps-db/email-outreach/worker.test.mjs
node vps-db/email-outreach/shadow.mjs < snapshot.json
```

The snapshot accepts the mailbox key (`maria` or `sales`), a timestamp (`now`), rows from `email_list_rows` and the saved `drafts` object. Use anonymized addresses with consistent replacements across duplicates. The planner preserves due dates and caps. In the live workflow, selection among eligible rows is randomized, so compare eligibility and counts before comparing the eventual send order.

| Workflow path | Replacement and verification |
| --- | --- |
| Timer, working day, read drafts, read contacts, find eligible rows | `planner.mjs` computes the date in IST and accounts for holidays, recorded send dates, draft gaps and first-send budgets. Compare dry runs against captured executions. |
| Contact pool replenishment and completed-list processing | Preserve existing pool replenishment and completion rules per mailbox. Compare active and completed row counts before enabling writes. |
| Route, validate recipient, render, claim, send, append Sent, record | Reuse the shared outreach renderer and existing contact IDs. A Hostinger sender needs durable claims, SMTP verification and reconciliation against Sent before retrying uncertain sends. |
| IMAP trigger, extract sender, match replies | `incoming.mjs` normalizes messages and determines row updates. Persist inbox messages and IMAP checkpoints, and write matched reply status before calling the classifier. |
| Classify lead and parse output | `classifier.mjs` uses the current classification criteria with an explicitly configured OpenAI model. Verify model availability and permissions with the deployment credential. |
| Inbox, activity, list writes, summaries | Connect the worker to the existing Hostinger database and preserve dashboard records, lead fields, tracking IDs and any sheet mirror feeds. Verify both directions of synchronization. |

Before cutover, verify SMTP and IMAP with controlled recipients and check idempotency across timeouts, crashes and overlapping worker runs. Each mailbox needs its existing SMTP and IMAP credentials provisioned as Hostinger secrets. Verify that the chosen OpenAI credential supports the configured model. Leave the existing sender active while running shadow comparisons. Switch one mailbox at a time after the legacy sender has drained, and reconcile the last sends before rolling back.
