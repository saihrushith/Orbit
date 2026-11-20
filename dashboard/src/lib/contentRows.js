// Content items live in the database table content_items. The screens still read them in the older "sheet row" shape (Title, Status, Image link ...),
// so these two functions translate between the two. Used by api/_lib/contentStudio.js.
const IST = { timeZone: 'Asia/Kolkata', hour12: false };
const parts = (iso, opts) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { ...IST, ...opts }).formatToParts(new Date(iso)).map(p => [p.type, p.value]));
const two = (opts, iso) => { const p = parts(iso, opts); return p; };

// "20/11/2026 18:30" (India time) from a timestamp, '' when there is none.
export function istMinute(iso) {
  if (!iso) return '';
  const p = two({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }, iso);
  return `${p.day}/${p.month}/${p.year} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}
export function istSecond(iso) {
  if (!iso) return '';
  const p = two({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }, iso);
  return `${p.day}/${p.month}/${p.year}, ${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second} IST`;
}
export function istBlog(iso) {
  if (!iso) return '';
  const p = two({ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }, iso);
  return `${p.day} ${p.month} ${p.year} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}
// "20/11/2026 18:30" (India time) -> an ISO time, or '' when empty or not a date.
export function istToIso(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{2})/.exec(String(text ?? '').trim());
  if (!m) return '';
  return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) - 19_800_000).toISOString();
}

export function toRow(r) {
  const post = r.kind === 'post';
  const err = r.error ? `Error: ${r.error}` : '';
  return {
    row: r.id, kind: r.kind, stage: r.stage, summary: r.summary || '',
    Title: r.title, Status: r.status, Version: String(r.version ?? 1),
    Content: post ? r.body || '' : '', 'Image link': r.image_link || (post && r.status === 'Error' ? err : ''),
    Changes: r.changes || '', 'Changes applied so far': r.changes_applied || '', Platforms: r.platforms || '', Caption: r.caption || '',
    'Post at (IST)': istMinute(r.post_at), 'Post results': r.results || (post && r.error && r.image_link ? err : ''), 'Posted at': istSecond(r.posted_at), 'Last updated': istSecond(r.updated_at),
    'Blog (HTML)': post ? '' : r.body || '', Excerpt: r.excerpt || '', Slug: r.slug || '', 'WordPress link': r.wp_link || '',
    'Image link (Google Drive)': r.banner_link || '', 'Notes for the writer (optional)': r.writer_notes || '', 'Review note (used for Rewrite)': r.review_note || '',
    Error: post ? '' : r.error || '', 'Updated at (IST)': istBlog(r.updated_at), 'WordPress post ID': r.wp_post_id || ''
  };
}

// The columns a screen may change, by the names the screens use.
const TO_COLUMN = {
  Title: 'title', Status: 'status', Changes: 'changes', Platforms: 'platforms', Caption: 'caption',
  'Image link (Google Drive)': 'banner_link', 'Notes for the writer (optional)': 'writer_notes', 'Review note (used for Rewrite)': 'review_note'
};
export function toColumns(changes, kind) {
  const out = {};
  for (const [key, value] of Object.entries(changes || {})) {
    if (key === 'Content') { if (kind === 'post') out.body = value; continue; }
    if (key === 'Post at (IST)') { out.post_at = istToIso(value); continue; }
    if (TO_COLUMN[key]) out[TO_COLUMN[key]] = value;
  }
  return out;
}
