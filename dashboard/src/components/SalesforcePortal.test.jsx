// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

vi.mock('../lib/teamAuth.js', () => ({ getAccessToken: vi.fn(async () => 'token') }));
vi.mock('../lib/tasksXlsx', () => ({ downloadTasksWorkbook: vi.fn() }));

import { downloadTasksWorkbook } from '../lib/tasksXlsx';
import { fields } from '../lib/salesforceEnquiries.js';
import { validateEnquiryRequest } from '../../api/_lib/salesforceEnquiries.js';
import SalesforcePortal from './SalesforcePortal';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const changed = { id: 1, source_code: 'C1', salesforce_id: 'a01', sync_state: 'synced', sync_error: null, changes: 2, changed_at: '2026-12-03T07:30:00Z',
  values: { Name: 'Acme', Status__c: 'Warm', SCSCHAMPS__Email__c: 'a@acme.test', Opportunity_Name__c: 'opp1', FollowupDate_Time__c: '2026-12-09T20:00:00.000Z' } };

const click = async (host, text) => {
  await act(async () => { [...host.querySelectorAll('button')].find(button => button.textContent.includes(text)).click(); });
  await act(async () => {});
};

it('downloads the whole row of every changed enquiry', async () => {
  const sent = [];
  globalThis.fetch = vi.fn(async (url, { body }) => {
    const request = JSON.parse(body);
    sent.push(request);
    const rows = request.op === 'report' ? [changed] : [];
    return { ok: true, json: async () => ({ success: true, rows, defaultOpportunity: { id: 'opp1', name: 'NZ Opportunity' } }) };
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => { root.render(<SalesforcePortal member={{ name: 'A' }} onBack={() => {}} onLogout={() => {}} />); });

  await click(host, 'Reports');
  expect(host.querySelector('tbody').textContent).toContain('Acme');

  await click(host, 'Download Excel (1)');
  const [fileName, [sheet]] = downloadTasksWorkbook.mock.calls[0];
  expect(fileName).toMatch(/^salesforce-enquiries-\d{4}-\d{2}-\d{2}-to-/);
  expect(sheet.header).toHaveLength(fields.length + 6);
  const row = Object.fromEntries(sheet.header.map((label, i) => [label, sheet.rows[0][i]]));
  expect(row['Last changed (India time)']).toBe('03/12/2026 13:00');
  expect(row['Salesforce record ID']).toBe('a01');
  expect(sheet.rows[0]).toEqual(expect.arrayContaining(['Acme', 'Warm', 'a@acme.test', 'NZ Opportunity']));

  await click(host, 'Download all enquiries');
  expect(sent.at(-1)).toMatchObject({ op: 'report', all: true });
  act(() => root.unmount());
});

it('loads every page up front and searches any field', async () => {
  const row = (id, values) => ({ id, source_code: 'C' + id, sync_state: 'synced', values });
  globalThis.fetch = vi.fn(async (url, { body }) => {
    const { before } = JSON.parse(body);
    const page = before ? { rows: [row(1, { Name: 'Older', SCSCHAMPS__MobilePhone__c: '021555' })], nextBefore: null }
      : { rows: [row(2, { Name: 'Newer' })], nextBefore: 2 };
    return { ok: true, json: async () => ({ success: true, ...page }) };
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => { root.render(<SalesforcePortal member={{ name: 'A' }} onBack={() => {}} onLogout={() => {}} />); });
  await act(async () => {});
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2);

  const search = host.querySelector('input[type="search"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, '021555');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(host.querySelector('tbody').textContent).toContain('Older');
  expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
  act(() => root.unmount());
});

it('refuses a report with impossible or reversed dates', () => {
  expect(() => validateEnquiryRequest({ op: 'report', from: '2026-02-30', to: '2026-03-01' })).toThrow('valid date range');
  expect(() => validateEnquiryRequest({ op: 'report', from: '2026-03-02', to: '2026-03-01' })).toThrow('valid date range');
  expect(validateEnquiryRequest({ op: 'report', from: '2026-03-01', to: '2026-03-01', extra: 1 })).toEqual({ op: 'report', from: '2026-03-01', to: '2026-03-01' });
});
