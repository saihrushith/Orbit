import { afterEach, expect, it, vi } from 'vitest';

const { requireTeamMember, callData } = vi.hoisted(() => ({ requireTeamMember: vi.fn(), callData: vi.fn() }));
vi.mock('./_lib/server.js', async original => ({ ...await original(), requireTeamMember }));
vi.mock('./_lib/orbitData.js', () => ({ callData, getDb: vi.fn() }));
import handler, { matchLead } from './_lib/lead-status.js';
import { queueRange, taskQueues } from '../src/lib/taskQueues.js';
import { salesDayOf } from '../src/lib/taskRules.js';

const chat = { id: '12345678-1234-1234-1234-123456789abc', phone: '61400000001', position: 'Visitor Visa', ats_references: 'Migration Leads' };
const lead = { id: 20, PhoneNumber: '+61 400 000 001', Position: 'Visitor Visa', References: 'Migration Leads', 'Full Name': 'Test lead' };

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const admin = () => requireTeamMember.mockResolvedValue({ member: { id: 'test-admin', role: 'admin', name: 'Admin', email: 'test@example.invalid' } });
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
        { row_id: 20, new_value: 'Not Qualified', at: '2026-12-01T00:30:00Z' },
        { row_id: 20, new_value: 'Lead', at: '2026-11-30T00:30:00Z' },
        { row_id: 21, new_value: null }
      ] };
    }
    expect(request.filters[0].value).toEqual([20]);
    return { rows: [lead] };
  });
  const result = await post({ action: 'list' });
  expect(result.data.rows).toHaveLength(1);
  expect(result.data.rows[0]).toMatchObject({ status: 'Not Qualified', changes: [{ status: 'Not Qualified' }, { status: 'Lead' }] });
});

it('reads unclassified as blank and saves Not Qualified to the ATS Lead Status field', async () => {
  admin();
  vi.stubEnv('ORBIT_ATS_WEBHOOK_KEY', 'test');
  let saved = false;
  callData.mockImplementation(async ({ request }) => ({
    rows: request.table === 'conversations' ? [chat] : request.table === 'ats' ? [lead] : saved ? [{ new_value: 'Not Qualified' }] : []
  }));
  const fetch = vi.fn(async (url, request) => {
    expect(JSON.parse(request.body)).toMatchObject({ action: 'update', table: 'ats', id: 20, column: 'Lead Status', value: 'Not Qualified', expected: '' });
    saved = true;
    return { ok: true, json: async () => ({ success: true }) };
  });
  vi.stubGlobal('fetch', fetch);
  expect((await post({ action: 'get', conversationId: chat.id })).data.status).toBe('');
  expect((await post({ action: 'set', conversationId: chat.id, status: 'Not Qualified', previous: '' })).data.status).toBe('Not Qualified');
  expect((await post({ action: 'get', conversationId: chat.id })).data.status).toBe('Not Qualified');
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('returns the classified lead profile, saved follow-up notes, and only its linked chat', async () => {
  admin();
  const other = { ...lead, id: 21, Position: 'Nurse' };
  const notes = { first_contact: 'Asked about requirements', followup1: 'Requested a callback' };
  const linked = { ...chat, qualification: 'Bachelor degree' };
  const unrelated = { ...chat, id: 'another-chat', position: 'Nurse' };
  callData.mockImplementation(async ({ request }) => {
    const rows = {
      ats: request.filters[0].col === 'id' ? [lead] : [other, lead],
      ats_edit_log: [{ new_value: 'Qualified Lead' }],
      lead_tasks: [{ owner: 'Deeksha' }],
      lead_followups: [notes],
      conversations: [unrelated, linked],
      messages: [{ id: 42, conversation_id: linked.id, body: 'Can you call me tomorrow?' }]
    };
    if (request.table === 'messages') expect(request.filters).toEqual([{ col: 'conversation_id', op: 'in', value: [linked.id] }]);
    return { rows: rows[request.table] };
  });
  const result = await post({ action: 'profile', rowId: 20 });
  expect(result.data).toMatchObject({ lead, notes, chat: linked, status: 'Qualified Lead', task: { owner: 'Deeksha' } });
  expect((await post({ action: 'history', rowId: 20, section: 'chat' })).data.rows[0].body).toBe('Can you call me tomorrow?');
});

it('blocks unclassified profiles and reads tracked calls only for the same full phone number', async () => {
  admin();
  callData.mockImplementation(async ({ request }) => ({
    rows: request.table === 'ats' ? [lead] : []
  }));
  expect((await post({ action: 'profile', rowId: 20 })).status).toBe(404);
  expect(callData.mock.calls).toHaveLength(2);
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'ats') return { rows: [lead] };
    if (request.table === 'ats_edit_log') return { rows: [{ new_value: 'Lead' }] };
    expect(request.table).toBe('track_events');
    expect(request.filters).toContainEqual({ col: 'kind', op: 'in', value: ['call', 'whatsapp_call'] });
    return { rows: [
      { id: 31, phone: '+61 400 000 001', kind: 'call' },
      { id: 32, phone: '+961400000001', kind: 'call' }
    ] };
  });
  expect((await post({ action: 'history', rowId: 20, section: 'calls' })).data.rows.map(row => row.id)).toEqual([31]);
});

