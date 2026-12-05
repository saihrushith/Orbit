import nodemailer from 'nodemailer';
import { callData } from './orbitData.js';
import { connectionKey, decryptPassword } from './outreachConnections.mjs';
import { HttpError } from './errors.js';

export async function loadMariaSmtp({ requireSaved = false } = {}) {
  const data = await callData({ op: 'query', request: {
    op: 'select', table: 'app_settings', columns: 'value',
    filters: [{ col: 'key', op: 'eq', value: connectionKey('maria') }], limit: 1
  } });
  const saved = JSON.parse(data?.rows?.[0]?.value ?? '{}');
  const user = saved.smtpEncrypted ? saved.smtpUser : process.env.HOSTINGER_SMTP_USER || 'maria@orbitmigrationadvisory.com';
  const password = saved.smtpEncrypted ? decryptPassword(saved.smtpEncrypted, 'maria:smtp')
    : requireSaved ? '' : process.env.HOSTINGER_SMTP_PASSWORD || process.env.MARIA_EMAIL_PASSWORD;
  if (!password) throw new HttpError(503, 'Save Maria’s SMTP password under Mailbox connection.');
  const port = saved.smtpEncrypted ? saved.smtpPort : Number(process.env.HOSTINGER_SMTP_PORT || 465);
  return {
    user, transport: nodemailer.createTransport({
      host: saved.smtpEncrypted ? saved.smtpHost : process.env.HOSTINGER_SMTP_HOST || 'smtp.hostinger.com',
      port, secure: port === 465, requireTLS: port !== 465,
      auth: { user, pass: password }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
    })
  };
}

export function mariaSmtpError(error) {
  if (error.code === 'EAUTH' || error.responseCode === 535) return 'Hostinger rejected Maria’s SMTP login (535). Update the SMTP password in Mailbox connection and test it again.';
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET'].includes(error.code)) return 'The connection to Maria’s SMTP server failed. Check the port in Mailbox connection and test again.';
  return 'Maria’s mail server could not confirm delivery. Check Sent before retrying.';
}
