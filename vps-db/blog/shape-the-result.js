const row = $('Prepare prompt').first().json.row_number;
const j = $input.first().json;
const stamp = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const fail = (msg) => [{ json: { row_number: row, Status: 'Error', Error: String(msg).slice(0, 500), 'Blog (HTML)': '', Excerpt: '', Slug: '', 'Updated at (IST)': stamp } }];
if (j.error) return fail('OpenAI: ' + (typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error))));
const texts = [];
const objs = [];
const walk = (v) => {
  if (typeof v === 'string') texts.push(v);
  else if (Array.isArray(v)) v.forEach(walk);
  else if (v && typeof v === 'object') {
    if (typeof v.content === 'string' && typeof v.slug === 'string') objs.push(v);
    Object.values(v).forEach(walk);
  }
};
walk(j);
let data = objs[0] || null;
if (!data) {
  for (const t of texts) {
    const s = t.trim();
    const a = s.indexOf('{');
    const b = s.lastIndexOf('}');
    if (a < 0 || b <= a) continue;
    try { const o = JSON.parse(s.slice(a, b + 1)); if (o && typeof o.content === 'string') { data = o; break; } } catch (e) {}
  }
}
if (!data) return fail('The AI answer was not the expected JSON. Set Status to New to try again.');
const prep = $('Prepare prompt').first().json;
// Links may only go to Orbit's own pages (user 2026-11-30): every other link becomes plain text and a written-out
// external web address is removed. The booking button is added below by this node, so it is not an allowed text link.
const ORBIT_PAGES = $('Prepare prompt').first().json.userPrompt ? JSON.parse($('Prepare prompt').first().json.userPrompt.slice($('Prepare prompt').first().json.userPrompt.indexOf('{'))).orbitPages : [];
const allowed = new Set(ORBIT_PAGES.map(p => String(p.url).replace(/\/+$/, '')));
const validTags = new Set(['h2','h3','p','ul','ol','li','strong','em','a']);
const seen = new Set();
let openLink = false;
let html = data.content.trim().replace(/<!--[^]*?-->|<(script|style|iframe|object|svg)\b[^>]*>[^]*?<\/\1\s*>/gi, '');
html = html.replace(/<(\/?)\s*([a-z][a-z0-9]*)\b([^>]*)>/gi, (tag, close, rawName, attrs) => {
  const name = rawName.toLowerCase();
  if (!validTags.has(name)) return '';
  if (name !== 'a') return '<' + close + name + '>';
  if (close) { const output = openLink ? '</a>' : ''; openLink = false; return output; }
  const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const url = String(href?.[1] || href?.[2] || '').replace(/\/+$|\s+$/g, '');
  if (!allowed.has(url) || seen.has(url)) { openLink = false; return ''; }
  seen.add(url);
  openLink = true;
  return '<a href="' + url + '" style="color:#006fbe!important;text-decoration:underline;">';
});
if (html.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length < 420) return fail('The draft was incomplete. Request a rewrite to try again.');
// Convert plain URLs only in text nodes outside existing anchors and only for approved destinations.
let inAnchor = false;
html = html.split(/(<[^>]+>)/g).map(part => {
 if (part.startsWith('<')) {
   if (/^<a\b/i.test(part)) inAnchor = true;
   if (/^<\/a\b/i.test(part)) inAnchor = false;
   return part;
 }
 if (inAnchor) return part;
 return part.replace(/https:\/\/[^\s<>"']+/gi, match => {
   const printed = match.replace(/[.,;:!?)\]]+$/, '');
   const url = printed.replace(/\/+$/, '');
   if (!allowed.has(url)) return /orbitmigrationadvisory\.com/i.test(url) ? match : '';
   if (seen.has(url)) return match;
   seen.add(url);
   return '<a href="' + url + '" style="color:#006fbe!important;text-decoration:underline;">' + printed + '</a>' + match.slice(printed.length);
 });
}).join('');
const related = String(prep.servicePage || '').replace(/\/+$/, '');
if (related && !seen.has(related)) {
 html += '<p>For related guidance, see <a href="' + related + '" style="color:#006fbe!important;text-decoration:underline;">Orbit’s ' + ({ employers:'employer sponsorship guidance', skilled:'skilled migration guide', workers:'sponsored work guidance', students:'Temporary Graduate visa guide', family:'family visa guidance', visitors:'visitor visa guide' }[prep.lane] || 'Australian visa services') + '</a>.</p>';
}
const call = prep.cta;
const label = prep.label;
const button = '<p style="margin:24px 0"><a class="orbit-blog-cta" href="' + call + '" style="display:block;background:#b8962e;color:#fff;text-align:center;padding:14px 20px;font-weight:600;text-decoration:none">' + label + '</a></p>';
// The booking button sits right after the opening paragraph (under the title and the first paragraph, user 2026-11-30),
// not at the bottom of the article.
// A rewrite pass sends the previous draft (button included) back to the AI, which may move the button, keep it as a
// text link or repeat it. Remove every copy first, so the article always has exactly ONE button, after the first paragraph.
const ctaUrl = String(call || '').replace(/\/+$/, '');
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
html = html.replace(/<p>([^]*?)<\/p>/gi, (para, inner) => {
  const t = plain(inner).replace(/[.!]+$/, '');
  if (t === String(label).toLowerCase() || /^discuss [a-z0-9 ()-]{0,60} with orbit$/.test(t)) return '';
  return para;
});
if (ctaUrl) html = html.split('<a href="' + ctaUrl + '"').join('<a data-cta href="' + ctaUrl + '"').replace(/<a data-cta [^>]*>([^]*?)<\/a>/gi, '$1');
const firstP = html.indexOf('</p>');
html = firstP >= 0 ? html.slice(0, firstP + 4) + button + html.slice(firstP + 4) : button + html;
const slug = String(data.slug || prep.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const excerpt = String(data.excerpt || '').replace(/<[^>]+>/g, '').trim();
return [{ json: { row_number: row, Status: 'Waiting for approval', 'Blog (HTML)': html, Excerpt: excerpt.length <= 155 ? excerpt : excerpt.slice(0, 152).replace(/\s+\S*$/, '') + '…', Slug: slug, Error: '', 'Updated at (IST)': stamp } }];