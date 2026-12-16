// The LinkedIn message queue: what may be scheduled, and which message goes next.
export const GAP_MINUTES = 3;
export const LATE_HOURS = 6; // a message this far past its time is marked missed, not sent
const MAX_BODY = 3000;
const MAX_LINKS = 25;
const MAX_DAYS_AHEAD = 180;
const DAY = `(%s AT TIME ZONE 'Asia/Kolkata')::date`;
const istDay = column => DAY.replace('%s', column);
// What has used up, or will use up, a place in a day's limit.
const COUNTS = `NOT test_only AND state IN ('scheduled','sending','sent','needs_review')`;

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

async function transaction(pool, work) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows: [state] } = await db.query('SELECT * FROM public.orbit_linkedin_state WHERE id FOR UPDATE');
    const result = await work(db, state);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { db.release(); }
}

async function checkDayLimit(db, cap, sendAt, adding, exceptId = 0) {
  const { rows: [{ n, day }] } = await db.query(
    `SELECT count(m.id)::int AS n, to_char(${istDay('$1::timestamptz')}, 'DD Mon') AS day FROM (SELECT 1) one
     LEFT JOIN public.orbit_linkedin_message m ON ${COUNTS} AND ${istDay('m.send_at')} = ${istDay('$1::timestamptz')} AND m.id <> $2`, [sendAt, exceptId]);
  if (n + adding > cap) throw new QueueError(409, `${day} has ${n} of ${cap} messages. ${cap > n ? `There is room for ${cap - n} more` : 'Pick another day'}.`);
}

export async function schedule(pool, input, now = Date.now()) {
  const links = Array.isArray(input.links) ? input.links : [];
  if (!links.length || links.length > MAX_LINKS) bad(`Give between 1 and ${MAX_LINKS} profile links`);
  const urls = [...new Set(links.map(link => profileUrl(link) || bad(`Not a LinkedIn profile link: ${String(link).slice(0, 100)}`)))];
  const body = cleanBody(input.body);
  const test = input.test === true;
  if (test && urls.length !== 1) bad('Test one profile at a time');
  const sendAt = test ? new Date(now).toISOString() : cleanTime(input.sendAt, now);
  return transaction(pool, async (db, state) => {
    if (!test) await checkDayLimit(db, state.daily_cap, sendAt, urls.length);
    const { rows } = await db.query(
      `INSERT INTO public.orbit_linkedin_message (profile_url, body, send_at, test_only, actor, actor_name)
       SELECT url, $2, $3, $4, $5, $6 FROM unnest($1::text[]) WITH ORDINALITY AS t(url, n) ORDER BY n
       ON CONFLICT DO NOTHING RETURNING id`, [urls, body, sendAt, test, String(input.actor), input.actorName || null]);
    return { added: rows.length };
  });
}

const itemId = value => (Number.isSafeInteger(value) && value > 0 ? value : bad('Invalid message'));

export async function edit(pool, input, now = Date.now()) {
  const id = itemId(input.id);
  const body = cleanBody(input.body);
  const sendAt = cleanTime(input.sendAt, now);
  return transaction(pool, async (db, state) => {
    await checkDayLimit(db, state.daily_cap, sendAt, 1, id);
    const { rowCount } = await db.query(
      `UPDATE public.orbit_linkedin_message SET body = $2, send_at = $3 WHERE id = $1 AND state = 'scheduled' AND NOT test_only`, [id, body, sendAt]);
    if (!rowCount) throw new QueueError(409, 'This message has already gone out or was cancelled. Refresh the list.');
    return {};
  });
}

export async function cancel(pool, input) {
  const { rowCount } = await pool.query(
    `UPDATE public.orbit_linkedin_message SET state = 'cancelled', finished_at = now() WHERE id = $1 AND state = 'scheduled'`, [itemId(input.id)]);
  if (!rowCount) throw new QueueError(409, 'This message has already gone out or was cancelled. Refresh the list.');
  return {};
}

export async function overview(pool) {
  const [{ rows: messages }, { rows: [state] }] = await Promise.all([
    pool.query(`SELECT id, profile_url, person_name, body, send_at, test_only, state, reason, actor_name, finished_at, replied_at, shot IS NOT NULL AS has_shot
      FROM public.orbit_linkedin_message ORDER BY (state IN ('scheduled','sending')) DESC,
        CASE WHEN state IN ('scheduled','sending') THEN send_at END ASC, coalesce(finished_at, send_at) DESC LIMIT 300`),
    pool.query(`SELECT signed_in, paused_reason, daily_cap, replies_checked_at,
      (SELECT count(*)::int FROM public.orbit_linkedin_message WHERE ${COUNTS} AND ${istDay('send_at')} = ${istDay('now()')}) AS today
      FROM public.orbit_linkedin_state`)
  ]);
  return { messages: messages.map(m => ({ ...m, id: Number(m.id) })), account: state };
}

export async function shot(pool, input) {
  const { rows: [row] } = await pool.query('SELECT shot FROM public.orbit_linkedin_message WHERE id = $1', [itemId(input.id)]);
  if (!row?.shot) throw new QueueError(404, 'There is no picture for this message');
  return { image: row.shot.toString('base64') };
}

