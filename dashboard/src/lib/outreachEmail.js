// The cold-email drafts of the two email automations (Maria: Healthcare + Universities; sales@: IT companies,
// Construction, Hospitality) and how one email is built from them. The SAME code runs in the dashboard (preview) and in
// the n8n workflows "Email Marketing automation" / "... (sales@)" (nodes "Build main email" and "Build follow-up email"):
// the block between the two COPY markers is pasted there unchanged, so the preview is exactly the email that goes out.
// Drafts are stored in app_settings 'email_drafts_maria' / 'email_drafts_sales' as
//   { sender, footer: { signature, logo, disclaimer }, lists: { <list>: { perDay, steps: [{ subject, body }, ...] } } }
// Body text: a blank line starts a new paragraph, lines starting with "- " or "* " are bullet points, and any
// {Column Name} (or {{Column Name}}) of the contact's sheet is filled in per contact: {First Name}, {Industry}, {State}... A step may instead be written in HTML (step.html, used when
// filled in): the placeholders work there too and the footer is still added under it.

// ---- COPY START (n8n) ----
const OUTREACH_STEP_NAMES = ['First email', 'Follow-up 1', 'Follow-up 2', 'Follow-up 3', 'Follow-up 4', 'Follow-up cold'];
const OUTREACH_FIELDS = ['First Name', 'Full Name', 'Company Name'];   // the usual ones; any column name works

function outreachEsc(v) {
  return String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// A {placeholder} (or {{placeholder}}) is a column name of the contact's sheet: {First Name}, {Industry}, {State}...
// Names are letters, digits, spaces and _ - / . only, so CSS braces in an HTML draft are never touched.
const OUTREACH_PLACEHOLDER = /\{\{\s*([A-Za-z0-9 _\-/.]{1,40}?)\s*\}\}|\{\s*([A-Za-z0-9 _\-/.]{1,40}?)\s*\}/g;
const outreachKey = (k) => String(k).replace(/\s+/g, ' ').trim().toLowerCase();
// What a contact without a value for these gets instead of a blank.
const OUTREACH_DEFAULTS = { 'first name': 'there', 'full name': 'there', 'company name': 'your organisation' };
// The workflow reads the new lists under the old column names: their own headers still work in a draft.
const OUTREACH_ALIASES = { 'email id': 'email', 'mailing date': 'main sent date', response: 'lead class' };

// The contact's value for a placeholder name (plain text, not yet escaped); '' when the column is empty or unknown.
function outreachValues(row) {
  const map = {};
  for (const k of Object.keys(row || {})) {
    const v = String(row[k] == null ? '' : row[k]).trim();
    const key = outreachKey(k);
    if (v || !(key in map)) map[key] = v;
  }
  const first = map['first name'] || String(map['full name'] || '').split(/\s+/)[0] || '';
  return (name) => {
    const key = outreachKey(name);
    let v = map[key] != null && map[key] !== '' ? map[key] : (map[OUTREACH_ALIASES[key]] || '');
    if (key === 'first name') v = first;
    if (key === 'full name') v = map['full name'] || first;
    if (key === 'company name') v = String(map['company name'] || '').replace(/\s+/g, ' ');
    return v || OUTREACH_DEFAULTS[key] || '';
  };
}

function outreachFill(text, value, escape) {
  return String(text || '').replace(OUTREACH_PLACEHOLDER, (m, a, b) => {
    const v = value(a || b);
    return escape ? outreachEsc(v) : v;
  });
}

// Plain text -> email HTML: paragraphs, line breaks and "- " bullet lists. lastStyle styles the last paragraph
// (the signature before the logo sits closer to it).
function outreachParagraphs(source, values, lastStyle) {
  const bullet = /^\s*[-•*]\s+/;
  const cell = (l) => outreachFill(outreachEsc(l), values, true);
  const blocks = String(source || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).filter(b => b.trim());
  return blocks.map((block, i) => {
    const style = i === blocks.length - 1 && lastStyle ? ` style="${lastStyle}"` : '';
    const html = [];
    let items = [];
    let lines = [];
    const flushItems = () => { if (items.length) html.push('<ul>' + items.map(l => `<li>${l}</li>`).join('') + '</ul>'); items = []; };
    const flushLines = () => { if (lines.length) html.push(`<p${style}>${lines.join('<br>')}</p>`); lines = []; };
    for (const l of block.split('\n')) {
      if (!l.trim()) continue;
      if (bullet.test(l)) { flushLines(); items.push(cell(l.replace(bullet, ''))); } else { flushItems(); lines.push(cell(l)); }
    }
    flushItems();
    flushLines();
    return html.join('\n');
  }).join('\n');
}

function outreachDate(v) {
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  const TZ = 'Asia/Kolkata';
  const day = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(d);
  const time = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).format(d).replace(/\s/g, ' ');
  return `${day}, ${time}`;
}

