import { afterEach, expect, it, vi } from 'vitest';

const { requireTeamMember, callData } = vi.hoisted(() => ({ requireTeamMember: vi.fn(), callData: vi.fn() }));
vi.mock('./_lib/server.js', async original => ({ ...await original(), requireTeamMember }));
vi.mock('./_lib/orbitData.js', () => ({ callData, getDb: vi.fn() }));
import handler, { matchLead } from './_lib/lead-status.js';

const chat = { id: '12345678-1234-1234-1234-123456789abc', phone: '61400000001', position: 'Visitor Visa', ats_references: 'Migration Leads' };
const lead = { id: 20, PhoneNumber: '+61 400 000 001', Position: 'Visitor Visa', References: 'Migration Leads', 'Full Name': 'Test lead' };

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const admin = () => requireTeamMember.mockResolvedValue({ member: { id: 'test-admin', name: 'Admin', email: 'test@example.invalid' } });
async function post(body) {
  const result = { status: 200 };
  await handler({ method: 'POST', headers: {}, body }, {
    status(code) { result.status = code; return this; },
    json(data) { result.data = data; }
  });
  return result;
}

it('matches the complete phone and uses position and source to disambiguate', () => {
  const other = { ...lead, id: 21, Position: 'Nurse' };
  expect(matchLead([other, lead], chat)).toBe(lead);
  expect(matchLead([lead, { ...lead, id: 22 }], chat)).toBeNull();
  expect(matchLead([{ ...lead, PhoneNumber: '+1640000001' }], chat)).toBeNull();
});

it('only authorizes the admin role and blocks unsupported status values', async () => {
  admin();
  expect((await post({ action: 'set', status: 'Sourced' })).status).toBe(400);
  expect(requireTeamMember.mock.calls[0][1]).toEqual(['admin']);
  expect(callData).not.toHaveBeenCalled();
});

it('lists only leads with an explicit status audit and retains prior changes', async () => {
  admin();
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'ats_edit_log') {
      expect(request.filters).toContainEqual({ col: 'column_name', op: 'eq', value: 'Lead Status' });
      return { rows: [
        { row_id: 20, new_value: 'Opportunity', at: '2026-12-01T00:30:00Z' },
        { row_id: 20, new_value: 'Lead', at: '2026-11-30T00:30:00Z' },
        { row_id: 21, new_value: null }
      ] };
    }
    expect(request.filters[0].value).toEqual([20]);
    return { rows: [lead] };
  });
  const result = await post({ action: 'list' });
  expect(result.data.rows).toHaveLength(1);
  expect(result.data.rows[0]).toMatchObject({ status: 'Opportunity', changes: [{ status: 'Opportunity' }, { status: 'Lead' }] });
});

it('reads unclassified as blank and writes only the ATS Lead Status field', async () => {
  admin();
  vi.stubEnv('ORBIT_ATS_WEBHOOK_KEY', 'test');
  let saved = false;
  callData.mockImplementation(async ({ request }) => ({
    rows: request.table === 'conversations' ? [chat] : request.table === 'ats' ? [lead] : saved ? [{ new_value: 'Qualified Lead' }] : []
  }));
  const fetch = vi.fn(async (url, request) => {
    expect(JSON.parse(request.body)).toMatchObject({ action: 'update', table: 'ats', id: 20, column: 'Lead Status', value: 'Qualified Lead', expected: '' });
    saved = true;
    return { ok: true, json: async () => ({ success: true }) };
  });
  vi.stubGlobal('fetch', fetch);
  expect((await post({ action: 'get', conversationId: chat.id })).data.status).toBe('');
  expect((await post({ action: 'set', conversationId: chat.id, status: 'Qualified Lead', previous: '' })).data.status).toBe('Qualified Lead');
  expect(fetch).toHaveBeenCalledTimes(1);
});
