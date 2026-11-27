// The first email of the contact's list, from the drafts written in the dashboard (Drafts page). renderOutreach is the
// dashboard's own code (dashboard/src/lib/outreachEmail.js), so this is exactly the email its preview shows.
__RENDER__
// Invisible per-send suffix (20 zero-width characters, changes every second) so the subject is never
// identical to an earlier mail to the same address -> mail clients do not group it into the old thread.
const uniq = () => { let n = Math.floor(Date.now() / 1000) % 1048576, s = ''; for (let i = 19; i >= 0; i--) s += ((n >> i) & 1) ? '\u200c' : '\u200b'; return s; };
const pick = (o, names) => { for (const k of Object.keys(o)) if (names.includes(k.trim().toLowerCase())) return String(o[k] == null ? '' : o[k]).trim(); return ''; };
const drafts = JSON.parse($('Read drafts').first().json.drafts);
const email = String($json.Email || '').trim().toLowerCase();
const fullName = pick($json, ['full name']);
const role = String($json.Role || '').trim();
const company = String($json['Company Name'] || '').trim().replace(/\s+/g, ' ');
const inputHash = [email, fullName, role, company].map(v => v.toLowerCase()).join('|');
const m = renderOutreach(drafts, $json._list, 0, $json, []);
if (!m) throw new Error('No first-email draft for the list ' + $json._list);
return { json: { ...$json, Email: email, 'Input Hash': inputHash, mainSubject: m.subject + uniq(), mainHtml: m.html } };
