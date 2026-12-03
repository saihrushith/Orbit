import { createRequire } from 'node:module';
import { RequestError } from './errors.mjs';

const require = createRequire(import.meta.url);
const { prepareCode } = require('../data-api/build.js');
// Both transports use the checked-in statement planner and its existing table and column allowlists.
const prepare = new Function('$input', prepareCode());

export async function runData(db, body) {
  const [{ json: plan }] = prepare({ first: () => ({ json: { body } }) });
  if (plan.error) throw new RequestError(plan.status || 400, plan.error);
  try {
    const { rows } = await db.query(plan.sql);
    return { success: true, data: rows[0]?.result ?? null };
  } catch (error) {
    if (body.op === 'auth_signup' && error.code === '23505') throw new RequestError(409, 'An account with this email already exists.');
    throw error;
  }
}