it('assigns a held classified lead to Sales and preserves its arrival time', async () => {
  admin();
  const task = { lead_id: 20, owner: '', pool: 'new', state: 'held', created_at: '2026-12-01T01:04:39+05:30' };
  const queries = [];
  callData.mockImplementation(async ({ request }) => {
    queries.push(request);
    if (request.table === 'ats') return { rows: [lead] };
    if (request.table === 'ats_edit_log') return { rows: [{ new_value: 'Qualified Lead' }] };
    if (request.table === 'lead_tasks') return { rows: [request.op === 'select' ? task : { ...task, ...request.values }] };
    return { rows: [] };
  });
  const result = await post({ action: 'assign', rowId: 20, to: 'Deeksha' });
  expect(result.data.task).toMatchObject({ owner: 'Deeksha', state: 'active', created_at: task.created_at });
  expect(queries.find(q => q.op === 'update').filters).toContainEqual({ col: 'state', op: 'eq', value: 'held' });
  const events = queries.find(q => q.table === 'task_events').values;
  expect(events).toMatchObject([{ lead_id: 20, person: 'Deeksha', kind: 'assigned' }]);
  const today = salesDayOf();
  const queues = taskQueues([{ task: result.data.task, lead }], [{ ...events[0], id: 1, at: result.data.task.updated_at }], queueRange('today', today), today);
  expect(queues.assigned.map(row => row.task.lead_id)).toEqual([20]);
});

it('creates a Sales task from an unclassified chat with an existing ATS row', async () => {
  admin();
  const at = '2026-12-01T08:00:00+05:30';
  let task;
  callData.mockImplementation(async ({ request }) => {
    if (request.table === 'conversations') return { rows: [chat] };
    if (request.table === 'ats') return { rows: [lead] };
    if (request.table === 'ats_lead_events') return { rows: [{ at }] };
    if (request.table === 'lead_tasks' && request.op === 'upsert') {
      expect(request).toMatchObject({ onConflict: 'lead_id', ignoreDuplicates: true });
      task = request.values;
    }
    return { rows: request.table === 'lead_tasks' && task ? [task] : [] };
  });
  expect((await post({ action: 'assign', conversationId: chat.id, to: 'Vivek' })).data.task).toMatchObject({
    lead_id: 20, owner: 'Vivek', state: 'active', created_at: at
  });
  expect((await post({ action: 'assign', conversationId: chat.id, to: 'Vivek' })).data.already).toBe(true);
  expect(callData.mock.calls.filter(([arg]) => arg.request.table === 'task_events')).toHaveLength(1);
  expect(callData.mock.calls.some(([arg]) => arg.request.table === 'ats_edit_log')).toBe(false);
});

it('links a chat without an ATS row before assigning its first Sales task', async () => {
  admin();
  vi.stubEnv('ORBIT_ATS_WEBHOOK_KEY', 'test');
  let linked = false;
  vi.stubGlobal('fetch', vi.fn(async (_url, request) => {
    const payload = JSON.parse(request.body);
    if (payload.action === 'append') {
      expect(payload.rows).toMatchObject([{ PhoneNumber: '+61400000001', References: 'Migration Leads' }]);
      linked = true;
    }
    return { ok: true, json: async () => ({ success: true, rows: linked ? [lead] : [] }) };
  }));
  callData.mockImplementation(async ({ request }) => ({
    rows: request.table === 'conversations' ? [chat] : request.table === 'lead_tasks' && request.op === 'upsert' ? [request.values] : []
  }));
  const result = await post({ action: 'assign', conversationId: chat.id, to: 'Harry' });
  expect(result.data.task).toMatchObject({ lead_id: 20, owner: 'Harry', state: 'active' });
  expect(fetch).toHaveBeenCalledTimes(3);
});
