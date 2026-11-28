# Orbit AU • Dashboard

The WhatsApp command centre, ATS sheet and email dashboard for the Orbit team.

## How the data flows

- **Orbit DB** (Postgres on the Hostinger VPS) is the main store: chats, leads, the ATS, the email log, team logins and settings.
- The browser never talks to the database directly. It calls this app's own `/api` functions (Vercel), which call private n8n webhooks that run the database queries.
  - `/api/auth`: sign-in, sign-up with a setup code, change password (session tokens are signed here).
  - `/api/db`: table reads and writes for the chat and email screens (per-table rules live in `api/db.js`).
  - `/api/ats`: the ATS sheet and the other lead tables (read, edit a cell, add rows).
  - `/api/send-email`, `/api/send-whatsapp`, `/api/auto-followup`: outgoing mail, WhatsApp messages and scheduled follow-ups.
- **Google Sheets** are the backup. A sync workflow in n8n copies every change between the database tables and the sheets in both directions within a minute or two. The dashboard does not read or write Google Sheets.
- The WhatsApp bot and the email automation are n8n workflows that read and write Orbit DB directly. See `vps-db/README.md` for the schema, the sync and the workflows.

## Configuration

Copy `.env.example` to `.env` for local work and set the same variables in Vercel. The ones that matter:

| Variable | What it is |
|---|---|
| `ORBIT_ATS_WEBHOOK_KEY` | Secret shared with the n8n "Orbit ATS key" credential. Required. |
| `ORBIT_ATS_WEBHOOK_URL` | n8n webhook for the ATS API. Defaults to the VPS. |
| `ORBIT_DATA_WEBHOOK_KEY` / `ORBIT_DATA_WEBHOOK_URL` | Optional separate key/URL for the data API. |
| `ORBIT_AUTH_SECRET` | Optional separate secret for signing session tokens. |
| `ORBIT_ACCESS_PROFILES` | Required in Vercel production. JSON mapping from `Vivek`, `Deeksha`, `Harry`, `maria` and `sales` to the five approved `team_members.id` UUIDs. `maria` is the account for Maria’s outreach mailbox and `sales` is the account for the sales@ outreach mailbox. |
| `HOSTINGER_SMTP_*` | Mailbox used by `/api/send-email`. |
| `WHATSAPP_ACCESS_TOKEN` | Optional; the token is normally kept in the database settings. |
| `CRON_SECRET` | Bearer secret the scheduler sends to `/api/auto-followup`. |

## Run and test

```bash
npm install
npm run dev     # local development
npm test        # unit tests
npm run build   # production build
```

## First sign-in

Before deploying, verify the five account IDs against the approved accounts in Orbit DB and set `ORBIT_ACCESS_PROFILES` in Vercel. The three sales profiles determine task ownership and ATS branch access. Existing users receive the profile on sign-in or session refresh.

Team members sign in with their own email and password. A new person is given a one-time setup code by an admin and then chooses their password; an admin approves the account before it can open any portal.
