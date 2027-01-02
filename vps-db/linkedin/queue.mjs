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
  if (!/^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(url.hostname) || url.username || url.password || url.port) return null;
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

const actorId = value => {
  if (typeof value !== 'string' || !value.trim() || value.length > 120) bad('An account is required');
  return value;
};

const field = (value, limit=200) => {
  const result = String(value ?? '').trim();
  if (result.length > limit) bad('A lead field exceeds ' + limit + ' characters');
  return result;
};

export async function importLeads(pool, input) {
  const actor = actorId(input.actor);
  if (!Array.isArray(input.leads) || !input.leads.length || input.leads.length > 100) bad('Import between 1 and 100 leads per batch');
  const unique = new Map();
  for (const [index, raw] of input.leads.entries()) {
    const url = profileUrl(raw?.profile_url);
    const name = field(raw?.full_name);
    if (!url || !name) bad('Lead ' + (index + 1) + ' needs a full name and a valid LinkedIn profile URL');
    unique.set(url, { profile_url:url, full_name:name, company:field(raw.company), role:field(raw.role), custom_variable_1:field(raw.custom_variable_1,500) });
  }
  const { rows } = await pool.query(`INSERT INTO public.orbit_linkedin_lead(actor,profile_url,full_name,company,role,custom_variable_1)
    SELECT $1,profile_url,full_name,company,role,custom_variable_1
    FROM jsonb_to_recordset($2::jsonb) x(profile_url text,full_name text,company text,role text,custom_variable_1 text)
    ON CONFLICT(actor,profile_url) DO NOTHING RETURNING id`, [actor,JSON.stringify([...unique.values()])]);
  return { added:rows.length, skipped:input.leads.length-rows.length };
}

export async function reviewSettings(pool, input) {
  const actor=actorId(input.actor);
  const validTime=t=>typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const { paused, opens, closes, dailyLimit }=input;
  if (typeof paused!=='boolean'||!validTime(opens)||!validTime(closes)||opens>=closes
      || !Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>30) bad('Set a valid IST window and a daily limit from 1 to 30');
  await pool.query(`INSERT INTO public.orbit_linkedin_review_settings(actor,paused,opens,closes,daily_limit)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(actor) DO UPDATE
    SET paused=excluded.paused,opens=excluded.opens,closes=excluded.closes,daily_limit=excluded.daily_limit`,[actor,paused,opens,closes,dailyLimit]);
  return {};
}

function personalize(body, lead) {
  const values={ firstName:lead?.full_name.split(/\s+/)[0], fullName:lead?.full_name, company:lead?.company,
    role:lead?.role, customVariable1:lead?.custom_variable_1 };
  return cleanBody(body.replace(/\{\{\s*(\w+)\s*\}\}/g,(_,key)=>{
    if(!Object.hasOwn(values,key))bad('Unknown draft variable {{'+key+'}}');
    if(!values[key])bad('Fill in '+key+' for '+(lead?.full_name||'the imported lead')+' before scheduling this draft');
    return values[key]
  }));
}

export async function schedule(pool, input, now = Date.now()) {
  const actor=actorId(input.actor);
  let urls=[];
  let leads=[];
  if (Array.isArray(input.leadIds) && input.leadIds.length) {
    const ids=[...new Set(input.leadIds.map(itemId))];
    if(ids.length>MAX_LINKS)bad('Select up to '+MAX_LINKS+' leads at a time');
    leads=(await pool.query('SELECT * FROM public.orbit_linkedin_lead WHERE actor=$1 AND id=ANY($2::bigint[]) ORDER BY id',[actor,ids])).rows;
    if(leads.length!==ids.length)bad('One or more leads are unavailable');
    urls=leads.map(l=>l.profile_url);
  } else {
    const links = Array.isArray(input.links) ? input.links : [];
    if (!links.length || links.length > MAX_LINKS) bad(`Give between 1 and ${MAX_LINKS} profile links`);
    urls = [...new Set(links.map(link => profileUrl(link) || bad(`Not a LinkedIn profile link: ${String(link).slice(0, 100)}`)))];
    leads=(await pool.query('SELECT * FROM public.orbit_linkedin_lead WHERE actor=$1 AND profile_url=ANY($2::text[])',[actor,urls])).rows;
  }
  const sendAt=cleanTime(input.sendAt,now);
  let steps;
  if(input.planId==null)steps=[{body:cleanBody(input.body)}];
  else {
    const plan=(await pool.query('SELECT steps FROM public.orbit_linkedin_plan WHERE id=$1',[itemId(input.planId)])).rows[0];
    if(!plan)throw new QueueError(409,'These saved messages were deleted. Choose others.');
    steps=plan.steps;
  }
  const byUrl=new Map(leads.map(lead=>[lead.profile_url,lead]));
  const jobs=urls.map(profile_url=>{
    const lead=byUrl.get(profile_url);
    const [body,...rest]=steps.map(step=>personalize(step.body,lead));
    return {profile_url,lead_id:lead?.id,body,steps:rest.map((body,i)=>({body,days:steps[i+1].days}))}
  });
  const {rows}=await pool.query(`INSERT INTO public.orbit_linkedin_message(profile_url,body,send_at,actor,actor_name,steps,lead_id)
    SELECT j.profile_url,j.body,$2,$3,$4,j.steps,j.lead_id
    FROM jsonb_to_recordset($1::jsonb) j(profile_url text,body text,steps jsonb,lead_id bigint)
    WHERE NOT EXISTS(SELECT 1 FROM public.orbit_linkedin_message m WHERE m.profile_url=j.profile_url AND m.state='scheduled')
    ON CONFLICT DO NOTHING RETURNING id`,[JSON.stringify(jobs),sendAt,actor,input.actorName||null]);
  return {added:rows.length};
}

