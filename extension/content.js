// Runs inside WhatsApp Web. Watches for new message rows and reports who (number) and which way (sent or received).
// It never reads or sends message text: only the row id, which holds the direction and the lead's number.
(function () {
  const core = globalThis.OrbitCore;
  const seen = new core.Seen();

  // Tell the extension which WhatsApp number this browser is signed in to (shown in the popup, used as the line label).
  function reportOwnNumber() {
    try {
      const raw = localStorage.getItem('last-wid-md') || localStorage.getItem('last-wid');
      const own = core.ownNumber(raw);
      if (own) chrome.runtime.sendMessage({ type: 'own', number: own });
    } catch (e) { /* storage not readable: the popup just shows no number */ }
  }

  // Rows already on screen when the page loads are the baseline, never counted.
  document.querySelectorAll('[data-id]').forEach(el => seen.firstTime(el.getAttribute('data-id')));
  reportOwnNumber();

  let pending = new Set();
  let timer = null;
  function flush() {
    timer = null;
    const ids = [...pending];
    pending = new Set();
    const messages = core.liveMessages(ids, seen);
    if (!messages.length) return;
    const now = Date.now();
    chrome.runtime.sendMessage({ type: 'events', events: messages.map((m, i) => core.makeEvent(m, now + i, '')) });
  }

  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.hasAttribute('data-id')) pending.add(node.getAttribute('data-id'));
        node.querySelectorAll('[data-id]').forEach(el => pending.add(el.getAttribute('data-id')));
      }
    }
    if (pending.size && !timer) timer = setTimeout(flush, 400); // group rows that appear together
  }).observe(document.body, { childList: true, subtree: true });

  setInterval(reportOwnNumber, 60_000);
})();