// The steps of a list that are ready to send (subject and text filled in), in order. A list sends only up to the
// first step that is still empty.
function outreachSteps(drafts, list) {
  const steps = (drafts && drafts.lists && drafts.lists[list] && drafts.lists[list].steps) || [];
  const out = [];
  for (const s of steps) { if (!s || !String(s.subject || '').trim() || !(String(s.body || '').trim() || String(s.html || '').trim())) break; out.push(s); }
  return out;
}

// The email a version (B, C...) sends at this step: its own subject and text where it has them, otherwise A's.
function outreachVersionStep(s, version) {
  const alt = version && s.alt && s.alt[version];
  if (!alt) return s;
  const own = String(alt.html || '').trim() || String(alt.body || '').trim();
  return { subject: String(alt.subject || '').trim() ? alt.subject : s.subject, body: own ? alt.body : s.body, html: own ? alt.html : s.html, htmlFull: own ? alt.htmlFull : s.htmlFull };
}

// One email of the sequence. step 0 = the first email, 1.. = follow-ups. sent = the dates the earlier emails went out
// (index = step), used in the quoted history under a follow-up. Returns null when that step has no draft.
// The footer under email k: the signature on every email, plus the logo and the disclaimer on the first one.
function outreachFooterHtml(drafts, k, values) {
  const footer = (drafts && drafts.footer) || {};
  const logo = String(footer.logo || '').trim()
    ? `<p style="margin-top:0;"><img src="${outreachEsc(footer.logo)}" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>` : '';
  const disclaimer = String(footer.disclaimer || '').trim() ? `<p style="font-size:11px;color:#777;">${outreachEsc(footer.disclaimer)}</p>` : '';
  return k === 0
    ? outreachParagraphs(footer.signature || '', values, 'margin-bottom:2px;') + '\n' + logo + disclaimer
    : outreachParagraphs(footer.signature || '', values);
}

function renderOutreach(drafts, list, step, row, sent, version) {
  const steps = outreachSteps(drafts, list).map(s => outreachVersionStep(s, version));
  if (!(step >= 0 && step < steps.length)) return null;
  const values = outreachValues(row);
  const sender = String((drafts && drafts.sender) || '').trim() || 'Orbit Migration Advisory';
  // A step written in HTML is used as it is (placeholders filled in). With htmlFull the HTML is the whole email,
  // footer included, and nothing is added; older HTML steps (body only) still get the footer added below them.
  const bodyOf = (k) => {
    const s = steps[k];
    if (String(s.html || '').trim()) return outreachFill(s.html, values, true) + (s.htmlFull ? '' : '\n' + outreachFooterHtml(drafts, k, values));
    return outreachParagraphs(s.body, values) + '\n' + outreachFooterHtml(drafts, k, values);
  };
  const subjectOf = (k) => outreachFill(steps[k].subject, values, false).replace(/\s+/g, ' ').trim();
  const to = outreachEsc(String((row && (row.Email || row['Email ID'])) || '').trim());
  const rule = '<div style="border-top:1px solid #999;margin:18px 0 10px 0;"></div>';
  let inner = bodyOf(step);
  for (let k = step - 1; k >= 0; k--) {
    inner += rule + `<p style="margin:0 0 10px 0;"><b>From:</b> ${outreachEsc(sender)}<br><b>Sent:</b> ${outreachEsc(outreachDate((sent || [])[k]))}<br><b>To:</b> ${to}<br><b>Subject:</b> ${outreachEsc(subjectOf(k))}</p>` + bodyOf(k);
  }
  return {
    subject: subjectOf(step),
    html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">${inner}</div>`
  };
}
// ---- COPY END (n8n) ----

// The invisible per-send suffix the workflow adds to every subject (20 zero-width characters, changing every second) so a
// mail client never groups it with an earlier email to the same address. The dashboard's test email adds it too.
export const outreachUniq = () => { let n = Math.floor(Date.now() / 1000) % 1048576, s = ''; for (let i = 19; i >= 0; i--) s += ((n >> i) & 1) ? '‌' : '​'; return s; };

