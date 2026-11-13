import { describe, expect, it } from 'vitest';
import { validateMailRequest } from './mail.js';

describe('validateMailRequest', () => {
  it('accepts the actions of the screen', () => {
    expect(validateMailRequest({ action: 'contacts', status: 'replied', q: ' Asha ' })).toMatchObject({ status: 'replied', q: 'asha' });
    expect(validateMailRequest({ action: 'saveTemplate', step: 0, subject: 'Hi {{first_name}}', body: 'Hello {{name}}', active: true })).toMatchObject({ step: 0, active: true });
    expect(validateMailRequest({ action: 'settings', daily_cap: 80, gaps: '3, 3, 4, 7', send_time: '05:30', paused: false })).toMatchObject({ daily_cap: 80, gaps: '3,3,4,7' });
  });
  it('rejects bad input', () => {
    expect(() => validateMailRequest({ action: 'saveTemplate', step: 0, subject: 'Hi {{frist_name}}', body: 'x' })).toThrow('Unknown merge field');
    expect(() => validateMailRequest({ action: 'saveTemplate', step: 0, subject: '', body: '', active: true })).toThrow('Write the subject');
    expect(() => validateMailRequest({ action: 'saveTemplate', step: 9, subject: 'x', body: 'y' })).toThrow('Unknown email');
    expect(() => validateMailRequest({ action: 'settings', gaps: '3,3' })).toThrow('four numbers');
    expect(() => validateMailRequest({ action: 'settings', from_email: 'nope' })).toThrow('valid sender email');
    expect(() => validateMailRequest({ action: 'settings', send_time: '25:00' })).toThrow('Send time');
    expect(() => validateMailRequest({ action: 'setContact', id: 3, status: 'gone' })).toThrow('Unknown status');
    expect(() => validateMailRequest({ action: 'addContacts', text: '  ' })).toThrow('Paste at least one');
    expect(() => validateMailRequest({ action: 'x' })).toThrow('Unknown action');
  });
});
