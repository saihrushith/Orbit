// The numbers on the email dashboard. Everything is counted from the mails that really exist (email_messages);
// nothing is invented, guessed from lead statuses, or taken from the daily summary rows (those hold running totals,
// so adding them up counts the same mail again and again).
import { istDayOf } from './leadAnalytics.js';

// A mail's day is its IST day (the day the automation runs on). `range` is { from, to } as inclusive yyyy-mm-dd days.
const dayOf = (v) => { const t = Date.parse(v); return Number.isNaN(t) ? null : istDayOf(t); };
const inRange = (day, range) => !range || Boolean(day && day >= range.from && day <= range.to);

export const isOutbound = (m) => m.direction === 'outbound' || m.folder === 'sent';

// 'fresh' (first email), 1, 2, ... (follow-up number) or 'reply' (answered by hand from the dashboard)
export function outboundKind(m) {
  const headerStage = String(m.headers?.sequence_stage || '');
  const stage = String(m.sequence_stage || '');
  if (/direct reply/i.test(headerStage) || /direct reply/i.test(stage) || String(m.id || '').startsWith('msg_reply_')) return 'reply';
  // The stage the automation saved with the mail (headers.sequence_stage / headers.followup_number) is the truth; the guess
  // from the subject line below is only for older mails that were saved without it.
  const savedN = Number(m.headers?.followup_number);
  if (Number.isInteger(savedN) && savedN >= 0) return savedN || 'fresh';
  const savedStage = headerStage.match(/follow[- ]?up\s*(\d+)/i);
  if (savedStage) return Number(savedStage[1]) || 'fresh';
  if (/fresh|outreach|main/i.test(headerStage)) return 'fresh';
  const n = Number(m.followup_number) || Number((stage.match(/follow[- ]?up\s*(\d+)/i) || [])[1]) || 0;
  return n >= 1 ? n : 'fresh';
}

// People the system emailed: whoever has a sent mail in the log, plus the campaign leads. Mail from anyone else (a
// hand-sent Outlook mail's bounce, Hostinger notices, a forward) stays in the inbox but is not a result of the campaign.
const lower = (v) => String(v || '').trim().toLowerCase();
const contactedOf = (messages, leads) => new Set([
  ...messages.filter(isOutbound).map(m => lower(m.recipient_email)),
  ...leads.map(l => lower(l.email))
].filter(Boolean));
const ADDRESS = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const isOurs = (m, contacted, fromSender) => contacted.size === 0 || (fromSender
  ? contacted.has(lower(m.sender_email))
  : [m.sender_email, ...(`${m.subject || ''} ${m.body_text || ''}`.match(ADDRESS) || [])].some(a => contacted.has(lower(a))));
// Leads the workflow marked Bounced (an address that failed the pre-send check, or a send that failed) have no bounce
// notice in the inbox; the ones a notice already names are counted once, by the notice.
const bouncedLeads = (messages, leads, contacted, range) => {
  const named = new Set(messages.filter(m => !isOutbound(m) && m.folder === 'bounced')
    .flatMap(m => [m.sender_email, ...(`${m.subject || ''} ${m.body_text || ''}`.match(ADDRESS) || [])].map(lower)));
  return leads.filter(l => lower(l.status) === 'bounced' && !named.has(lower(l.email)) && inRange(dayOf(l.bounce_date), range));
};
const isHuman = (m, contacted) => m.direction === 'inbound' && m.folder === 'inbox' && isOurs(m, contacted, true);
const CLASSES = ['Hot', 'Warm', 'Cold'];
const time = (m) => { const t = Date.parse(m.date); return Number.isNaN(t) ? 0 : t; };

