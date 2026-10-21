# Security migration runbook

This branch fixes the issues found in the October 2026 review **without changing any
credentials or disturbing the running ecosystem** (n8n, Hostinger, Meta keep working as-is).

| Problem | Fix |
|---|---|
| Admin passwords and a 2FA PIN hardcoded in the website | Replaced by per-person Supabase Auth accounts with admin approval (now works across devices) |
| Maria's SMTP password shipped to every visitor's browser | Kept in code by owner decision (not rotated), but only in the server function `api/send-email.js`, so visitors can't download it. No Vercel setup needed |
| `/api/send-email` let anyone on the internet send mail as Maria | Requires a signed-in, approved admin or email lead. Same-origin only, rate-limited, max 1 recipient + 5 CC, TLS verified |
| WhatsApp token used directly from the browser | The server (`/api/send-whatsapp`) reads the existing token from `app_settings` and sends. The browser never holds it |
| ~950 real leads bundled into the public JavaScript | Removed from the bundle (5.2 MB → 0.8 MB). One-time import script provided |
| Inbound email HTML rendered unsanitized (stored XSS) | Sanitized with DOMPurify. Plain text is escaped |
| Failed WhatsApp/email sends shown as "sent" | Meta and SMTP errors are reported to the user. Failed WhatsApp sends are stored with status `failed` |
| Auto follow-ups ran in every open browser tab and never stopped after 24h | Run on the server with an atomic database claim, timed from the candidate's last message |
| `supabase_schema.sql` started with `DROP TABLE ... CASCADE` | Drops removed. Changes go in `supabase/migrations/` |
| Database readable by anyone with the anon key | **Not changed yet** (owner decision, to avoid touching n8n). Optional Phase 2 below |

## Before deploying: do these in order

Deploying before steps 1–2 would lock everyone out, because the new login needs these.

### 1. Run Phase 1 in Supabase (safe, additive only)
1. Supabase → Authentication → Providers: make sure **Email** is enabled. To let people log in immediately after registering, turn off "Confirm email".
2. Supabase → Authentication → URL Configuration: set the Site URL to the live dashboard domain.
3. SQL Editor: run `supabase/migrations/20261021a_phase1_additive.sql`. It only **adds** a logins table, follow-up columns and functions. Existing access, n8n and its key are unaffected. Safe to re-run.

### 2. Create the accounts
1. Each person registers on the live site through **Sales Portal → Register** with their own email and password. (Registration works on the current deployment too, as soon as step 1 is done.)
2. Make the first admin in the SQL Editor:
   ```sql
   UPDATE public.team_members
   SET role = 'admin', status = 'approved', is_active = true, approved_at = NOW(), approved_by = 'bootstrap'
   WHERE email = 'you@yourcompany.com';
   ```
3. Give Maria the email workspace:
   ```sql
   UPDATE public.team_members
   SET role = 'email_lead', branch = 'email_marketing', status = 'approved', is_active = true, approved_at = NOW()
   WHERE email = 'maria@orbitmigrationadvisory.com';
   ```
4. After deploying, the admin approves sales reps from **Team Management** in the admin portal.

### 3. Deploy
Merge the branch into `main` (or deploy it on Vercel). No environment variables are required.

### 4. After deploying
- **WhatsApp:** the server uses the token already saved in `app_settings`. If sends report "No WhatsApp access token saved", an admin can paste the existing token into **Settings → WhatsApp API**.
- **Auto follow-ups:** an admin can run them with **Auto Follow-Up → Scan & Send Now**. For automatic runs every 15 minutes, add `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` to Vercel, then import `n8n/auto-followup-scheduler.json` into n8n (a new workflow, so existing ones stay untouched).
- **Historical leads (optional):** the old bundled data is at `dashboard/scripts/private/allHistoricalLeads.js` (gitignored, on this computer only). `node scripts/import-historical-leads.mjs` (needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`) inserts only conversations missing from the database. Run it as a dry run first, then with `--apply`.

## Phase 2 (optional, whenever you're ready): lock the database
Today anyone holding the anon key (which is in the website) can read and change all data. `supabase/migrations/20261021b_phase2_lockdown.sql` closes that. **Before running it**, every Supabase node in the n8n workflows must use the service_role key instead of the anon key. The key itself stays the same project key; only which of the two existing keys n8n sends changes.

## Known risks the owner chose to accept
- Maria's SMTP password and the old admin passwords remain in the git history, and the SMTP password remains in `api/send-email.js`. The repo is private; anyone given access to it can read them.
- Until Phase 2 runs, the database (including the WhatsApp token in `app_settings`) is readable by anyone with the anon key.
- The Google Apps Script URL in the frontend should check a secret before returning sheet data.