export async function settings(pool, input) {
  if (input.dailyCap !== undefined) {
    if (!Number.isInteger(input.dailyCap) || input.dailyCap < 1 || input.dailyCap > 25) bad('The daily limit is 1 to 25');
    await pool.query('UPDATE public.orbit_linkedin_state SET daily_cap = $1, updated_at = now()', [input.dailyCap]);
  }
  if (input.paused === true) await setState(pool, { paused: 'manual' });
  if (input.paused === false) await setState(pool, { paused: null });
  return {};
}

export async function setState(pool, { signedIn, paused }) {
  await pool.query(`UPDATE public.orbit_linkedin_state SET signed_in = coalesce($1, signed_in),
    paused_reason = CASE WHEN $2 THEN $3 ELSE paused_reason END, updated_at = now()`, [signedIn ?? null, paused !== undefined, paused ?? null]);
}

// Signing in clears a stop for sign-in or a security check. Other stops wait for a person to press Resume.
export const signedIn = pool => pool.query(`UPDATE public.orbit_linkedin_state SET signed_in = true, updated_at = now(),
  paused_reason = CASE WHEN paused_reason IN ('signed_out','checkpoint') THEN NULL ELSE paused_reason END`);

// A message that was mid-send when the worker stopped may have gone out: a person decides, it is never sent twice.
export const recover = pool => pool.query(`UPDATE public.orbit_linkedin_message SET state = 'needs_review', finished_at = now(),
  reason = 'The server restarted while this was being sent. Check the chat on LinkedIn before sending again.' WHERE state = 'sending'`);

// The next message to send now, marked as being sent. null when there is nothing to do.
export async function claim(pool) {
  return transaction(pool, async (db, state) => {
    if (!state.signed_in || state.paused_reason) return null;
    await db.query(`UPDATE public.orbit_linkedin_message SET state = 'missed', finished_at = now(),
      reason = 'Sending was stopped at that time, and it is now more than ${LATE_HOURS} hours late.'
      WHERE state = 'scheduled' AND send_at < now() - interval '${LATE_HOURS} hours'`);
    const { rows: [busy] } = await db.query(`SELECT
      coalesce(max(attempted_at) > now() - interval '${GAP_MINUTES} minutes', false) AS wait,
      count(*) FILTER (WHERE NOT test_only AND state IN ('sent','needs_review') AND ${istDay('attempted_at')} = ${istDay('now()')})::int AS done
      FROM public.orbit_linkedin_message WHERE attempted_at > now() - interval '2 days'`);
    if (busy.wait) return null;
    const { rows: [next] } = await db.query(`UPDATE public.orbit_linkedin_message SET state = 'sending', attempted_at = now()
      WHERE id = (SELECT id FROM public.orbit_linkedin_message WHERE state = 'scheduled' AND send_at <= now() AND (test_only OR $1)
        ORDER BY send_at, id LIMIT 1 FOR UPDATE)
      RETURNING id, profile_url, body, test_only`, [busy.done < state.daily_cap]);
    return next ?? null;
  });
}

// Puts back a message that was certainly not sent because the account needs attention first.
export const release = (pool, id) => pool.query(`UPDATE public.orbit_linkedin_message SET state = 'scheduled' WHERE id = $1 AND state = 'sending'`, [id]);

export const finish = (pool, id, { state, reason, name, shot: picture }) => pool.query(
  `UPDATE public.orbit_linkedin_message SET state = $2, reason = $3, person_name = coalesce($4, person_name), shot = $5, finished_at = now() WHERE id = $1`,
  [id, state, reason ?? null, name || null, picture ?? null]);

// Sent messages still without a reply, and whether it is time to look.
export async function awaitingReply(pool) {
  const { rows } = await pool.query(`UPDATE public.orbit_linkedin_state SET replies_checked_at = now()
    WHERE signed_in AND paused_reason IS NULL AND (replies_checked_at IS NULL OR replies_checked_at < now() - interval '1 hour')
      AND EXISTS (SELECT 1 FROM public.orbit_linkedin_message WHERE state = 'sent' AND replied_at IS NULL AND finished_at > now() - interval '30 days')
    RETURNING 1`);
  if (!rows.length) return [];
  return (await pool.query(`SELECT person_name AS name, max(finished_at) AS sent_at FROM public.orbit_linkedin_message
    WHERE state = 'sent' AND person_name IS NOT NULL AND finished_at > now() - interval '30 days'
    GROUP BY person_name HAVING count(DISTINCT profile_url) = 1 AND bool_or(replied_at IS NULL)`)).rows;
}
export const markReplied = (pool, names) => pool.query(`UPDATE public.orbit_linkedin_message SET replied_at = now()
  WHERE state = 'sent' AND replied_at IS NULL AND person_name = ANY($1)`, [names]);

// The pictures show LinkedIn pages, so they are kept for a month only.
export const dropOldShots = pool => pool.query(`UPDATE public.orbit_linkedin_message SET shot = NULL WHERE shot IS NOT NULL AND finished_at < now() - interval '30 days'`);
