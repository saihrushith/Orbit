// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import CrmDashboard from './CrmDashboard';
import { crmStageOf, isAtsQualified } from '../lib/crmStage';
import { crmRequest } from '../lib/leadStatusClient';

vi.mock('../lib/leadStatusClient', () => ({ crmRequest: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('derives useful reasons from qualification, outreach and sales outcomes', () => {
  expect(crmStageOf({}, { closed_reason: 'converted', converted_note: 'Signed up' }, {}, 'Not Qualified')).toEqual({ stage: 'converted', reason: 'Signed up' });
  expect(crmStageOf({}, { closed_reason: 'finished' }).stage).toBe('lost');
  expect(crmStageOf({}, {}, { first_contact: 'Called back' }).stage).toBe('contacted');
  expect(crmStageOf({ 'Qualified Lead': 'Yes' }, {}, {}, '').stage).toBe('qualified');
  expect(crmStageOf({}, {}, {}, '').stage).toBe('new');
  expect(crmStageOf({ 'Sales Qualified Lead': 'QL' }, {}, {}, 'Opportunity').stage).toBe('new');
  expect(crmStageOf({}, {}, {}, '', { stage: 'qualified', reason: 'Manual' }).stage).toBe('new');
  expect(isAtsQualified({ 'Qualified Lead': 'QL' })).toBe(true);
  expect(isAtsQualified({ 'Qualified Lead': 'Not qualified' })).toBe(false);
});

it('filters the table by metric and requires a reason to move a lead', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const show = HTMLDialogElement.prototype.showModal;
  const close = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close', { bubbles: true })); };
  const rows = [
    { id: 2, name: 'Test prospect', stage: 'qualified', qualified: true, reason: 'Eligibility confirmed', revision: null },
    { id: 3, name: 'Test customer', stage: 'converted', qualified: true, reason: 'Paid', revision: null }
  ];
  vi.mocked(crmRequest).mockImplementation(async operation => {
    if (operation === 'list') return { rows };
    if (operation === 'changes') return { history: [] };
    if (operation === 'save') return { change: { stage: 'lost', reason: 'Declined', revision: 'test' } };
  });
  try {
    await act(async () => root.render(<CrmDashboard />));
    const button = label => [...host.querySelectorAll('button')].find(el => el.textContent.includes(label));
    await act(async () => button('Qualified leads').click());
    expect(host.querySelector('tbody').textContent).toContain('Test prospect');
    expect(host.querySelector('tbody').textContent).toContain('Test customer');
    await act(async () => button('Edit stage').click());
    expect(button('Save stage').disabled).toBe(true);
    const select = host.querySelector('dialog select');
    const textarea = host.querySelector('dialog textarea');
    await act(async () => {
      select.value = 'lost';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Declined');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector('dialog form').requestSubmit());
    expect(crmRequest).toHaveBeenCalledWith('save', { rowId: 2, stage: 'lost', reason: 'Declined', revision: null });
    await act(async () => button('Lost leads').click());
    expect(host.querySelector('tbody').textContent).toContain('Declined');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    HTMLDialogElement.prototype.showModal = show;
    HTMLDialogElement.prototype.close = close;
  }
});

it('changes the CRM page size around the current leads and keeps the range accurate', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const rows = Array.from({ length: 62 }, (_, index) => ({
    id: index + 2, name: `Prospect ${index + 1}`, stage: 'new', reason: 'New lead'
  }));
  vi.mocked(crmRequest).mockResolvedValue({ rows });
  try {
    await act(async () => root.render(<CrmDashboard />));
    expect(host.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(host.textContent).not.toContain('Conversion rate');
    await act(async () => host.querySelector('[aria-label="Next page"]').click());
    expect(host.querySelector('.crm-pagination').textContent).toContain('26–50 of 62');
    const selector = host.querySelector('.crm-page-size select');
    await act(async () => {
      selector.value = '50';
      selector.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(host.querySelector('.crm-pagination').textContent).toContain('1–50 of 62');
    await act(async () => host.querySelector('[aria-label="Next page"]').click());
    expect(host.querySelectorAll('tbody tr')).toHaveLength(12);
    expect(host.querySelector('.crm-pagination').textContent).toContain('51–62 of 62');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
