// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const columns = ['id', 'Date', 'Full Name', 'PhoneNumber', 'Position'];
const rows = Array.from({ length: 8 }, (_, i) => ({ id: i + 2, Date: '04/11/2026', 'Full Name': `Person ${i + 1}`, PhoneNumber: i === 3 ? '' : `+6140000000${i}`, Position: i % 2 ? 'Sonographer' : 'Radiographer' }));
vi.mock('../lib/atsClient', () => ({
  loadAts: vi.fn(async () => ({ columns, rows, version: 1 })),
  getAtsVersion: vi.fn(async () => ({ version: 1 })),
  listSheets: vi.fn(async () => ({ tables: [{ table_name: 'ats', label: 'ATS', row_count: rows.length }] })),
  getCopyStatus: vi.fn(async () => ({ rows: {} })),
  getLeadActivity: vi.fn(async () => ({ activity: { by: 'Vivek', what: 'Latest Comments', at: '2026-11-05T09:30:00.000Z' } })),
  saveAtsView: vi.fn(async () => ({})),
  updateAtsCell: vi.fn(async () => ({})),
  appendAtsRows: vi.fn(async () => ({})),
  deleteAtsRows: vi.fn(async () => ({})),
  logPhoneCopy: vi.fn(async () => ({}))
}));

import AtsSheetWorkspace from './AtsSheetWorkspace';
import { appendAtsRows, logPhoneCopy, updateAtsCell } from '../lib/atsClient';

let host;
let root;
beforeEach(() => {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 30)); });
const mouse = (el, mods = {}) => act(async () => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, ...mods })); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); });
const key = (grid, k, mods = {}) => act(async () => { grid.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: k, ...mods })); });

const paste = (el, text) => act(async () => { const ev = new Event('paste', { bubbles: true }); ev.clipboardData = { getData: () => text }; el.dispatchEvent(ev); });
const copy = async (el) => { const data = {}; const ev = new Event('copy', { bubbles: true, cancelable: true }); ev.clipboardData = { setData: (k, v) => { data[k] = v; } }; await act(async () => { el.dispatchEvent(ev); }); return data; };
const grid = () => host.querySelector('[role="grid"]');
const cell = (r, c) => [...host.querySelectorAll('[role="row"]')][r].querySelectorAll('[role="gridcell"]')[c];   // r, c: 0-based visible row / data column
const rowNumber = (r) => [...host.querySelectorAll('[role="row"]')][r].firstElementChild;
const header = (name) => [...host.querySelectorAll('[role="columnheader"]')].find(h => h.textContent.includes(name));
const status = () => host.querySelector('[role="status"]')?.textContent || '';
const active = () => [...host.querySelectorAll('[role="gridcell"]')].filter(c => c.getAttribute('aria-selected') === 'true').length;

async function open() {
  await act(async () => { root.render(<AtsSheetWorkspace member={{ role: 'admin', name: 'T' }} allowedTables={['ats']} />); });
  await flush();
}

