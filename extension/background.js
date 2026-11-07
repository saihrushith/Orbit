// Keeps events in a queue until the Orbit dashboard has accepted them, so nothing is lost offline or when the browser closes.
importScripts('core.js');

const INGEST_URL = 'https://orbit-plum-sigma.vercel.app/api/track';
const MAX_QUEUE = 5000;
const BATCH = 200;

async function get(keys) { return chrome.storage.local.get(keys); }

async function addEvents(events) {
  const { token, own, queue = [] } = await get(['token', 'own', 'queue']);
  if (!token) return; // not set up yet: nothing is kept
  const line = own || 'WhatsApp Web';
  const next = queue.concat(events.map(e => ({ ...e, line }))).slice(-MAX_QUEUE);
  await chrome.storage.local.set({ queue: next, lastSeenAt: Date.now() });
  await flush();
}

let flushing = false;
async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    const { token, own } = await get(['token', 'own']);
    if (!token) return;
    const line = own || 'WhatsApp Web';
    for (;;) {
      const { queue = [] } = await get(['queue']);
      if (!queue.length) return;
      const batch = queue.slice(0, BATCH);
      let res;
      try {
        res = await fetch(INGEST_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: OrbitCore.buildPayload(line, batch)
        });
      } catch (e) { return; } // offline: try again at the next alarm
      if (res.status === 401) { await chrome.storage.local.set({ rejected: true }); return; }
      if (res.status !== 200) return; // 429 / 5xx: keep the events
      const current = (await get(['queue'])).queue || [];
      await chrome.storage.local.set({ queue: current.slice(batch.length), lastSentAt: Date.now(), rejected: false });
      if (batch.length < BATCH) return;
    }
  } finally { flushing = false; }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'events') addEvents(msg.events);
  else if (msg.type === 'own') chrome.storage.local.set({ own: msg.number });
  else if (msg.type === 'flush') flush();
});

chrome.alarms.create('orbit-flush', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'orbit-flush') flush(); });
chrome.runtime.onStartup.addListener(flush);
