import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import handler from './send-email.js';
import { requireTeamMember } from './_lib/server.js';

vi.mock('./_lib/server.js', async original => ({
  ...await original(),
  assertSameOrigin: vi.fn(), rateLimit: vi.fn(), requireTeamMember: vi.fn()
}));

beforeEach(() => {
  vi.stubEnv('ORBIT_MAIL_WORKER_SALES_URL', 'https://worker.example.test/sales/');
  vi.stubEnv('ORBIT_MAIL_WORKER_SALES_KEY', 'k'.repeat(32));
  vi.stubEnv('ORBIT_MAIL_MONITOR_SALES_URL', '');
  vi.mocked(requireTeamMember).mockResolvedValue({ member: { id: 7, role: 'admin', name: 'Sai' } });
});
afterEach(() => vi.unstubAllGlobals());

async function request(body) {
  const response = { setHeader: vi.fn(), code: null, data: null,
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; }
  };
  await handler({ method: 'POST', body }, response);
  return response;
}

it('passes a queue request to the worker with the signed-in person as the actor', async () => {
  const fetched = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, queued: 1 }) }));
  vi.stubGlobal('fetch', fetched);
  const response = await request({ mailbox: 'sales', action: 'customQueue', jobId: 'a', items: [], actor: 'someone else' });
  expect(response.data).toEqual({ success: true, queued: 1 });
  const [url, options] = fetched.mock.calls[0];
  expect(String(url)).toBe('https://worker.example.test/sales/custom/queue');
  expect(JSON.parse(options.body)).toEqual({ jobId: 'a', items: [], actor: '7', actorName: 'Sai' });
});

it('says the server needs updating when the worker has no custom routes, and refuses other mailboxes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
  const old = await request({ mailbox: 'sales', action: 'customJobs' });
  expect(old.code).toBe(503);
  expect(old.data.error).toContain('Update the mail worker');
  expect((await request({ mailbox: 'deeksha', action: 'customJobs' })).code).toBe(400);
});

it('never retries Sales through a webhook when the mail worker is missing', async () => {
  vi.stubEnv('ORBIT_MAIL_WORKER_SALES_URL', '');
  vi.stubGlobal('fetch', vi.fn());
  const result = await request({ mailbox: 'sales', to: 'someone@example.com', subject: 'test', text: 'test' });
  expect(result.code).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
