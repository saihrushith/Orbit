import { OUTREACH_MAILBOX, isSectorTable } from '../../src/lib/portalAccess.js';
import { directRequest, usesDirectDatabase } from './directDatabase.js';
import { HttpError } from './errors.js';

export async function fetchAts(member, request) {
  const body = { ...request, user: { id: member.id, email: member.email, name: member.name } };
  // Never retry an outreach write through the shared webhook.
  if (request.outreach || ['maria', 'sales'].some(box =>
    OUTREACH_MAILBOX[box].sheets.includes(request.table) || isSectorTable(box, request.table))) {
    return directRequest('outreach/ats', body);
  }
  if (usesDirectDatabase() && request.action !== 'tables') {
    const response = await directRequest('ats', body);
    if (response.status !== 424 || !['update', 'append'].includes(request.action)) return response;
    const result = await response.clone().json().catch(() => null);
    // The service reports this before any write. Ambiguous or failed writes never fall back.
    if (result?.code !== 'SHEETS_FIRST') return response;
  }
  const url = (process.env.ORBIT_ATS_WEBHOOK_URL || '').trim() || 'https://n8n.srv2003019.hstgr.cloud/webhook/orbit-ats';
  const key = process.env.ORBIT_ATS_WEBHOOK_KEY?.trim();
  if (!key) throw new HttpError(503, 'The ATS connection is not configured.');
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000)
  });
}
