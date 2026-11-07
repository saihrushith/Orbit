import { describe, expect, it } from 'vitest';
import { cleanEvent, istRange, validateAdminRequest } from './track.js';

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
