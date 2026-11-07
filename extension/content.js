// Runs inside WhatsApp Web. Watches for new message rows and reports who (number) and which way (sent or received).
// It never reads or sends message text: only the row id (direction and number) and, for chats where WhatsApp hides the number,
// the chat header when it is itself a phone number.
(function () {
  const core = globalThis.OrbitCore;
  const seen = new core.Seen();
  const stats = { otherShapes: [], rows: 0, direct: 0, lid: 0, group: 0, plain: 0, counted: 0, numberFromHeader: 0, noNumber: 0, noDirection: 0, notMessage: 0, history: 0 };

  // Tell the extension which WhatsApp number this browser is signed in to (shown in the popup, used as the line label).
  function reportOwnNumber() {
    try {
      const raw = localStorage.getItem('last-wid-md') || localStorage.getItem('last-wid');
      const own = core.ownNumber(raw);
      if (own) chrome.runtime.sendMessage({ type: 'own', number: own });
    } catch (e) { /* storage not readable: the popup just shows no number */ }
  }

  // The open chat's header: an unsaved lead shows its phone number there.
  function headerNumber() {
    const header = document.querySelector('#main header');
    if (!header) return null;
    const candidates = [...header.querySelectorAll('span[title], span[dir="auto"]')].map(el => el.getAttribute('title') || el.textContent);
    for (const text of candidates) { const phone = core.phoneFromTitle(text); if (phone) return phone; }
    return null;
  }

  // The message bubble for a row id, and which way it went. Sent bubbles carry the delivery ticks (data-icon msg-check / msg-dblcheck / msg-time)
  // and WhatsApp's own message-out class; received ones have message-in. Returns 'out', 'in' or null when it is not clear.
  function rowOf(id) { try { return document.querySelector('[data-id="' + CSS.escape(id) + '"]'); } catch (e) { return null; } }
  function isMessage(el) { return !!el.querySelector('[data-pre-plain-text], .copyable-text, [data-icon^="msg-"], .message-in, .message-out') || /message-(in|out)/.test(el.className || ''); }
  function directionOf(el) {
    if (el.closest('.message-out') || el.querySelector('.message-out') || el.querySelector('[data-icon^="msg-"]')) return 'out';
    if (el.closest('.message-in') || el.querySelector('.message-in')) return 'in';
    return null;
  }

  // Rows already on screen when the page loads are the baseline, never counted.
  document.querySelectorAll('[data-id]').forEach(el => seen.firstTime(el.getAttribute('data-id')));
  reportOwnNumber();

  let pending = new Set();
  let timer = null;
  function sendStats() { chrome.runtime.sendMessage({ type: 'stats', stats }); }

  function flush() {
    timer = null;
    const ids = [...pending];
    pending = new Set();
    const out = core.liveMessages(ids, seen);
    stats.rows += out.kinds.direct + out.kinds.lid + out.kinds.group + out.kinds.plain + out.kinds.other;
    ids.forEach(id => {
      if (core.classifyId(id) === 'other') {
        const shape = core.shapeOf(id);
        if (!stats.otherShapes.includes(shape) && stats.otherShapes.length < 4) stats.otherShapes.push(shape);
      }
    });
    stats.direct += out.kinds.direct; stats.lid += out.kinds.lid; stats.group += out.kinds.group; stats.plain += out.kinds.plain;
    if (out.history) stats.history += 1;
    const events = [];
    const now = Date.now();
    for (const found of out.messages) {
      const m = { ...found };
      if (m.outgoing === null) {
        const el = rowOf(m.key);
        if (!el || !isMessage(el)) { stats.notMessage += 1; continue; }
        const dir = directionOf(el);
        if (!dir) { stats.noDirection += 1; continue; }
        m.outgoing = dir === 'out';
      }
      let phone = m.phone;
      if (!phone) { phone = headerNumber(); if (phone) stats.numberFromHeader += 1; }
      if (!phone) { stats.noNumber += 1; continue; }
      events.push(core.makeEvent({ ...m, phone }, now + events.length, ''));
    }
    stats.counted += events.length;
    if (events.length) chrome.runtime.sendMessage({ type: 'events', events });
    sendStats();
  }

  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        // WhatsApp often reuses a row and only changes its id (for example when a sent message is confirmed)
        const id = mutation.target.getAttribute && mutation.target.getAttribute('data-id');
        if (id) pending.add(id);
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.hasAttribute('data-id')) pending.add(node.getAttribute('data-id'));
        node.querySelectorAll('[data-id]').forEach(el => pending.add(el.getAttribute('data-id')));
      }
    }
    if (pending.size && !timer) timer = setTimeout(flush, 400); // group rows that appear together
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id'] });

  // Once a minute: tell the dashboard the extension is alive and WhatsApp Web is open.
  setInterval(() => { reportOwnNumber(); chrome.runtime.sendMessage({ type: 'heartbeat' }); sendStats(); }, 60_000);
  chrome.runtime.sendMessage({ type: 'heartbeat' });
})();
