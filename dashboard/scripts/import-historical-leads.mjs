// One-time import of the historical WhatsApp leads that used to be bundled into
// the frontend (src/lib/allHistoricalLeads.js). The data file now lives in
// scripts/private/ (gitignored) and is loaded into Supabase instead.
//
// Only conversations whose phone number is not in the database yet are inserted,
// together with their messages, so live data is never overwritten.
//
// Usage (from the dashboard folder):
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-historical-leads.mjs          # dry run
//   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-historical-leads.mjs --apply  # write
import { createClient } from '@supabase/supabase-js';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const apply = process.argv.includes('--apply');
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  process.exit(1);
}

const dataFile = path.resolve('scripts/private/allHistoricalLeads.js');
const { ALL_HISTORICAL_CONVERSATIONS: conversations, ALL_HISTORICAL_MESSAGES: messagesByConv } =
  await import(pathToFileURL(dataFile).href);

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const existingPhones = new Set();
for (let from = 0; ; from += 1000) {
  const { data, error } = await supabase.from('conversations').select('phone').range(from, from + 999);
  if (error) throw error;
  data.forEach(r => existingPhones.add(String(r.phone)));
  if (data.length < 1000) break;
}

const missing = conversations.filter(c => c.phone && !existingPhones.has(String(c.phone)));
const missingIds = new Set(missing.map(c => c.id));
const missingMessages = Object.entries(messagesByConv)
  .filter(([convId]) => missingIds.has(convId))
  .flatMap(([, msgs]) => msgs);

console.log(`${conversations.length} historical conversations, ${existingPhones.size} already in the database.`);
console.log(`To import: ${missing.length} conversations, ${missingMessages.length} messages.`);

if (!apply) {
  console.log('Dry run only. Re-run with --apply to write.');
  process.exit(0);
}

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

for (const batch of chunk(missing, 200)) {
  const { error } = await supabase.from('conversations').insert(batch);
  if (error) throw error;
}
for (const batch of chunk(missingMessages, 500)) {
  const { error } = await supabase.from('messages').insert(batch);
  if (error) throw error;
}

// Inserting messages fires the last-message trigger; restore the original previews and unread counts.
for (const c of missing) {
  await supabase
    .from('conversations')
    .update({ last_message: c.last_message, last_message_at: c.last_message_at, unread_count: c.unread_count })
    .eq('id', c.id);
}

console.log('Import complete.');
