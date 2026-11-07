// Pure logic of the Orbit Tracker extension. No browser APIs here, so it is tested with Node (node --test extension/).
// It is loaded as a plain script by the extension (it adds `OrbitCore` to the global scope) and with require() by the tests.
(function (root) {
  const ID = /^(true|false)_(\d{6,15})@(c\.us|g\.us|lid)_(.+)$/;

  /** A WhatsApp Web message-row id -> { outgoing, phone, key }, or null when it is not a one-to-one chat with a known number. */
  function parseMessageId(id) {
    const m = ID.exec(String(id || ''));
    if (!m) return null;
    if (m[3] !== 'c.us') return null; // groups and hidden-number chats are ignored
    return { outgoing: m[1] === 'true', phone: '+' + m[2], key: id };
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

  /** The body of an `ingest` call to /api/track. */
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
   * `ids` are the data-id values of the rows that just appeared. Returns the parsed messages to count.
   */
  function liveMessages(ids, seen) {
    const fresh = ids.filter(id => seen.firstTime(id));
    if (fresh.length > HISTORY_BURST) return [];
    return fresh.map(parseMessageId).filter(Boolean);
  }

  const api = { parseMessageId, ownNumber, makeEvent, buildPayload, Seen, liveMessages, HISTORY_BURST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OrbitCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
