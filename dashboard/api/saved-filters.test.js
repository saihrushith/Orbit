import { describe, expect, it } from 'vitest';
import { validateFilterRequest } from './saved-filters.js';

describe('validateFilterRequest', () => {
  it('takes only the screen, the name and the filter from the browser', () => {
    expect(validateFilterRequest({ action: 'save', scope: 'ats:ats', name: ' Hot leads ', value: { q: 'x' }, user_id: 'spoofed' }))
      .toEqual({ action: 'save', scope: 'ats:ats', name: 'Hot leads', value: { q: 'x' } });
    expect(validateFilterRequest({ action: 'list', scope: 'sales-board' })).toEqual({ action: 'list', scope: 'sales-board' });
    expect(validateFilterRequest({ action: 'remove', scope: 'sales-board', name: 'a' })).toEqual({ action: 'remove', scope: 'sales-board', name: 'a' });
  });
  it('rejects odd screens, empty or long names, non-object or oversized filters and unknown actions', () => {
    expect(() => validateFilterRequest({ action: 'list', scope: 'a b' })).toThrow(/Unknown screen/);
    expect(() => validateFilterRequest({ action: 'save', scope: 'x', name: '  ', value: {} })).toThrow(/name/);
    expect(() => validateFilterRequest({ action: 'save', scope: 'x', name: 'n'.repeat(61), value: {} })).toThrow(/name/);
    expect(() => validateFilterRequest({ action: 'save', scope: 'x', name: 'n', value: [1] })).toThrow(/Invalid filter/);
    expect(() => validateFilterRequest({ action: 'save', scope: 'x', name: 'n', value: { a: 'y'.repeat(21_000) } })).toThrow(/too large/);
    expect(() => validateFilterRequest({ action: 'purge', scope: 'x', name: 'n' })).toThrow(/Unknown action/);
  });
});
