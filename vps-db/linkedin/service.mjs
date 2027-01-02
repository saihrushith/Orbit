import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { apiKey } from './keys.mjs';
import * as queue from './queue.mjs';

const hash = value => createHash('sha256').update(String(value)).digest();
const OPERATIONS = { list: queue.list, due: queue.due, schedule: queue.schedule, edit: queue.edit, cancel: queue.cancel, sent: queue.sent, replied: queue.replied, savePlan: queue.savePlan, deletePlan: queue.deletePlan, importLeads: queue.importLeads, reviewSettings: queue.reviewSettings };

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 100_000) {
      req.resume();
      throw new queue.QueueError(413, 'Request is too large');
    }
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch { /* refused below */ }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new queue.QueueError(400, 'Invalid request');
  return value;
}

export function createApi({ pool, secret }) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('The shared key must be at least 32 characters');
  const key = hash(apiKey(secret));
  return createServer({ requestTimeout: 20_000, headersTimeout: 10_000 }, async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.url === '/health' && req.method === 'GET') {
        await pool.query('SELECT 1 FROM public.work_holidays LIMIT 1'); // another part of Orbit owns it; follow-ups need to read it
        return json(200, { success: true });
      }
      const name = req.url.startsWith('/api/') ? req.url.slice(5) : '';
      if (req.method !== 'POST' || !Object.hasOwn(OPERATIONS, name)) throw new queue.QueueError(404, 'Not found');
      if (!timingSafeEqual(hash(req.headers['x-orbit-linkedin-key'] ?? ''), key)) throw new queue.QueueError(401, 'Unauthorized');
      return json(200, { success: true, ...await OPERATIONS[name](pool, await readJson(req)) });
    } catch (error) {
      if (error instanceof queue.QueueError) return json(error.status, { success: false, error: error.message });
      console.error('linkedin request failed', error.code || error.name);
      return json(503, { success: false, error: 'The LinkedIn list is not available right now. Please try again.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ max: 2, connectionTimeoutMillis: 10_000, statement_timeout: 15_000 });
  pool.on('error', error => console.error('linkedin database connection closed', error.code || error.name));
  await pool.query(readFileSync(new URL('./worker.sql', import.meta.url), 'utf8'));
  const server = createApi({ pool, secret: process.env.ORBIT_DIRECT_DB_KEY?.trim() });
  server.listen(8080, '0.0.0.0', () => console.info('linkedin list ready'));
  const stop = () => server.close(() => pool.end());
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
