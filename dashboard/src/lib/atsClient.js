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

export const loadAts = () => callAts({ action: 'load' });
export const getAtsVersion = () => callAts({ action: 'version' }).then(p => p.version);
export const updateAtsCell = (id, column, value, expected) => callAts({ action: 'update', id, column, value, expected });
export const appendAtsRow = (values) => callAts({ action: 'append', values });
export const saveAtsView = (view) => callAts({ action: 'saveView', view });
