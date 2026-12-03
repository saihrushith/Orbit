import { GoogleAuth } from 'google-auth-library';
import { RequestError } from './errors.mjs';

export function createSheetsClient(credentialsFile = process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  const auth = credentialsFile ? new GoogleAuth({
    keyFilename: credentialsFile,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  }) : null;
  return async (method, url, body) => {
    if (!auth) throw new RequestError(503, 'Google Sheets credentials are required for this tab.');
    if (!url?.startsWith('https://sheets.googleapis.com/v4/spreadsheets/')) {
      throw new RequestError(503, 'This tab has no Google Sheets mapping.');
    }
    try {
      const client = await auth.getClient();
      const { data } = await client.request({ method, url, data: body, timeout: 7_000, retry: false });
      return data;
    } catch (error) {
      console.error('Orbit Sheets request failed', method, error.response?.status ?? error.code ?? error.name);
      throw new RequestError(502, method === 'GET'
        ? 'Could not verify the Google Sheet. No change was made.'
        : 'The Google Sheets write could not be confirmed. Refresh the sheet before retrying.');
    }
  };
}
