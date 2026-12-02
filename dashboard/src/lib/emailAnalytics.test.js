import { describe, expect, it } from 'vitest';
import { computeDailyBatches, computeEmailKpis, outboundKind } from './emailAnalytics.js';

const out = (o) => ({ direction: 'outbound', folder: 'sent', date: '2026-10-22T02:00:00Z', ...o });
const inn = (o) => ({ direction: 'inbound', folder: 'inbox', date: '2026-10-22T03:00:00Z', ...o });
const leads = [{ email: 'raj@beyondcare.com.au' }, { email: 'gemma@plena.com.au' }];

describe('outboundKind', () => {
  it('tells first emails, follow-ups and hand-written replies apart', () => {
    expect(outboundKind(out({ subject: 'Employer Sponsorship Support | Beyond Care', sequence_stage: 'Fresh Outreach', followup_number: 0 }))).toBe('fresh');
    expect(outboundKind(out({ sequence_stage: 'Follow-Up 2', followup_number: 2 }))).toBe(2);
    expect(outboundKind(out({ sequence_stage: 'Follow-Up 4' }))).toBe(4);
    expect(outboundKind(out({ headers: { sequence_stage: 'Direct Reply' }, sequence_stage: 'Follow-Up 4', followup_number: 4 }))).toBe('reply');
    expect(outboundKind(out({ id: 'msg_reply_17', sequence_stage: 'Follow-Up 1' }))).toBe('reply');
    // the stage the automation saved with the mail wins over the dashboard's own guess ("Fresh Outreach" from enrichEmailMessage)
    expect(outboundKind(out({ headers: { sequence_stage: 'Follow-Up 1', followup_number: 1 }, sequence_stage: 'Fresh Outreach', followup_number: 0 }))).toBe(1);
    expect(outboundKind(out({ headers: { sequence_stage: 'Follow-Up 3' } }))).toBe(3);
    expect(outboundKind(out({ headers: { sequence_stage: 'Fresh Outreach', followup_number: 0 }, subject: 'Visa pathways', sequence_stage: 'Follow-Up 2', followup_number: 2 }))).toBe('fresh');
  });
});

describe('computeEmailKpis', () => {
  const messages = [
    out({ id: 'a', sequence_stage: 'Fresh Outreach' }), out({ id: 'b', sequence_stage: 'Fresh Outreach' }), out({ id: 'c', sequence_stage: 'Fresh Outreach' }),
    out({ id: 'd', sequence_stage: 'Follow-Up 1', followup_number: 1 }), out({ id: 'e', sequence_stage: 'Follow-Up 2', followup_number: 2 }),
    out({ id: 'f', headers: { sequence_stage: 'Direct Reply' } }),
    inn({ id: 'g', sender_email: 'raj@beyondcare.com.au', lead_class: 'Neutral', date: '2026-10-22T03:00:00Z' }),
    inn({ id: 'h', sender_email: 'raj@beyondcare.com.au', lead_class: 'Hot', date: '2026-10-22T05:00:00Z' }),
    inn({ id: 'i', sender_email: 'gemma@plena.com.au', lead_class: 'Warm' }),
    inn({ id: 'j', sender_email: 'no-reply@razorpay.com', lead_class: 'Neutral' }),
    inn({ id: 'k', folder: 'bounced', sender_email: 'mailer-daemon@x.net', lead_class: 'Bounced', body_text: 'Your message to raj@beyondcare.com.au could not be delivered' }),
    inn({ id: 'k2', folder: 'bounced', sender_email: 'postmaster@y.org', lead_class: 'Bounced', body_text: 'Your message to stranger@nowhere.org could not be delivered (sent by hand from Outlook)' }),
    inn({ id: 'l', folder: 'auto_reply', sender_email: 'raj@beyondcare.com.au', lead_class: 'Auto Reply' })
  ];
  it('counts only the mails that exist', () => {
    const k = computeEmailKpis({ messages, leads });
    expect(k).toMatchObject({ totalSent: 6, freshSent: 3, followup1Sent: 1, followup2Sent: 1, followup3Sent: 0, followup4Sent: 0, totalFollowups: 2, directReplies: 1 });
    expect(k).toMatchObject({ totalBounced: 2, totalAutoReply: 1, totalDelivered: 4, deliveryRate: '66.7', bounceRate: '33.3' });
  });
  it('counts every mail in the Bounced and Automated Replies folders, so it equals the folder badges', () => {
    const k = computeEmailKpis({ messages, leads });
    expect(k.totalBounced).toBe(messages.filter(m => m.folder === 'bounced').length);
    expect(k.totalAutoReply).toBe(messages.filter(m => m.folder === 'auto_reply').length);
  });
  it('counts a lead the workflow marked Bounced (failed send or bad address) once, even if a notice also names them', () => {
    const marked = [...leads, { email: 'new.bad@x.org', status: 'Bounced', bounce_date: '2026-10-22T03:00:00Z' }, { email: 'raj@beyondcare.com.au', status: 'Bounced', bounce_date: '2026-10-22T03:00:00Z' }];
    expect(computeEmailKpis({ messages, leads: marked }).totalBounced).toBe(3);
    expect(computeDailyBatches({ messages, leads: marked }).reduce((n, d) => n + d.bounced, 0)).toBe(3);
  });
  it('counts each replying prospect once, ignores mail from non-prospects, and uses their latest class', () => {
    const k = computeEmailKpis({ messages, leads });
    expect(k).toMatchObject({ totalResponses: 2, totalHot: 1, totalWarm: 1, totalCold: 0, responseRate: '33.3' });
  });
  it('is not inflated by running totals or extra sources: nothing but the messages matters', () => {
    expect(computeEmailKpis({ messages: [], leads }).totalSent).toBe(0);
    expect(computeEmailKpis({ messages: [], leads })).toMatchObject({ deliveryRate: '0.0', responseRate: '0.0' });
  });
  it('counts every inbound inbox mail when the lead list could not be loaded', () => {
    expect(computeEmailKpis({ messages, leads: [] }).totalResponses).toBe(3);
  });
});

