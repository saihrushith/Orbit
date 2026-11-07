// Keeps events in a queue until the Orbit dashboard has accepted them, so nothing is lost offline or when the browser closes.
// A heartbeat (an upload with no events) tells the dashboard the extension is alive while WhatsApp Web is open.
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
// Sends everything waiting; with heartbeat = true it also makes one upload when nothing is waiting.
async function flush(heartbeat = false) {
  if (flushing) return;
  flushing = true;
  try {
    const { token, own } = await get(['token', 'own']);
    if (!token) return;
    const line = own || 'WhatsApp Web';
    let beat = heartbeat;
    for (;;) {
      const { queue = [] } = await get(['queue']);
      if (!queue.length && !beat) return;
      beat = false;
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
  else if (msg.type === 'stats') chrome.storage.local.set({ stats: msg.stats, statsAt: Date.now() });
  else if (msg.type === 'heartbeat') flush(true);
  else if (msg.type === 'flush') flush();
});

// Installing or reloading the extension does not touch tabs that are already open: put the current script into them,
// so nobody has to reload WhatsApp Web by hand (the old copy in the tab stops itself).
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' });
  for (const tab of tabs) {
    try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['core.js', 'content.js'] }); } catch (e) { /* tab not ready */ }
  }
});

chrome.alarms.create('orbit-flush', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'orbit-flush') flush(); });
chrome.runtime.onStartup.addListener(() => flush());
