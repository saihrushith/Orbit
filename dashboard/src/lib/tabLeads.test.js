import { describe, expect, it } from 'vitest';
import { dayOfCell, reconcile, tabRowsOf, TAB_FEEDS } from './tabLeads.js';

describe('dayOfCell', () => {
  it('moves a timestamp with an offset to its IST day and reads plain dates as written', () => {
    expect(dayOfCell('2026-10-10T23:30:00.000+00:00')).toBe('2026-10-11');
    expect(dayOfCell('2026-09-09T23:31:58-05:00')).toBe('2026-09-10');
    expect(dayOfCell('2026-10-10')).toBe('2026-10-10');
    expect(dayOfCell('23/10/2026')).toBe('2026-10-23');
    expect(dayOfCell('10/23/2026')).toBe('2026-10-23');
    expect(dayOfCell('')).toBeNull();
    expect(dayOfCell('soon')).toBeNull();
  });
});

describe('tabRowsOf', () => {
  it('splits Raw data by phone line and skips organic form rows', () => {
    const raw = TAB_FEEDS.find(f => f.table === 'raw_data');
    const rows = tabRowsOf(raw, [{ First_Contact: '2026-10-12T10:00:00+05:30', Line: 'Student line (+61 424 035 081)' }, { First_Contact: '2026-10-12T10:00:00+05:30', Line: 'Main line (+61 420 746 737)' }]);
    expect(rows.map(r => r.side)).toEqual(['Migration', 'Recruitment']);
    const form = TAB_FEEDS.find(f => f.table === 'rn_eoi');
    expect(tabRowsOf(form, [{ created_time: '2026-11-05T10:00:00+05:30', is_organic: 'true' }, { created_time: '2026-11-05T10:00:00+05:30', is_organic: 'false' }])).toHaveLength(1);
  });
});

describe('reconcile', () => {
  it('sets Meta against the tab rows per side and day, and names the reasons the numbers show', () => {
    const meta = [
      { date: '2026-10-08', side: 'Healthcare', chats: 10, formLeads: 0 },
      { date: '2026-10-12', side: 'Healthcare', chats: 5, formLeads: 4 },
      { date: '2026-10-12', side: 'Migration', chats: 3, formLeads: 0 },
      { date: '2026-10-12', side: 'Boost / other', chats: 99, formLeads: 99 }
    ];
    const tab = [{ side: 'Recruitment', kind: 'chat', day: '2026-10-12' }, { side: 'Recruitment', kind: 'chat', day: '2026-10-12' }, { side: 'Migration', kind: 'chat', day: '2026-10-12' }];
    const [rec, mig] = reconcile(meta, tab, { from: '2026-10-08', to: '2026-10-12' });
    expect(rec).toMatchObject({ metaChats: 15, metaForms: 4, tabChats: 2, tabForms: 0, gap: 17, chatsBeforeLog: 10, formDaysWithNone: 1, formsOnThoseDays: 4 });
    expect(mig).toMatchObject({ metaTotal: 3, tabTotal: 1, gap: 2 });
    expect(rec.rows).toHaveLength(5);
  });
});
