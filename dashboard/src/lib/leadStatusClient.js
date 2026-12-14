import { getAccessToken } from './dbClient';

async function request(kind, action, parameters, signal) {
  const token = await getAccessToken();
  if (!token) throw new Error('Please sign in again.');
  const response = await fetch('/api/ats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...parameters, action: kind, operation: action }),
    signal
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not complete the lead request.');
  return data;
}

export const leadStatusRequest = (action, parameters = {}, signal) => request('leadStatus', action, parameters, signal);
export const crmRequest = (action, parameters = {}, signal) => request('crm', action, parameters, signal);
