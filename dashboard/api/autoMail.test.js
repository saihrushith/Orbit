import { beforeEach, describe, expect, it, vi } from 'vitest';

// A small in-memory database: just enough of the data API (select with filters/order/limit/count, update, insert, upsert) for the automation.
const db = vi.hoisted(() => ({ tables: {}, sent: [], failNext: false }));
vi.mock('./_lib/orbitData.js', () => ({
  callData: vi.fn(async ({ request: r }) => {
    const rows = (db.tables[r.table] ||= []);
    const ok = (row) => (r.filters || []).every(f => {
      const v = row[f.col];
      if (f.op === 'eq') return String(v) === String(f.value);
      if (f.op === 'neq') return String(v) !== String(f.value);
      if (f.op === 'in') return f.value.map(String).includes(String(v));
      if (f.op === 'gte') return v !== null && v !== undefined && Date.parse(v) >= Date.parse(f.value);
      if (f.op === 'lt') return v !== null && v !== undefined && Date.parse(v) < Date.parse(f.value);
      if (f.op === 'like') return String(v).startsWith(String(f.value).replace(/%$/, ''));
      if (f.op === 'ilike') return String(v).toLowerCase() === String(f.value).toLowerCase();
      throw new Error(`filter ${f.op}`);
    });
    if (r.op === 'select') {
      let out = rows.filter(ok);
      for (const o of [...(r.order || [])].reverse()) out = [...out].sort((a, b) => (a[o.col] > b[o.col] ? 1 : a[o.col] < b[o.col] ? -1 : 0) * (o.ascending === false ? -1 : 1));
      return r.count ? { rows: [], count: out.length } : { rows: out.slice(0, r.limit || 5000).map(x => ({ ...x })) };
    }
    if (r.op === 'update') { const hit = rows.filter(ok); hit.forEach(x => Object.assign(x, r.values)); return { rows: hit.map(x => ({ ...x })) }; }
    if (r.op === 'insert') { rows.push(...r.values.map(x => ({ ...x }))); return { rows: [] }; }
    if (r.op === 'upsert') { for (const v of r.values) { const i = rows.findIndex(x => x[r.onConflict] === v[r.onConflict]); if (i >= 0) Object.assign(rows[i], v); else rows.push({ ...v }); } return { rows: [] }; }
    throw new Error(`op ${r.op}`);
  })
}));
vi.mock('./_lib/salesMail.js', async () => ({
  ...(await vi.importActual('./_lib/salesMail.js')),
  sendSalesMail: vi.fn(async (smtp, mail) => { if (db.failNext) { db.failNext = false; throw new Error('The mail server did not accept the email.'); } db.sent.push(mail); return { messageId: `<m${db.sent.length}@orbit>`, via: 'dashboard' }; })
}));

const { classifyInbound, contacts, inWindow, problemWith, readTemplates, recordInbound, retryFailed, saveSettings, saveTemplates, setOn, stats, tick, today } = await import('./_lib/autoMail.js');

// 2026-11-18 11:00 IST (inside the sending hours) and 2026-11-18 21:00 IST (outside)
const NOON = Date.parse('2026-11-18T11:00:00+05:30');
const NIGHT = Date.parse('2026-11-18T21:00:00+05:30');
const lead = (id, extra = {}) => ({ id, 'Full Name': `Lead ${id}`, Email: `lead${id}@example.com`, AlternateEmail: '', Position: 'Visitor Visa', References: 'Migration Leads', ...extra });
const queue = (id, extra = {}) => ({ lead_id: id, email: `lead${id}@example.com`, status: 'queued', is_new: false, queued_at: '2026-11-18T05:00:00+05:30', attempts: 0, ...extra });
const cfgOf = () => JSON.parse(db.tables.app_settings.find(r => r.key === 'auto_mail').value);
const row = (id) => db.tables.auto_emails.find(r => r.lead_id === id);

beforeEach(() => {
  db.sent = []; db.failNext = false;
  db.tables = { app_settings: [{ key: 'auto_mail', value: JSON.stringify({ on: true, perDay: 2, from: '09:00', to: '18:00', nextAt: 0 }) }], auto_emails: [], ats: [], task_events: [], dk_email_messages: [] };
});

