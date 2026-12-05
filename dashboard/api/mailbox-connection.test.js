import { beforeEach, expect, it, vi } from 'vitest';
import handler from './_lib/mailboxConnection.js';
import { HttpError } from './_lib/errors.js';
import { callData } from './_lib/orbitData.js';
import { requireTeamMember } from './_lib/server.js';
import { decryptPassword, mailboxDefaults } from './_lib/outreachConnections.mjs';

vi.mock('./_lib/orbitData.js', () => ({ callData: vi.fn() }));
vi.mock('./_lib/server.js', async original => ({
  ...await original(),
  assertSameOrigin: vi.fn(), rateLimit: vi.fn(), requireTeamMember: vi.fn()
}));

const rows = new Map();
beforeEach(() => {
  rows.clear();
  vi.stubEnv('ORBIT_OUTREACH_CREDENTIAL_KEY', 'f1'.repeat(32));
  vi.mocked(requireTeamMember).mockResolvedValue({ member: { id: '1', role: 'admin' } });
  vi.mocked(callData).mockImplementation(async ({ request }) => {
    if (request.op === 'upsert') {
      const [row] = request.values;
      rows.set(row.key, row.value);
      return { rows: [] };
    }
    const value = rows.get(request.filters[0].value);
    return { rows: value ? [{ value }] : [] };
  });
});

async function request(body) {
  const response = { setHeader: vi.fn(), code: null, data: null,
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; }
  };
  await handler({ method: 'POST', body: { mailboxConnection: body } }, response);
  return response;
}

it('encrypts both passwords, scopes them to their connection and sends only flags to admins', async () => {
  const mailbox = 'sales';
  const connection = { ...mailboxDefaults(mailbox), smtpPassword: 'smtp-test-secret', imapPassword: 'imap-test-secret' };
  const response = await request({ action: 'save', mailbox, connection });
  expect(response.code).toBe(200);
  expect(response.data.connection).toEqual({ ...mailboxDefaults(mailbox), smtpConfigured: true, imapConfigured: true });
  const raw = rows.get('email_worker_connection_sales');
  expect(raw).not.toContain('test-secret');
  const saved = JSON.parse(raw);
  expect(decryptPassword(saved.smtpEncrypted, 'sales:smtp')).toBe(connection.smtpPassword);
  expect(decryptPassword(saved.imapEncrypted, 'sales:imap')).toBe(connection.imapPassword);
  expect(() => decryptPassword(saved.imapEncrypted, 'maria:imap')).toThrow();
  expect((await request({ action: 'read', mailbox: 'maria' })).data.connection.smtpConfigured).toBe(false);
  await request({ action: 'save', mailbox, connection: { ...connection, smtpPort: 587, smtpPassword: '', imapPassword: '' } });
  expect(JSON.parse(rows.get('email_worker_connection_sales'))).toMatchObject({ smtpPort: 587, smtpEncrypted: saved.smtpEncrypted, imapEncrypted: saved.imapEncrypted });
});

it('requires admin access and rejects hosts outside Hostinger', async () => {
  vi.mocked(requireTeamMember).mockRejectedValueOnce(new HttpError(403, 'Forbidden'));
  expect((await request({ action: 'read', mailbox: 'sales' })).code).toBe(403);
  expect(requireTeamMember).toHaveBeenCalledWith(expect.anything(), ['admin']);
  const connection = { ...mailboxDefaults('maria'), smtpHost: 'localhost', smtpPassword: 'fixture', imapPassword: '' };
  expect((await request({ action: 'save', mailbox: 'maria', connection })).code).toBe(400);
  expect(rows.size).toBe(0);
});
