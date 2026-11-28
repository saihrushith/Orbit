// Keeps events in a queue until the Orbit dashboard has accepted them, so nothing is lost offline or when the browser closes.
// A heartbeat (an upload with no events) tells the dashboard the extension is alive while WhatsApp Web is open.
importScripts('core.js');

const INGEST_URL = 'https://orbit-plum-sigma.vercel.app/api/track';
const MAX_QUEUE = 5000;
const BATCH = 200;

async function get(keys) { return chrome.storage.local.get(keys); }

let queueWork = Promise.resolve();
function withQueue(work) {
  const next = queueWork.then(work);
  queueWork = next.catch(() => {});
  return next;
}

async function addEvents(events) {
  await withQueue(async () => {
    const { token, own, queue = [] } = await get(['token', 'own', 'queue']);
    if (!token) return;
    const line = own || 'WhatsApp Web';
    const next = queue.concat(events.map(e => ({ ...e, line, queueId: crypto.randomUUID() }))).slice(-MAX_QUEUE);
    await chrome.storage.local.set({ queue: next, lastSeenAt: Date.now() });
  });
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
      const batch = await withQueue(async () => {
        const { queue = [] } = await get(['queue']);
        // Assign IDs to legacy entries before sending them, so acknowledgements match the original records.
        const head = queue.slice(0, BATCH);
        if (head.some(event => !event.queueId)) {
          for (const event of head) event.queueId ||= crypto.randomUUID();
          await chrome.storage.local.set({ queue });
        }
        return head;
      });
      if (!batch.length && !beat) return;
      beat = false;
      let res;
      try {
        res = await fetch(INGEST_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: OrbitCore.buildPayload(line, batch.map(({ queueId, ...event }) => event))
        });
      } catch (e) { return; } // offline: try again at the next alarm
      if (res.status === 401) { await chrome.storage.local.set({ rejected: true }); return; }
      if (res.status !== 200) return; // 429 / 5xx: keep the events
      const sent = new Set(batch.map(event => event.queueId));
      await withQueue(async () => {
        const { queue = [] } = await get(['queue']);
        await chrome.storage.local.set({ queue: queue.filter(event => !sent.has(event.queueId)), lastSentAt: Date.now(), rejected: false });
      });
      if (batch.length < BATCH) return;
    }
  } finally { flushing = false; }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'events') {
    addEvents(msg.events).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  if (msg.type === 'own') chrome.storage.local.set({ own: msg.number });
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
