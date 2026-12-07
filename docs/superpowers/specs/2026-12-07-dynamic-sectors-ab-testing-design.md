# Dynamic sectors, follow-ups and A/B testing (Maria and sales@)

## Why
The team must add sectors, follow-ups and draft versions from the dashboard, with no code or server work.

## Approved behaviour
- Add a sector: mailbox, name and a contact file. Only the email column is required; every column works as a {placeholder}.
  Each sector is its own tab and table. A sector can be removed (stops sending, keeps data) and restored.
- Follow-ups: add or delete per sector, each with its own gap in working days from the previous email.
  An added follow-up reaches only contacts still in the sequence. A deleted one keeps its history.
- Versions A, B, C...: a contact gets one at random with the first email and keeps it. A version may change any email;
  where it has no text of its own it uses A. A version can be switched off.
- Results per version: replies, hot + warm, bounces and opt-outs per 100 contacts, with "too early to judge" shown.
  The team picks the winner.

## Approaches considered
1. A database trigger on the saved drafts creates tables and columns. Chosen: one save does everything, it fails
   visibly, and no new server endpoint is needed.
2. The mail worker creates them on its next run: delayed, and errors would be invisible in the dashboard.
3. One shared contacts table with free-form fields: needs a second grid in place of the existing Table screen.

## Builder notes
- The saved drafts (app_settings email_drafts_<mailbox>) are the single source of lists, steps, gaps and versions.
- New tables are el_m_<key> / el_s_<key>; the sheet API accepts that prefix.
- Follow-ups are positional ("the k-th follow-up received"), columns "Follow-up k Sent Date"; legacy names stay.
- Healthcare is linked to a Google Sheet, so its columns come from sheet headers: up to 8 follow-ups. Others: 20.
