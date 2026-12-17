// LinkedIn messages a person sends themself: what to send to whom, and when to remind them. Nothing here opens LinkedIn.
const MAX_BODY = 3000;
const MAX_LINKS = 25;
const MAX_DAYS_AHEAD = 180;
const MAX_FOLLOWUPS = 4; // like the sales tasks
const MAX_GAP_DAYS = 60;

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
  const sendAt = cleanTime(input.sendAt, now);
  let first;
  let followups = [];
  if (input.planId == null) first = cleanBody(input.body);
  else {
    const plan = (await pool.query('SELECT steps FROM public.orbit_linkedin_plan WHERE id = $1', [itemId(input.planId)])).rows[0];
    if (!plan) throw new QueueError(409, 'These saved messages were deleted. Choose others.');
    first = plan.steps[0].body;
    followups = plan.steps.slice(1);
  }
  // Someone who already has a message waiting is left out, so nobody is in two rounds of follow-ups.
  const { rows } = await pool.query(
    `INSERT INTO public.orbit_linkedin_message (profile_url, body, send_at, actor, actor_name, steps)
     SELECT url, $2, $3, $4, $5, $6::jsonb FROM unnest($1::text[]) WITH ORDINALITY AS t(url, n)
     WHERE NOT EXISTS (SELECT 1 FROM public.orbit_linkedin_message m WHERE m.profile_url = url AND m.state = 'scheduled') ORDER BY n
     ON CONFLICT DO NOTHING RETURNING id`, [urls, first, sendAt, String(input.actor), input.actorName || null, JSON.stringify(followups)]);
  return { added: rows.length };
}

const changed = () => { throw new QueueError(409, 'This message has changed. Refresh the list.'); };
async function change(pool, sql, params) {
  const { rowCount } = await pool.query(`UPDATE public.orbit_linkedin_message SET ${sql}`, params);
  if (!rowCount) changed();
  return {};
}
export const edit = (pool, input, now = Date.now()) => change(pool, `body = $2, send_at = $3 WHERE id = $1 AND state = 'scheduled'`,
  [itemId(input.id), cleanBody(input.body), cleanTime(input.sendAt, now)]);
export const cancel = (pool, input) => change(pool, `state = 'cancelled', finished_at = now() WHERE id = $1 AND state = 'scheduled'`, [itemId(input.id)]);

// Sent: the next follow-up is scheduled in the same step, at the same India time, its number of days from today.
// Sundays and the holidays set in the sales tasks are skipped.
export async function sent(pool, input) {
  const { rows } = await pool.query(`WITH done AS (
      UPDATE public.orbit_linkedin_message SET state = 'sent', finished_at = now() WHERE id = $1 AND state = 'scheduled' RETURNING *
    ), next AS (
      INSERT INTO public.orbit_linkedin_message (profile_url, body, send_at, actor, actor_name, step, steps, thread)
      SELECT profile_url, steps->0->>'body', (day + (send_at AT TIME ZONE 'Asia/Kolkata')::time) AT TIME ZONE 'Asia/Kolkata',
        actor, actor_name, step + 1, steps - 0, coalesce(thread, id)
      FROM done, LATERAL (
        SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date + n AS day FROM generate_series((steps->0->>'days')::int, (steps->0->>'days')::int + 60) n
        WHERE extract(isodow FROM (now() AT TIME ZONE 'Asia/Kolkata')::date + n) <> 7
          AND NOT EXISTS (SELECT 1 FROM public.work_holidays h WHERE h.day = (now() AT TIME ZONE 'Asia/Kolkata')::date + n)
        ORDER BY n LIMIT 1
      ) d WHERE jsonb_array_length(steps) > 0
      RETURNING send_at
    ) SELECT (SELECT send_at FROM next) AS next FROM done`, [itemId(input.id)]);
  if (!rows.length) changed();
  return { next: rows[0].next };
}

// They answered: kept on the last message they were sent, and the follow-ups stop.
export async function replied(pool, input) {
  const { rows } = await pool.query(`WITH talk AS (
      SELECT coalesce(thread, id) AS first FROM public.orbit_linkedin_message WHERE id = $1
    ), last AS (
      SELECT max(m.id) AS id, first FROM public.orbit_linkedin_message m, talk
      WHERE coalesce(m.thread, m.id) = first AND m.state = 'sent' GROUP BY first HAVING count(m.replied_at) = 0
    ) UPDATE public.orbit_linkedin_message m
      SET replied_at = CASE WHEN m.id = last.id THEN now() END, finished_at = coalesce(m.finished_at, now()),
        state = CASE WHEN m.state = 'scheduled' THEN 'cancelled' ELSE m.state END
      FROM last WHERE m.id = last.id OR (m.thread = last.first AND m.state = 'scheduled') RETURNING m.id`, [itemId(input.id)]);
  if (!rows.length) changed();
  return {};
}

export async function savePlan(pool, input) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 80) bad('Give these messages a name of at most 80 characters');
  const given = Array.isArray(input.steps) ? input.steps : [];
  if (!given.length || given.length > MAX_FOLLOWUPS + 1) bad(`Write a first message and at most ${MAX_FOLLOWUPS} follow-ups`);
  const steps = given.map((step, i) => {
    const days = i ? step?.days : 0;
    if (i && !(Number.isInteger(days) && days >= 1 && days <= MAX_GAP_DAYS)) bad(`A follow-up comes 1 to ${MAX_GAP_DAYS} days after the message before it`);
    return { body: cleanBody(step?.body), days };
  });
  const { rows } = input.id == null
    ? await pool.query('INSERT INTO public.orbit_linkedin_plan (name, steps) VALUES ($1, $2::jsonb) RETURNING id', [name, JSON.stringify(steps)])
    : await pool.query('UPDATE public.orbit_linkedin_plan SET name = $2, steps = $3::jsonb, updated_at = now() WHERE id = $1 RETURNING id', [itemId(input.id), name, JSON.stringify(steps)]);
  if (!rows.length) throw new QueueError(409, 'These saved messages were deleted.');
  return { id: Number(rows[0].id) };
}
export async function deletePlan(pool, input) {
  await pool.query('DELETE FROM public.orbit_linkedin_plan WHERE id = $1', [itemId(input.id)]);
  return {};
}

export async function list(pool) {
  const { rows } = await pool.query(`SELECT id, profile_url, body, send_at, state, actor, actor_name, finished_at, replied_at,
      step, step + jsonb_array_length(steps) AS followups, coalesce(thread, id) AS thread
    FROM public.orbit_linkedin_message ORDER BY (state = 'scheduled') DESC, CASE WHEN state = 'scheduled' THEN send_at END ASC, finished_at DESC NULLS LAST LIMIT 300`);
  const plans = (await pool.query('SELECT id, name, steps FROM public.orbit_linkedin_plan ORDER BY lower(name), id')).rows;
  return { messages: rows.map(m => ({ ...m, id: Number(m.id), thread: Number(m.thread) })), plans: plans.map(p => ({ ...p, id: Number(p.id) })) };
}

// What the person asking has to send now: the alert on every Orbit page.
export async function due(pool, input) {
  const { rows } = await pool.query(`SELECT id, send_at FROM public.orbit_linkedin_message
    WHERE state = 'scheduled' AND send_at <= now() AND actor = $1 ORDER BY send_at LIMIT 100`, [String(input.actor)]);
  return { due: rows.map(m => ({ ...m, id: Number(m.id) })) };
}
