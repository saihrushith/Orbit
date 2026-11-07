// Runs inside WhatsApp Web. Watches for new message rows and reports who (number), which way (sent or received) and the text.
// Direction comes from the bubble, the number from the chat header (an unsaved lead shows its number) or WhatsApp's contact list.
(function () {
  const core = globalThis.OrbitCore;
  const seen = new core.Seen();
  const stats = { otherShapes: [], rows: 0, direct: 0, lid: 0, group: 0, plain: 0, counted: 0, numberFromHeader: 0, noNumber: 0, noDirection: 0, byPosition: 0, notMessage: 0, history: 0, contactsMapped: 0, numberFromMap: 0 };
  let observer = null;
  let heartbeat = null;

  // When the extension is reloaded or updated, this copy of the script is cut off from it: stop quietly instead of throwing.
  const alive = () => !!(chrome.runtime && chrome.runtime.id);
  function shutdown() { if (observer) observer.disconnect(); if (heartbeat) clearInterval(heartbeat); observer = null; heartbeat = null; }
  function send(msg) {
    if (!alive()) { shutdown(); return; }
    try { chrome.runtime.sendMessage(msg); } catch (e) { shutdown(); }
  }

  // Tell the extension which WhatsApp number this browser is signed in to (shown in the popup, used as the line label).
  function reportOwnNumber() {
    try {
      const raw = localStorage.getItem('last-wid-md') || localStorage.getItem('last-wid');
      const own = core.ownNumber(raw);
      if (own) send({ type: 'own', number: own });
    } catch (e) { /* storage not readable: the popup just shows no number */ }
  }

  // The open chat's header and pane. WhatsApp's own element ids change, so fall back to the last visible <header> (the chat list has the first)
  // and to the nearest ancestor of that header that also holds the message rows.
  function chatHeader() {
    return document.querySelector('#main header') || [...document.querySelectorAll('header')].filter(h => h.offsetParent !== null).pop() || null;
  }
  function chatPane() {
    const main = document.querySelector('#main');
    if (main) return main;
    let p = chatHeader();
    while (p && p !== document.body && !p.querySelector('[data-id]')) p = p.parentElement;
    return p || document.body;
  }

  // The open chat's header: an unsaved lead shows its phone number there.
  function headerNumber() {
    const header = chatHeader();
    if (!header) return null;
    const candidates = [...header.querySelectorAll('span[title], span[dir="auto"]')].map(el => el.getAttribute('title') || el.textContent);
    for (const text of candidates) { const phone = core.phoneFromTitle(text); if (phone) return phone; }
    return null;
  }
  function headerTitle() {
    const header = chatHeader();
    const el = header && (header.querySelector('span[title]') || header.querySelector('span[dir="auto"]'));
    return el ? (el.getAttribute('title') || el.textContent) : '';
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
  // Where the bubble sits in the chat pane: right = sent, left = received. Needs the row to be on screen.
  function positionOf(el) {
    const target = el.querySelector('[data-pre-plain-text], .selectable-text, img, video') || el;
    const pane = chatPane();
    const b = target.getBoundingClientRect();
    return core.directionFromPosition(pane && b ? { left: b.left, right: b.right } : null, pane ? (r => ({ left: r.left, right: r.right }))(pane.getBoundingClientRect()) : null);
  }
  // The text of a bubble and who wrote it. WhatsApp writes "[time, date] Author: " on text bubbles.
  function bubbleOf(el) {
    const copy = el.querySelector('[data-pre-plain-text]');
    const author = copy ? (core.parsePrePlain(copy.getAttribute('data-pre-plain-text')) || {}).author : null;
    const textEl = el.querySelector('span.selectable-text, .selectable-text');
    return { author, body: textEl ? textEl.innerText : '' };
  }

  // Names -> phone numbers from WhatsApp Web's own contact list (read-only), so a lead saved under a name still gets a number.
  const nameToPhone = new Map();
  (function loadContacts() {
    try {
      const open = indexedDB.open('model-storage');
      open.onsuccess = () => {
        try {
          const db = open.result;
          if (!db.objectStoreNames.contains('contact')) return;
          const req = db.transaction('contact', 'readonly').objectStore('contact').openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) { stats.contactsMapped = nameToPhone.size; return; }
            const v = cursor.value || {};
            const id = typeof v.id === 'string' ? v.id : (v.id && v.id._serialized) || '';
            const digits = (/^(\d{6,15})@c\.us$/.exec(id) || [])[1] || String(v.phoneNumber || '').replace(/\D/g, '');
            if (digits && digits.length >= 6 && digits.length <= 15) {
              [v.name, v.pushname, v.shortName, v.verifiedName].forEach(n => { const key = core.normName(n); if (key) nameToPhone.set(key, '+' + digits); });
            }
            cursor.continue();
          };
        } catch (e) { /* not readable: the header number is the only source */ }
      };
    } catch (e) { /* no IndexedDB access */ }
  })();

  // Rows already on screen when the page loads are the baseline, never counted.
  document.querySelectorAll('[data-id]').forEach(el => seen.firstTime(el.getAttribute('data-id')));
  reportOwnNumber();

  let pending = new Set();
  let timer = null;
  function sendStats() { send({ type: 'stats', stats }); }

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
        const bubble = bubbleOf(el);
        let dir = directionOf(el) || core.directionFromAuthor(bubble.author, headerTitle());
        if (!dir) { dir = positionOf(el); if (dir) stats.byPosition += 1; }
        if (!dir) { stats.noDirection += 1; continue; }
        m.outgoing = dir === 'out';
        m.body = bubble.body;
      }
      let phone = m.phone;
      if (!phone) { phone = headerNumber(); if (phone) stats.numberFromHeader += 1; }
      if (!phone) { phone = nameToPhone.get(core.normName(headerTitle())) || null; if (phone) stats.numberFromMap += 1; }
      if (!phone) { stats.noNumber += 1; continue; }
      events.push(core.makeEvent({ ...m, phone }, now + events.length, '', m.body));
    }
    stats.counted += events.length;
    if (events.length) send({ type: 'events', events });
    sendStats();
  }

  observer = new MutationObserver((mutations) => {
    if (!alive()) { shutdown(); return; }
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
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id'] });

  // Once a minute: tell the dashboard the extension is alive and WhatsApp Web is open.
  heartbeat = setInterval(() => { reportOwnNumber(); send({ type: 'heartbeat' }); sendStats(); }, 60_000);
  send({ type: 'heartbeat' });

  // ---- "Copy report" in the popup: the structure of the page (tag, class and attribute names; every text, number and id is masked),
  // so a failing step can be found without anyone's messages being shared.
  function describe(el, depth) {
    const attrs = [...el.attributes].filter(a => /^(role|data-|aria-label$|title$)/.test(a.name)).map(a => {
      const keep = a.name === 'data-icon' || a.name === 'role' || a.name === 'data-testid';
      return a.name + '=' + (keep ? a.value : core.shapeOf(a.value).slice(0, 24));
    }).join(' ');
    const cls = String(el.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 6).join('.');
    let line = '  '.repeat(depth) + el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (attrs ? ' [' + attrs + ']' : '');
    const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).length;
    if (own) line += ' #text';
    const lines = [line];
    if (depth < 7) [...el.children].slice(0, 8).forEach(c => lines.push(describe(c, depth + 1)));
    return lines.join('\n');
  }
  function report() {
    const rows = [...document.querySelectorAll('[data-id]')].filter(isMessage).slice(-3);
    const header = chatHeader();
    const parts = [
      'Orbit Tracker report', 'stats: ' + JSON.stringify(stats), 'url: ' + location.pathname.replace(/\d/g, '9'), '#main exists: ' + !!document.querySelector('#main') + ', headers on page: ' + document.querySelectorAll('header').length,
      'header: ' + (header ? 'found, title shape "' + core.shapeOf(headerTitle()) + '", number from header: ' + !!headerNumber() : 'NOT FOUND (no header element)'),
      'message rows found: ' + rows.length
    ];
    rows.forEach((el, i) => {
      const bubble = bubbleOf(el);
      parts.push('--- row ' + (i + 1) + ': id shape ' + core.shapeOf(el.getAttribute('data-id')) + ', direction ' + (directionOf(el) || 'unclear') +
        ', author-vs-header ' + (core.directionFromAuthor(bubble.author, headerTitle()) || 'unclear') + ', by position ' + (positionOf(el) || 'unclear') + ', text length ' + bubble.body.length);
      parts.push(describe(el, 0));
    });
    return parts.join('\n').slice(0, 9000);
  }
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (msg && msg.type === 'report') { respond({ report: report() }); }
  });
})();
