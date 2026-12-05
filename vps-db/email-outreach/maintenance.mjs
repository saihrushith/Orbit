import { readFile } from 'node:fs/promises';
import { outreachSteps } from '../../dashboard/src/lib/outreachEmail.js';
import { outreachSchedule } from '../../dashboard/src/lib/outreachAutomation.js';

const archiveHealthcare = await readFile(new URL('./archive-healthcare.sql', import.meta.url), 'utf8');
const dateInIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const clean = value => String(value ?? '').trim();
const sentColumn = step => step === 0 ? 'Main Sent Date' : `Follow-up ${step} Sent Date`;

export async function maintainCampaignLists(db, mailbox, drafts, automation, rows) {
  if (mailbox !== 'maria') return false;
  await db.query(archiveHealthcare);
  for (const row of rows) {
    const cap = { universities: 4, teaching: 5 }[row._list];
    if (!cap || clean(row.Status).toLowerCase() !== 'not responded') continue;
    const steps = outreachSteps(drafts, row._list).slice(0, cap);
    if (!steps.length || !steps.every((_, step) => clean(row[sentColumn(step)]))) continue;
    await db.query('SELECT public.email_list_update($1,$2,$3::jsonb)',
      [row._table, row.row_number, JSON.stringify({ Status: 'Completed' })]);
  }
  const { dailyLimits } = outreachSchedule(mailbox, automation);
  const cap = Number(dailyLimits.healthcare ?? drafts?.lists?.healthcare?.perDay);
  if (outreachSteps(drafts, 'healthcare').length) {
    await db.query('SELECT public.email_pool_take($1)', [Number.isInteger(cap) && cap >= 0 ? cap : 100]);
  }
  return true;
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
    'Total Mails Sent': rows.reduce((total, row) => total + Array.from({ length: 6 },
      (_, step) => onToday(row[sentColumn(step)])).filter(Boolean).length, 0),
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