// A step's text turned into the HTML the email uses, with the {placeholders} kept: the starting point when someone
// switches that email to HTML.
export const outreachTextToHtml = (text) => outreachParagraphs(text, (name) => `{${String(name).replace(/\s+/g, ' ').trim()}}`);

// The other way round: an HTML email as the plain text of the editor (paragraphs separated by a blank line, line breaks
// kept, list items as "- " lines, tags dropped, entities decoded, {placeholders} kept). Keeps the text in step with the
// HTML, so switching HTML off shows the latest wording.
export function outreachHtmlToText(html) {
  const decode = (s) => s.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, '&');
  return decode(String(html || '')
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6])>\s*(?=<(ul|ol)\b)/gi, '')   // a list straight after a paragraph stays in its block
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|h[1-6]|ul|ol|table|tr|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n(- [^\n]*)\n\n(?=- )/g, '\n$1\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// The placeholder names used in these texts, in order of first use ({{X}} and {X} count once).
export function outreachPlaceholders(texts) {
  const out = [];
  for (const t of texts) {
    for (const m of String(t || '').matchAll(OUTREACH_PLACEHOLDER)) {
      const name = (m[1] || m[2]).replace(/\s+/g, ' ').trim();
      if (!out.some(n => outreachKey(n) === outreachKey(name))) out.push(name);
    }
  }
  return out;
}

// The name of email number i of a sequence: the first email, then Follow-up 1, 2, ...
export const outreachStepName = (i) => (i === 0 ? 'First email' : `Follow-up ${i}`);

// Placeholders stay as they are when HTML is shown in the editor.
const keepPlaceholders = (name) => `{${String(name).replace(/\s+/g, ' ').trim()}}`;
// The whole email k as HTML for the editor: the given body HTML followed by the footer (placeholders kept).
export const outreachFullHtml = (drafts, k, bodyHtml) => String(bodyHtml || '').replace(/\s+$/, '') + '\n' + outreachFooterHtml(drafts, k, keepPlaceholders);
// The body part of a whole-email HTML (the footer cut off when it is still exactly the mailbox footer), for the plain text.
export function outreachBodyOfFull(drafts, k, html) {
  const foot = outreachFooterHtml(drafts, k, keepPlaceholders);
  const s = String(html || '');
  const at = foot.trim() ? s.lastIndexOf(foot.trim()) : -1;
  return at >= 0 ? s.slice(0, at) : s;
}

export { OUTREACH_STEP_NAMES, OUTREACH_FIELDS, outreachFooterHtml, outreachSteps, outreachValues, outreachVersionStep, renderOutreach };

// The two mailboxes: their lists (same keys as the email_lists table), how many emails each list's sequence has,
// and the sheet tables the team pastes contacts into.
export const OUTREACH_MAILBOXES = {
  maria: {
    key: 'email_drafts_maria',
    lists: [
      // Healthcare's columns are the Google Sheet's headers: first email + 8 follow-ups
      { key: 'healthcare', label: 'Healthcare', table: 'email_contacts', steps: 9, defaultSteps: 5 },
      { key: 'universities', label: 'Universities', table: 'email_universities', steps: 21, defaultSteps: 6 },
      { key: 'teaching', label: 'Teaching', table: 'email_teaching', steps: 21, defaultSteps: 4 }
    ]
  },
  sales: {
    key: 'email_drafts_sales',
    lists: [
      { key: 'it_companies', label: 'IT companies', table: 'sl_it_companies', steps: 21, defaultSteps: 6 },
      { key: 'construction', label: 'Construction', table: 'sl_construction', steps: 21, defaultSteps: 6 },
      { key: 'hospitality', label: 'Hospitality', table: 'sl_hospitality', steps: 21, defaultSteps: 6 }
    ]
  }
};

export const DEFAULT_PER_DAY = 100;
export const OUTREACH_MAX_STEPS = 21;   // first email + 20 follow-ups

// Sectors added on the Drafts page: key m_<name> (Maria) or s_<name> (sales@), table el_<key>.
export const outreachSectorPrefix = (mailbox) => (mailbox === 'sales' ? 's_' : 'm_');
export const isSectorKey = (mailbox, key) => new RegExp(`^${outreachSectorPrefix(mailbox)}[a-z0-9_]{1,30}$`).test(key);
export function outreachSectorKey(mailbox, label, taken) {
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'sector';
  let key = outreachSectorPrefix(mailbox) + slug;
  for (let n = 2; taken.includes(key); n++) key = `${outreachSectorPrefix(mailbox)}${slug}_${n}`;
  return key;
}

