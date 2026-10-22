// Browser client for /api/ats (the ATS sheet). Every call carries the signed-in user's token.
import { getAccessToken } from './supabaseClient.js';

export class AtsError extends Error {
  constructor(message, { conflict = false, status = 0 } = {}) {
    super(message);
    this.conflict = conflict;
    this.status = status;
  }
}

async function callAts(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });

  let res;
  try {
    res = await fetch('/api/ats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body)
    });
  } catch (netErr) {
    throw new AtsError(`Could not reach the server. (${netErr.message})`);
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) {
    throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { conflict: Boolean(payload.conflict), status: res.status });
  }
  return payload;
}

// The sheets this person can open (Reports are never listed): [{ table_name, label, row_count, sheet_checked_at }].
export const listSheets = () => callAts({ action: 'tables' });
// Every other call works on one sheet; table defaults to 'ats' on the server.
export const loadAts = (table) => callAts({ action: 'load', table });
// { version, sheet_checked_at, server_time }: version changes whenever the data does.
export const getAtsVersion = (table) => callAts({ action: 'version', table });
export const updateAtsCell = (table, id, column, value, expected) => callAts({ action: 'update', table, id, column, value, expected });
// Adds rows to the bottom of the sheet, in batches so a large paste stays within request limits.
// Resolves to { added, merged, firstRow, lastRow }. merged = rows that matched an existing record and filled it in
// instead of adding a duplicate (two-way synced sheets). firstRow/lastRow are the Google Sheet rows used, known only
// for sheets written directly (synced sheets get their rows from the sync a minute later), else null.
// On failure the error says how many rows were already added.
export const APPEND_BATCH = 500;
export async function appendAtsRows(table, rows, onProgress) {
  let added = 0;
  let merged = 0;
  let firstRow = null;
  let lastRow = null;
  for (let i = 0; i < rows.length; i += APPEND_BATCH) {
    try {
      const res = await callAts({ action: 'append', table, rows: rows.slice(i, i + APPEND_BATCH) });
      added += res.added;
      merged += res.merged || 0;
      firstRow ??= res.firstRow ?? null;
      lastRow = res.lastRow ?? lastRow;
      onProgress?.(added + merged, rows.length);
    } catch (err) {
      const done = added + merged;
      if (done > 0) err.message = `${done} of ${rows.length} rows were saved${firstRow ? ` (sheet rows ${firstRow}–${lastRow})` : ''}, then: ${err.message}`;
      throw err;
    }
  }
  return { added, merged, firstRow, lastRow };
}
export const saveAtsView = (table, view) => callAts({ action: 'saveView', table, view });