describe('computeDailyBatches', () => {
  const messages = [
    out({ date: '2026-10-21T18:30:00Z', sequence_stage: 'Fresh Outreach', subject: 'Employer Sponsorship Support | A' }), // 22 Oct 00:00 in IST
    out({ date: '2026-10-22T00:10:00Z', sequence_stage: 'Fresh Outreach', subject: 'Employer Sponsorship Support | B' }),
    out({ date: '2026-10-22T01:00:00Z', sequence_stage: 'Follow-Up 1', followup_number: 1 }),
    out({ date: '2026-10-22T01:30:00Z', headers: { sequence_stage: 'Direct Reply' } }),
    inn({ date: '2026-10-22T03:00:00Z', sender_email: 'raj@beyondcare.com.au', lead_class: 'Hot' }),
    inn({ date: '2026-10-22T03:30:00Z', folder: 'bounced', lead_class: 'Bounced', body_text: 'Your message to raj@beyondcare.com.au could not be delivered' }),
    inn({ date: '2026-10-22T03:40:00Z', folder: 'bounced', lead_class: 'Bounced', body_text: 'Your message to someone@else.org could not be delivered' }),
    out({ date: '2026-10-20T10:00:00Z', sequence_stage: 'Fresh Outreach' }),
    { direction: 'outbound', folder: 'sent' }
  ];
  const days = computeDailyBatches({ messages, leads });
  it('groups by IST day, newest first, and skips mails with no date', () => {
    expect(days.map(d => d.summary_date)).toEqual(['2026-10-22', '2026-10-20']);
  });
  it('counts a first email once, as a first email (never as follow-up 1)', () => {
    expect(days[0]).toMatchObject({ fresh_sent: 2, fu1_sent: 1, total_followups: 1, total_sent: 4, bounced: 2, hot: 1, replies: 1 });
  });
  it('works out delivery and response rates from that day only', () => {
    expect(days[0]).toMatchObject({ delivery_rate: 50, response_rate: 25 });
    expect(days[1]).toMatchObject({ total_sent: 1, delivery_rate: 100, response_rate: 0 });
  });
});

describe('date range', () => {
  const messages = [
    out({ id: 'a', date: '2026-10-22T02:00:00Z', sequence_stage: 'Fresh Outreach' }),
    out({ id: 'b', date: '2026-10-22T03:00:00Z', sequence_stage: 'Follow-Up 1', followup_number: 1 }),
    out({ id: 'c', date: '2026-10-20T10:00:00Z', sequence_stage: 'Fresh Outreach' }),
    inn({ id: 'd', date: '2026-10-22T05:00:00Z', sender_email: 'raj@beyondcare.com.au', lead_class: 'Hot' })
  ];
  it('shows only the picked IST day, but still knows who was emailed on other days', () => {
    const k = computeEmailKpis({ messages, leads: [{ email: 'raj@beyondcare.com.au' }], range: { from: '2026-10-22', to: '2026-10-22' } });
    expect(k).toMatchObject({ totalSent: 2, freshSent: 1, followup1Sent: 1, totalResponses: 1, totalHot: 1 });
    expect(computeEmailKpis({ messages, leads, range: { from: '2026-10-20', to: '2026-10-20' } })).toMatchObject({ totalSent: 1, freshSent: 1, totalResponses: 0 });
    expect(computeDailyBatches({ messages, leads, range: { from: '2026-10-22', to: '2026-10-22' } }).map(d => d.summary_date)).toEqual(['2026-10-22']);
  });
});
