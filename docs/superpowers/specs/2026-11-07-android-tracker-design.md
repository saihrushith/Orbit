# Android tracker app: design (build 2)

## Intent
Each salesperson's Android phone quietly sends their work activity to the Orbit call-tracking API (build 1, `dashboard/api/track.js`), so admins can see calls, talk time and WhatsApp activity per person and per lead. Staff grant the permissions themselves.

## Goals
- Track only the **work SIM** and the **work WhatsApp** the salesperson picks in the app. Nothing from the other SIM or other WhatsApp leaves the phone.
- Events: normal SIM calls (in/out/missed, exact duration), WhatsApp calls (in/out/missed, duration), WhatsApp messages sent and received (a count with the number and time, never the text).
- Works in the background after setup, survives reboot, and sends later if the phone is offline.

## Non-goals
- The app shows no analytics to the salesperson; only admins see data (in the dashboard).
- No call recording, no message text, no contacts upload.
- No Play Store release (internal sideloaded APK).
- No iPhone.

## What the user sees (the whole app)
1. Paste the **setup code** an admin created in the dashboard (Call tracking > Phones and browsers).
2. Pick the **work SIM** (list of the phone's active SIMs) and the **work WhatsApp** (WhatsApp, WhatsApp Business, or both if the clone is installed).
3. Grant permissions one by one with a plain explanation each: call log, phone state, contacts (to turn saved names into numbers), notifications access, accessibility (WhatsApp only), battery "unrestricted".
4. A status screen: green when running, "last sent" time, "Fix" shortcuts when a permission is missing. Nothing else.

## How it works
- **SIM calls:** read the Android call log for the chosen SIM (matched by the call's subscription/account id). A content observer wakes the app on a new entry, and a periodic job catches anything missed. The log gives exact duration and missed/rejected.
- **WhatsApp calls and messages:** an accessibility service limited to the chosen WhatsApp package watches the WhatsApp screens (call screen timer, sent message bubbles in an open chat). A notification listener adds incoming messages and missed calls, which are the most reliable signals. The contact shown by WhatsApp is turned into a phone number through the phone's contacts; unsaved chats already show the number.
- **Queue and upload:** events go into a local database first, then are sent in batches to `/api/track` (`action: ingest`) with the setup code as the device token. Each event carries `line` (the SIM / WhatsApp label the server compares with the chosen work line). A resend is safe because the server drops duplicates.
- **Staying alive:** a foreground service with a quiet notification, restarted on boot. The app guides the user to exempt itself from battery limits.

## Limits to accept (stated up front)
- WhatsApp has no official way to read calls or sent messages on the phone. The accessibility approach depends on WhatsApp's screen layout, so a WhatsApp update can break detection until the app is updated. WhatsApp call duration is the on-screen timer (within a few seconds), not exact to the second like SIM calls.
- A message sent while the chat screen is not visible to the accessibility service may be missed; incoming messages come from notifications and can be missed if the user mutes WhatsApp notifications.
- Some phone brands kill background apps; the in-app guide covers it, but it is checked per brand on a real phone.

## Constraints
- Kotlin, native Android, minimum Android 8 (API 26), target API 35. Built with the Gradle command line from `android/` in this repo; Android Studio (installing now) is only needed to open/debug it.
- The endpoint URL is fixed in the app (the Orbit dashboard's `/api/track`). Timestamps are sent as exact instants; the dashboard shows IST.
- The signing key is created on this PC and never committed.

## Calls I made (please check)
- Native Kotlin, sideloaded APK, no Play Store.
- Pull the call log rather than listen to the phone-state broadcast (more reliable on newer Android).
- Message tracking = count and time per number, no text.
- If both WhatsApps are chosen later, treat each as its own line; for now one work WhatsApp per phone, as agreed.

## Left to the builder
Package name and screen layout, the local database schema, the exact accessibility node matching (needs a real phone to tune), the retry schedule, and in-app wording per brand.

## How it is verified
Unit tests on a computer for call-log mapping, event de-duplication and the upload payload. The WhatsApp screen detection can only be proven on a real phone, so the first test is one salesperson's phone with an admin watching the dashboard.
