import { directRequest, usesDirectDatabase } from './directDatabase.js';
import { HttpError } from './errors.js';

export function fetchAts(member, request) {
  const body = { ...request, user: { id: member.id, email: member.email, name: member.name } };
  if (usesDirectDatabase()) return directRequest('ats', body);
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
