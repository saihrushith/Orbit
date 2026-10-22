# Orbit DB as the primary database — migration plan

Agreed 22 Oct 2026. The Hostinger Postgres (Orbit DB) becomes the primary store for everything.
Google Sheets stay as an always-matching backup that people may still edit directly. Supabase is retired.

## Decisions
- Every sheet can still be edited directly in Google Sheets **and** in the dashboard: two-way sync.
- Each Google Sheet tab gets one hidden ID column (`_orbit_id`) so rows match exactly even when people
  insert, delete or sort rows. No duplicates: new rows whose key (e.g. phone + position) already exists are merged.
- If the same row changes in the sheet and in the database between two syncs, the sheet wins; the
  overwritten values are logged.
- Dashboard: every approved user sees every sheet except Reports (kept in the DB, hidden). ATS pinned first.
- Logins stay on Supabase Auth until the last phase, then move (existing passwords carried over).

## Target shape
- Workflows (WhatsApp bot, Leads → ATS, Reports, Salesforce, Email) read and write **Orbit DB only**.
- A **sync engine** (n8n) keeps each tab and its table identical: DB changes → sheet in one batch per tab;
  sheet edits → DB. It asks Google Drive whether a spreadsheet changed before reading it, so unchanged
  sheets cost no Sheets reads.
- Downstream steps (ATS, Reports, Salesforce) start from DB changes, not from polling Google every minute.
- Dashboard talks to a private Orbit API on the VPS (logins, chats with live updates, sheets, email).

## Phases
1. ✅ All sheets in the dashboard (Reports hidden, ATS pinned) via the existing Orbit ATS API, generalised.
2. ✅ (22 Oct) Sync engine "Sync Google Sheets <-> Orbit DB (two-way)" replaces the one-way mirror: 11 tabs two-way
   (ATS, CRM_Sync_State, Error, the 6 Reports tabs, WhatsApp Errors, Email Summary), the other 13 one-way
   sheet -> table until their sheet writers move (lead tabs: WhatsApp bot, phase 4; Sheet6: email, phase 5).
   Dashboard edits/pastes on two-way sheets are DB-first and deduplicated.
3. ✅ (22 Oct) Leads -> ATS, Reports router, Salesforce run on the DB (sync/consumers.js: change detection by row
   fingerprints, one run at a time); their 14 Google Sheets triggers / ~20 Sheets nodes are gone. Mapper, routing
   rules and Salesforce logic unchanged. The first router back-fill added 399 and refreshed 461 report rows the old
   trigger had missed.
4. WhatsApp bot writes to the DB; chat history moved from Supabase; Orbit API serves chats live.
5. Email outreach on the DB (contacts, sent, replies, summary moved from Sheet6 and Supabase).
6. Logins moved off Supabase; Supabase switched off.
7. Hardening: retries on every external call, failure alerts, daily off-server DB backups.
