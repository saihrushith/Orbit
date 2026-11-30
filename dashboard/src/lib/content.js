// What the Content studio shows for a row of the two content sheets: a plain-words stage, a filter group and a tone for the status chip.
// Status values come from the automations (Image Studio "How to use" tab, the blog workflow), so unknown ones are shown as they are.
export { driveFileId } from './contentSpec.js';

const SOCIAL = {
  '': { label: 'Draft', group: 'draft', tone: 'muted', hint: 'Saved in the sheet. Generate the image when it is ready.' },
  Generate: { label: 'Waiting to make the image', group: 'making', tone: 'info', hint: 'The image automation picks this up within a minute. It tries once: if anything fails it stops and shows the reason.' },
  Revise: { label: 'Waiting to revise', group: 'making', tone: 'info', hint: 'A new image is made with your changes applied. It tries once: if anything fails it stops and shows the reason.' },
  Working: { label: 'Making the image', group: 'making', tone: 'info', hint: 'The image is being made now. This takes up to 3 minutes.' },
  Review: { label: 'Needs your review', group: 'review', tone: 'attention', hint: 'Look at the design and the caption. Approve it to schedule or post, redesign it, or change the words. Nothing goes out until you approve.' },
  'Preview done': { label: 'Preview ready', group: 'review', tone: 'attention', hint: 'The caption and branded image are ready. Nothing was posted.' },
  Idea: { label: 'Idea', group: 'draft', tone: 'muted', hint: 'An idea waiting for your approval.' },
  Scheduled: { label: 'Scheduled', group: 'posting', tone: 'info', hint: 'It posts by itself at the time you set. You can still change the caption or post it now.' },
  Approved: { label: 'Approved', group: 'review', tone: 'attention', hint: 'Approved earlier. Write the caption, choose where it goes and post it.' },
  Post: { label: 'Queued to post', group: 'posting', tone: 'info', hint: 'It goes out on the next check (every minute), or at the time you set. It stops at the first problem and shows it.' },
  Posting: { label: 'Posting now', group: 'posting', tone: 'info', hint: 'Being posted right now.' },
  Posted: { label: 'Posted', group: 'posted', tone: 'good', hint: '' },
  'Posted with issues': { label: 'Posted with issues', group: 'problem', tone: 'bad', hint: 'At least one platform failed. The reason is in the results.' },
  Error: { label: 'Error', group: 'problem', tone: 'bad', hint: 'Nothing was retried. The reason is shown below. Making the image again costs money, so fix the cause first.' },
  'Post error': { label: 'Post error', group: 'problem', tone: 'bad', hint: 'Posting failed. Approve it again to retry.' }
};

const BLOG = {
  '': { label: 'New', group: 'making', tone: 'info', hint: 'Waiting for the writer automation.' },
  New: { label: 'Waiting to be written', group: 'making', tone: 'info', hint: 'The next available writer run picks up this title.' },
  Writing: { label: 'Being written', group: 'making', tone: 'info', hint: 'The draft is being written now.' },
  'Waiting for approval': { label: 'Needs your approval', group: 'review', tone: 'attention', hint: 'Read the draft, then approve it to publish live, or ask for a rewrite.' },
  Scheduled: { label: 'Scheduled to publish', group: 'posting', tone: 'info', hint: 'It goes live by itself at the time you set.' },
  Approved: { label: 'Approved, publishing', group: 'posting', tone: 'info', hint: 'The next available publishing run picks it up.' },
  Published: { label: 'Published', group: 'posted', tone: 'good', hint: '' },
  Rewrite: { label: 'Rewrite requested', group: 'making', tone: 'info', hint: 'A new draft is written using your review note.' },
  Rejected: { label: 'Rejected', group: 'closed', tone: 'muted', hint: 'Ignored by the automation.' },
  Error: { label: 'Error', group: 'problem', tone: 'bad', hint: 'Read the reason before requesting a rewrite or retrying publication.' }
};

const lookup = (table, status) => {
  const s = String(status ?? '').trim();
  return table[s] || { label: s, group: 'other', tone: 'muted', hint: '' };
};
export const socialStage = (status) => lookup(SOCIAL, status);
export const blogStage = (status) => lookup(BLOG, status);