describe('ATS sheet selection, like Google Sheets', () => {
  it('Shift+click selects a block; Ctrl+click adds another; the active cell stays one cell', async () => {
    await open();
    await mouse(cell(0, 0));
    await mouse(cell(2, 1), { shiftKey: true });
    expect(status()).toBe('3 rows × 2 columns selected');
    await mouse(cell(5, 3), { ctrlKey: true });
    expect(status()).toBe('7 cells in 2 selections');
    expect(active()).toBe(1);
    await mouse(cell(6, 0), { metaKey: true });                       // Cmd works as Ctrl
    expect(status()).toBe('8 cells in 3 selections');
    await mouse(cell(1, 1));                                          // a plain click starts again
    expect(status()).toBe('');
  });

  it('row numbers select whole rows: click, Shift+click a range, Ctrl+click another', async () => {
    await open();
    await mouse(rowNumber(1));
    expect(status()).toBe('1 row × 4 columns selected');
    await mouse(rowNumber(3), { shiftKey: true });
    expect(status()).toBe('3 rows × 4 columns selected');
    await mouse(rowNumber(6), { ctrlKey: true });
    expect(status()).toBe('16 cells in 2 selections');
  });

  it('column letters select whole columns, with Shift and Ctrl; the corner selects everything', async () => {
    await open();
    await mouse(header('Full Name'));
    expect(status()).toBe('8 rows × 1 column selected');
    await mouse(header('Position'), { shiftKey: true });
    expect(status()).toBe('8 rows × 3 columns selected');
    await mouse(header('Date'), { ctrlKey: true });
    expect(status()).toBe('32 cells in 2 selections');
    await mouse(host.querySelector('[aria-label="Select all"]'));
    expect(status()).toBe('8 rows × 4 columns selected');
  });

  it('keyboard: Shift+arrows extend, Ctrl+arrows jump to the edge of the data, Shift+Space and Ctrl+Space select a row or column, Escape collapses', async () => {
    await open();
    await mouse(cell(0, 0));
    await key(grid(), 'ArrowDown', { shiftKey: true });
    expect(status()).toBe('2 rows × 1 column selected');
    await key(grid(), 'ArrowDown', { ctrlKey: true, shiftKey: true });          // to the last filled cell of the column
    expect(status()).toBe('8 rows × 1 column selected');
    await key(grid(), 'Escape');
    expect(status()).toBe('');
    await key(grid(), ' ', { shiftKey: true });
    expect(status()).toBe('1 row × 4 columns selected');
    await key(grid(), ' ', { ctrlKey: true });
    expect(status()).toBe('8 rows × 1 column selected');
    await key(grid(), 'a', { ctrlKey: true });
    expect(status()).toBe('8 rows × 4 columns selected');
  });

  it('Ctrl+arrow stops at an empty cell the way Sheets does', async () => {
    await open();
    await mouse(cell(2, 2));                                                    // PhoneNumber of Person 3; Person 4 has none
    await key(grid(), 'ArrowDown', { ctrlKey: true, shiftKey: true });
    expect(status()).toBe('3 rows × 1 column selected');                       // the empty cell is crossed to the next filled one (Person 5)
  });

  it('pasting three copied cells overwrites those three cells and adds no row', async () => {
    await open();
    updateAtsCell.mockClear(); appendAtsRows.mockClear();
    await mouse(cell(1, 1));                                                    // Full Name of Person 2
    await paste(grid(), 'Ann	+61411111111	Radiographer');
    await flush();
    const calls = updateAtsCell.mock.calls.map(c => [c[1], c[2], c[3]]);
    expect(calls).toEqual([[3, 'Full Name', 'Ann'], [3, 'PhoneNumber', '+61411111111'], [3, 'Position', 'Radiographer']]);
    expect(appendAtsRows).not.toHaveBeenCalled();
    expect(status()).toBe('1 row × 3 columns selected');                       // the pasted block is selected, as in Sheets
  });

  it('one copied value fills every selected cell', async () => {
    await open();
    updateAtsCell.mockClear();
    await mouse(cell(0, 2));
    await mouse(cell(2, 2), { shiftKey: true });
    await paste(grid(), '+61499999999');
    await flush();
    expect(updateAtsCell.mock.calls.map(c => c[1])).toEqual([2, 3, 4]);
  });

  it('Ctrl+C on a phone number is logged for the sales analytics just like the copy button', async () => {
    await open();
    logPhoneCopy.mockClear();
    await mouse(cell(0, 2));                                                    // PhoneNumber of Person 1
    const data = await copy(grid());
    expect(data['text/plain']).toBe('+61400000000');
    expect(logPhoneCopy).toHaveBeenCalledTimes(1);
    expect(logPhoneCopy).toHaveBeenCalledWith('ats', 2, '+61400000000');
  });

  it('copying a phone column logs every number once; copying other cells logs nothing', async () => {
    await open();
    logPhoneCopy.mockClear();
    await mouse(cell(0, 1));
    await copy(grid());
    expect(logPhoneCopy).not.toHaveBeenCalled();
    await mouse(cell(0, 2));
    await mouse(cell(4, 2), { shiftKey: true });                                // five rows, one of them (Person 4) without a phone
    await copy(grid());
    expect(logPhoneCopy.mock.calls.map(c => c[1])).toEqual([2, 3, 4, 6]);
  });

  it('hovering a row tells an admin who updated that lead last', async () => {
    await open();
    const row = [...host.querySelectorAll('[role="row"]')][2];
    await act(async () => { row.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 50, clientY: 50 })); });
    await flush();
    expect(document.body.textContent).toContain('Last updated by Vivek (Latest Comments)');
  });
});

it('routes spreadsheet edits and row deletion through the supplied data source', async () => {
  const source = {
    namespace: 'outreach-testing',
    load: vi.fn(async () => ({ columns, rows })),
    editable: key => key === 'Full Name' || key === 'Position',
    saveCells: vi.fn(async () => {}),
    remove: vi.fn(async () => {})
  };
  const originalUpdates = updateAtsCell.mock.calls.length;
  await act(async () => root.render(<AtsSheetWorkspace
    embedded allowedTables={['contacts']} extraSheets={[{ table_name: 'contacts', label: 'All contacts' }]} dataSource={source}
  />));
  await flush();
  await mouse(cell(0, 1));
  await paste(grid(), 'Amelia Brooks\nMaya Patel');
  expect(source.saveCells).toHaveBeenCalledWith([
    { rowId: 2, column: 'Full Name', original: 'Person 1', value: 'Amelia Brooks' },
    { rowId: 3, column: 'Full Name', original: 'Person 2', value: 'Maya Patel' }
  ]);
  expect(updateAtsCell.mock.calls.length).toBe(originalUpdates);
  await mouse(rowNumber(0));
  await mouse(rowNumber(1), { shiftKey: true });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    await key(grid(), 'Delete');
    expect(source.remove).toHaveBeenCalledWith([2, 3]);
  } finally {
    confirm.mockRestore();
  }
});
