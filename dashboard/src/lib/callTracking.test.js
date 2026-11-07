import { describe, expect, it } from 'vitest';
import { byLead, byPerson, contactSplit, minutes } from './callTracking.js';

const ev = (o) => ({ person_name: 'Asha', kind: 'call', direction: 'out', phone: '+61400111222', phone9: '400111222', started_at: '2026-11-05T04:00:00Z', duration_sec: 60, missed: false, ...o });
const events = [
  ev({}),
  ev({ direction: 'in', duration_sec: 30, started_at: '2026-11-05T05:00:00Z' }),
  ev({ missed: true, duration_sec: 0, started_at: '2026-11-05T06:00:00Z' }),
  ev({ kind: 'whatsapp_message', duration_sec: 0, started_at: '2026-11-05T07:00:00Z' }),
  ev({ kind: 'whatsapp_call', duration_sec: 120, started_at: '2026-11-05T08:00:00Z' }),
  ev({ person_name: 'Ravi', phone9: '400999888', phone: '+61400999888', kind: 'whatsapp_message', direction: 'in', duration_sec: 0 })
];

describe('byPerson', () => {
  it('counts calls, talk time, messages and distinct leads per person', () => {
    const [asha, ravi] = byPerson(events);
    expect(asha).toMatchObject({ person: 'Asha', callsOut: 1, callsIn: 1, callsMissed: 1, callSec: 90, waCalls: 1, waCallSec: 120, msgsOut: 1, leads: 1, talkSec: 210 });
    expect(ravi).toMatchObject({ person: 'Ravi', msgsIn: 1, talkSec: 0 });
  });
});

describe('byLead', () => {
  it('one row per number, newest first, with messaged / talked', () => {
    const leads = byLead(events);
    expect(leads.map(l => l.phone9)).toEqual(['400111222', '400999888']);
    expect(leads[0]).toMatchObject({ messaged: true, talked: true, talkSec: 210, people: ['Asha'] });
    expect(leads[1]).toMatchObject({ messaged: false, talked: false });
  });
});

describe('contactSplit', () => {
  it('splits ATS leads added in the period by whether the number was contacted', () => {
    const rows = [
      { Date: '05/11/2026', PhoneNumber: '+61 400 111 222' },
      { Date: '05/11/2026', PhoneNumber: '0400 555 666' },
      { Date: '01/10/2026', PhoneNumber: '0400 777 888' },
      { Date: '05/11/2026', PhoneNumber: '' }
    ];
    const out = contactSplit(rows, byLead(events), '2026-11-01', '2026-11-07');
    expect(out.contacted).toBe(1);
    expect(out.notContacted.map(r => r.PhoneNumber)).toEqual(['0400 555 666']);
  });
});

describe('minutes', () => {
  it('formats', () => { expect(minutes(3725)).toBe('1h 2m 5s'); expect(minutes(95)).toBe('1m 35s'); });
});

import { replyStats } from './callTracking.js';

describe('replyStats', () => {
  const m = (phone9, direction, at, person = 'Asha') => ({ kind: 'whatsapp_message', phone9, phone: '+61' + phone9, direction, started_at: at, person_name: person });
  it('averages the first reply time and lists leads still waiting, longest first', () => {
    const out = replyStats([
      m('400111222', 'in', '2026-11-05T04:00:00Z'), m('400111222', 'out', '2026-11-05T04:10:00Z'),           // replied in 10 min
      m('400333444', 'in', '2026-11-05T05:00:00Z'), m('400333444', 'out', '2026-11-05T05:20:00Z'),           // replied in 20 min
      m('400333444', 'in', '2026-11-05T06:00:00Z'), m('400333444', 'in', '2026-11-05T06:05:00Z'),           // then waiting since 06:00
      m('400555666', 'in', '2026-11-05T03:00:00Z'),                                                           // never answered, since 03:00
      m('400777888', 'out', '2026-11-05T03:00:00Z'),                                                          // we wrote first: not waiting
      { kind: 'call', phone9: '400999000', direction: 'in', started_at: '2026-11-05T01:00:00Z' }
    ]);
    expect(out.replied).toBe(2);
    expect(out.avgReplySec).toBe(15 * 60);
    expect(out.waiting.map(w => [w.phone9, w.since])).toEqual([['400555666', '2026-11-05T03:00:00Z'], ['400333444', '2026-11-05T06:00:00Z']]);
  });
});