export const SOCIAL_GROUPS = [
  { id: 'all', label: 'All' }, { id: 'review', label: 'Needs review' }, { id: 'making', label: 'In the making' },
  { id: 'posting', label: 'Posting' }, { id: 'posted', label: 'Posted' }, { id: 'problem', label: 'Problems' }, { id: 'draft', label: 'Drafts' }
];
export const BLOG_GROUPS = [
  { id: 'all', label: 'All' }, { id: 'review', label: 'Needs approval' }, { id: 'making', label: 'In the making' },
  { id: 'posting', label: 'Publishing' }, { id: 'posted', label: 'Published' }, { id: 'problem', label: 'Problems' }, { id: 'closed', label: 'Rejected' }
];

// Counts per filter group, plus "all" (items without a title are not items).
export function countGroups(rows, stageOf) {
  const out = { all: 0 };
  for (const r of rows) {
    out.all += 1;
    const g = stageOf(r.Status).group;
    out[g] = (out[g] || 0) + 1;
  }
  return out;
}

export const isItem = (row) => String(row?.Title ?? '').trim() !== '';

// "Facebook: https://...\nInstagram: Error: ..." -> one line per platform. A single block of text is kept as one line.
export function resultLines(text) {
  return String(text ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
    const m = /^(Facebook|Instagram|LinkedIn)\s*[:\-]\s*(.*)$/i.exec(line);
    const body = m ? m[2] : line;
    return { platform: m ? m[1] : '', text: body, failed: /error|fail|denied|not allowed|invalid/i.test(body), link: (/https?:\/\/\S+/.exec(body) || [''])[0] };
  });
}

// What the Platforms cell means: blank = every platform, "none" = a preview only (nothing is posted), otherwise the platforms named.
export const platformsMode = (cell) => (String(cell ?? '').trim().toLowerCase() === 'none' ? 'preview' : 'all');
export const PLATFORM_NAMES = ['Facebook', 'Instagram', 'LinkedIn'];
export const CAPTION_LIMITS = { Facebook: 63206, Instagram: 2200, LinkedIn: 3000 };
export function platformList(cell) {
  const s = String(cell ?? '').trim();
  if (!s) return [...PLATFORM_NAMES];
  if (s.toLowerCase() === 'none') return [];
  return PLATFORM_NAMES.filter(p => new RegExp(p, 'i').test(s));
}
export const platformsCell = (list) => (!list.length ? 'none' : list.length === PLATFORM_NAMES.length ? '' : PLATFORM_NAMES.filter(p => list.includes(p)).join(', '));

// Dates written by the automations: "20/11/2026, 09:22:06 IST" (images) and "20 Nov 2026 07:41" (blogs), both India time.
const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const p2 = (n) => String(n).padStart(2, '0');
export function sheetDateTime(text) {
  const s = String(text ?? '').trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return { day: `${m[3]}-${p2(m[2])}-${p2(m[1])}`, time: m[4] ? `${p2(m[4])}:${m[5]}` : '' };
  m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m && MONTH[m[2].toLowerCase()]) return { day: `${m[3]}-${p2(MONTH[m[2].toLowerCase()])}-${p2(m[1])}`, time: m[4] ? `${p2(m[4])}:${m[5]}` : '' };
  return null;
}
export const sheetDay = (text) => sheetDateTime(text)?.day || '';
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
export const istToday = (ms = Date.now()) => IST_DAY.format(new Date(ms));
export const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Things that happened per day: an image or blog changed, a post went out. Counted from the sheets, so it is what the automations really did.
export function activityByDay(social, blogs, today, days = 14) {
  const counts = new Map();
  const bump = (day) => { if (day) counts.set(day, (counts.get(day) || 0) + 1); };
  for (const r of social) { bump(sheetDay(r['Last updated'])); if (socialStage(r.Status).group === 'posted') bump(sheetDay(r['Posted at'])); }
  for (const r of blogs) bump(sheetDay(r['Updated at (IST)']));
  return Array.from({ length: days }, (_, i) => { const day = addDays(today, i - days + 1); return { day, n: counts.get(day) || 0 }; });
}

// What the post will do next: the day and time it is set to go out, if one is set.
export function scheduleOf(item) {
  const at = sheetDateTime(item['Post at (IST)']);
  return at && at.day ? at : null;
}

