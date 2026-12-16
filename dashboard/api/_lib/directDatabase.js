import { HttpError } from './errors.js';

export const usesDirectDatabase = () => Boolean(process.env.ORBIT_DIRECT_DB_URL?.trim());

export function directRequest(route, body, signal = AbortSignal.timeout(25_000)) {
  const key = process.env.ORBIT_DIRECT_DB_KEY?.trim();
  let url;
  try {
    url = new URL(process.env.ORBIT_DIRECT_DB_URL?.trim());
  } catch {
    throw new HttpError(503, 'The direct database connection is not configured.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!key || !['data', 'ats', 'outreach/ats', 'studio/database', 'content'].includes(route) || url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:' && process.env.VERCEL !== '1'))) {
    throw new HttpError(503, 'The direct database connection is not configured.');
  }
  url.pathname = url.pathname.replace(/\/$/, '') + '/' + route;
  return fetch(url.href, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
    redirect: 'error',
    signal
  });
}
