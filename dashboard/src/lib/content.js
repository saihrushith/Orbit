// What the Content studio shows for a row of the two content sheets: a plain-words stage, a filter group and a tone for the status chip.
// Status values come from the automations (Image Studio "How to use" tab, the blog workflow), so unknown ones are shown as they are.
export { driveFileId } from './contentSpec.js';

const SOCIAL = {
  '': { label: 'Draft', group: 'draft', tone: 'muted', hint: 'Saved in the sheet. Generate the image when it is ready.' },
  Generate: { label: 'Waiting to make the image', group: 'making', tone: 'info', hint: 'The image automation picks this up within a minute. It tries once: if anything fails it stops and shows the reason.' },
  Revise: { label: 'Waiting to revise', group: 'making', tone: 'info', hint: 'A new image is made with your changes applied. It tries once: if anything fails it stops and shows the reason.' },
  Working: { label: 'Making the image', group: 'making', tone: 'info', hint: 'The image is being made now. This takes up to 3 minutes.' },
  Review: { label: 'Needs your review', group: 'review', tone: 'attention', hint: 'Look at the image and the caption, then approve it or ask for changes.' },
  'Preview done': { label: 'Preview ready', group: 'review', tone: 'attention', hint: 'The caption and branded image are ready. Nothing was posted.' },
  Approved: { label: 'Approved', group: 'posting', tone: 'info', hint: 'Approved. The posting automation is not switched on yet, so nothing is posted until it is.' },
  Posting: { label: 'Posting now', group: 'posting', tone: 'info', hint: 'Being prepared and posted.' },
  Posted: { label: 'Posted', group: 'posted', tone: 'good', hint: '' },
  'Posted with issues': { label: 'Posted with issues', group: 'problem', tone: 'bad', hint: 'At least one platform failed. The reason is in the results.' },
  Error: { label: 'Error', group: 'problem', tone: 'bad', hint: 'Nothing was retried. The reason is shown below. Making the image again costs money, so fix the cause first.' },
  'Post error': { label: 'Post error', group: 'problem', tone: 'bad', hint: 'Posting failed. Approve it again to retry.' }
};

const BLOG = {
  '': { label: 'New', group: 'making', tone: 'info', hint: 'Waiting for the writer automation.' },
  New: { label: 'Waiting to be written', group: 'making', tone: 'info', hint: 'The blog automation writes one title every 5 minutes.' },
  Writing: { label: 'Being written', group: 'making', tone: 'info', hint: 'The draft is being written now.' },
  'Waiting for approval': { label: 'Needs your approval', group: 'review', tone: 'attention', hint: 'Read the draft, then approve it to publish live, or ask for a rewrite.' },
  Approved: { label: 'Approved, publishing', group: 'posting', tone: 'info', hint: 'It goes live on the next 5 minute run.' },
  Published: { label: 'Published', group: 'posted', tone: 'good', hint: '' },
  Rewrite: { label: 'Rewrite requested', group: 'making', tone: 'info', hint: 'A new draft is written using your review note.' },
  Rejected: { label: 'Rejected', group: 'closed', tone: 'muted', hint: 'Ignored by the automation.' },
  Error: { label: 'Error', group: 'problem', tone: 'bad', hint: 'The reason is shown below. Fix it, then approve or rewrite again.' }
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

// What the Platforms cell means: blank = every platform, "none" = a preview only (nothing is posted).
export const platformsMode = (cell) => (String(cell ?? '').trim().toLowerCase() === 'none' ? 'preview' : 'all');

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
