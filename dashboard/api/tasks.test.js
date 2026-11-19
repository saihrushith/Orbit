import { describe, expect, it } from 'vitest';
import { validateTasksRequest } from './tasks.js';

describe('validateTasksRequest', () => {
  it('accepts the comment options', () => {
    expect(validateTasksRequest({ action: 'save', leadId: 5, kind: 'not_responding', text: ' phone off ', current: '' })).toMatchObject({ kind: 'not_responding', text: 'phone off' });
    expect(validateTasksRequest({ action: 'save', leadId: 5, kind: 'positive', text: 'wants a call' })).toMatchObject({ kind: 'positive', text: 'wants a call' });
    expect(validateTasksRequest({ action: 'save', leadId: 5, kind: 'other', text: ' call back ', date: '2026-11-20' })).toMatchObject({ text: 'call back', date: '2026-11-20' });
  });
  it('accepts closing a lead and asking for more older leads', () => {
    expect(validateTasksRequest({ action: 'save', leadId: 5, kind: 'closed' })).toMatchObject({ kind: 'closed' });
    expect(validateTasksRequest({ action: 'more' })).toEqual({ action: 'more', person: undefined });
    expect(validateTasksRequest({ action: 'more', person: 'Harry' })).toMatchObject({ person: 'Harry' });
    expect(() => validateTasksRequest({ action: 'more', person: 'Sirisha' })).toThrow('Unknown person');
  });
  it('asks for a note on Dead lead, Not responding and Positive', () => {
    for (const kind of ['dead', 'not_responding', 'positive']) expect(() => validateTasksRequest({ action: 'save', leadId: 5, kind, text: '  ' })).toThrow('Write');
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

describe('validateTasksRequest: the person page', () => {
  it('the leads page edits only the allowed cells', () => {
    expect(validateTasksRequest({ action: 'rows' })).toEqual({ action: 'rows', person: undefined });
    expect(validateTasksRequest({ action: 'edit', leadId: 7, column: 'Status', value: 'Open', expected: '' })).toMatchObject({ column: 'Status', value: 'Open' });
    for (const column of ['Latest Comments', 'PhoneNumber', 'Date', 'References', 'Category', 'id']) {
      expect(() => validateTasksRequest({ action: 'edit', leadId: 7, column, value: 'x', expected: '' })).toThrow('cannot be edited');
    }
    expect(() => validateTasksRequest({ action: 'edit', leadId: 7, column: 'Status', value: 'x'.repeat(5001), expected: '' })).toThrow('too long');
  });
  it('emails need a real lead, period and mailbox details', () => {
    expect(validateTasksRequest({ action: 'emailSend', leadId: 7 })).toEqual({ action: 'emailSend', leadId: 7 });
    expect(() => validateTasksRequest({ action: 'emailInfo', leadId: 1 })).toThrow('Invalid lead');
    expect(validateTasksRequest({ action: 'emails', from: '2026-11-01', to: '2026-11-13', person: 'Admin' })).toMatchObject({ person: 'Admin' });
    expect(validateTasksRequest({ action: 'emailSettings', op: 'get' })).toEqual({ action: 'emailSettings', op: 'get' });
    const smtp = { host: 'mail.orbitsi.com', port: '465', user: 'a@orbitsi.com', fromName: 'Orbit', password: 'secret' };
    expect(validateTasksRequest({ action: 'emailSettings', op: 'save', smtp }).smtp).toEqual({ host: 'mail.orbitsi.com', port: 465, user: 'a@orbitsi.com', fromName: 'Orbit', password: 'secret' });
    expect(() => validateTasksRequest({ action: 'emailSettings', op: 'save', smtp: { ...smtp, user: 'nope' } })).toThrow('mailbox email');
    expect(() => validateTasksRequest({ action: 'emailSettings', op: 'save', smtp: { ...smtp, port: 0 } })).toThrow('port');
    expect(() => validateTasksRequest({ action: 'emailSettings', op: 'save' })).toThrow('Nothing to save');
    expect(() => validateTasksRequest({ action: 'emailSettings', op: 'save', templates: [{ id: 'a', name: 'A', subject: '', body: 'B' }] })).toThrow('subject');
  });
  it('number and tracking need a real lead, step, days and person', () => {
    expect(validateTasksRequest({ action: 'number', leadId: 7, step: 'preview' })).toMatchObject({ step: 'preview' });
    expect(() => validateTasksRequest({ action: 'number', leadId: 7, step: 'show' })).toThrow();
    expect(validateTasksRequest({ action: 'tracking', from: '2026-11-01', to: '2026-11-13', person: 'Admin' })).toMatchObject({ person: 'Admin' });
    expect(() => validateTasksRequest({ action: 'tracking', from: '2026-11-01', to: '2026-11-13', person: 'Eve' })).toThrow();
  });
  it('personLeads needs real days and a known person', () => {
    expect(validateTasksRequest({ action: 'personLeads', from: '2026-11-01', to: '2026-11-13', person: 'Vivek' })).toMatchObject({ action: 'personLeads', person: 'Vivek' });
    expect(validateTasksRequest({ action: 'personLeads', from: '2026-11-01', to: '2026-11-13', person: 'All' })).toMatchObject({ person: 'All' });
    expect(() => validateTasksRequest({ action: 'personLeads', from: '2026-11-13', to: '2026-11-01' })).toThrow();
    expect(() => validateTasksRequest({ action: 'personLeads', from: '2026-11-01', to: '2026-11-13', person: 'Eve' })).toThrow();
  });
  it('leadComments needs a lead', () => {
    expect(validateTasksRequest({ action: 'leadComments', leadId: 55 })).toEqual({ action: 'leadComments', leadId: 55 });
    expect(() => validateTasksRequest({ action: 'leadComments', leadId: 'x' })).toThrow();
  });
});
