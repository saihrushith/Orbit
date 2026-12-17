import { createCipheriv, createDecipheriv, createPrivateKey, randomBytes, sign } from 'node:crypto';
import { RequestError } from './errors.mjs';

const email = 'orbit-database-sync@orbit-outreach-508707.iam.gserviceaccount.com';
const context = Buffer.from('orbit.ats.google.v1');
const tokenUrl = 'https://oauth2.googleapis.com/token';
const invalid = (message) => {
  throw new RequestError(400, message);
};

export function parseKey(raw) {
  if (typeof raw !== 'string' || raw.length > 16384)
    invalid('Choose a Google service account JSON file under 16 KB.');
  let value;
  try {
    value = JSON.parse(raw.trim());
  } catch {
    invalid('Invalid JSON. Choose the original downloaded file.');
  }
  if (value?.type !== 'service_account' || value.client_email !== email)
    invalid('Use the Orbit Database Sync service account from Orbit Outreach.');
  try {
    if (typeof value.private_key !== 'string' || !value.private_key.startsWith('-----BEGIN PRIVATE KEY-----'))
      throw Error();
    const key = createPrivateKey(value.private_key);
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) throw Error();
  } catch {
    invalid('Invalid private key. Select the original JSON file.');
  }
  // Never trust endpoints or delegation settings from an uploaded document.
  return { type: 'service_account', client_email: email, private_key: value.private_key };
}

export function encrypt(credentials, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(context);
  const data = Buffer.concat([cipher.update(JSON.stringify(credentials)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}
export function decrypt(bytes, key) {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAAD(context);
  cipher.setAuthTag(bytes.subarray(12, 28));
  return parseKey(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
}

export async function testGoogle(credentials, doc, property, request = fetch) {
  if (doc && !/^[\w-]{15,150}$/.test(doc)) invalid('Check the spreadsheet ID.');
  if (property && !/^\d{1,16}$/.test(property)) invalid('Use the numeric GA4 property ID.');
  const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const scopes = ['spreadsheets', 'drive.metadata.readonly'];
  if (property) scopes.push('analytics.readonly');
  const claims = {
    iss: email,
    aud: tokenUrl,
    iat,
    exp: iat + 600,
    scope: scopes.map((s) => 'https://www.googleapis.com/auth/' + s).join(' '),
  };
  const input = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode(claims);
  const assertion =
    input + '.' + sign('RSA-SHA256', Buffer.from(input), credentials.private_key).toString('base64url');
  let bearer;
  try {
    const response = await request(tokenUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (response.ok) bearer = (await response.json()).access_token;
  } catch {
    invalid('Google sign-in timed out. Try again.');
  }
  if (!bearer) invalid('Google rejected the key. Check whether the service account and key are active.');
  async function check(url) {
    if (!url) return 'Not tested';
    try {
      const result = await request(url, {
        headers: { Authorization: 'Bearer ' + bearer },
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      await result.body?.cancel();
      if (result.ok) return 'Read verified';
      if ([403, 404].includes(result.status)) return 'Check sharing, ID and API permissions';
      return 'Check failed · HTTP ' + result.status;
    } catch {
      return 'Unavailable · retry';
    }
  }
  const [sheets, drive, analytics] = await Promise.all([
    check(doc && 'https://sheets.googleapis.com/v4/spreadsheets/' + doc + '?fields=spreadsheetId'),
    check('https://www.googleapis.com/drive/v3/about?fields=kind'),
    check(property && 'https://analyticsdata.googleapis.com/v1beta/properties/' + property + '/metadata'),
  ]);
  return { sheets, drive, analytics };
}

export async function openVault(pool, secret, verify = testGoogle) {
  if (!secret) return null;
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('Invalid vault configuration');
  const key = Buffer.from(secret, 'hex');
  await pool.query(`CREATE TABLE IF NOT EXISTS orbit_mapping.google_key (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), sealed bytea NOT NULL,
    actor text NOT NULL, saved timestamptz NOT NULL DEFAULT now())`);
  const row = (await pool.query('SELECT sealed,saved FROM orbit_mapping.google_key WHERE singleton')).rows[0];
  let credentials = row && decrypt(row.sealed, key);
  let saved = row?.saved;
  return {
    current: () => credentials,
    status: () => ({ email, saved }),
    async handle({ op, raw, actor, doc, property }) {
      const candidate = raw ? parseKey(raw) : credentials;
      if (!candidate || (!raw && op === 'googleSave')) invalid('Choose or paste your JSON key first.');
      const checks = await verify(candidate, doc, property);
      if (op === 'googleSave') {
        if ((doc && checks.sheets !== 'Read verified') || (property && checks.analytics !== 'Read verified'))
          invalid('Access check failed. Check sharing and API permissions before saving.');
        const result = await pool.query(
          `INSERT INTO orbit_mapping.google_key (sealed,actor) VALUES ($1,$2)
          ON CONFLICT(singleton) DO UPDATE SET sealed=EXCLUDED.sealed, actor=EXCLUDED.actor, saved=now()
          RETURNING saved`,
          [encrypt(candidate, key), String(actor)],
        );
        saved = result.rows[0].saved;
        credentials = candidate;
      }
      return { success: true, checks, saved };
    },
  };
}
