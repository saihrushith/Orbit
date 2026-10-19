# AI Prompt to Modify `Email Marketing automation (1).json` for Supabase Integration

Copy and paste the entire prompt below into ChatGPT, Claude, or Cursor to automatically inject Supabase nodes into your n8n workflow JSON:

---

```markdown
You are an expert n8n workflow engineer. I have an n8n workflow JSON file named `Email Marketing automation (1).json` that currently syncs email marketing outreach and incoming IMAP replies with Google Sheets ("Raw Data" and "Summary" tabs).

I need you to update this workflow JSON to integrate with **Supabase** (either alongside Google Sheets or as the primary database) for my Orbit Migration Advisory Outlook dashboard.

### 1. Database Schema in Supabase
The Supabase database has three target tables:

1. `public.email_campaign_leads`:
   - `email` (string, unique)
   - `company` (string)
   - `contact_name` (string)
   - `role` (string)
   - `status` ('Ready', 'Main Sent', 'Follow Up Sent', 'Responded', 'Bounced', 'Auto Reply')
   - `main_sent_date` (timestamptz)
   - `followup_sent_date` (timestamptz)
   - `responded_date` (timestamptz)
   - `reply_type` ('Hot', 'Warm', 'Cold', 'Auto Reply', 'Bounce')
   - `reply_snippet` (text)
   - `lead_class` ('Hot', 'Warm', 'Cold')
   - `lead_reason` (text)

2. `public.email_messages`:
   - `thread_id` (string)
   - `direction` ('inbound' | 'outbound')
   - `folder` ('inbox' | 'sent' | 'drafts' | 'bounced' | 'auto_reply')
   - `sender_email` (string)
   - `sender_name` (string)
   - `recipient_email` (string)
   - `recipient_name` (string)
   - `subject` (string)
   - `body_html` (text)
   - `body_text` (text)
   - `lead_class` ('Hot', 'Warm', 'Cold', 'Bounced', 'Auto Reply', 'Neutral')
   - `lead_reason` (text)
   - `company` (string)
   - `contact_name` (string)
   - `is_read` (boolean, false for inbound)
   - `date` (timestamptz)

3. `public.email_daily_summaries`:
   - `summary_date` (date)
   - `total_sent` (integer)
   - `bounced` (integer)
   - `automated_reply` (integer)
   - `hot` (integer)
   - `warm` (integer)
   - `cold` (integer)
   - `delivery_rate` (numeric)
   - `response_rate` (numeric)

---

### 2. Required Node Modifications in the n8n Workflow

Please add the following Supabase nodes (type `n8n-nodes-base.supabase`) or HTTP Request nodes with Supabase REST API:

1. **After "Send main email" node**:
   - Add node: `Insert Outbound Message (Supabase)`
     - Table: `email_messages`
     - Operation: `insert`
     - Values:
       - `thread_id`: `thread_{{ $json.Email.replace(/[^a-zA-Z0-9]/g, '_') }}`
       - `direction`: `'outbound'`
       - `folder`: `'sent'`
       - `sender_email`: `'maria@orbitmigrationadvisory.com'`
       - `sender_name`: `'Maria | Orbit Migration Advisory'`
       - `recipient_email`: `{{ $json.Email }}`
       - `recipient_name`: `{{ $json['Full Name'] || $json['First Name'] }}`
       - `subject`: `{{ $json.mainSubject }}`
       - `body_html`: `{{ $json.mainHtml }}`
       - `lead_class`: `'Neutral'`
       - `company`: `{{ $json['Company Name'] }}`
       - `date`: `{{ $now.toISO() }}`
       - `is_read`: `true`
   - Add node: `Update Lead Status to Main Sent (Supabase)`
     - Table: `email_campaign_leads`
     - Operation: `upsert`
     - Match field: `email`
     - Values: `status = 'Main Sent'`, `main_sent_date = $now.toISO()`

2. **After "Classify lead (OpenAI)" node (Incoming Prospect Reply)**:
   - Add node: `Insert Inbound Reply (Supabase)`
     - Table: `email_messages`
     - Operation: `insert`
     - Values:
       - `thread_id`: `thread_{{ $json.Email.replace(/[^a-zA-Z0-9]/g, '_') }}`
       - `direction`: `'inbound'`
       - `folder`: `'inbox'`
       - `sender_email`: `{{ $json.Email }}`
       - `recipient_email`: `'maria@orbitmigrationadvisory.com'`
       - `subject`: `{{ $json.replySubject }}`
       - `body_html`: `<div>{{ $json.replyText }}</div>`
       - `body_text`: `{{ $json.replyText }}`
       - `lead_class`: `{{ $json.classification.class }}` ('Hot' | 'Warm' | 'Cold')
       - `lead_reason`: `{{ $json.classification.reason }}`
       - `company`: `{{ $json['Company Name'] }}`
       - `date`: `{{ $now.toISO() }}`
       - `is_read`: `false`
   - Add node: `Update Lead Classified in Supabase`
     - Table: `email_campaign_leads`
     - Operation: `update`
     - Match field: `email`
     - Values:
       - `status`: `'Responded'`
       - `responded_date`: `{{ $now.toISO() }}`
       - `reply_type`: `{{ $json.classification.class }}`
       - `reply_snippet`: `{{ $json.replySnippet }}`
       - `lead_class`: `{{ $json.classification.class }}`
       - `lead_reason`: `{{ $json.classification.reason }}`

3. **In the Bounce & Auto-Reply branches**:
   - For Bounces: Insert record to `email_messages` with `folder: 'bounced'`, `lead_class: 'Bounced'`, and update `email_campaign_leads` with `status: 'Bounced'`, `bounce_date: $now.toISO()`.
   - For Auto-Replies: Insert record to `email_messages` with `folder: 'auto_reply'`, `lead_class: 'Auto Reply'`, and update `email_campaign_leads` with `status: 'Auto Reply'`, `auto_reply_date: $now.toISO()`.

4. **In the Daily Summary Rollup node**:
   - Add node: `Upsert Daily Summary (Supabase)`
     - Table: `email_daily_summaries`
     - Match field: `summary_date`
     - Values: `summary_date`, `total_sent`, `bounced`, `automated_reply`, `hot`, `warm`, `cold`, `delivery_rate`, `response_rate`.

### Output Format
Provide the complete updated JSON workflow, maintaining all existing nodes and wire connections, with the new Supabase nodes properly connected into the sequence.
```
