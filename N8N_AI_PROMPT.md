# Refined Prompt for n8n AI Assistant (Shelly Rose Everywhere)

Copy and paste the entire block below to your AI assistant:

---

```markdown
You are an expert n8n automation engineer. Update our existing n8n workflow `Whatsapp Automation Orbit.json` to stream all inbound messages and outbound WhatsApp replies into Supabase, following these exact rules:

### 1. Supabase Target & Credentials
- Project URL: https://xpgmplgbqxmzphawhrnv.supabase.co
- Endpoint: https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages
- Anon API Key: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI
- You can create an n8n Header Auth credential named `Supabase Auth` (Header 1: `apikey`, Header 2: `Authorization: Bearer <key>`) OR set these headers directly on each HTTP Request node:
  - `apikey`: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI
  - `Authorization`: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI
  - `Content-Type`: application/json
  - `Prefer`: return=minimal

> Note on Database Schema: In Supabase, the table `public.messages` has an auto-linking trigger. You do NOT need to look up or provide `conversation_id`. Simply providing `sender_phone` and `business_phone_number_id` will automatically link or create the candidate conversation.

---

### 2. Handling Both WhatsApp Lines
Incoming events come from two WhatsApp business lines (split by `Route by Phone Number`):
- Line 1 (Main: +61 420 746 737) -> `phone_number_id`: `1332437583293252`
- Line 2 (Second: +61 424 035 081) -> `phone_number_id`: `1326541553874195`
Always pass `business_phone_number_id` in the message payload.

---

### 3. Sender Name Rule: Shelly Rose Everywhere
All AI responses across all branches and prompts must use the sender name:
**`"Shelly Rose"`**

---

### 4. Part A: Log Inbound Messages
Add an HTTP Request node immediately after each message parser:

1. After `Parse Messages` (Line 1):
   - Node Name: `Supabase: Log Inbound (Line 1)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $json.senderPhone }}",
       "business_phone_number_id": "={{ $json.businessPhoneNumberId || '1332437583293252' }}",
       "sender_type": "candidate",
       "sender_name": "={{ $json.senderName }}",
       "body": "={{ $json.userMessage }}",
       "message_id": "={{ $json.messageId }}",
       "status": "delivered"
     }
     ```
   - onError: `continueRegularOutput`

2. After `Parse Messages (B2)` (Line 2):
   - Node Name: `Supabase: Log Inbound (Line 2)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $json.senderPhone }}",
       "business_phone_number_id": "={{ $json.businessPhoneNumberId || '1326541553874195' }}",
       "sender_type": "candidate",
       "sender_name": "={{ $json.senderName }}",
       "body": "={{ $json.userMessage }}",
       "message_id": "={{ $json.messageId }}",
       "status": "delivered"
     }
     ```
   - onError: `continueRegularOutput`

---

### 5. Part B: Log Outbound Messages (Connect AFTER WhatsApp Send Nodes)
Connect the Supabase logging nodes to the SUCCESS output of each WhatsApp Send node so that only verified, delivered messages are recorded:

1. After `WhatsApp: Send Reply` (Main Healthcare - Claire / Shelly):
   - Node Name: `Supabase: Log Outbound (Main)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('Apply AI Result').item.json.senderPhone }}",
       "business_phone_number_id": "={{ $('Apply AI Result').item.json.businessPhoneNumberId || '1332437583293252' }}",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('Apply AI Result').item.json.replyMessage }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

2. After `WhatsApp: Send Reply (B2)` (Shelly B2):
   - Node Name: `Supabase: Log Outbound (B2)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('Apply AI Result (B2)').item.json.senderPhone }}",
       "business_phone_number_id": "={{ $('Apply AI Result (B2)').item.json.businessPhoneNumberId || '1326541553874195' }}",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('Apply AI Result (B2)').item.json.replyMessage }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

3. After `WhatsApp: Send Reply (189)` (189 Visa):
   - Node Name: `Supabase: Log Outbound (189)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('Apply AI Result (189)').item.json.senderPhone }}",
       "business_phone_number_id": "={{ $('Apply AI Result (189)').item.json.businessPhoneNumberId || '1326541553874195' }}",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('Apply AI Result (189)').item.json.replyMessage }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

4. After `WhatsApp: Send Reply (Visitor)` (Visitor Visa):
   - Node Name: `Supabase: Log Outbound (Visitor)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('Apply AI Result (Visitor)').item.json.senderPhone }}",
       "business_phone_number_id": "={{ $('Apply AI Result (Visitor)').item.json.businessPhoneNumberId || '1326541553874195' }}",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('Apply AI Result (Visitor)').item.json.replyMessage }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

5. After `WhatsApp: Send Reply (Scania)` (Scania Technician):
   - Node Name: `Supabase: Log Outbound (Scania)`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('Apply AI Result (Scania)').item.json.senderPhone }}",
       "business_phone_number_id": "={{ $('Apply AI Result (Scania)').item.json.businessPhoneNumberId || '1332437583293252' }}",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('Apply AI Result (Scania)').item.json.replyMessage }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

---

### 6. Part C: Log Standalone Prompts
Log all prompts so they show in the dashboard timeline:

1. After `WhatsApp: Send Sector Prompt`:
   - Node Name: `Supabase: Log Sector Prompt`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('One Message at a Time').item.json.senderPhone }}",
       "business_phone_number_id": "1332437583293252",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('WhatsApp: Send Sector Prompt').item.json.textBody || 'Which sector describes you? 1. Healthcare 2. Scania Technician' }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

2. After `WhatsApp: Send Visa Prompt (B2)`:
   - Node Name: `Supabase: Log Visa Prompt`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $('One Message at a Time (B2)').item.json.senderPhone }}",
       "business_phone_number_id": "1326541553874195",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $('WhatsApp: Send Visa Prompt (B2)').item.json.textBody || 'Which visa category are you interested in?' }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

3. After `WhatsApp: Send Follow-up Template`:
   - Node Name: `Supabase: Log Follow-up`
   - Method: `POST`
   - URL: `https://xpgmplgbqxmzphawhrnv.supabase.co/rest/v1/messages`
   - JSON Body:
     ```json
     {
       "sender_phone": "={{ $json.recipientPhoneNumber || $('WhatsApp: Send Follow-up Template').item.json.recipientPhoneNumber }}",
       "business_phone_number_id": "={{ $json.phoneNumberId || '1332437583293252' }}",
       "sender_type": "ai",
       "sender_name": "Shelly Rose",
       "body": "={{ $json.templateName ? 'Follow-up template: ' + $json.templateName : 'Automated follow-up message sent' }}",
       "message_id": "={{ $json.messages?.[0]?.id || '' }}",
       "status": "sent"
     }
     ```
   - onError: `continueRegularOutput`

---

### 7. Safety Checks
- Keep all existing connections, error triggers, and Google Sheets nodes intact.
- Every new node must have `onError: "continueRegularOutput"` so that WhatsApp messaging is never interrupted.
```