const changed = () => { throw new QueueError(409, 'This message has changed. Refresh the list.'); };
async function change(pool, sql, params) {
  const { rowCount } = await pool.query(`UPDATE public.orbit_linkedin_message SET ${sql}`, params);
  if (!rowCount) changed();
  return {};
}
export const edit = (pool, input, now = Date.now()) => change(pool, `body = $2, send_at = $3 WHERE id = $1 AND state = 'scheduled' AND ($4::text IS NULL OR actor=$4)`,
  [itemId(input.id), cleanBody(input.body), cleanTime(input.sendAt, now), input.actor ?? null]);
export const cancel = (pool, input) => change(pool, `state = 'cancelled', finished_at = now() WHERE id = $1 AND state = 'scheduled' AND ($2::text IS NULL OR actor=$2)`, [itemId(input.id),input.actor??null]);

// Serialize sent/replied operations for the same conversation. A reply that
// races a manual send can therefore cancel the newly queued follow-up.
async function withThreadLock(pool,input,operation){
  if(!pool.connect)return operation(pool,input);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const {rows}=await client.query(`SELECT coalesce(thread,id) thread FROM public.orbit_linkedin_message
      WHERE id=$1 AND ($2::text IS NULL OR actor=$2)`,[itemId(input.id),input.actor??null]);
    if(!rows.length)changed();
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('orbit-linkedin:'||$1,0))",[String(rows[0].thread)]);
    const result=await operation(client,input);
    await client.query('COMMIT');
    return result;
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{
    client.release();
  }
}
export const sent = (pool,input)=>withThreadLock(pool,input,recordSent);
export const replied = (pool,input)=>withThreadLock(pool,input,recordReply);

// Sent: the next follow-up is scheduled in the same step, at the same India time, its number of days from today.
// Sundays and the holidays set in the sales tasks are skipped.
async function recordSent(pool, input) {
  const { rows } = await pool.query(`WITH done AS (
      UPDATE public.orbit_linkedin_message SET state = 'sent', finished_at = now() WHERE id = $1 AND state = 'scheduled' AND ($2::text IS NULL OR actor=$2)
        AND ($2::text IS NULL OR review_day IS NOT NULL) RETURNING *
    ), next AS (
      INSERT INTO public.orbit_linkedin_message (profile_url, body, send_at, actor, actor_name, step, steps, thread, lead_id)
      SELECT profile_url, steps->0->>'body', (day + (send_at AT TIME ZONE 'Asia/Kolkata')::time) AT TIME ZONE 'Asia/Kolkata',
        actor, actor_name, step + 1, steps - 0, coalesce(thread, id), lead_id
      FROM done, LATERAL (
        SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date + n AS day FROM generate_series((steps->0->>'days')::int, (steps->0->>'days')::int + 60) n
        WHERE extract(isodow FROM (now() AT TIME ZONE 'Asia/Kolkata')::date + n) <> 7
          AND NOT EXISTS (SELECT 1 FROM public.work_holidays h WHERE h.day = (now() AT TIME ZONE 'Asia/Kolkata')::date + n)
        ORDER BY n LIMIT 1
      ) d WHERE jsonb_array_length(steps) > 0
      RETURNING send_at
    ) SELECT (SELECT send_at FROM next) AS next FROM done`, [itemId(input.id),input.actor??null]);
  if (!rows.length) changed();
  return { next: rows[0].next };
}

