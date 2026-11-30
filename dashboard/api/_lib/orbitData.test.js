import { afterEach, expect, it, vi } from 'vitest';
import { callData } from './orbitData.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('retries a database select once after a transport failure', async () => {
  vi.stubEnv('ORBIT_DATA_WEBHOOK_KEY', 'test-key');
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce({
    json: async () => ({ success: true, data: { rows: [] } })
  });
  vi.stubGlobal('fetch', fetch);

  await expect(callData({ op: 'query', request: { op: 'select', table: 'lead_tasks' } })).resolves.toEqual({ rows: [] });
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('does not retry a write when the connection fails', async () => {
  vi.stubEnv('ORBIT_DATA_WEBHOOK_KEY', 'test-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
  vi.stubGlobal('fetch', fetch);

  await expect(callData({ op: 'query', request: { op: 'update', table: 'lead_tasks' } })).rejects.toMatchObject({ status: 502 });
  expect(fetch).toHaveBeenCalledTimes(1);
});
