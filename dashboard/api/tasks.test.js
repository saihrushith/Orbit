import { describe, expect, it } from 'vitest';
import { validateTasksRequest } from './tasks.js';

describe('validateTasksRequest', () => {
  it('accepts the comment options', () => {
    expect(validateTasksRequest({ action: 'save', leadId: 5, kind: 'not_responding', current: '' })).toMatchObject({ kind: 'not_responding' });
    expect(validateTasksRequest({ action: 'save', leadId: 5, kind: 'other', text: ' call back ', date: '2026-11-20' })).toMatchObject({ text: 'call back', date: '2026-11-20' });
  });
  it('rejects bad input', () => {
    expect(() => validateTasksRequest({ action: 'save', leadId: 5, kind: 'other', text: '' })).toThrow('Write the comment');
    expect(() => validateTasksRequest({ action: 'save', leadId: 5, kind: 'maybe' })).toThrow('Pick a comment');
    expect(() => validateTasksRequest({ action: 'save', leadId: 1, kind: 'dead' })).toThrow('Invalid lead');
    expect(() => validateTasksRequest({ action: 'save', leadId: 5, kind: 'other', text: 'x', date: '2026-02-31' })).toThrow('Invalid followup date');
    expect(() => validateTasksRequest({ action: 'assign', leadId: 5, to: 'Sirisha' })).toThrow('Pick Vivek');
    expect(() => validateTasksRequest({ action: 'summary', from: '2026-01-01', to: '2026-12-31' })).toThrow('at most');
    expect(() => validateTasksRequest({ action: 'nope' })).toThrow('Unknown action');
  });
});