// A quick read of a blog draft against what the Orbit blogs should have, before it is approved.
export function blogChecklist(item) {
  const html = String(item['Blog (HTML)'] || '');
  const words = wordCount(html);
  const cta = /subclass-485-visa-free-eligibility-assessment|visa-evaluation-individuals-families|partner-visa-assessment|employer-visa-consultation/.test(html);
  const legacy = !cta && /book-discovery-call/.test(html);
  const destinations = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*(["'])(https:\/\/[^"'<>]+)\1/gi)].map(match => match[2]);
  const official = destinations.some(url => /^https:\/\/immi\.homeaffairs\.gov\.au\//i.test(url));
  const service = destinations.some(url => /^https:\/\/orbitmigrationadvisory\.com\/[^/?#]+/i.test(url)
    && !/\/(?:book-discovery-call|subclass-485-visa-free-eligibility-assessment|visa-evaluation-individuals-families|partner-visa-assessment|employer-visa-consultation)(?:[/?#]|$)/i.test(url));
  if (!legacy) {
    const excerpt = String(item.Excerpt || '');
    const hasBanner = driveFileIdOf(item['Image link (Google Drive)']) || item['Image URL (WordPress)'];
    return [
      { ok: words >= 650 && words <= 1400, label: 'Focused draft', note: `${words} words (target 750 to 1,200)` },
      { ok: official, label: 'Official source', note: 'Check that the Home Affairs or VEVO link supports the claim' },
      { ok: service, label: 'Orbit service link', note: 'A clickable link to relevant Orbit guidance' },
      { ok: cta, label: 'Relevant Orbit assessment', note: 'An invitation to discuss the reader’s circumstances' },
      { ok: /<h2[\s>]/i.test(html) && /<(?:ol|ul)[\s>]/i.test(html), label: 'Practical steps', note: 'Descriptive headings and a short checklist' },
      { ok: excerpt.length >= 80 && excerpt.length <= 155, label: 'Search excerpt', note: `${excerpt.length} characters (80 to 155)` },
      { ok: true, label: 'Cover', note: hasBanner ? 'An image is attached' : 'An editorial cover is generated at publication' }
    ];
  }
  const links = (html.match(/<a\s[^>]*href="https:\/\/orbitmigrationadvisory\.com[^"]*"/gi) || []).filter(a => !/book-discovery-call/.test(a)).length;
  return [
    { ok: words >= 1500 && words <= 2200, label: 'Length', note: `${words} words (1,500 to 2,200)` },
    { ok: /book-discovery-call/.test(html), label: 'Discovery call button', note: 'The gold button after the introduction' },
    { ok: links >= 3, label: 'Internal links', note: `${links} links to orbitmigrationadvisory.com pages` },
    { ok: /Frequently Asked Questions/i.test(html), label: 'FAQs', note: 'A Frequently Asked Questions section' },
    { ok: /<h2[^>]*>\s*Conclusion/i.test(html), label: 'Conclusion', note: 'A Conclusion section' },
    { ok: true, label: 'Banner image', note: driveFileIdOf(item['Image link (Google Drive)']) ? 'Your own image from Google Drive' : 'Drawn by the image model when it is published' },
    { ok: String(item.Excerpt || '').length >= 80 && String(item.Excerpt || '').length <= 160, label: 'Excerpt', note: `${String(item.Excerpt || '').length} characters (80 to 160)` }
  ];
}
import { driveFileId as driveFileIdOf } from './contentSpec.js';

export const stripHtml = (html) => String(html ?? '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const wordCount = (html) => { const t = stripHtml(html); return t ? t.split(' ').length : 0; };
export const readMinutes = (html) => Math.max(1, Math.round(wordCount(html) / 220));

// "Post at (IST)" is typed as "12/11/2026 18:30"; the date and time field of the browser uses "2026-11-12T18:30".
export function postAtToInput(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2})/.exec(String(text ?? '').trim());
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${m[4].padStart(2, '0')}:${m[5]}` : '';
}
export function inputToPostAt(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : '';
}

// The newest items first: rows are in the order they were added, so the later row is newer.
export const newestFirst = (rows) => [...rows].sort((a, b) => b.row - a.row);
