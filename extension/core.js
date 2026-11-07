// Pure logic of the Orbit Tracker extension. No browser APIs here, so it is tested with Node (node --test extension/core.test.js).
// It is loaded as a plain script by the extension (it adds `OrbitCore` to the global scope) and with require() by the tests.
(function (root) {
  const ID = /^(true|false)_(\d{6,25})@(c\.us|g\.us|lid)_(.+)$/; // older format: direction and number are in the id
  const PLAIN = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9]{16,40}$/;        // current format: just a message code, so the page must tell direction and number

  /** What kind of message-row id this is: 'direct' (number in the id), 'lid' (number hidden), 'group', 'plain' (only a code) or 'other'. */
  function classifyId(id) {
    const m = ID.exec(String(id || ''));
    if (!m) return PLAIN.test(String(id || '')) ? 'plain' : 'other';
    if (m[3] === 'c.us') return m[2].length <= 15 ? 'direct' : 'other';
    return m[3] === 'lid' ? 'lid' : 'group';
  }

  /**
   * A message-row id -> { outgoing, phone, key }. phone is null when the id does not hold the number and outgoing is null when it
   * does not hold the direction (the page then reads them from the bubble and the chat header). Groups and unknown ids give null.
   */
  function parseMessageId(id) {
    const m = ID.exec(String(id || ''));
    if (!m && PLAIN.test(String(id || ''))) return { outgoing: null, phone: null, key: id };
    if (!m || m[3] === 'g.us' || (m[3] === 'c.us' && m[2].length > 15)) return null;
    return { outgoing: m[1] === 'true', phone: m[3] === 'c.us' ? '+' + m[2] : null, key: id };
  }

  /** An id with digits and letters masked ("true_99999@c.us_xxxx"), safe to show so an unexpected id format can be reported without any number in it. */
  function shapeOf(id) {
    return String(id || '').replace(/\d/g, '9').replace(/[A-Za-z]/g, 'x').slice(0, 70);
  }

  /** WhatsApp puts "[10:32 am, 11/7/2026] Priya: " on every text bubble. -> { stamp, author } or null. */
  function parsePrePlain(text) {
    const m = /^\[([^\]]+)\]\s*(.*?):\s*$/.exec(String(text || '').trim());
    return m ? { stamp: m[1], author: m[2] } : null;
  }

  /** A name or number reduced to its letters and digits, so "Priya  S." and "priya s" compare equal. */
  function normName(text) {
    return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  }

  /** In a one-to-one chat a received bubble is written by the person named in the chat header; anything else was written by us. */
  function directionFromAuthor(author, headerTitle) {
    const a = normName(author), h = normName(headerTitle);
    if (!a || !h) return null;
    return a === h ? 'in' : 'out';
  }

  /** Sent bubbles sit on the right of the chat pane and received ones on the left. Rectangles are { left, right } in the same units. */
  function directionFromPosition(bubble, pane) {
    if (!bubble || !pane || !(bubble.right > bubble.left) || !(pane.right > pane.left)) return null;
    return (bubble.left + bubble.right) / 2 > (pane.left + pane.right) / 2 ? 'out' : 'in';
  }

  /** The chat header of an unsaved contact shows its number ("+91 98765 43210"); a saved contact shows a name, which gives null. */
  function phoneFromTitle(text) {
    const t = String(text || '').trim();
    if (!/^\+?[\d\s\-()]{7,25}$/.test(t)) return null;
    const digits = t.replace(/\D/g, '');
    return digits.length >= 6 && digits.length <= 15 ? '+' + digits : null;
  }

  /** "919876543210:12@c.us" (WhatsApp Web's own id) -> "+919876543210", or null. */
  function ownNumber(raw) {
    const m = /(\d{6,15})(?::\d+)?@/.exec(String(raw || ''));
    return m ? '+' + m[1] : null;
  }

  const MAX_BODY = 1000;
  function makeEvent(parsed, nowMs, line, body) {
    const e = {
      kind: 'whatsapp_message', direction: parsed.outgoing ? 'out' : 'in', phone: parsed.phone,
      startedAt: new Date(nowMs).toISOString(), durationSec: 0, missed: false, line
    };
    if (typeof body === 'string' && body.trim()) e.body = body.trim().slice(0, MAX_BODY);
    return e;
  }

  /** The body of an `ingest` call to /api/track. An empty list is a heartbeat: it only tells the dashboard the extension is alive. */
  function buildPayload(line, events) {
    return JSON.stringify({ action: 'ingest', workWhatsapp: line, events });
  }

  /** Remembers recent message ids so a row WhatsApp redraws is not counted twice. */
  class Seen {
    constructor(max = 5000) { this.max = max; this.ids = new Set(); }
    /** True the first time an id is seen. */
    firstTime(id) {
      if (this.ids.has(id)) return false;
      this.ids.add(id);
      if (this.ids.size > this.max) this.ids.delete(this.ids.values().next().value);
      return true;
    }
  }

  const HISTORY_BURST = 3;

  /**
   * Decides what a group of newly drawn message rows means. WhatsApp draws a whole page of old messages when a chat opens
   * but live messages arrive one or two at a time, so a larger group is history and only sets the baseline.
   * `ids` are the data-id values of the rows that just appeared. Returns { messages, history, kinds }: the parsed messages to count
   * (some may still lack a phone), whether the group was treated as history, and how many fresh rows of each kind were seen.
   */
  function liveMessages(ids, seen) {
    const fresh = ids.filter(id => seen.firstTime(id));
    const kinds = { direct: 0, lid: 0, group: 0, plain: 0, other: 0 };
    fresh.forEach(id => { kinds[classifyId(id)] += 1; });
    const history = fresh.length > HISTORY_BURST;
    return { messages: history ? [] : fresh.map(parseMessageId).filter(Boolean), history, kinds };
  }

  const api = { directionFromPosition, parsePrePlain, normName, directionFromAuthor, shapeOf, classifyId, parseMessageId, phoneFromTitle, ownNumber, makeEvent, buildPayload, Seen, liveMessages, HISTORY_BURST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OrbitCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
