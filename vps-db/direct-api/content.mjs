import { RequestError } from './errors.mjs';

// The Content DB API's status conditions keep stale approvals and updates from overwriting newer changes.
export function planContent(body) {
  const fail = (message) => { throw new RequestError(400, message); };
  const A = String(body.action || '');
  const KINDS = ['post', 'blog'];
  const STAGES = ['idea', 'active', 'rejected'];
  const COLS = { title: 'text', summary: 'text', body: 'text', excerpt: 'text', slug: 'text', caption: 'text', platforms: 'text', post_at: 'ts', changes: 'text', status: 'text', banner_link: 'text', writer_notes: 'text', review_note: 'text', image_link: 'text', results: 'text', error: 'text', version: 'int', changes_applied: 'text', wp_link: 'text', wp_post_id: 'text', wp_image_url: 'text', stage: 'stage' };
  const AGG = "SELECT (SELECT count(*) FROM u)::int AS n, coalesce((SELECT json_agg(u) FROM u), '[]'::json) AS rows";
  const conv = (k, v, i) => {
    const t = COLS[k];
    if (t === 'ts') return { sql: "NULLIF($" + i + ", '')::timestamptz", val: v == null ? '' : String(v) };
    if (t === 'int') return { sql: '$' + i + '::int', val: String(parseInt(v, 10) || 1) };
    return { sql: '$' + i, val: v == null ? '' : String(v) };
  };
  if (A === 'list') {
    const kind = body.kind == null ? '' : String(body.kind);
    if (kind && KINDS.indexOf(kind) < 0) return fail('Unknown kind');
    return { query: "SELECT coalesce(json_agg(t ORDER BY t.id DESC), '[]'::json) AS rows FROM (SELECT * FROM public.content_items WHERE ($1 = '' OR kind = $1) AND stage <> 'rejected' ORDER BY id DESC LIMIT 500) t", params: [kind] };
  }
  const id = Number(body.id);
  if (A === 'update') {
    if (!Number.isInteger(id) || id < 1) return fail('Invalid item');
    const ch = body.changes && typeof body.changes === 'object' ? body.changes : {};
    const keys = Object.keys(ch);
    if (!keys.length) return fail('There is nothing to change');
    const sets = []; const params = [id]; let i = 2;
    for (const k of keys) {
      if (!Object.hasOwn(COLS, k)) return fail('The column ' + k + ' cannot be changed');
      if (typeof ch[k] === 'string' && ch[k].length > 200000) return fail('That text is too long');
      if (k === 'stage' && STAGES.indexOf(ch[k]) < 0) return fail('Unknown stage');
      const c = conv(k, ch[k], i); sets.push(k + ' = ' + c.sql); params.push(c.val); i += 1;
    }
    let cond = '';
    if (body.expectStatus != null) { cond = ' AND status = $' + i; params.push(String(body.expectStatus)); }
    return { query: 'WITH u AS (UPDATE public.content_items SET ' + sets.join(', ') + ', updated_at = now() WHERE id = $1' + cond + ' RETURNING id) ' + AGG, params: params };
  }
  if (A === 'create') {
    const kind = String(body.kind || '');
    if (KINDS.indexOf(kind) < 0) return fail('Unknown kind');
    const vals = { ...body.values };
    if (!String(vals.title || '').trim()) return fail('A title is needed');
    const names = ['kind']; const marks = ['$1']; const params = [kind]; let i = 2;
    if (vals.stage == null) vals.stage = 'active';
    for (const k of Object.keys(vals)) {
      if (!Object.hasOwn(COLS, k)) return fail('The column ' + k + ' cannot be set');
      if (k === 'stage' && STAGES.indexOf(vals[k]) < 0) return fail('Unknown stage');
      const c = conv(k, vals[k], i); names.push(k); marks.push(c.sql); params.push(c.val); i += 1;
    }
    return { query: 'WITH u AS (INSERT INTO public.content_items (' + names.join(', ') + ') VALUES (' + marks.join(', ') + ') RETURNING id) ' + AGG, params: params };
  }
  if (A === 'approve') {
    if (!Number.isInteger(id) || id < 1) return fail('Invalid item');
    const at = String(body.post_at || '');
    const t = Date.parse(at);
    if (!at || isNaN(t) || t < Date.now() - 60000) return fail('Pick a date and time that has not passed');
    return { query: "WITH u AS (UPDATE public.content_items SET stage = 'active', post_at = $2::timestamptz, status = CASE WHEN kind = 'post' THEN 'Generate' ELSE 'Scheduled' END, error = '', updated_at = now() WHERE id = $1 AND stage = 'idea' AND (kind = 'post' OR (status = 'Waiting for approval' AND body <> '')) RETURNING id, kind, status) " + AGG, params: [id, new Date(t).toISOString()] };
  }
  if (A === 'reject') {
    if (!Number.isInteger(id) || id < 1) return fail('Invalid item');
    return { query: "WITH u AS (UPDATE public.content_items SET stage = 'rejected', status = 'Rejected', updated_at = now() WHERE id = $1 AND stage = 'idea' RETURNING id) " + AGG, params: [id] };
  }
  return fail('Unknown action');
}

export async function runContent(db, body) {
  const { query, params } = planContent(body);
  const { rows: [result] } = await db.query(query, params);
  if (body.action !== 'list' && Number(result.n) === 0) {
    throw new RequestError(409, 'This item changed or no longer exists. Refresh and try again.');
  }
  return { success: true, rows: result.rows };
}
