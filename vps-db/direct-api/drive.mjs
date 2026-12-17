import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { check } from './mappings.mjs';
import { RequestError } from './errors.mjs';

export const redirect = 'https://orbit-plum-sigma.vercel.app/api/ats';
const api = 'https://www.googleapis.com/drive/v3/';
const fields = 'id,name,modifiedTime,driveId,capabilities(canEdit)';
const scopes = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
];
const random = () => randomBytes(32).toString('base64url');
export function listUrl({ view, drive, query, page }) {
  const params = new URLSearchParams({
    pageSize: '50',
    fields: 'nextPageToken,files(' + fields + ')',
    spaces: 'drive',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    orderBy: 'modifiedTime desc',
  });
  let filter = "trashed=false and mimeType='application/vnd.google-apps.spreadsheet'";
  if (view === 'mine') filter += " and 'me' in owners";
  else if (view === 'shared') filter += ' and sharedWithMe=true';
  else {
    check(view === 'team' && /^[\w-]{5,150}$/.test(drive || ''), 'Select a shared drive.');
    params.set('corpora', 'drive');
    params.set('driveId', drive);
  }
  if (query)
    filter +=
      " and name contains '" +
      String(query)
        .slice(0, 120)
        .replace(/[\\']/g, (c) => '\\' + c) +
      "'";
  params.set('q', filter);
  if (page) params.set('pageToken', page);
  return api + 'files?' + params;
}
export async function openDrive(pool, secret, makeClient = (c) => new OAuth2Client(c.id, c.secret, redirect)) {
  const key = Buffer.from(secret, 'hex');
  await pool.query(`CREATE TABLE IF NOT EXISTS orbit_mapping.drive_accounts(
 actor text PRIMARY KEY, app bytea NOT NULL, pending bytea, expires timestamptz, account bytea)`);
  function seal(owner, obj) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('drive:' + owner));
    const data = Buffer.concat([cipher.update(JSON.stringify(obj)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]);
  }
  function read(owner, value) {
    if (!value) return null;
    const d = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12));
    d.setAAD(Buffer.from('drive:' + owner));
    d.setAuthTag(value.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(value.subarray(28)), d.final()]).toString());
  }
  async function get(actor) {
    check(actor, 'Missing admin identity.');
    const row = (
      await pool.query('SELECT app,account FROM orbit_mapping.drive_accounts WHERE actor=$1', [String(actor)])
    ).rows[0];
    return { app: read(actor, row?.app), account: read(actor, row?.account) };
  }
  async function status(actor) {
    const { app, account } = await get(actor);
    return { configured: !!app, email: account?.email, redirect };
  }
  async function access(actor) {
    const { app, account } = await get(actor);
    check(account, 'Connect your Google account first.');
    const client = makeClient(app);
    client.setCredentials({ refresh_token: account.refresh });
    async function request(url, method = 'GET', data) {
      try {
        const { token } = await client.getAccessToken();
        const r = await fetch(url, {
          method,
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: data ? JSON.stringify(data) : undefined,
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) throw Error();
        return await r.json();
      } catch {
        throw new RequestError(
          400,
          'Google request failed. Check permissions and API access, or reconnect Google.',
        );
      }
    }
    const sheets = async (method, url, data) => {
      check(url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/'), 'Unexpected Sheets endpoint.');
      return request(url, method, data);
    };
    return { sheets, request };
  }
  async function handle({ actor, op, config = {}, raw }) {
    const { app, account } = await get(actor);
    if (op === 'driveSetup') {
      let web;
      try {
        web = JSON.parse(raw).web;
      } catch {}
      check(
        web?.project_id === 'orbit-outreach-508707' &&
          /^797607305893-[\w-]+\.apps\.googleusercontent\.com$/.test(web.client_id) &&
          typeof web.client_secret === 'string' &&
          web.client_secret.length > 10 &&
          web.redirect_uris?.includes(redirect),
        'Choose the Orbit Outreach Web client JSON containing the exact redirect URI shown.',
      );
      check(!account || app.id === web.client_id, 'Disconnect the current account before changing clients.');
      await pool.query(
        'INSERT INTO orbit_mapping.drive_accounts(actor,app) VALUES($1,$2) ON CONFLICT(actor) DO UPDATE SET app=excluded.app,pending=null',
        [actor, seal(actor, { id: web.client_id, secret: web.client_secret })],
      );
      return { success: true };
    }
    check(app, 'Configure the Google Web client first.');
    if (op === 'driveStart') {
      const verifier = random(),
        state = random();
      await pool.query(
        "UPDATE orbit_mapping.drive_accounts SET pending=$2,expires=now()+interval '10 minutes' WHERE actor=$1",
        [actor, seal(actor, { verifier, state })],
      );
      return {
        success: true,
        state,
        url: makeClient(app).generateAuthUrl({
          access_type: 'offline',
          prompt: 'select_account consent',
          scope: scopes,
          state,
          code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        }),
      };
    }
    if (op === 'driveFinish') {
      const bytes = (
        await pool.query('SELECT pending FROM orbit_mapping.drive_accounts WHERE actor=$1 AND expires>now()', [
          actor,
        ])
      ).rows[0]?.pending;
      const p = read(actor, bytes);
      check(p && p.state === config.state && config.code, 'Sign-in expired. Connect again.');
      const used = await pool.query(
        'UPDATE orbit_mapping.drive_accounts SET pending=null WHERE actor=$1 AND pending=$2',
        [actor, bytes],
      );
      check(used.rowCount, 'Sign-in already used.');
      let tokens, identity;
      try {
        const client = makeClient(app);
        tokens = (await client.getToken({ code: config.code, codeVerifier: p.verifier })).tokens;
        identity = (await client.verifyIdToken({ idToken: tokens.id_token, audience: app.id })).getPayload();
      } catch {
        throw new RequestError(400, 'Google sign-in failed. Check your client settings and retry.');
      }
      check(
        tokens.refresh_token &&
          identity.email_verified &&
          identity.sub &&
          scopes.slice(2).every((s) => tokens.scope?.split(' ').includes(s)),
        'Grant both Sheets and Drive permissions and reconnect.',
      );
      const owner = (
        await pool.query(
          "SELECT 1 FROM orbit_mapping.sources WHERE actor=$1 AND config->>'oauth'='true' AND config->>'owner'<>$2 LIMIT 1",
          [actor, identity.sub],
        )
      ).rowCount;
      check(!owner, 'Reconnect the Google account used by existing imports.');
      await pool.query('UPDATE orbit_mapping.drive_accounts SET account=$2 WHERE actor=$1', [
        actor,
        seal(actor, { refresh: tokens.refresh_token, email: identity.email, sub: identity.sub }),
      ]);
      return { success: true };
    }
    if (op === 'driveDisconnect') {
      await pool.query(
        "UPDATE orbit_mapping.sources SET enabled=false WHERE actor=$1 AND config->>'oauth'='true'",
        [actor],
      );
      await pool.query('UPDATE orbit_mapping.drive_accounts SET account=null,pending=null WHERE actor=$1', [
        actor,
      ]);
      return { success: true };
    }
    check(op === 'driveList', 'Unknown Drive operation.');
    const { request } = await access(actor);
    if (config.view === 'drives') {
      const params = new URLSearchParams({ pageSize: '100', fields: 'nextPageToken,drives(id,name)' });
      if (config.page) params.set('pageToken', config.page);
      return { success: true, ...(await request(api + 'drives?' + params)) };
    }
    return { success: true, ...(await request(listUrl(config))) };
  }
  return {
    handle,
    status,
    access,
    async registeredAccount() {
      const email = process.env.ATS_REGISTERED_GOOGLE_EMAIL?.trim().toLowerCase();
      if (!email) return null;
      const { rows } = await pool.query(
        'SELECT actor,account FROM orbit_mapping.drive_accounts WHERE account IS NOT NULL',
      );
      const matches = rows.filter((r) => read(r.actor, r.account)?.email?.toLowerCase() === email);
      if (matches.length !== 1) return null;
      const { sheets, request } = await access(matches[0].actor);
      sheets.canEdit = async (doc) =>
        (
          await request(
            api + 'files/' + encodeURIComponent(doc) + '?supportsAllDrives=true&fields=capabilities(canEdit)',
          )
        ).capabilities?.canEdit === true;
      return sheets;
    },
    async bind(actor, config) {
      const { account } = await get(actor);
      check(account && /^[\w-]{15,150}$/.test(config.doc), 'Choose a Google file.');
      const { sheets, request } = await access(actor);
      if (config.maps?.some((m) => m.write)) {
        const file = await request(
          api + 'files/' + config.doc + '?supportsAllDrives=true&fields=capabilities(canEdit)',
        );
        check(file.capabilities?.canEdit, 'This spreadsheet is read-only. Disable write-back.');
      }
      config.owner = account.sub;
      return sheets;
    },
  };
}
