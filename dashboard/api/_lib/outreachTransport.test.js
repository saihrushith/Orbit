import { afterEach, expect, it, vi } from 'vitest';
import { fetchAts } from './atsTransport.js';
import { OUTREACH_MAILBOX } from '../../src/lib/portalAccess.js';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('keeps both outreach directories, built-in and custom tabs on the direct route even on 424', async () => {
  vi.stubEnv('ORBIT_DIRECT_DB_URL', 'https://test.invalid/db/');
  vi.stubEnv('ORBIT_DIRECT_DB_KEY', 'test-key');
  vi.stubEnv('ORBIT_ATS_WEBHOOK_KEY', 'legacy');
  const mock = vi.fn(async () => Response.json({ code: 'SHEETS_FIRST' }, { status: 424 }));
  vi.stubGlobal('fetch', mock);
  const requests = ['maria', 'sales'].flatMap(box => [
    { action: 'tables', outreach: box },
    ...[...OUTREACH_MAILBOX[box].sheets, 'el_' + box[0] + '_new'].map(table => ({ action: 'update', table }))
  ]);
  for (const request of requests) expect((await fetchAts({}, request)).status).toBe(424);
  expect(mock.mock.calls.map(([url]) => url)).toEqual(requests.map(() => 'https://test.invalid/db/outreach/ats'));
});
