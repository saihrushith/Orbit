// Follow-up n of the contact's list, from the drafts written in the dashboard (Drafts page). Each follow-up is a
// brand-new email (own subject, no threading headers) whose body ends with a "From / Sent / To / Subject" history of
// the earlier emails, so it LOOKS like a thread. renderOutreach is the dashboard's own code
// (dashboard/src/lib/outreachEmail.js), so this is exactly the email its preview shows.
__RENDER__
const uniq = () => { let n = Math.floor(Date.now() / 1000) % 1048576, s = ''; for (let i = 19; i >= 0; i--) s += ((n >> i) & 1) ? '\u200c' : '\u200b'; return s; };
const r = $json;
const drafts = JSON.parse($('Read drafts').first().json.drafts);
const n = Number(r.followup);
const sent = [r['Main Sent Date'], r['Follow-up 1 Sent Date'], r['Follow-up 2 Sent Date'], r['Follow-up 3 Sent Date'], r['Follow-up 4 Sent Date']];
const m = n >= 1 ? renderOutreach(drafts, r._list, n, r, sent) : null;
if (!m) throw new Error('No draft for follow-up ' + r.followup + ' of the list ' + r._list);
return { json: { ...r, followSubject: m.subject + uniq(), followHtml: m.html } };
