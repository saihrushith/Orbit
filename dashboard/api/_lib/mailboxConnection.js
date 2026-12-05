import { loadMariaSmtp, mariaSmtpError } from './mariaSmtp.js';
import { assertSameOrigin, rateLimit, requireTeamMember, sendError, HttpError } from './server.js';
import { callData } from './orbitData.js';
import { connectionKey, publicConnection, updateConnection } from './outreachConnections.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  try {
    assertSameOrigin(req);
    const { member } = await requireTeamMember(req, ['admin']);
    rateLimit(`mailbox-connection:${member.id}`, 20, 60_000);
    const { mailbox, action, connection } = req.body?.mailboxConnection ?? {};
    if (!['maria', 'sales'].includes(mailbox) || !['read', 'save', 'testSmtp'].includes(action)) throw new HttpError(400, 'Invalid mailbox request.');
    if (action === 'testSmtp') {
      if (mailbox !== 'maria') throw new HttpError(400, 'This SMTP test is for Maria.');
      const { transport } = await loadMariaSmtp({ requireSaved: true });
      try {
        await transport.verify();
        return res.status(200).json({ success: true });
      } catch (error) {
        console.error('Maria SMTP verification error', { code: error.code, responseCode: error.responseCode });
        throw new HttpError(502, mariaSmtpError(error));
      } finally {
        transport.close();
      }
    }
    const key = connectionKey(mailbox);
    const result = await callData({ op: 'query', request: {
      op: 'select', table: 'app_settings', columns: 'value', filters: [{ col: 'key', op: 'eq', value: key }], limit: 1
    } });
    let saved = JSON.parse(result?.rows?.[0]?.value ?? '{}');
    if (action === 'save') {
      if (!connection || typeof connection !== 'object' || Array.isArray(connection)) throw new HttpError(400, 'Enter the mailbox settings.');
      try { saved = updateConnection(mailbox, saved, connection); }
      catch (e) { throw new HttpError(e instanceof TypeError ? 400 : 503, e.message); }
      await callData({ op: 'query', request: {
        op: 'upsert', table: 'app_settings', onConflict: 'key', values: [{ key, value: JSON.stringify(saved) }]
      } });
    }
    return res.status(200).json({ success: true, connection: publicConnection(mailbox, saved) });
  } catch (error) {
    return sendError(res, error);
  }
}
