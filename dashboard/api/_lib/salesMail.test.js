import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SMTP, decryptSecret, encryptSecret, parseSmtp, publicSmtp } from './salesMail.js';

describe('the saved mailbox password', () => {
  const before = process.env.ORBIT_ATS_WEBHOOK_KEY;
  beforeEach(() => { process.env.ORBIT_ATS_WEBHOOK_KEY = 'test-key-for-unit-tests'; });
  afterEach(() => { if (before === undefined) delete process.env.ORBIT_ATS_WEBHOOK_KEY; else process.env.ORBIT_ATS_WEBHOOK_KEY = before; });

  it('is stored encrypted and reads back', () => {
    const blob = encryptSecret('p@ss/w0rd~');
    expect(blob).not.toContain('p@ss');
    expect(blob.startsWith('v1:')).toBe(true);
    expect(decryptSecret(blob)).toBe('p@ss/w0rd~');
    expect(encryptSecret('p@ss/w0rd~')).not.toBe(blob); // a fresh iv each time
  });
  it('refuses a damaged or foreign value', () => {
    expect(() => decryptSecret('')).toThrow('cannot be read');
    expect(() => decryptSecret('v1:abc:def:ghi')).toThrow('cannot be read');
    const blob = encryptSecret('secret');
    process.env.ORBIT_ATS_WEBHOOK_KEY = 'another-key';
    expect(() => decryptSecret(blob)).toThrow('cannot be read');
  });
  it('is never part of what the settings screen receives', () => {
    const smtp = parseSmtp(JSON.stringify({ passEnc: encryptSecret('secret'), user: 'a@orbitsi.com' }));
    const shown = publicSmtp(smtp);
    expect(shown).toEqual({ host: DEFAULT_SMTP.host, port: 465, user: 'a@orbitsi.com', fromName: DEFAULT_SMTP.fromName, hasPassword: true });
    expect(JSON.stringify(shown)).not.toContain('passEnc');
  });
  it('starts from the defaults when nothing is saved or the text is damaged', () => {
    expect(parseSmtp(null)).toEqual(DEFAULT_SMTP);
    expect(parseSmtp('{broken')).toEqual(DEFAULT_SMTP);
    expect(publicSmtp(parseSmtp(null)).hasPassword).toBe(false);
  });
});
