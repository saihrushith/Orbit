import { beforeEach, expect, it, vi } from 'vitest';

const { requireTeamMember, callData } = vi.hoisted(() => ({ requireTeamMember: vi.fn(), callData: vi.fn() }));
vi.mock('./_lib/server.js', async original => ({ ...await original(), requireTeamMember }));
vi.mock('./_lib/orbitData.js', () => ({ callData, getDb: vi.fn() }));

import handler from './tasks.js';

const hold = { lead_id: 12, owner: '', state: 'held', pool: 'new' };
const admin = { id: 'held-test-admin', role: 'admin', name: 'Admin' };

async function post(body) {
  const result = {};
  await handler({ method: 'POST', headers: {}, body }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; }
  });
  return result;
}

beforeEach(() => {
  callData.mockReset();
  requireTeamMember.mockResolvedValue({ member: admin });
});

it('rejects both held-lead actions for staff', async () => {
  requireTeamMember.mockResolvedValue({ member: { id: 'held-test-staff', role: 'ats', name: 'Deeksha' } });
  expect((await post({ action: 'held' })).status).toBe(403);
  expect((await post({ action: 'releaseHeld', leadId: 12, to: 'Harry' })).status).toBe(403);
  expect(callData).not.toHaveBeenCalled();
});

it('releases a held lead only once and preserves the original arrival date', async () => {
  let task = { ...hold, created_at: '2026-11-30T18:01:00+05:30' };
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'work_holidays' || request.table === 'task_events') return { rows: [] };
    if (request.op === 'select') return { rows: [task] };
    expect(request.filters).toContainEqual({ col: 'state', op: 'eq', value: 'held' });
    task = { ...task, ...request.values };
    return { rows: [task] };
  });
  expect((await post({ action: 'releaseHeld', leadId: 12, to: 'Harry' })).status).toBe(200);
  expect(task).toMatchObject({ owner: 'Harry', state: 'active', created_at: '2026-11-30T18:01:00+05:30' });
  expect((await post({ action: 'releaseHeld', leadId: 12, to: 'Deeksha' })).status).toBe(409);
  expect(task.owner).toBe('Harry');
  expect(callData.mock.calls.filter(([x]) => x.request.table === 'task_events')).toHaveLength(1);
});

it('prevents releasing an ordinary existing follow-up from the hold action', async () => {
  callData.mockResolvedValue({ rows: [{ ...hold, owner: 'Deeksha', state: 'active', step: 2 }] });
  expect((await post({ action: 'releaseHeld', leadId: 12, to: 'Harry' })).status).toBe(409);
  expect(callData).toHaveBeenCalledTimes(1);
});

it('lets an admin open a lead on hold and see its number without logging call activity; staff cannot', async () => {
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'lead_tasks') return { rows: [{ ...hold, created_at: '2026-12-01T01:06:03+05:30' }] };
    if (request.table === 'ats') return { rows: [{ id: 12, 'Full Name': 'Janet', PhoneNumber: '+61412345678' }] };
    return { rows: [] };
  });
  const opened = await post({ action: 'open', leadId: 12 });
  expect(opened.status).toBe(200);
  expect(opened.payload.lead['Full Name']).toBe('Janet');
  expect((await post({ action: 'number', leadId: 12, step: 'preview' })).payload.phone).toBe('+61412345678');
  expect(callData.mock.calls.filter(([x]) => x.request.table === 'task_events' && x.request.op !== 'select')).toHaveLength(0);
  requireTeamMember.mockResolvedValue({ member: { id: 'held-test-staff', role: 'ats', name: 'Deeksha' } });
  expect((await post({ action: 'open', leadId: 12 })).status).toBe(403);
});

it('searches formatted phones and alternate emails within the signed-in agent’s leads', async () => {
  requireTeamMember.mockResolvedValue({ member: { id: 'search-staff', role: 'ats', name: 'Deeksha' } });
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'lead_tasks') {
      expect(request.filters).toContainEqual({ col: 'owner', op: 'eq', value: 'Deeksha' });
      return { rows: [{ lead_id: 12 }] };
    }
    expect(request.filters).toEqual([{ col: 'id', op: 'in', value: [12] }]);
    return { rows: [{ id: 12, PhoneNumber: '+61 (412) 345-678', AlternateEmail: 'Alt@Example.invalid' }] };
  });
  for (const query of ['0412 345 678', '+61 412-345-678', 'ALT@EXAMPLE.INVALID']) {
    expect(await post({ action: 'contactSearch', person: 'Harry', query })).toEqual({
      status: 200, payload: { success: true, ids: [12] }
    });
  }
});

it('allows only admins to route bulk assignments, including to the current owner', async () => {
  const request = { action: 'assignMany', leadIds: [12], to: 'Deeksha', tab: 'followups' };
  requireTeamMember.mockResolvedValue({ member: { id: 'assign-staff', role: 'ats', name: 'Deeksha' } });
  expect((await post(request)).status).toBe(403);
  expect(callData).not.toHaveBeenCalled();
  requireTeamMember.mockResolvedValue({ member: admin });
  callData.mockImplementation(async ({ request: query }) => {
    if (query.table === 'work_holidays') return { rows: [] };
    if (query.table === 'lead_tasks' && query.op === 'select') return { rows: [{ lead_id: 12, owner: 'Deeksha', pool: 'new', state: 'active', step: 2 }] };
    if (query.table === 'lead_tasks' && query.op === 'update') {
      expect(query.values).toMatchObject({ owner: 'Deeksha', state: 'active', step: 2 });
      expect(query.filters).toContainEqual({ col: 'owner', op: 'eq', value: 'Deeksha' });
      return { rows: [{ lead_id: 12 }] };
    }
    if (query.table === 'task_events') expect(JSON.parse(query.values[0].detail).tab).toBe('followups');
    return { rows: [] };
  });
  expect((await post(request)).payload).toMatchObject({ success: true, moved: 1, skipped: 0 });
});
