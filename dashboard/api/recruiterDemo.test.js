import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import handler from './ats.js';
import { callData } from './_lib/orbitData.js';

vi.mock('./_lib/orbitData.js', async importOriginal => ({
  ...await importOriginal(), callData: vi.fn()
}));

const password = 'test-only-password';
const digest = createHash('sha256').update(password).digest('hex');

function request(body, headers = {}) {
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  return Promise.resolve(handler({ method: 'POST', body, headers: { host: 'example.com', ...headers } }, res)).then(() => res);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('serves fictional rows without a staff session or database access', async () => {
  vi.stubEnv('ORBIT_RECRUITER_DEMO_SHA256', digest);
  const res = await request({ action: 'recruiterDemo', username: 'recruiter', password });
  expect(res.status).toHaveBeenCalledWith(200);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  const [result] = res.json.mock.lastCall;
  expect(Object.keys(result)).toEqual(['rows']);
  expect(result.rows).toHaveLength(30);
  expect(result.rows.every(lead => lead.email.endsWith('@example.com'))).toBe(true);
  const crm = await request({ action: 'crm', operation: 'list', username: 'recruiter', password });
  expect(crm.status).toHaveBeenCalledWith(401);
  expect(callData).not.toHaveBeenCalled();
});

it('rejects an incorrect password, unconfigured deployment and foreign origin', async () => {
  vi.stubEnv('ORBIT_RECRUITER_DEMO_SHA256', digest);
  const valid = { action: 'recruiterDemo', username: 'recruiter', password };
  const incorrect = await request({ ...valid, password: 'wrong' });
  expect(incorrect.status).toHaveBeenCalledWith(401);
  const foreign = await request(valid, { origin: 'https://foreign.example' });
  expect(foreign.status).toHaveBeenCalledWith(403);
  vi.stubEnv('ORBIT_RECRUITER_DEMO_SHA256', '');
  const unconfigured = await request(valid);
  expect(unconfigured.status).toHaveBeenCalledWith(401);
  expect(callData).not.toHaveBeenCalled();
});
