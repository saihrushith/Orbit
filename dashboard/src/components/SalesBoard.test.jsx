// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { getSalesDay } = vi.hoisted(() => ({
  getSalesDay: vi.fn(async (day, to) => ({
    day, to,
    events: [{ row_id: 1, kind: 'added', at: `${day}T05:00:00.000Z`, by_name: null }, { row_id: 1, kind: 'comment', at: `${day}T06:00:00.000Z`, by_name: 'Asha', detail: 'called' }],
    edits: [], added: { 1: { at: `${day}T05:00:00.000Z`, estimated: false } }, history: { 1: [{ at: `${day}T06:00:00.000Z`, by: 'Asha', text: 'called' }] }
  }))
}));
vi.mock('../lib/atsClient', () => ({
  loadAts: vi.fn(async () => ({
    columns: ['id', 'Full Name', 'PhoneNumber', 'References', 'Position', 'Status', 'Latest Comments', 'Top Priority', 'Category'],
    rows: [
      { id: 1, 'Full Name': 'Rosa', PhoneNumber: '+639279529570', References: 'Migration Leads', Position: 'Family Visa', Status: 'Sourced', 'Latest Comments': 'called', 'Top Priority': 'Yes', Category: 'Hot' },
      { id: 2, 'Full Name': 'Sam', PhoneNumber: '+61400000000', References: 'Sales team', Position: 'X', 'Top Priority': 'Yes', Category: 'Cold' }
    ]
  })),
  getSalesDay,
  getSalesDaily: vi.fn(async () => ({ days: [{ day: '2026-11-04', added: 1, comments: 1, leads: 1 }] })),
  getCopyStatus: vi.fn(async () => ({ rows: {} }))
}));
vi.mock('../lib/download', () => ({ downloadCsv: vi.fn(), downloadSections: vi.fn() }));

import SalesBoard from './SalesBoard';
import { downloadCsv, downloadSections } from '../lib/download';

let host;
let root;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 20)); });
const click = (label) => act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label).click(); });

describe('SalesBoard', () => {
  it('shows the new numbers and none of the removed ones', async () => {
    await act(async () => { root.render(<SalesBoard />); });
    await flush();
    const text = host.textContent;
    for (const label of ['New leads added', 'Latest comment updates', 'Not called yet', 'Top priority now', 'Hot · Warm · Cold']) expect(text).toContain(label);
    for (const gone of ['Average first call', 'Phone numbers copied', 'Average copy to comment', 'Dashboard edits']) expect(text).not.toContain(gone);
    expect(text).toContain('Top priority leads (1)');           // Sales team is not a counted reference
    expect(text).toContain('Rosa');
  });

  it('asks the server for the whole period when a preset is chosen', async () => {
    await act(async () => { root.render(<SalesBoard />); });
    await flush();
    await click('Last 7 days');
    await flush();
    const [from, to] = getSalesDay.mock.calls.at(-1);
    expect((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000).toBe(6);
  });

  it('downloads a table as CSV and filters the lead list', async () => {
    await act(async () => { root.render(<SalesBoard />); });
    await flush();
    const download = [...host.querySelectorAll('button')].find(b => b.getAttribute('aria-label')?.startsWith('Download sales-team'));
    await act(async () => { download.click(); });
    expect(downloadCsv).toHaveBeenCalledWith(expect.stringContaining('sales-team'), expect.arrayContaining(['Person', 'Comment updates']), [expect.arrayContaining(['Asha', 1])]);
    const search = host.querySelector('input[type="search"]');
    await act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(search, 'zzz'); search.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(host.textContent).toContain('No lead matches these filters.');
  });

  it('has one button that downloads every table in one file', async () => {
    await act(async () => { root.render(<SalesBoard />); });
    await flush();
    await act(async () => { host.querySelector('button[aria-label="Download everything"]').click(); });
    const [name, sections] = downloadSections.mock.calls.at(-1);
    expect(name).toContain('sales-everything');
    expect(sections.map(s => s.title)).toEqual(expect.arrayContaining([expect.stringContaining('Top priority leads'), 'Leads in the list']));
  });
});
