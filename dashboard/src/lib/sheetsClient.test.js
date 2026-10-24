import { describe, expect, it, vi, beforeEach } from 'vitest';

const loadAts = vi.fn();
vi.mock('./atsClient.js', () => ({ loadAts: (...a) => loadAts(...a) }));
vi.mock('./dbClient.js', () => ({ mergeConversations: () => [], getLocalConversations: () => [], getLocalMessages: () => [] }));

const { fetchCsvSheet, fetchGvizSheet, extractHeadersAndRows, SHEET_URLS } = await import('./sheetsClient.js');

const TABLE = { columns: ['id', 'Phone', 'Name'], rows: [{ id: 1, Phone: '61400111222', Name: 'Ann' }, { id: 2, Phone: '', Name: null }] };

beforeEach(() => { loadAts.mockReset(); });

describe('lead reads come from the database', () => {
  it('gives the same shapes the Google Sheets reads gave', async () => {
    loadAts.mockResolvedValue(TABLE);
    const csv = await fetchCsvSheet('leads', true);
    expect(csv).toEqual([['id', 'Phone', 'Name'], ['1', '61400111222', 'Ann'], ['2', '', '']]);
    const gviz = await fetchGvizSheet('leads', true);
    const { headers, dataRows } = extractHeadersAndRows(gviz, false);
    expect(headers).toEqual(['id', 'phone', 'name']);
    expect(dataRows.map(r => r.obj)).toEqual([{ id: '1', phone: '61400111222', name: 'Ann' }, { id: '2', phone: '', name: '' }]);
  });

  it('asks for each table once while the answer is fresh, and returns null when it cannot be read', async () => {
    loadAts.mockResolvedValue(TABLE);
    await fetchCsvSheet(SHEET_URLS.ATS);
    await fetchGvizSheet(SHEET_URLS.ATS_CSV);
    expect(loadAts).toHaveBeenCalledTimes(1);
    expect(loadAts).toHaveBeenCalledWith('ats');

    loadAts.mockRejectedValue(new Error('signed out'));
    expect(await fetchGvizSheet('scania_technician', true)).toBeNull();
  });
});
