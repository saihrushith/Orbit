import { getAccessToken } from './dbClient';

export async function leadStatusRequest(action, parameters = {}, signal) {
  const token = await getAccessToken();
  if (!token) throw new Error('Please sign in again.');
  const response = await fetch('/api/ats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...parameters, action: 'leadStatus', operation: action }),
    signal
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not load Lead Status.');
  return data;
}
