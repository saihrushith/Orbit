// The two content sheets the Content studio edits, and what it may write to them. Used by api/_lib/contentStudio.js (the check on the server)
// and by the screens. The n8n workflow "Orbit Content Studio API" holds the same lists and checks them again.
//   social  Image Studio sheet: a post is an image made from Title + Content, approved, then captioned and posted by the automations
//   blogs   Blog Studio sheet: a blog is written from the Title, approved, then published to WordPress
export const CONTENT_SHEETS = {
  social: {
    editable: ['Title', 'Content', 'Changes', 'Status', 'Platforms', 'Caption', 'Post at (IST)'],
    statuses: ['Generate', 'Revise', 'Approved', 'Review', 'Post', 'Scheduled'],   // Post = publish it now (or at "Post at") to the chosen platforms
    createStatuses: ['', 'Generate']
  },
  blogs: {
    editable: ['Title', 'Status', 'Image link (Google Drive)', 'Notes for the writer (optional)', 'Review note (used for Rewrite)'],
    statuses: ['New', 'Approved', 'Rewrite', 'Rejected', 'Scheduled'],
    createStatuses: ['New']
  }
};

export const MAX_CELL = 20_000;

// The Google Drive file id inside a link (".../file/d/ID/view", "open?id=ID", "uc?id=ID"), or '' when it is not a Drive file link.
export function driveFileId(link) {
  const s = String(link ?? '').trim();
  const m = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]{10,80})/.exec(s);
  return m ? m[1] : '';
}

export const audienceOptions = [
  ['employers', 'Australian employers and HR teams'],
  ['skilled', 'Skilled professionals'],
  ['workers', 'Workers considering employer sponsorship'],
  ['students', 'Students and recent graduates'],
  ['family', 'Partners and families'],
  ['visitors', 'Visitors']
];

export function approvedPromotionLine({ discount, service, expires, terms, keyword }) {
  const fields = [discount, service, expires, terms, keyword].map(value => String(value || '').trim());
  if (fields.some(value => !value || /[|\r\n]/.test(value))) return '';
  const [percent, covered, date, conditions, word] = fields;
  if (!/^(?:[1-9]|[1-9]\d)% off$/i.test(percent) || covered.length > 72 || conditions.length > 220
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || !/^[A-Za-z]{3,16}$/.test(word)) return '';
  return `Approved promotion: ${[percent, covered, date, conditions, word.toUpperCase()].join(' | ')}`;
}
