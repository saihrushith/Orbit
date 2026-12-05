import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const connectionKey = mailbox => `email_worker_connection_${mailbox}`;
export const mailboxDefaults = mailbox => ({
  smtpHost: 'smtp.hostinger.com', smtpPort: mailbox === 'maria' ? 587 : 465,
  imapHost: 'imap.hostinger.com', imapPort: 993,
  smtpUser: `${mailbox}@orbitmigrationadvisory.com`, imapUser: `${mailbox}@orbitmigrationadvisory.com`
});

function encryptionKey() {
  const value = process.env.ORBIT_OUTREACH_CREDENTIAL_KEY ?? '';
  if (!/^[a-f\d]{64}$/i.test(value)) throw new Error('Mailbox credential encryption is not configured.');
  return Buffer.from(value, 'hex');
}

export function encryptPassword(password, context) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(value => value.toString('base64url')).join('.');
}

export function decryptPassword(value, context) {
  const [iv, tag, body] = value.split('.').map(part => Buffer.from(part, 'base64url'));
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(body), cipher.final()]).toString('utf8');
}

export function publicConnection(mailbox, saved = {}) {
  const defaults = mailboxDefaults(mailbox);
  return {
    ...Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, saved[key] ?? fallback])),
    smtpConfigured: Boolean(saved.smtpEncrypted), imapConfigured: Boolean(saved.imapEncrypted)
  };
}

export function updateConnection(mailbox, existing, input) {
  const { smtpHost, smtpPort, smtpUser, imapHost, imapPort, imapUser, smtpPassword, imapPassword } = input;
  const validUser = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (smtpHost !== 'smtp.hostinger.com' || ![465, 587].includes(smtpPort)
    || imapHost !== 'imap.hostinger.com' || imapPort !== 993 || !validUser(smtpUser) || !validUser(imapUser)) {
    throw new TypeError('Use the Hostinger hostnames, supported ports and full mailbox usernames.');
  }
  for (const value of [smtpPassword, imapPassword]) {
    if (typeof value !== 'string' || value.length > 1024 || value.includes('\0')) throw new TypeError('Invalid mailbox password.');
  }
  return {
    smtpHost, smtpPort, smtpUser, imapHost, imapPort, imapUser,
    smtpEncrypted: smtpPassword ? encryptPassword(smtpPassword, `${mailbox}:smtp`) : existing.smtpEncrypted,
    imapEncrypted: imapPassword ? encryptPassword(imapPassword, `${mailbox}:imap`) : existing.imapEncrypted
  };
}
