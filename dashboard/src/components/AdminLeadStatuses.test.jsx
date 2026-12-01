// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { leadStatusRequest } from '../lib/leadStatusClient';
import AdminLeadStatuses from './AdminLeadStatuses';

vi.mock('../lib/leadStatusClient', () => ({ leadStatusRequest: vi.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let host;
let root;

beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.open = true; } },
    close: { configurable: true, value() { this.open = false; this.dispatchEvent(new Event('close')); } }
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  leadStatusRequest.mockImplementation(async (action, { section, offset, to }) => {
    const at = '2026-11-30T04:00:00Z';
    if (action === 'list') return { rows: [
      { id: 20, name: 'Sample Lead', status: 'Qualified Lead', at },
      { id: 21, name: 'Other Lead', status: 'Lead', at }
    ] };
    if (action === 'profile') return { lead: { Email: 'sample@example.invalid' }, status: 'Qualified Lead', notes: { first_contact: 'Asked about eligibility' } };
    if (action === 'assign') return { task: { owner: to } };
    if (section === 'chat') return { rows: [offset ? { id: 2, body: 'Older message', created_at: at } : { id: 1, body: 'Latest message', created_at: at }], hasMore: !offset };
    return { rows: [{ id: 3, kind: 'saved', at, person: 'Deeksha', detail: JSON.stringify({ phase: 'followup', comment: 'Requested callback' }) }], hasMore: false };
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
});

const click = element => act(async () => { element.click(); });
const button = (element, label) => [...element.querySelectorAll('button')].find(b => b.textContent.trim() === label);

it('opens the selected lead above the filtered list and shows details, older chat messages, and call notes', async () => {
  await act(async () => { root.render(<AdminLeadStatuses />); });
  const filter = host.querySelector('select');
  await act(async () => {
    filter.value = 'Qualified Lead';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(host.textContent).not.toContain('Other Lead');
  await click(host.querySelector('.als-lead-row td:nth-child(2)'));
  const dialog = host.querySelector('dialog');
  expect(dialog.open).toBe(true);
  expect(dialog.textContent).toContain('sample@example.invalid');
  const assignee = dialog.querySelector('select');
  await act(async () => {
    assignee.value = 'Harry';
    assignee.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click(button(dialog, 'Assign'));
  expect(leadStatusRequest).toHaveBeenCalledWith('assign', { rowId: 20, to: 'Harry' });
  expect(dialog.textContent).toContain('Assigned to Harry in Sales.');
  expect(dialog.textContent).toContain('Sales owner: Harry');
  expect(host.querySelector('.als-lead-row')).toBeTruthy();
  await click(button(dialog, 'WhatsApp chat'));
  expect(dialog.textContent).toContain('Latest message');
  await click(button(dialog, 'Load older records'));
  expect(dialog.textContent).toContain('Older message');
  await click(button(dialog, 'Call notes & sales activity'));
  expect(dialog.textContent).toContain('Asked about eligibility');
  expect(dialog.textContent).toContain('Requested callback');
  await click(dialog.querySelector('[aria-label="Close lead details"]'));
  expect(host.querySelector('dialog')).toBeNull();
  expect(filter.value).toBe('Qualified Lead');
});
