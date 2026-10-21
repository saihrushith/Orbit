# 🚀 Orbit AU • WhatsApp Dashboard & Supabase Integration Guide

This guide gives you the complete, step-by-step process to set up **Supabase**, connect your **Orbit AU WhatsApp Automation** (without touching your core workflow logic), and host the **WhatsApp Command Center Dashboard** on GitHub Pages or Vercel.

---

## 📑 Table of Contents
1. [Step 1: Set Up Supabase Project & Run SQL Schema](#step-1-set-up-supabase-project--run-sql-schema)
2. [Step 2: Obtain Supabase Credentials](#step-2-obtain-supabase-credentials)
3. [Step 3: Connect n8n to Supabase (Zero Logic Disruption)](#step-3-connect-n8n-to-supabase-zero-logic-disruption)
4. [Step 4: Enable Human Replies from the Dashboard to WhatsApp](#step-4-enable-human-replies-from-the-dashboard-to-whatsapp)
5. [Step 5: Host on GitHub Pages (1-Click Deployment)](#step-5-host-on-github-pages-1-click-deployment)
6. [Step 6: Login & Multi-Device Access](#step-6-login--multi-device-access)

---

## 1. Set Up Supabase Project & Run SQL Schema

### A. Create a Free Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and click **Sign In** (or Sign Up with your GitHub or Google account).
2. Click **New Project**.
3. Choose an Organization and fill in:
   - **Name:** `Orbit-WhatsApp-CRM`
   - **Database Password:** Enter a strong password (keep this safe).
   - **Region:** Choose **Oceania (Sydney)** or the region closest to your users.
4. Click **Create new project** and wait 1–2 minutes for the database to provision.

### B. Execute the Schema SQL
1. In your Supabase project dashboard, click on the **SQL Editor** tab (the `>_` icon on the left sidebar).
2. Click **+ New Query**.
3. Open the file `supabase_schema.sql` located in this folder (`d:\Automation anti\supabase_schema.sql`), copy its entire content, and paste it into the Supabase SQL editor.
4. Click **Run** (or press `Ctrl + Enter`).
5. You should see a green success banner:
   - `Conversations created`
   - `Messages created`
   - `Realtime enabled`
   - `Sample seed data inserted`

---

## 2. Obtain Supabase Credentials

To connect the dashboard to your live database:
1. In your Supabase project, click on the **Project Settings** (gear icon at the bottom of the left sidebar).
2. Go to **API** under Configuration.
3. You will find two values:
   - **Project URL:** e.g. `https://abcdefghijklm.supabase.co`
   - **Project API Keys (anon public):** e.g. `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`
4. Copy these two values.

---

## 3. Connect n8n to Supabase (Zero Logic Disruption)

Your workflow in `Whatsapp Automation Orbit.json` does not need any changes to its existing nodes or logic. You only need to add **two simple HTTP Request nodes** (or Supabase nodes) to stream messages directly to Supabase.

### Node A: Push Inbound WhatsApp Messages to Supabase
Connect this node to the output of your existing node **`Parse Messages`**:

* **Node Type:** `HTTP Request`
* **Method:** `POST`
* **URL:** `https://<YOUR_SUPABASE_PROJECT_ID>.supabase.co/rest/v1/messages`
* **Authentication:** None (pass via headers below)
* **Headers:**
  * `apikey`: `<YOUR_SUPABASE_ANON_KEY>`
  * `Authorization`: `Bearer <YOUR_SUPABASE_ANON_KEY>`
  * `Content-Type`: `application/json`
  * `Prefer`: `return=minimal`
* **Body / JSON:**
```json
{
  "sender_phone": "={{ $json.senderPhone }}",
  "sender_type": "candidate",
  "sender_name": "={{ $json.senderName }}",
  "body": "={{ $json.userMessage }}",
  "message_id": "={{ $json.messageId }}",
  "status": "delivered"
}
```

---

### Node B: Push AI Replies to Supabase
Connect this node to the output of your existing node **`Apply AI Result`**:

* **Node Type:** `HTTP Request`
* **Method:** `POST`
* **URL:** `https://<YOUR_SUPABASE_PROJECT_ID>.supabase.co/rest/v1/messages`
* **Headers:**
  * `apikey`: `<YOUR_SUPABASE_ANON_KEY>`
  * `Authorization`: `Bearer <YOUR_SUPABASE_ANON_KEY>`
  * `Content-Type`: `application/json`
  * `Prefer`: `return=minimal`
* **Body / JSON:**
```json
{
  "sender_phone": "={{ $json.senderPhone }}",
  "sender_type": "ai",
  "sender_name": "Shelly AI (Orbit)",
  "body": "={{ $json.replyMessage }}",
  "status": "sent"
}
```

> **Note on Triggers:** The Supabase database automatically matches incoming messages to their conversation by phone number, updates `last_message`, calculates unread counters, and triggers the live WebSocket push to your dashboard.

---

## 4. Enable Human Replies from the Dashboard to WhatsApp

When a human recruiter types a reply in the dashboard and clicks **Send**:
1. The message is immediately stored in Supabase with `sender_type: 'human'`.
2. To have Meta WhatsApp Cloud API deliver this message to the candidate's phone:
   - Click the **Settings (Gear icon)** in the dashboard rail.
   - Go to **3. WhatsApp Meta API**.
   - Enter your **WhatsApp Phone Number ID** (e.g. `104829104829104`).
   - Enter your **Meta Permanent System User Access Token** (`EAABw...`).
   - Click **Save Configuration**.

Now, when a team member presses Send, the message will dispatch directly to the candidate's WhatsApp and display on the dashboard with double blue delivery ticks!

---

## 5. Host on GitHub Pages (1-Click Deployment)

> ⚠️ **Not supported any more.** The dashboard now needs server functions (`/api/send-email`, `/api/send-whatsapp`, `/api/auto-followup`) and the `/supabase-proxy` rewrite, which only exist on Vercel. Deploy the `dashboard` folder to Vercel and follow `SECURITY_MIGRATION.md`. The section below is kept for reference only.

The dashboard has been built with pure frontend technologies (React + Vite + Vanilla CSS) and is configured with relative base paths (`./`) and an automated GitHub Actions deployment workflow.

### Deploying to GitHub Pages:
1. Initialize a git repository and commit your files:
   ```bash
   git init
   git add .
   git commit -m "Initial commit for WhatsApp Command Center"
   ```
2. Create a new repository on [GitHub](https://github.com/new).
3. Link and push to GitHub:
   ```bash
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO_NAME>.git
   git branch -M main
   git push -u origin main
   ```
4. On GitHub, navigate to **Settings** → **Pages**:
   - Under **Build and deployment** → **Source**, select **GitHub Actions**.
5. The workflow in `.github/workflows/deploy.yml` will automatically build and deploy your application.
6. Your live dashboard URL will be available at:
   `https://<YOUR_USERNAME>.github.io/<YOUR_REPO_NAME>/`

### Alternative: Deploying to Vercel (Fastest)
1. Go to [https://vercel.com](https://vercel.com).
2. Click **Add New** → **Project**.
3. Import your GitHub repository.
4. Set **Root Directory** to `dashboard`.
5. Click **Deploy**. Your dashboard will be live on an HTTPS domain within 30 seconds!

---

## 6. Login & Multi-Device Access

* **Team logins:** each person signs up with their own email and password (Supabase Auth). An admin approves new accounts. See `SECURITY_MIGRATION.md`.
* **Multi-Device / Multi-User Support:** Multiple recruiters can log into the dashboard concurrently on separate laptops and mobile browsers. Every update, message, lead status tag, and note updates across all open screens simultaneously via **Supabase Realtime WebSockets**!