// Every list of a mailbox: the built-in ones, then the sectors added from the dashboard.
export function outreachLists(mailbox, drafts) {
  const builtIn = OUTREACH_MAILBOXES[mailbox].lists.map(l => ({ ...l, custom: false, archived: Boolean(drafts?.lists?.[l.key]?.archived) }));
  const added = Object.entries(drafts?.lists ?? {}).filter(([key]) => isSectorKey(mailbox, key))
    .map(([key, v]) => ({ key, label: v.label || key, table: `el_${key}`, steps: OUTREACH_MAX_STEPS, custom: true, archived: Boolean(v.archived) }));
  return [...builtIn, ...added];
}

// The versions of a list that new contacts can be given (A alone when no test is running).
export function activeVersions(list) {
  const all = list?.versions?.length ? list.versions : ['A'];
  const on = all.filter(v => !(list?.off ?? []).includes(v));
  return on.length ? on : ['A'];
}
export const nextVersionLetter = (versions = ['A']) => String.fromCharCode(versions.at(-1).charCodeAt(0) + 1);

const MARIA_SIGNATURE = 'Kind regards,\nMaria | Business Development Executive,\nOrbit Migration Advisory Pty Ltd - Australia.';
const LOGO = 'https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7';
const DISCLAIMER = 'Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory. and unauthorized possession or use may have legal consequences. If you are not the intended recipient of this message, please leave a reply with “REMOVE” in the subject line, and notify the sender. Thank You. conditions apply.';

// The Healthcare emails as they were written into the workflow before the drafts moved to the dashboard.
const HEALTHCARE_STEPS = [
  {
    subject: 'Employer Sponsorship Support | {Company Name}',
    body: `Hi {First Name},

I’m reaching out from Orbit Migration Advisory to introduce our support for Australian healthcare providers managing international recruitment and employer-sponsored visa pathways.

We help employers navigate the process from overseas candidate selection and recruitment through to sponsorship, visa applications and ongoing migration requirements.

For hospitals and healthcare organisations managing workforce shortages, having the right recruitment and migration support can help reduce administrative pressure on HR teams and make international hiring easier to manage.

Is {Company Name} currently recruiting internationally or considering employer sponsorship to fill hard-to-fill healthcare roles?

If so, I’d welcome a brief conversation to understand your workforce requirements and explore whether we could assist.`
  },
  {
    subject: 'Re: Employer Sponsorship Support | {Company Name}',
    body: `Hi {First Name},

I wanted to follow up on my earlier email.

When an Australian healthcare employer considers sponsoring an overseas professional, understanding the applicable sponsorship, nomination and visa requirements is an important part of the process.

I was curious whether {Company Name} currently manages these matters internally or works with an external migration specialist when required.

Would you be the right person to speak with about employer-sponsored migration at {Company Name}?`
  },
  {
    subject: 'Re: Visa pathways for your overseas employees',
    body: `Hi {First Name},

I wanted to touch base on another aspect of employer-sponsored migration.

For healthcare organisations with overseas employees, questions can arise around visa extensions, changing circumstances, sponsorship requirements and potential permanent residency pathways.

Having access to appropriate migration advice can help employers and employees understand their options and the requirements that may apply to their individual circumstances.

Does your HR team currently have an external migration adviser to assist with these matters when needed?`
  },
  {
    subject: 'Re: Managing migration requirements at {Company Name}',
    body: `Hi {First Name},

I appreciate that employer-sponsored migration involves more than the initial visa application. Keeping track of documentation, sponsorship obligations and relevant changes can also require ongoing attention from HR teams.

I wanted to understand how {Company Name} currently manages these responsibilities.

Does your team handle sponsorship and migration matters entirely in-house, or do you bring in external expertise for specific cases?

A brief reply would be appreciated.`
  },
  {
    subject: 'RE: Should I close the loop, {First Name}?',
    body: `Hi {First Name},

I haven't been able to connect with you, so I'll make this my final follow-up.

If {Company Name} ever needs support with:
- Employer sponsorship
- Nomination applications
- Australian visa applications
- Visa lodgement and processing
- Permanent Residency (PR) applications
- Visa pathway assessments
- Migration assistance for overseas employees or candidates

—we'd be happy to assist.

You don't need to have a large number of applications for us to be useful. Even if you have one employee or candidate with a migration question, we're happy to discuss the situation and explain the possible options.

If this could be useful for your team, just reply “Interested” and I'll get back to you.

Otherwise, I'll close the loop for now.

Thanks, {First Name}.`
  }
];

