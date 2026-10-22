import { describe, expect, it } from 'vitest';
import { splitConversationUpdate } from './conversationFields.js';

describe('splitConversationUpdate', () => {
  it('keeps real columns and moves the rest into custom', () => {
    const { columns, custom } = splitConversationUpdate({ name: 'Ana', age: '27', citizenship_country: 'India', updated_at: 'now' });
    expect(columns).toEqual({ name: 'Ana', updated_at: 'now' });
    expect(custom).toEqual({ age: '27', citizenship_country: 'India' });
  });

  it('returns empty custom when every field is a column', () => {
    const { columns, custom } = splitConversationUpdate({ position: 'Nurse', ats_status: 'Sourced' });
    expect(columns).toEqual({ position: 'Nurse', ats_status: 'Sourced' });
    expect(custom).toEqual({});
  });

  it('handles a missing payload', () => {
    expect(splitConversationUpdate(undefined)).toEqual({ columns: {}, custom: {} });
  });
});