describe('who may be emailed', () => {
  it('is a Migration lead with an address that is not a Sales Team lead', () => {
    expect(problemWith(lead(1))).toBe('');
    expect(problemWith(lead(1, { References: ' Sales   Team ' }))).toBe('Sales Team lead');
    for (const References of ['Marketing Leads', 'Scania Leads', 'Toyota Leads', 'Orbit AU Website']) expect(problemWith(lead(1, { References }))).toBe('Marketing lead');
    expect(problemWith(lead(1, { Email: 'not an email' }))).toBe('No valid email address');
    expect(problemWith(lead(1, { Email: '', AlternateEmail: 'alt@example.com' }))).toBe('');
    expect(problemWith(undefined)).toMatch('not in the ATS');
  });
  it('knows the sending hours (India time)', () => {
    const cfg = { from: '09:00', to: '18:00' };
    expect(inWindow(cfg, NOON)).toBe(true);
    expect(inWindow(cfg, NIGHT)).toBe(false);
    expect(inWindow(cfg, Date.parse('2026-11-18T08:59:00+05:30'))).toBe(false);
    expect(inWindow(cfg, Date.parse('2026-11-18T17:59:00+05:30'))).toBe(true);
    expect(inWindow(cfg, Date.parse('2026-11-18T18:00:00+05:30'))).toBe(false);
  });
});

describe('tick', () => {
  it('does nothing while it is off or not set up', async () => {
    db.tables.app_settings = [];
    expect(await tick(NOON)).toEqual({ status: 'off' });
    db.tables.app_settings = [{ key: 'auto_mail', value: JSON.stringify({ on: false }) }];
    expect(await tick(NOON)).toEqual({ status: 'off' });
  });

  it('sends the email of the lead\'s Position from the sales drafts, logs it, and sets the next send 1 to 2 minutes away', async () => {
    db.tables.ats = [lead(7, { Position: 'AHPRA Registered Nurse' })];
    db.tables.auto_emails = [queue(7)];
    const out = await tick(NOON, () => 0.5);
    expect(out).toMatchObject({ status: 'sent', leadId: 7, nextInSeconds: 90 });
    expect(db.sent).toHaveLength(1);
    expect(db.sent[0].to).toBe('lead7@example.com');
    expect(db.sent[0].subject).toBe('One question about your Australian healthcare career plans');
    expect(row(7)).toMatchObject({ status: 'sent', template_id: 'health', position: 'AHPRA Registered Nurse', reference: 'Migration Leads', message_id: '<m1@orbit>' });
    expect(db.tables.task_events[0]).toMatchObject({ lead_id: 7, person: 'Auto', kind: 'emailed' });
    expect(db.tables.dk_email_messages[0]).toMatchObject({ folder: 'sent', direction: 'outbound', recipient_email: 'lead7@example.com' });
    expect(cfgOf().nextAt).toBe(NOON + 90_000);
    // a second tick inside the gap only says how long to wait
    expect(await tick(NOON + 20_000)).toEqual({ status: 'wait', waitSeconds: 70 });
    expect(db.sent).toHaveLength(1);
  });

  it('keeps every gap between 1 and 2 minutes', async () => {
    db.tables.ats = [lead(1)]; db.tables.auto_emails = [queue(1)];
    await tick(NOON, () => 0); expect(cfgOf().nextAt - NOON).toBe(60_000);
    db.tables.ats.push(lead(2)); db.tables.auto_emails.push(queue(2));
    await tick(NOON + 60_000, () => 0.9999999); expect(cfgOf().nextAt - (NOON + 60_000)).toBe(120_000);
  });

  it('sends a new lead at once, at any hour, before the backlog', async () => {
    db.tables.ats = [lead(1), lead(2)];
    db.tables.auto_emails = [queue(1), queue(2, { is_new: true })];
    expect(await tick(NIGHT)).toMatchObject({ status: 'sent', leadId: 2 });
  });

  it('sends the backlog newest first, only inside the sending hours, and stops at the daily limit', async () => {
    db.tables.ats = [lead(1), lead(2), lead(3)];
    db.tables.auto_emails = [queue(1), queue(2), queue(3)];
    expect(await tick(NIGHT)).toEqual({ status: 'idle' });
    expect(await tick(NOON)).toMatchObject({ status: 'sent', leadId: 3 });
    expect(await tick(NOON + 200_000)).toMatchObject({ status: 'sent', leadId: 2 });
    expect(await tick(NOON + 400_000)).toEqual({ status: 'idle' }); // perDay is 2
    expect(row(1).status).toBe('queued');
  });

  it('skips a lead that is no longer eligible or was emailed by the sales team, without using up the gap', async () => {
    db.tables.ats = [lead(1), lead(2, { References: 'Sales Team' }), lead(3), lead(4, { Email: 'same@example.com' })];
    db.tables.auto_emails = [queue(1), queue(2), queue(3), queue(4)];
    db.tables.task_events = [{ lead_id: 3, person: 'Harry', kind: 'emailed', detail: JSON.stringify({ to: 'lead3@example.com' }) }, { lead_id: 99, person: 'Harry', kind: 'emailed', detail: JSON.stringify({ to: 'same@example.com' }) }];
    const out = await tick(NOON);
    expect(row(4)).toMatchObject({ status: 'skipped', error: 'The sales team already emailed this person' });
    expect(row(3)).toMatchObject({ status: 'skipped' });
    expect(row(2)).toMatchObject({ status: 'skipped', error: 'Sales Team lead' });
    expect(out).toMatchObject({ status: 'sent', leadId: 1 });
  });

  it('marks a failed send as failed, never retries it by itself, and retries it on request', async () => {
    db.tables.ats = [lead(1)]; db.tables.auto_emails = [queue(1)];
    db.failNext = true;
    expect(await tick(NOON)).toMatchObject({ status: 'failed', leadId: 1 });
    expect(row(1)).toMatchObject({ status: 'failed', error: 'The mail server did not accept the email.' });
    expect(await tick(NOON + 200_000)).toEqual({ status: 'idle' });
    expect(await retryFailed()).toEqual({ retried: 1 });
    expect(row(1).status).toBe('queued');
    expect(await tick(NOON + 400_000)).toMatchObject({ status: 'sent' });
  });

  it('never sends the same lead twice when two runs meet', async () => {
    db.tables.ats = [lead(1)]; db.tables.auto_emails = [queue(1, { status: 'sending' })]; // the other run already took it
    expect(await tick(NOON)).toEqual({ status: 'idle' });
    expect(db.sent).toHaveLength(0);
  });

  it('marks a send that never finished as failed (it may have gone out) and does not retry it', async () => {
    db.tables.auto_emails = [queue(1, { status: 'sending', at: '2026-11-18T10:00:00+05:30' })];
    await tick(NOON);
    expect(row(1)).toMatchObject({ status: 'failed', error: expect.stringMatching(/^Interrupted/) });
    expect(await retryFailed()).toEqual({ retried: 0 });
  });
});

