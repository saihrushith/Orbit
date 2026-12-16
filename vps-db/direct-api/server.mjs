import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runAts } from './ats.mjs';
import { runContent } from './content.mjs';
import { runData } from './data.mjs';
import { RequestError } from './errors.mjs';
import { createSheetsClient } from './sheets.mjs';

const MAX_BYTES = 4_500_000;
const hash = value => createHash('sha256').update(value).digest();

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readObject(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected JSON');
  }
  if (Number(req.headers['content-length']) > MAX_BYTES) throw new RequestError(413, 'Request is too large');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) {
      req.resume();
      throw new RequestError(413, 'Request is too large');
    }
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Invalid JSON');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'Invalid request');
  return value;
}

export function createOrbitServer({ pool, key, sheets = createSheetsClient(), outreachOnly = false, database }) {
  if (typeof key !== 'string' || Buffer.byteLength(key) < 32) {
    throw new Error('ORBIT_DIRECT_DB_KEY must be at least 32 bytes');
  }
  const expected = hash(key);
  const operations = database ? new Map([['/database', database]]) : outreachOnly ? new Map([
    ['/ats', body => runAts(pool, null, body, true)],
  ]) : new Map([
    ['/data', body => runData(pool, body)],
    ['/ats', body => runAts(pool, sheets, body)],
    ['/content', body => runContent(pool, body)],
  ]);

  return createServer({ requestTimeout: 25_000, headersTimeout: 10_000 }, async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/health') {
        try {
          await pool.query('SELECT 1');
          return send(res, 200, { success: true });
        } catch {
          return send(res, 503, { success: false });
        }
      }
      const operation = operations.get(req.url);
      if (!operation) throw new RequestError(404, 'Unknown route');
      if (req.method !== 'POST') throw new RequestError(405, 'Use POST');
      const authorization = req.headers.authorization || '';
      if (!authorization.startsWith('Bearer ') || !timingSafeEqual(hash(authorization.slice(7)), expected)) {
        throw new RequestError(401, 'Unauthorized');
      }
      const body = await readObject(req);
      return send(res, 200, await operation(body));
    } catch (error) {
      if (error instanceof RequestError) {
        return send(res, error.status, { success: false, conflict: error.status === 409, code: error.code, error: error.message });
      }
      console.error('Orbit database operation failed', req.url, error.code ?? error.name);
      return send(res, 502, { success: false, error: 'The database could not confirm the request. Please try again.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pool = new pg.Pool({
    max: 8,
    connectionTimeoutMillis: 3_000,
    statement_timeout: 12_000,
    lock_timeout: 4_000,
    idle_in_transaction_session_timeout: 20_000,
    options: '-c timezone=UTC -c standard_conforming_strings=on',
  });
  pool.on('error', error => console.error('Orbit database connection closed', error.code ?? error.name));
  const outreachOnly = process.env.ORBIT_OUTREACH_ONLY === '1';
  if (outreachOnly && process.env.HEALTHCARE_SYNC_MODE) {
    const { startSync } = await import('./healthcare.mjs');
    startSync(pool);
  }
  let database;
  if (process.env.ATS_DATABASE_ONLY === '1') {
    const { databaseService, configuredGoogle } = await import('./database.mjs');
    database = await databaseService(pool, configuredGoogle());
  }
  const server = createOrbitServer({ pool, database, outreachOnly, key: process.env.ORBIT_DIRECT_DB_KEY?.trim() });
  server.listen(Number(process.env.PORT || 8080), '0.0.0.0');
  function stop() {
    server.close(() => pool.end());
  }
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
