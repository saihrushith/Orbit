import { outreachSteps } from '../../dashboard/src/lib/outreachEmail.js';
import { outreachSchedule } from '../../dashboard/src/lib/outreachAutomation.js';

const dateInIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const clean = value => String(value ?? '').trim();
const SENT_COLUMN = /^(Main|Follow-up \d+) Sent Date$/;

// Finished contacts are moved or marked Completed by the database (data-api/email-dynamic.sql); Maria's Healthcare
// list is then topped up from its pool.
export async function maintainCampaignLists(db, mailbox, drafts, automation) {
  if (mailbox === 'maria') await db.query('SELECT public.email_sweep_completed()');
  await db.query('SELECT public.email_sweep_lists()');
  if (mailbox !== 'maria' || drafts?.lists?.healthcare?.archived || !outreachSteps(drafts, 'healthcare').length) return;
  const { dailyLimits } = outreachSchedule(mailbox, automation);
  const cap = Number(dailyLimits.healthcare ?? drafts.lists.healthcare.perDay);
  await db.query('SELECT public.email_pool_take($1)', [Number.isInteger(cap) && cap >= 0 ? cap : 100]);
}

export function summarizeCampaign(rows, now = new Date()) {
  const today = dateInIst.format(now);
  const onToday = value => {
    const time = Date.parse(value);
    return Number.isFinite(time) && dateInIst.format(time) === today;
  };
  const replied = rows.filter(row => onToday(row['Responded Date']));
  return {
    Date: today,
    'Total Mails Sent': rows.reduce((total, row) => total + Object.keys(row).filter(
      column => SENT_COLUMN.test(column) && onToday(row[column])).length, 0),
    Bounced: rows.filter(row => onToday(row['Bounce Date'])).length,
    'Automated Reply': rows.filter(row => onToday(row['Auto Reply Date'])).length,
    ...Object.fromEntries(['Hot', 'Warm', 'Cold'].map(label => [
      label, replied.filter(row => clean(row['Lead Class']).toLowerCase() === label.toLowerCase()).length
    ])),
    'Last Updated': now.toISOString()
  };
}

export async function recordSummary(db, mailbox, rows) {
  const summary = summarizeCampaign(rows);
  const prefix = mailbox === 'maria' ? 'email' : 'sl_email';
  await db.query("SELECT public.orbit_upsert($1, 'Date', $2::jsonb)", [prefix + '_summary', JSON.stringify(summary)]);
  await db.query(`INSERT INTO public.${prefix}_daily_summaries
    (summary_date,total_sent,bounced,automated_reply,hot,warm,cold)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (summary_date) DO UPDATE SET total_sent = excluded.total_sent, bounced = excluded.bounced,
    automated_reply = excluded.automated_reply, hot = excluded.hot, warm = excluded.warm, cold = excluded.cold, updated_at = now()`,
  [summary.Date, summary['Total Mails Sent'], summary.Bounced, summary['Automated Reply'], summary.Hot, summary.Warm, summary.Cold]);
}
