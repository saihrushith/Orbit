import { beforeEach, expect, it, vi } from 'vitest';
import handleCrm from './_lib/crm.js';
import { callData } from './_lib/orbitData.js';
import { HttpError, requireTeamMember } from './_lib/server.js';

vi.mock('./_lib/orbitData.js', () => ({ callData: vi.fn() }));
vi.mock('./_lib/server.js', async importOriginal => ({
  ...await importOriginal(), requireTeamMember: vi.fn()
}));

function reply() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn() };
}

const change = { action: 'crm', operation: 'save', rowId: 42, stage: 'lost', reason: '  Declined after a call  ', revision: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireTeamMember).mockResolvedValue({ member: { id: 'admin', name: 'Admin' } });
  vi.mocked(callData).mockImplementation(async ({ request }) => ({ rows: request.table === 'ats' ? [{ id: 42 }] : request.op === 'select' ? [] : [{ ok: 1 }] }));
});

it('requires an administrator before accessing CRM data', async () => {
  vi.mocked(requireTeamMember).mockRejectedValueOnce(new HttpError(403, 'Access denied.'));
  const res = reply();
  await handleCrm({ method: 'POST', headers: {}, body: { operation: 'list' } }, res);
  expect(requireTeamMember).toHaveBeenCalledWith(expect.anything(), ['admin']);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(callData).not.toHaveBeenCalled();
});

it('requires a reason and saves the stage and audit entry together', async () => {
  const invalid = reply();
  await handleCrm({ method: 'POST', headers: {}, body: { ...change, reason: ' ' } }, invalid);
  expect(invalid.status).toHaveBeenCalledWith(400);
  expect(callData).toHaveBeenCalledTimes(1);
  const saved = reply();
  await handleCrm({ method: 'POST', headers: {}, body: change }, saved);
  const entry = saved.json.mock.calls[0][0].change;
  expect(entry).toMatchObject({ stage: 'lost', reason: 'Declined after a call', by: 'Admin' });
  const write = callData.mock.lastCall[0].request;
  expect(write).toMatchObject({ op: 'upsert', ignoreDuplicates: true, onConflict: 'key', values: { key: 'crm_lead:42' } });
  expect(JSON.parse(write.values.value).history).toEqual([entry]);
});

it('rejects a stale edit without writing a new stage', async () => {
  vi.mocked(callData).mockResolvedValueOnce({ rows: [{ id: 42 }] })
    .mockResolvedValueOnce({ rows: [{ key: 'crm_lead:42', value: JSON.stringify({ history: [{ stage: 'new', revision: 'another-edit' }] }) }] });
  const res = reply();
  await handleCrm({ method: 'POST', headers: {}, body: change }, res);
  expect(res.status).toHaveBeenCalledWith(409);
  expect(callData.mock.calls.every(([operation]) => operation.request.op === 'select')).toBe(true);
});
