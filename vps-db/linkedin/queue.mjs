// LinkedIn messages a person sends themself: what to send to whom, and when to remind them. Nothing here opens LinkedIn.
const MAX_BODY = 3000;
const MAX_LINKS = 25;
const MAX_DAYS_AHEAD = 180;

export class QueueError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = message => { throw new QueueError(400, message); };

// One form for every way of writing the same profile link; null when it is not a person's profile.
export function profileUrl(raw) {
  let url;
  try {
    const text = String(raw ?? '').trim();
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch { return null; }
  if (!/^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(url.hostname) || url.username || url.port) return null;
  const slug = /^\/in\/([^/]+)/.exec(url.pathname)?.[1];
  if (!slug) return null;
  try {
    const text = decodeURIComponent(slug);
    const name = /^ACoA/.test(text) ? text : text.toLowerCase(); // LinkedIn's own ids (ACoA...) are case-sensitive
    return /^[\p{L}\p{N}\p{M}_-]{2,150}$/u.test(name) ? `https://www.linkedin.com/in/${encodeURIComponent(name)}/` : null;
  } catch { return null; }
}

function cleanBody(value) {
  const body = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  if (!body) bad('Write the message');
  if (body.length > MAX_BODY) bad(`The message can have at most ${MAX_BODY} characters`);
  return body;
}
function cleanTime(value, now) {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) bad('Pick a date and time');
  if (at < now - 60_000) bad('Pick a date and time that has not passed');
  if (at > now + MAX_DAYS_AHEAD * 86_400_000) bad(`Pick a date within ${MAX_DAYS_AHEAD} days`);
  return new Date(at).toISOString();
}
const itemId = value => (Number.isSafeInteger(value) && value > 0 ? value : bad('Invalid message'));

export async function schedule(pool, input, now = Date.now()) {
  const links = Array.isArray(input.links) ? input.links : [];
  if (!links.length || links.length > MAX_LINKS) bad(`Give between 1 and ${MAX_LINKS} profile links`);
  const urls = [...new Set(links.map(link => profileUrl(link) || bad(`Not a LinkedIn profile link: ${String(link).slice(0, 100)}`)))];
  const { rows } = await pool.query(
    `INSERT INTO public.orbit_linkedin_message (profile_url, body, send_at, actor, actor_name)
     SELECT url, $2, $3, $4, $5 FROM unnest($1::text[]) WITH ORDINALITY AS t(url, n) ORDER BY n
     ON CONFLICT DO NOTHING RETURNING id`, [urls, cleanBody(input.body), cleanTime(input.sendAt, now), String(input.actor), input.actorName || null]);
  return { added: rows.length };
}

async function change(pool, sql, params) {
  const { rowCount } = await pool.query(`UPDATE public.orbit_linkedin_message SET ${sql}`, params);
  if (!rowCount) throw new QueueError(409, 'This message has changed. Refresh the list.');
  return {};
}
export const edit = (pool, input, now = Date.now()) => change(pool, `body = $2, send_at = $3 WHERE id = $1 AND state = 'scheduled'`,
  [itemId(input.id), cleanBody(input.body), cleanTime(input.sendAt, now)]);
export const cancel = (pool, input) => change(pool, `state = 'cancelled', finished_at = now() WHERE id = $1 AND state = 'scheduled'`, [itemId(input.id)]);
export const sent = (pool, input) => change(pool, `state = 'sent', finished_at = now() WHERE id = $1 AND state = 'scheduled'`, [itemId(input.id)]);
export const replied = (pool, input) => change(pool, `replied_at = now() WHERE id = $1 AND state = 'sent' AND replied_at IS NULL`, [itemId(input.id)]);

export async function list(pool) {
  const { rows } = await pool.query(`SELECT id, profile_url, body, send_at, state, actor, actor_name, finished_at, replied_at
    FROM public.orbit_linkedin_message ORDER BY (state = 'scheduled') DESC, CASE WHEN state = 'scheduled' THEN send_at END ASC, finished_at DESC NULLS LAST LIMIT 300`);
  return { messages: rows.map(m => ({ ...m, id: Number(m.id) })) };
}

// What the person asking has to send now: the alert on every Orbit page.
export async function due(pool, input) {
  const { rows } = await pool.query(`SELECT id, send_at FROM public.orbit_linkedin_message
    WHERE state = 'scheduled' AND send_at <= now() AND actor = $1 ORDER BY send_at LIMIT 100`, [String(input.actor)]);
  return { due: rows.map(m => ({ ...m, id: Number(m.id) })) };
}