export function computeEmailKpis({ messages: allMessages, leads = [], range = null }) {
  const contacted = contactedOf(allMessages, leads);   // everyone ever emailed, so a reply on the picked day counts
  const messages = range ? allMessages.filter(m => inRange(dayOf(m.date), range)) : allMessages;
  const out = messages.filter(isOutbound);
  const kinds = out.map(outboundKind);
  const count = (k) => kinds.filter(x => x === k).length;
  const freshSent = count('fresh');
  // at least four follow-ups are always listed; longer sequences add theirs
  const depth = Math.max(4, ...kinds.filter(Number.isInteger));
  const followupSent = Array.from({ length: depth }, (_, i) => count(i + 1));
  const [followup1Sent, followup2Sent, followup3Sent, followup4Sent] = followupSent;
  const totalFollowups = followupSent.reduce((sum, n) => sum + n, 0);
  const totalSent = out.length;
  // Bounce and auto-reply counts are every mail in those mailbox folders, so they always equal the folder badges.
  const totalBounced = messages.filter(m => !isOutbound(m) && m.folder === 'bounced').length
    + bouncedLeads(allMessages, leads, contacted, range).length;
  const totalAutoReply = messages.filter(m => !isOutbound(m) && m.folder === 'auto_reply').length;

  // one reply per prospect, however many times they wrote; their latest classified reply sets Hot / Warm / Cold
  const byLead = new Map();
  for (const m of messages.filter(x => isHuman(x, contacted)).sort((a, b) => time(a) - time(b))) {
    const key = String(m.sender_email || '').trim().toLowerCase();
    const prev = byLead.get(key) || { cls: null };
    byLead.set(key, { cls: CLASSES.includes(m.lead_class) ? m.lead_class : prev.cls });
  }
  const classOf = (c) => [...byLead.values()].filter(v => v.cls === c).length;
  const totalDelivered = Math.max(0, totalSent - totalBounced);
  const rate = (n) => (totalSent > 0 ? ((n / totalSent) * 100).toFixed(1) : '0.0');
  return {
    totalSent, freshSent, followup1Sent, followup2Sent, followup3Sent, followup4Sent, followupSent, totalFollowups,
    directReplies: count('reply'),
    totalDelivered, deliveryRate: rate(totalDelivered), totalBounced, bounceRate: rate(totalBounced),
    totalAutoReply, totalResponses: byLead.size, responseRate: rate(byLead.size),
    totalHot: classOf('Hot'), totalWarm: classOf('Warm'), totalCold: classOf('Cold')
  };
}

const blankDay = (key) => ({ summary_date: key, fresh_sent: 0, fu1_sent: 0, fu2_sent: 0, fu3_sent: 0, fu4_sent: 0, total_sent: 0, bounced: 0, automated_reply: 0, hot: 0, warm: 0, cold: 0, replies: 0, notes: 'Automated Outreach Batch' });

// One row per IST day, newest first, built from the real mails of that day (only the days inside `range` when given).
export function computeDailyBatches({ messages, leads = [], range = null }) {
  const contacted = contactedOf(messages, leads);
  const days = new Map();
  for (const l of bouncedLeads(messages, leads, contacted, range)) {
    const key = dayOf(l.bounce_date);
    if (!key) continue;
    const b = days.get(key) || blankDay(key);
    b.bounced += 1;
    days.set(key, b);
  }
  for (const m of messages) {
    const key = dayOf(m.date);
    if (!key || !inRange(key, range)) continue;
    const b = days.get(key) || blankDay(key);
    if (isOutbound(m)) {
      const k = outboundKind(m);
      b.total_sent += 1;
      if (k === 'fresh') b.fresh_sent += 1;
      else if (k !== 'reply') b[`fu${k}_sent`] = (b[`fu${k}_sent`] || 0) + 1;
    } else if (m.folder === 'bounced') b.bounced += 1;
    else if (m.folder === 'auto_reply') b.automated_reply += 1;
    else if (isHuman(m, contacted)) {
      b.replies += 1;
      if (m.lead_class === 'Hot') b.hot += 1; else if (m.lead_class === 'Warm') b.warm += 1; else if (m.lead_class === 'Cold') b.cold += 1;
    }
    days.set(key, b);
  }
  return [...days.values()].map(b => {
    const total_followups = Object.entries(b).reduce((sum, [key, n]) => (/^fu\d+_sent$/.test(key) ? sum + n : sum), 0);
    const delivered = Math.max(0, b.total_sent - b.bounced);
    return {
      ...b, total_followups,
      delivery_rate: b.total_sent > 0 ? Number(((delivered / b.total_sent) * 100).toFixed(1)) : 100,
      response_rate: b.total_sent > 0 ? Number(((b.replies / b.total_sent) * 100).toFixed(1)) : 0
    };
  }).sort((a, b) => b.summary_date.localeCompare(a.summary_date));
}
