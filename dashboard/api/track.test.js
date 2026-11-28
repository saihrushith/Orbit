import { describe, expect, it, vi } from 'vitest';
import { cleanEvent, istRange, readTrackReport, validateAdminRequest } from './track.js';

import { callData } from './_lib/orbitData.js';

vi.mock('./_lib/orbitData.js', () => ({ callData: vi.fn() }));

const NOW = Date.parse('2026-11-07T10:00:00Z');
const device = { id: 7, person_name: 'Asha', work_sim: 'SIM 2', work_whatsapp: 'WhatsApp Business' };
const call = { kind: 'call', direction: 'out', phone: '+61 400 111 222', startedAt: '2026-11-07T09:00:00Z', durationSec: 95, line: 'SIM 2' };

describe('cleanEvent', () => {
  it('keeps a work-SIM call with the last 9 digits and exact duration', () => {
    expect(cleanEvent(call, device, NOW)).toMatchObject({ device_id: 7, person_name: 'Asha', kind: 'call', direction: 'out', phone9: '400111222', duration_sec: 95, missed: false });
  });
  it('drops events from the other SIM / WhatsApp, and bad data', () => {
    expect(cleanEvent({ ...call, line: 'SIM 1' }, device, NOW)).toBeNull();
    expect(cleanEvent({ ...call, kind: 'whatsapp_message', line: 'WhatsApp' }, device, NOW)).toBeNull();
    expect(cleanEvent({ ...call, phone: '12' }, device, NOW)).toBeNull();
    expect(cleanEvent({ ...call, startedAt: '2026-01-01T00:00:00Z' }, device, NOW)).toBeNull();
    expect(cleanEvent({ ...call, direction: 'sideways' }, device, NOW)).toBeNull();
    expect(cleanEvent({ ...call, durationSec: -3 }, device, NOW)).toBeNull();
  });
  it('keeps the text of a message, trimmed and capped, and nothing for calls', () => {
    const msg = { ...call, kind: 'whatsapp_message', line: 'WhatsApp Business' };
    expect(cleanEvent({ ...msg, body: '  Hello  ' }, device, NOW).body).toBe('Hello');
    expect(cleanEvent({ ...msg, body: 'a'.repeat(3000) }, device, NOW).body.length).toBe(1000);
    expect(cleanEvent(msg, device, NOW).body).toBeNull();
    expect(cleanEvent({ ...call, body: 'secret' }, device, NOW).body).toBeNull();
  });
  it('a message has no duration', () => {
    expect(cleanEvent({ ...call, kind: 'whatsapp_message', line: 'WhatsApp Business', durationSec: 40 }, device, NOW).duration_sec).toBe(0);
  });
  it('before a work line is chosen, everything is kept', () => {
    expect(cleanEvent({ ...call, line: 'SIM 1' }, { ...device, work_sim: null }, NOW)).not.toBeNull();
  });
});

describe('admin requests', () => {
  it('validates', () => {
    expect(validateAdminRequest({ action: 'register', name: ' Asha ', kind: 'android' })).toEqual({ action: 'register', name: 'Asha', kind: 'android' });
    expect(() => validateAdminRequest({ action: 'register', name: '', kind: 'android' })).toThrow();
    expect(() => validateAdminRequest({ action: 'report', from: '2026-11-05', to: '2026-11-01' })).toThrow();
    expect(() => validateAdminRequest({ action: 'report', from: '2026-01-01', to: '2026-12-31' })).toThrow(/at most/);
    expect(validateAdminRequest({ action: 'report', from: '2026-11-01', to: '2026-11-05' }).to).toBe('2026-11-05');
  });
  it('IST day range', () => {
    expect(istRange('2026-11-05', '2026-11-05')).toEqual({ from: '2026-11-04T18:30:00.000Z', to: '2026-11-05T18:30:00.000Z' });
  });
});


describe('tracking report pagination', () => {
  it.each([[5001, 5001, false], [20000, 20000, false], [20001, 20000, true]])(
    'reads a stable report of %i available rows', async (available, returned, truncated) => {
      callData.mockReset();
      callData.mockImplementation(async ({ request }) => {
        if (!Object.hasOwn(request, 'offset')) return { rows: [{ id: available }] };
        expect(request.filters.at(-1)).toEqual({ col: 'id', op: 'lte', value: available });
        expect(request.limit).toBeLessThanOrEqual(5000);
        const size = Math.min(request.limit, available - request.offset);
        return { rows: Array.from({ length: size }, (_, i) => ({ id: request.offset + i + 1 })) };
      });
      const result = await readTrackReport('2026-11-01', '2026-11-28');
      expect(result.events).toHaveLength(returned);
      expect(result.events.at(-1).id).toBe(returned);
      expect(result.truncated).toBe(truncated);
    }
  );

  it('keeps a report with message bodies below the function response limit', async () => {
    callData.mockReset();
    callData.mockImplementation(async ({ request }) => ({
      rows: request.offset === 0 ? Array.from({ length: 5000 }, () => ({ body: 'é'.repeat(1000) })) : [{ id: 5000 }]
    }));
    const report = await readTrackReport('2026-11-01', '2026-11-28');
    expect(report.truncated).toBe(true);
    expect(report.events).not.toHaveLength(5000);
    expect(Buffer.byteLength(JSON.stringify(report))).toBeLessThan(4_000_000);
  });

  it('rejects an invalid month with a client error', () => {
    expect(() => validateAdminRequest({ action: 'report', from: '2026-13-01', to: '2026-11-28' })).toThrow('Invalid days');
  });
});
