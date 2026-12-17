import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { openVault, parseKey, testGoogle, encrypt, decrypt } from './googleVault.mjs';
const raw = JSON.stringify({
  type: 'service_account',
  client_email: 'orbit-database-sync@orbit-outreach-508707.iam.gserviceaccount.com',
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
    format: 'pem',
    type: 'pkcs8',
  }),
  token_uri: 'https://bad.invalid',
});
test('restrict keys, authenticate ciphertext and discard untrusted token endpoints', () => {
  assert.throws(() => parseKey(raw.replace('orbit-database-sync', 'another')));
  assert.throws(() => parseKey('malformed'));
  const key = randomBytes(32),
    credentials = parseKey(raw);
  assert.equal(credentials.token_uri, undefined);
  const buf = encrypt(credentials, key);
  assert.ok(!buf.includes('PRIVATE KEY'));
  assert.deepEqual(decrypt(buf, key), credentials);
  buf[30] ^= 1;
  assert.throws(() => decrypt(buf, key));
});
test('checks metadata only at fixed endpoints without returning token or private key', async () => {
  const urls = [];
  const result = await testGoogle(parseKey(raw), '0123456789abcdef', '12345', async (url) => {
    urls.push(url);
    return Response.json({ access_token: 'sensitive' }, { status: url.includes('drive/') ? 403 : 200 });
  });
  assert.equal(urls.length, 4);
  assert.equal(urls[0], 'https://oauth2.googleapis.com/token');
  assert.equal(result.sheets, 'Read verified');
  assert.match(result.drive, /permissions/);
  assert.doesNotMatch(JSON.stringify(result), /sensitive|PRIVATE KEY/);
});
test('save, reload, failed replacement and saved test', { skip: !process.env.PGLITE_MODULE }, async () => {
  const { PGlite } = await import(process.env.PGLITE_MODULE);
  const db = new PGlite();
  await db.exec('CREATE SCHEMA orbit_mapping');
  try {
    const key = randomBytes(32).toString('hex');
    const vault = await openVault(db, key, async () => ({}));
    assert.equal(vault.current(), undefined);
    const result = await vault.handle({ op: 'googleSave', raw, actor: 'admin' });
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE KEY/);
    const restored = await openVault(db, key, async () => {
      throw Error('failed');
    });
    assert.deepEqual(restored.current(), parseKey(raw));
    await assert.rejects(restored.handle({ op: 'googleSave', raw }));
    const again = await openVault(db, key, async () => ({}));
    assert.deepEqual(again.status(), vault.status());
    await again.handle({ op: 'googleTest' });
  } finally {
    await db.close();
  }
});
