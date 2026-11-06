import { describe, expect, it } from 'vitest';
import { summarizeActivity, summarizeCopies, validateCopyRequest } from './phone-copy.js';

describe('validateCopyRequest', () => {
  it('takes the row and the number from the browser, nothing else', () => {
    expect(validateCopyRequest({ action: 'log', id: 12, phone: ' +61 400 111 222 ', user: { id: 'spoofed' } }))
      .toEqual({ action: 'log', table: 'ats', id: 12, phone: '+61 400 111 222' });
    expect(validateCopyRequest({ action: 'status', table: 'ats' })).toEqual({ action: 'status', table: 'ats' });
  });
  it('rejects bad rows, long numbers, report tabs and unknown actions', () => {
    expect(() => validateCopyRequest({ action: 'log', id: 1, phone: '1' })).toThrow(/Invalid row/);
    expect(() => validateCopyRequest({ action: 'log', id: 5, phone: 'x'.repeat(61) })).toThrow(/Invalid phone/);
    expect(() => validateCopyRequest({ action: 'status', table: 'report_toyota' })).toThrow(/Unknown sheet/);
    expect(() => validateCopyRequest({ action: 'purge' })).toThrow(/Unknown action/);
  });
});

describe('summarizeCopies', () => {
  const copies = [ // newest first
    { row_id: 5, at: '2026-11-04T10:00:00.000Z', user_name: 'Asha', user_email: 'a@x.com' },
    { row_id: 5, at: '2026-11-04T09:00:00.000Z', user_name: 'Ravi', user_email: 'r@x.com' },
    { row_id: 6, at: '2026-11-04T09:30:00.000Z', user_name: '', user_email: 'b@x.com' }
  ];
  it('keeps the newest copy per row', () => {
    const out = summarizeCopies(copies, []);
    expect(out['5']).toEqual({ by: 'Asha', at: '2026-11-04T10:00:00.000Z', commentAt: null });
    expect(out['6'].by).toBe('b@x.com');
  });
  it('uses the first comment change after the latest copy, never one before it', () => {
    const edits = [ // newest first
      { row_id: 5, at: '2026-11-04T10:09:00.000Z' },
      { row_id: 5, at: '2026-11-04T10:04:30.000Z' },
      { row_id: 5, at: '2026-11-04T09:30:00.000Z' }, // before Asha's copy
      { row_id: 6, at: '2026-11-04T09:00:00.000Z' }  // before the copy
    ];
    const out = summarizeCopies(copies, edits);
    expect(out['5'].commentAt).toBe('2026-11-04T10:04:30.000Z');
    expect(out['6'].commentAt).toBeNull();
  });
});

describe('who updated a lead', () => {
  it('validates the row request', () => {
    expect(validateCopyRequest({ action: 'row', id: 9, extra: 1 })).toEqual({ action: 'row', table: 'ats', id: 9 });
    expect(() => validateCopyRequest({ action: 'row', id: 1 })).toThrow(/Invalid row/);
  });
  it('takes the newest of the last edit and the last comment change', () => {
    const edit = [{ at: '2026-11-05T09:00:00.000Z', user_name: 'Vivek', user_email: 'v@x.com', column_name: 'Status' }];
    const comment = [{ at: '2026-11-05T10:00:00.000Z', by_name: 'Asha' }];
    expect(summarizeActivity(edit, comment)).toEqual({ by: 'Asha', what: 'Latest Comments', at: '2026-11-05T10:00:00.000Z' });
    expect(summarizeActivity(edit, [])).toEqual({ by: 'Vivek', what: 'Status', at: '2026-11-05T09:00:00.000Z' });
    expect(summarizeActivity([], [{ at: '2026-11-05T10:00:00.000Z', by_name: null }]).by).toBe('Google Sheet or a workflow');
    expect(summarizeActivity([], [])).toBeNull();
  });
});
