# Chrome extension: design (build 3)

## Intent
When a salesperson works in WhatsApp Web, the extension tells the Orbit call-tracking API (build 1, `dashboard/api/track.js`) which leads they messaged or received a message from, and when. Admins see it in the Call tracking tab beside the phone data. Staff install it and sign in themselves.

## Goals
- Count **messages sent and received per lead number** in one-to-one WhatsApp Web chats: number, direction, time. Never the message text.
- Work without any change to how the salesperson uses WhatsApp Web.
- Survive offline and browser restarts; send later, no loss, no double counting.

## Non-goals
- No calls: WhatsApp Web cannot place or take calls the way the phone can. Calls are tracked by the Android app.
- No group chats, no status, no message text, no media, no contact list.
- No Chrome Web Store release (internal install, "Load unpacked" or a zip).
- No dashboard view for the salesperson; only admins see data.
- No other sites: the extension only runs on `web.whatsapp.com`.

## What the user sees
1. Click the extension icon, paste the **setup code** an admin created (Call tracking > Phones and browsers > Chrome extension).
2. The popup shows the WhatsApp number it is attached to (read from the signed-in WhatsApp Web session) so the salesperson can confirm it is the work one, plus "Last sent" and "Waiting to send". Nothing else.

## How it works
- **Reading WhatsApp Web:** a content script on `web.whatsapp.com` watches the open chat for new message rows. Each row carries an id such as `true_919876543210@c.us_3EB0...`: `true_` means sent by us, `false_` means received, and the part before `@c.us` is the lead's number. Rows ending in `@g.us` are groups and are ignored.
- **What counts:** only rows that appear **after** the chat opened and the page was loaded. Old history that WhatsApp draws when a chat opens is skipped, so scrolling up never inflates counts. The event time is the moment it was seen.
- **No double counting:** the message id is remembered locally (the id only, never text); the server also drops duplicates.
- **Sending:** the content script hands events to a background worker, which keeps a queue in extension storage and posts batches to `/api/track` (`action: ingest`) with the setup code as the device token, every minute and whenever the browser regains the network. The line label sent is the WhatsApp number, which is what the server stores as this device's work WhatsApp.
- **Permissions requested:** `storage`, `alarms`, access to `web.whatsapp.com` and to the Orbit dashboard host only.

## Limits to accept (stated up front)
- WhatsApp changes its web page often. If the message-row structure changes, detection stops until the extension is updated; the popup shows "no activity seen" so the salesperson or admin notices.
- Messages are only seen while WhatsApp Web is open in a Chrome tab (it can be a background tab, but not a closed one).
- Only WhatsApp Web messages are counted here; the phone's own messages are counted by the Android app. The same lead can therefore appear from both devices; the dashboard shows them as one lead (matched by number).
- It cannot prove the signed-in WhatsApp is the work one; the popup shows the number so a person can check.

## Constraints
- Chrome Manifest V3, plain JavaScript, no build step, no dependencies. Lives in `extension/` in this repo.
- The endpoint is fixed to the Orbit dashboard's `/api/track` (CORS already allows extensions).
- Times are sent as exact instants; the dashboard shows IST.

## Calls I made (please check)
- Number comes from the message id, not from the chat title or the contact list.
- Only live messages are counted, never history.
- The popup shows the WhatsApp number but does not block tracking if it differs.
- Delivered as a folder/zip to "Load unpacked" in Chrome, not through the Web Store.

## Left to the builder
File layout, icons, popup wording, the exact selectors (tuned against the real WhatsApp Web page), the retry schedule.

## How it is verified
Unit tests (Node) on the pure logic: parsing the message id into direction, number and group, de-duplication, queue batching and the upload payload. The page watching can only be proven in a real signed-in WhatsApp Web, so the first test is one salesperson sending and receiving a message while an admin watches the dashboard.