// They answered: kept on the last message they were sent, and the follow-ups stop.
async function recordReply(pool, input) {
  const { rows } = await pool.query(`WITH talk AS (
      SELECT coalesce(thread, id) AS first FROM public.orbit_linkedin_message WHERE id = $1 AND ($2::text IS NULL OR actor=$2)
    ), last AS (
      SELECT max(m.id) AS id, first FROM public.orbit_linkedin_message m, talk
      WHERE coalesce(m.thread, m.id) = first AND m.state = 'sent' GROUP BY first HAVING count(m.replied_at) = 0
    ) UPDATE public.orbit_linkedin_message m
      SET replied_at = CASE WHEN m.id = last.id THEN now() END, finished_at = coalesce(m.finished_at, now()),
        reply_note = CASE WHEN m.id=last.id THEN $3 ELSE m.reply_note END,
        state = CASE WHEN m.state = 'scheduled' THEN 'cancelled' ELSE m.state END
      FROM last WHERE m.id = last.id OR (m.thread = last.first AND m.state = 'scheduled') RETURNING m.id`, [itemId(input.id),input.actor??null,field(input.note,1000)||null]);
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

export async function list(pool, input={}) {
  const actor=input.actor??null;
  const {rows}=await pool.query(`SELECT m.id,m.profile_url,m.body,m.send_at,m.state,m.actor,m.actor_name,m.finished_at,m.replied_at,
    m.reply_note,m.review_day::text,m.step,m.step+jsonb_array_length(m.steps) followups,coalesce(m.thread,m.id) thread,l.full_name
    FROM public.orbit_linkedin_message m LEFT JOIN public.orbit_linkedin_lead l ON l.id=m.lead_id
    WHERE ($1::text IS NULL OR m.actor=$1)
    ORDER BY (m.state='scheduled') DESC, CASE WHEN m.state='scheduled' THEN m.send_at END, m.finished_at DESC NULLS LAST LIMIT 300`,[actor]);
  const plans=(await pool.query('SELECT id,name,steps FROM public.orbit_linkedin_plan ORDER BY lower(name),id')).rows;
  const leads=(await pool.query(`SELECT l.*,CASE
      WHEN EXISTS(SELECT FROM public.orbit_linkedin_message m WHERE m.actor=l.actor AND m.profile_url=l.profile_url AND m.replied_at IS NOT NULL) THEN 'Replied'
      WHEN EXISTS(SELECT FROM public.orbit_linkedin_message m WHERE m.actor=l.actor AND m.profile_url=l.profile_url AND m.state='scheduled') THEN 'Scheduled'
      WHEN EXISTS(SELECT FROM public.orbit_linkedin_message m WHERE m.actor=l.actor AND m.profile_url=l.profile_url AND m.state='sent') THEN 'Sent'
      ELSE 'Pending' END status
    FROM public.orbit_linkedin_lead l WHERE actor=$1 ORDER BY updated_at DESC,id DESC LIMIT 500`,[actor])).rows;
  const settings=(await pool.query(`SELECT paused,to_char(opens,'HH24:MI') opens,to_char(closes,'HH24:MI') closes,daily_limit
    FROM public.orbit_linkedin_review_settings WHERE actor=$1`,[actor])).rows[0]||{paused:true,opens:'09:30',closes:'18:30',daily_limit:30};
  const activity=(await pool.query(`SELECT a.id,a.kind,a.created_at,m.profile_url,l.full_name
    FROM public.orbit_linkedin_activity a JOIN public.orbit_linkedin_message m ON m.id=a.message_id
    LEFT JOIN public.orbit_linkedin_lead l ON l.id=m.lead_id WHERE a.actor=$1 ORDER BY a.id DESC LIMIT 100`,[actor])).rows;
  return {messages:rows.map(m=>({...m,id:Number(m.id),thread:Number(m.thread)})),plans:plans.map(p=>({...p,id:Number(p.id)})),
    leads:leads.map(l=>({...l,id:Number(l.id)})),settings,activity};
}

export async function due(pool,input){
  const {rows}=await pool.query(`SELECT m.id,m.send_at FROM public.orbit_linkedin_message m
    JOIN public.orbit_linkedin_review_settings s USING(actor)
    WHERE m.state='scheduled' AND m.send_at<=now() AND m.review_day=(now() AT TIME ZONE 'Asia/Kolkata')::date
      AND NOT s.paused AND m.actor=$1 ORDER BY m.send_at LIMIT 100`,[actorId(input.actor)]);
  return {due:rows.map(m=>({...m,id:Number(m.id)}))};
}
