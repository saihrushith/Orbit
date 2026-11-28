import { describe, expect, it, vi } from 'vitest';
import { HttpError, accessProfileFor, assertSameOrigin, parseEmailList, rateLimit, requireTeamMember } from './server.js';
import sendEmail from '../send-email.js';

const fakeRes = () => {
  const res = { statusCode: 200, headers: {}, body: null };
  res.status = code => { res.statusCode = code; return res; };
  res.json = body => { res.body = body; return res; };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  return res;
};

describe('parseEmailList', () => {
  it('accepts valid addresses', () => {
    expect(parseEmailList('a@b.com, c@d.org', 5)).toEqual(['a@b.com', 'c@d.org']);
  });

  it('rejects header-injection attempts and too many recipients', () => {
    expect(() => parseEmailList('a@b.com\r\nBcc: x@y.com', 5)).toThrow(HttpError);
    expect(() => parseEmailList('a@b.com,c@d.com', 1)).toThrow(/At most 1/);
  });
});

describe('assertSameOrigin', () => {
  it('allows same-origin and origin-less requests', () => {
    expect(() => assertSameOrigin({ headers: { host: 'app.example.com', origin: 'https://app.example.com' } })).not.toThrow();
    expect(() => assertSameOrigin({ headers: { host: 'app.example.com' } })).not.toThrow();
  });

  it('rejects other origins', () => {
    expect(() => assertSameOrigin({ headers: { host: 'app.example.com', origin: 'https://evil.example' } })).toThrow(/Origin not allowed/);
  });
});

describe('rateLimit', () => {
  it('throws once the limit is exceeded', () => {
    rateLimit('test-key', 2, 60_000);
    rateLimit('test-key', 2, 60_000);
    expect(() => rateLimit('test-key', 2, 60_000)).toThrow(/Too many requests/);
  });
});

describe('requireTeamMember', () => {
  it('rejects requests without a bearer token', async () => {
    await expect(requireTeamMember({ headers: {} }, ['admin'])).rejects.toMatchObject({ status: 401 });
  });
});

describe('POST /api/send-email', () => {
  it('refuses anonymous callers (no more open relay)', async () => {
    const res = fakeRes();
    await sendEmail({ method: 'POST', headers: {}, body: { to: 'victim@example.com', subject: 'x', text: 'y' } }, res);
    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('only accepts POST', async () => {
    const res = fakeRes();
    await sendEmail({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(405);
  });
});


it('assigns special permissions only to IDs in the server mapping', () => {
  vi.stubEnv('ORBIT_ACCESS_PROFILES', '{"Vivek":"a1","sales":"b2"}');
  try {
    expect(accessProfileFor('a1')).toBe('Vivek');
    expect(accessProfileFor('b2')).toBe('sales');
    expect(accessProfileFor('someone-else')).toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});
