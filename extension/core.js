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

  function makeEvent(parsed, nowMs, line) {
    return {
      kind: 'whatsapp_message', direction: parsed.outgoing ? 'out' : 'in', phone: parsed.phone,
      startedAt: new Date(nowMs).toISOString(), durationSec: 0, missed: false, line
    };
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

  const api = { shapeOf, classifyId, parseMessageId, phoneFromTitle, ownNumber, makeEvent, buildPayload, Seen, liveMessages, HISTORY_BURST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OrbitCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