describe('switch and numbers', () => {
  it('switches on and off, and refuses when it was never set up', async () => {
    expect(await setOn(false)).toEqual({ on: false });
    expect(cfgOf()).toMatchObject({ on: false, perDay: 2 });
    db.tables.app_settings = [];
    await expect(setOn(true)).rejects.toThrow('not set up');
  });

  it('counts what is waiting and what was sent in the picked days', async () => {
    db.tables.ats = [lead(1), lead(2)];
    db.tables.auto_emails = [
      queue(1, { status: 'sent', at: '2026-11-18T10:00:00+05:30', template_id: 'visitor', position: 'Visitor Visa', reference: 'Migration Leads' }),
      queue(2, { status: 'failed', at: '2026-11-18T10:05:00+05:30', error: 'x' }),
      queue(3, { is_new: true }), queue(4), queue(5)
    ];
    const s = await stats({ from: '2026-11-18', to: '2026-11-18' }, NOON);
    expect(s.totals).toMatchObject({ sentToday: 1, sentInRange: 1, failedInRange: 1, queuedNew: 1, queuedBacklog: 2, failed: 1 });
    expect(s.daily).toEqual([{ day: '2026-11-18', sent: 1, failed: 1 }]);
    expect(s.byPosition).toEqual([{ name: 'Visitor Visa', count: 1 }]);
    expect(s.recent[0]).toMatchObject({ name: 'Lead 2', status: 'failed' });
    expect(s.config).toMatchObject({ on: true, perDay: 2, from: '09:00', to: '18:00' });
  });
});

