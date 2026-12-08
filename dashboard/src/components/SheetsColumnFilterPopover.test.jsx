// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import SheetsColumnFilterPopover from './SheetsColumnFilterPopover';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('phone number filter', () => {
  it('keeps only the numbers that start with what was typed', async () => {
    const values = ['610477845012', '+61 422 759 998', '(+974) 31094101', '9161234567'].map(v => ({ value: v, label: v, count: 1 }));
    const onApply = vi.fn();
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    await act(async () => { root.render(<SheetsColumnFilterPopover isOpen columnKey="PhoneNumber" columnTitle="PhoneNumber" allValues={values} onApply={onApply} onClose={() => {}} />); });
    const input = host.querySelector('input[placeholder="Number starts with..."]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '61');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host.textContent).not.toContain('9161234567');
    await act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'OK').click(); });
    expect([...onApply.mock.calls[0][0]]).toEqual(['610477845012', '+61 422 759 998']);
    act(() => root.unmount());
    host.remove();
  });
});
