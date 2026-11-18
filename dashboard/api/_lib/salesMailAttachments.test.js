import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => []);
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: async (m) => { sent.push(m); return { messageId: '<m1@orbit>' }; }, close: () => {} }) } }));

const { encryptSecret, sendSalesMail } = await import('./salesMail.js');

describe('sending with files', () => {
  const before = process.env.ORBIT_ATS_WEBHOOK_KEY;
  beforeEach(() => { process.env.ORBIT_ATS_WEBHOOK_KEY = 'test-key-for-unit-tests'; sent.length = 0; });
  afterEach(() => { if (before === undefined) delete process.env.ORBIT_ATS_WEBHOOK_KEY; else process.env.ORBIT_ATS_WEBHOOK_KEY = before; });

  it('hands the files, cc and reply reference to the mailbox login', async () => {
    const smtp = { host: 'mail.orbitsi.com', port: 465, user: 'a@orbitsi.com', fromName: 'Orbit', passEnc: encryptSecret('pw') };
    const attachments = [{ filename: 'offer.pdf', contentType: 'application/pdf', content: Buffer.from('x') }];
    const out = await sendSalesMail(smtp, { to: ['lead@example.com'], cc: ['boss@example.com'], subject: 'Hi', html: '<p>Hi</p>', text: 'Hi', inReplyTo: '<r@x>', attachments });
    expect(out).toEqual({ messageId: '<m1@orbit>', via: 'dashboard' });
    expect(sent[0]).toMatchObject({ to: ['lead@example.com'], cc: ['boss@example.com'], inReplyTo: '<r@x>', references: '<r@x>', attachments });
  });

  it('sends no empty attachment or cc fields', async () => {
    const smtp = { host: 'mail.orbitsi.com', port: 465, user: 'a@orbitsi.com', fromName: 'Orbit', passEnc: encryptSecret('pw') };
    await sendSalesMail(smtp, { to: 'lead@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi', attachments: [], cc: [] });
    expect(sent[0].attachments).toBeUndefined();
    expect(sent[0].cc).toBeUndefined();
  });

  it('says files need the saved mailbox password instead of dropping them when only the n8n fallback is available', async () => {
    const smtp = { host: 'mail.orbitsi.com', port: 465, user: 'a@orbitsi.com', fromName: 'Orbit' };
    await expect(sendSalesMail(smtp, { to: 'lead@example.com', subject: 'Hi', html: '', text: 'Hi', attachments: [{ filename: 'a.pdf', contentType: 'application/pdf', content: Buffer.from('x') }] })).rejects.toThrow('mailbox password is saved');
  });
});