describe('incoming mail', () => {
  const sentMail = (id, extra = {}) => ({ thread_id: `auto-${id}`, direction: 'outbound', folder: 'sent', message_id: `<sent${id}@orbit>`, ...extra });
  const incoming = (extra = {}) => ({ from: 'Rosa <lead7@example.com>', fromName: 'Rosa', to: 'migrationassistant12@orbitsi.com', subject: 'Re: One question', text: 'Yes, please call me tomorrow.', messageId: '<r1@example.com>', inReplyTo: '<sent7@orbit>', date: '2026-11-18T06:00:00Z', ...extra });

  it('sorts delivery failures, automatic replies, stops, noes, interest and plain replies', () => {
    expect(classifyInbound({ from: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>', subject: 'Delivery Status Notification (Failure)' })).toMatchObject({ folder: 'bounced', cls: 'Bounced' });
    expect(classifyInbound({ from: 'a@b.co', subject: 'Automatic reply: One question' })).toMatchObject({ folder: 'auto_reply', cls: 'Auto Reply' });
    expect(classifyInbound({ from: 'a@b.co', subject: 'Re: x', autoSubmitted: 'auto-replied' })).toMatchObject({ folder: 'auto_reply' });
    expect(classifyInbound({ from: 'a@b.co', subject: 'Re: x', autoSubmitted: 'no', text: 'Please remove me from your list' })).toMatchObject({ folder: 'inbox', cls: 'Do Not Contact' });
    expect(classifyInbound({ from: 'a@b.co', subject: 'Re: x', text: 'Thanks but I am not interested' })).toMatchObject({ cls: 'Cold' });
    expect(classifyInbound({ from: 'a@b.co', subject: 'Re: x', text: 'Yes, please call me' })).toMatchObject({ cls: 'Hot' });
    expect(classifyInbound({ from: 'a@b.co', subject: 'Re: x', text: 'I completed my studies last year.' })).toMatchObject({ cls: 'Warm' });
  });

  it('only reads what the person wrote, not the quoted email below it', () => {
    const quoted = 'I completed my studies.\n\nOn Wed, 18 Nov 2026 at 7:30 AM Orbit <migrationassistant12@orbitsi.com> wrote:\n> Are you interested in a visa?\n> Please call us';
    expect(classifyInbound({ from: 'a@b.co', subject: 'Re: x', text: quoted }).cls).toBe('Warm');
  });

  it('stores a reply in the mailbox Inbox on the thread of the email it answers, found by In-Reply-To', async () => {
    db.tables.dk_email_messages = [sentMail(7)];
    db.tables.ats = [lead(7)];
    expect(await recordInbound(incoming())).toMatchObject({ status: 'stored', folder: 'inbox', cls: 'Hot', leadId: 7 });
    const stored = db.tables.dk_email_messages.find(r => r.direction === 'inbound');
    expect(stored).toMatchObject({ thread_id: 'auto-7', folder: 'inbox', lead_class: 'Hot', sender_email: 'lead7@example.com', contact_name: 'Lead 7', message_id: '<r1@example.com>', is_read: false });
  });

  it('finds the lead by the sender address when the mail does not say what it answers', async () => {
    db.tables.auto_emails = [queue(7, { status: 'sent', at: '2026-11-18T10:00:00+05:30' })];
    expect(await recordInbound(incoming({ inReplyTo: '' }))).toMatchObject({ leadId: 7 });
  });

  it('matches a bounce by the address that failed, and marks the email as bounced', async () => {
    db.tables.auto_emails = [queue(7, { status: 'sent', at: '2026-11-18T10:00:00+05:30' })];
    const out = await recordInbound(incoming({ from: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>', subject: 'Delivery Status Notification (Failure)', text: 'Your message was not delivered to lead7@example.com because the address could not be found.', inReplyTo: '' }));
    expect(out).toMatchObject({ folder: 'bounced', leadId: 7 });
    expect(db.tables.dk_email_messages[0]).toMatchObject({ folder: 'bounced', lead_class: 'Bounced', thread_id: 'auto-7' });
    expect(row(7).error).toBe('Bounced');
  });

  it('keeps mail that answers nothing we sent, never stores a message twice, and finds the lead of a sales team email too', async () => {
    expect(await recordInbound(incoming({ from: 'Someone <x@elsewhere.com>', inReplyTo: '' }))).toMatchObject({ status: 'stored', leadId: null });
    expect(db.tables.dk_email_messages[0].thread_id).toBe('<r1@example.com>');
    expect(await recordInbound(incoming())).toEqual({ status: 'duplicate' });
    expect(db.tables.dk_email_messages.filter(r => r.direction === 'inbound')).toHaveLength(1);
    db.tables.dk_email_messages.push({ thread_id: 'sales-12', direction: 'outbound', folder: 'sent', message_id: '<salesmail@orbit>' });
    expect(await recordInbound(incoming({ messageId: '<r2@example.com>', inReplyTo: '<salesmail@orbit>' }))).toMatchObject({ leadId: 12 });
  });

  it('links a reply to the sales team\'s own email by the address it was sent to, whatever the letter case', async () => {
    db.tables.dk_email_messages = [{ thread_id: 'sales-12', direction: 'outbound', folder: 'sent', message_id: '<old@orbit>', recipient_email: 'Rosa@Example.com' }];
    db.tables.ats = [lead(12, { 'Full Name': 'Rosa' })];
    const out = await recordInbound(incoming({ from: 'Rosa <rosa@example.com>', inReplyTo: '' }));
    expect(out).toMatchObject({ leadId: 12 });
    expect(db.tables.dk_email_messages.find(r => r.direction === 'inbound').thread_id).toBe('sales-12');
  });

  it('counts replies, bounces and automatic replies in the numbers', async () => {
    db.tables.ats = [lead(7), lead(8)];
    db.tables.auto_emails = [queue(7, { status: 'sent', at: '2026-11-18T10:00:00+05:30' }), queue(8, { status: 'sent', at: '2026-11-18T10:01:00+05:30' })];
    db.tables.dk_email_messages = [
      { thread_id: 'auto-7', direction: 'inbound', folder: 'inbox', lead_class: 'Hot', sender_email: 'lead7@example.com', subject: 'Re: x', body_text: 'Yes please call', date: '2026-11-18T12:00:00+05:30' },
      { thread_id: 'auto-8', direction: 'inbound', folder: 'bounced', lead_class: 'Bounced', sender_email: 'mailer-daemon@x.com', subject: 'Undelivered', body_text: '', date: '2026-11-18T12:01:00+05:30' },
      { thread_id: 'auto-8', direction: 'inbound', folder: 'auto_reply', lead_class: 'Auto Reply', sender_email: 'lead8@example.com', subject: 'Out of office', body_text: '', date: '2026-11-18T12:02:00+05:30' },
      { thread_id: '<other@x>', direction: 'inbound', folder: 'inbox', lead_class: 'Warm', sender_email: 'x@y.com', subject: 'Hello', body_text: 'hi', date: '2026-11-18T12:03:00+05:30' }
    ];
    const s = await stats({ from: '2026-11-18', to: '2026-11-18' }, NOON);
    expect(s.replies).toMatchObject({ people: 1, messages: 1, bounced: 1, automatic: 1, otherInbound: 1, byClass: [{ name: 'Hot', count: 1 }] });
    expect(s.replies.latest.find(r => r.folder === 'inbox')).toMatchObject({ lead_id: 7, name: 'Lead 7', cls: 'Hot', snippet: 'Yes please call' });
  });
});

describe('the pages of the dashboard', () => {
  it('lists the people emailed with their name, what happened and whether they wrote back, and counts each status', async () => {
    db.tables.ats = [lead(1), lead(2), lead(3)];
    db.tables.auto_emails = [queue(1, { status: 'sent', at: '2026-11-18T10:00:00+05:30', template_id: 'visitor' }), queue(2), queue(3, { status: 'failed', error: 'x', at: '2026-11-18T10:05:00+05:30' })];
    db.tables.dk_email_messages = [{ thread_id: 'auto-1', direction: 'inbound', folder: 'inbox', lead_class: 'Hot', date: '2026-11-18T11:00:00+05:30' }];
    const all = await contacts({});
    expect(all.counts).toEqual({ all: 3, sent: 1, queued: 1, failed: 1, skipped: 0 });
    expect(all.rows.find(r => r.lead_id === 1)).toMatchObject({ name: 'Lead 1', status: 'sent', reply: { cls: 'Hot', folder: 'inbox' } });
    expect(all.rows.find(r => r.lead_id === 2).reply).toBeNull();
    expect((await contacts({ status: 'failed' })).rows.map(r => r.lead_id)).toEqual([3]);
    expect((await contacts({ q: 'lead 2' })).rows.map(r => r.lead_id)).toEqual([2]);
  });

  it('keeps the drafts of the sales team and refuses a broken list', async () => {
    expect((await readTemplates()).templates.length).toBeGreaterThan(5); // the built-in drafts until someone saves their own
    const saved = await saveTemplates([{ id: 'visitor', name: 'Visitor visa', match: 'Visitor, 600', subject: 'Hello', body: 'Hi' }]);
    expect(saved.templates).toEqual([{ id: 'visitor', name: 'Visitor visa', match: 'visitor, 600', subject: 'Hello', body: 'Hi' }]);
    expect((await readTemplates()).templates).toHaveLength(1);
    await expect(saveTemplates([{ id: 'x', name: '', match: '', subject: 'S', body: 'B' }])).rejects.toMatchObject({ status: 400, message: expect.stringContaining('needs a name') });
  });

  it('changes the emails a day and the sending hours without touching the switch or the next send time', async () => {
    db.tables.app_settings = [{ key: 'auto_mail', value: JSON.stringify({ on: true, perDay: 325, from: '09:00', to: '18:00', nextAt: 12345 }) }];
    expect(await saveSettings({ perDay: 200, from: '10:00' })).toEqual({ perDay: 200, from: '10:00', to: '18:00' });
    expect(cfgOf()).toEqual({ on: true, perDay: 200, from: '10:00', to: '18:00', nextAt: 12345 });
    await expect(saveSettings({ from: '19:00' })).rejects.toMatchObject({ status: 400 });
    db.tables.app_settings = [];
    await expect(saveSettings({ perDay: 1 })).rejects.toMatchObject({ status: 503 });
  });
});

describe("today's numbers", () => {
  it('counts what went, what fails, what waits for today, and all time, per position', async () => {
    db.tables.app_settings = [{ key: 'auto_mail', value: JSON.stringify({ on: true, perDay: 3, from: '09:00', to: '18:00' }) }];
    db.tables.ats = [lead(5, { Position: 'Nurse' }), lead(6, { Position: 'Nurse' }), lead(7, { Position: 'Chef' }), lead(8, { Position: 'Chef' })];
    db.tables.auto_emails = [
      queue(1, { status: 'sent', at: '2026-11-18T09:30:00+05:30', position: 'Nurse' }),
      queue(2, { status: 'failed', at: '2026-11-18T09:40:00+05:30', position: 'Chef' }),
      queue(3, { status: 'sent', at: '2026-11-17T10:00:00+05:30', position: 'Nurse' }),
      queue(5), queue(6), queue(7), // backlog: newest first, the 3 a day already has 2
      queue(8, { is_new: true })
    ];
    db.tables.dk_email_messages = [
      { thread_id: 'auto-3', direction: 'inbound', folder: 'inbox', date: '2026-11-17T12:00:00+05:30' },
      { thread_id: 'auto-1', direction: 'inbound', folder: 'bounced', date: '2026-11-18T10:00:00+05:30' }
    ];
    const r = await today(NOON);
    const of = (p) => r.rows.find(x => x.position === p);
    expect(of('Nurse')).toEqual({ position: 'Nurse', sent: 1, pending: 0, failed: 1, sentAll: 2, replied: 1, bounced: 1, toSend: 2 });
    expect(of('Chef')).toEqual({ position: 'Chef', sent: 0, pending: 2, failed: 1, sentAll: 0, replied: 0, bounced: 0, toSend: 3 });
    expect(r.stillToCome).toBe(4);
    expect(r.finish).toEqual({ at: new Date(NOON + 2 * 90_000).toISOString(), left: 0 });
    const night = await today(NIGHT); // only the new lead goes after the hours
    expect(night.rows.reduce((n, x) => n + x.pending, 0)).toBe(1);
  });
});