const emptySteps = (n) => Array.from({ length: n }, () => ({ subject: '', body: '' }));

// What a mailbox starts with: Healthcare keeps its current emails; the new lists start empty (nothing is sent from a
// list until its drafts are written).
export function defaultDrafts(mailbox) {
  const box = OUTREACH_MAILBOXES[mailbox];
  const lists = Object.fromEntries(box.lists.map(l => [l.key, {
    perDay: DEFAULT_PER_DAY,
    steps: l.key === 'healthcare' ? HEALTHCARE_STEPS.map(s => ({ ...s })) : emptySteps(l.defaultSteps)
  }]));
  return mailbox === 'maria'
    ? { sender: 'Maria', footer: { signature: MARIA_SIGNATURE, logo: LOGO, disclaimer: DISCLAIMER }, lists }
    : { sender: 'Orbit Migration Advisory', footer: { signature: 'Kind regards,\nBusiness Development Team,\nOrbit Migration Advisory Pty Ltd - Australia.', logo: LOGO, disclaimer: DISCLAIMER }, lists };
}

// Saved drafts merged over the defaults, so a list or step added later still has a place to write in.
export function normalizeDrafts(mailbox, saved) {
  const base = defaultDrafts(mailbox);
  if (!saved || typeof saved !== 'object') return base;
  const text = (v, d) => (typeof v === 'string' ? v : d);
  const out = {
    sender: text(saved.sender, base.sender),
    footer: {
      signature: text(saved.footer?.signature, base.footer.signature),
      logo: text(saved.footer?.logo, base.footer.logo),
      disclaimer: text(saved.footer?.disclaimer, base.footer.disclaimer)
    },
    lists: {}
  };
  for (const l of outreachLists(mailbox, saved)) {
    const s = saved.lists?.[l.key] || {};
    const defaults = base.lists[l.key]?.steps ?? emptySteps(1);
    // a list keeps as many follow-ups as were saved; one never saved starts with the default ones
    const count = Array.isArray(s.steps) ? Math.min(Math.max(s.steps.length, 1), l.steps) : defaults.length;
    // an HTML email saved before the footer was part of it: add the footer to its HTML (the email stays the same)
    const email = (saved_, d, i) => {
      const step = { subject: text(saved_?.subject, d.subject), body: text(saved_?.body, d.body), html: text(saved_?.html, ''), htmlFull: saved_?.htmlFull === true };
      if (step.html.trim() && !step.htmlFull) { step.html = outreachFullHtml(out, i, step.html); step.htmlFull = true; }
      if (!step.html.trim()) step.htmlFull = false;
      return step;
    };
    const steps = Array.from({ length: count }, (_, i) => {
      const from = s.steps?.[i];
      const step = email(from, defaults[i] || { subject: '', body: '' }, i);
      if (i > 0 && Number.isInteger(from?.gap) && from.gap >= 1 && from.gap <= 90) step.gap = from.gap;
      const alt = Object.entries(from?.alt ?? {});
      if (alt.length) step.alt = Object.fromEntries(alt.map(([letter, v]) => [letter, email(v, { subject: '', body: '' }, i)]));
      return step;
    });
    const perDay = Number(s.perDay);
    const list = { perDay: Number.isInteger(perDay) && perDay >= 0 && perDay <= 1000 ? perDay : DEFAULT_PER_DAY, steps };
    if (l.custom) Object.assign(list, { label: l.label, columns: Array.isArray(s.columns) ? s.columns : [] });
    if (l.archived) list.archived = true;
    if (s.versions?.length > 1) Object.assign(list, { versions: s.versions, off: Array.isArray(s.off) ? s.off : [] });
    out.lists[l.key] = list;
  }
  return out;
}

// The code pasted into the n8n Code nodes (the block between the COPY markers of this file's source).
export function outreachCodeBlock(source) {
  const start = source.indexOf('// ---- COPY START (n8n) ----');
  const end = source.indexOf('// ---- COPY END (n8n) ----');
  return source.slice(start, end + '// ---- COPY END (n8n) ----'.length);
}
