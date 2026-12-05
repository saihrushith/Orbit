import { Resolver } from 'node:dns/promises';

const resolver = new Resolver({ timeout: 3000, tries: 2 });

export async function checkRecipient(email, { skip = false, lookup = domain => resolver.resolveMx(domain) } = {}) {
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return 'INVALID_ADDRESS';
  if (skip) return 'CHECK_SKIPPED';
  try {
    const mx = await lookup(email.split('@')[1]);
    if (mx.some(record => record.exchange && record.exchange !== '.')) return 'DOMAIN_ACCEPTS_MAIL';
    if (mx.some(record => record.priority === 0 && ['', '.'].includes(record.exchange))) return 'DOMAIN_REFUSES_MAIL';
  } catch (error) {
    if (error.code === 'ENOTFOUND') return 'DOMAIN_NOT_FOUND';
  }
  // DNS outages and domains that may use implicit MX remain unconfirmed.
  return 'DOMAIN_UNCONFIRMED';
}
