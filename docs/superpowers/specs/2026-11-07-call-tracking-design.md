# Call and WhatsApp activity tracking: design

## Intent
Admins want to see, per salesperson and per lead, whether leads were called or messaged, for how long, and when. Data comes from the salespeople's Android phones (build 2) and the Chrome extension for WhatsApp Web (build 3), lands in the Orbit DB, and is shown only to admins inside the existing sales analytics of the ATS sync dashboard. Staff give the permissions themselves.

## Goals
- Per salesperson page (admin only) with every analytic of that person.
- Per lead (ATS row): contacted by message or not, talked or not, total talk time.
- Only the work SIM and the work WhatsApp (chosen by the salesperson inside the app) are tracked; the other SIM and WhatsApp send nothing.
- Exact numbers and times, shown in IST.

## Non-goals
- Not visible to non-admin members. Salespeople do not get a view in the dashboard.
- No call recording, no message text. Only number, direction, time, duration, and sent/received.
- Not tracking the cloud-number WhatsApp (no login possible, would disturb the automation).

## Build order (agreed)
1. Database, API and admin page in sales analytics. (This document, in detail.)
2. Android app.
3. Chrome extension.
Builds 2 and 3 get their own design pass when reached; they only use the API below.

## Build 1: what is built
**Tables** (Orbit DB, created by SQL file in `vps-db/data-api/`):
- `track_devices`: one row per phone or browser: id, salesperson email/name, kind (`android`|`extension`), work SIM label, work WhatsApp label, token hash, created, last seen.
- `track_events`: id, device id, salesperson, kind (`call`|`whatsapp_call`|`whatsapp_message`), direction (`in`|`out`), phone number, `phone9` (via `orbit_phone9()`), started at, duration seconds (calls), missed flag, unique key `(device, kind, started_at, phone9)` so a resent event is ignored.

**API** (`dashboard/api/track.js`, same pattern as `phone-copy.js`):
- `register` (admin creates a device and gets a one-time token to paste into the app/extension).
- `ingest` (device token; accepts a batch of events; validates, de-duplicates, rejects other users' numbers outside the work SIM/WhatsApp).
- `report` (admin only: per person and per lead summaries).

**Admin page:** a new section in the existing sales analytics for admins: pick a person and a date range (IST). Shows calls (count, in/out, missed, talk minutes), WhatsApp calls, messages sent and received, leads contacted and not contacted, first-reply time. Per lead: ATS rows get contacted / talked / total talk time, matched by `phone9`. Excel download like the other reports.

## Constraints
- Admin check on every report call, as in `phone-copy.js`. Tokens stored hashed.
- IST everywhere; no time-zone toggles.
- Follow existing patterns: Data API `COLUMNS` whitelist, vitest tests beside each `api/*.js`.

## Left to the builder
Exact column names, indexes, the token format, the layout of the page within sales analytics, and which sales-analytics tab it sits under.

## Calls I made (for you to check)
- Message text is never stored, only metadata.
- Duplicate events are dropped by the unique key, so phones can safely resend.
- Admins register devices; salespeople do not self-register.
