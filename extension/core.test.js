const test = require('node:test');
const assert = require('node:assert/strict');
const { parseMessageId, ownNumber, makeEvent, buildPayload, Seen, liveMessages } = require('./core.js');

test('message ids give direction and the lead number, groups and hidden numbers are ignored', () => {
  assert.deepEqual(parseMessageId('true_919876543210@c.us_3EB0ABC'), { outgoing: true, phone: '+919876543210', key: 'true_919876543210@c.us_3EB0ABC' });
  assert.equal(parseMessageId('false_61400111222@c.us_AAA').outgoing, false);
  assert.equal(parseMessageId('true_120363043210987654@g.us_3EB0_919876543210@c.us'), null);
  assert.equal(parseMessageId('false_123456789012345@lid_XYZ'), null);
  assert.equal(parseMessageId('garbage'), null);
  assert.equal(parseMessageId(undefined), null);
});

test('own number from the WhatsApp Web session id', () => {
  assert.equal(ownNumber('"919876543210:12@c.us"'), '+919876543210');
  assert.equal(ownNumber('61400111222@c.us'), '+61400111222');
  assert.equal(ownNumber('nothing'), null);
});

test('event and payload match what the server expects', () => {
  const e = makeEvent(parseMessageId('true_919876543210@c.us_A'), Date.parse('2026-11-07T10:00:00Z'), '+911111111111');
  assert.deepEqual(e, { kind: 'whatsapp_message', direction: 'out', phone: '+919876543210', startedAt: '2026-11-07T10:00:00.000Z', durationSec: 0, missed: false, line: '+911111111111' });
  const body = JSON.parse(buildPayload('+911111111111', [e]));
  assert.equal(body.action, 'ingest'); assert.equal(body.workWhatsapp, '+911111111111'); assert.equal(body.events.length, 1);
});

test('live messages count, a page of history does not, and nothing is counted twice', () => {
  const seen = new Seen();
  const history = Array.from({ length: 20 }, (_, i) => `false_919876543210@c.us_H${i}`);
  assert.deepEqual(liveMessages(history, seen), []);                    // chat opened: baseline only
  assert.equal(liveMessages(['true_919876543210@c.us_N1'], seen).length, 1);
  assert.equal(liveMessages(['true_919876543210@c.us_N1'], seen).length, 0); // redrawn
  assert.equal(liveMessages(history.slice(0, 1), seen).length, 0);       // history row seen again
  const two = liveMessages(['false_61400111222@c.us_N2', 'true_61400111222@c.us_N3'], seen);
  assert.deepEqual(two.map(m => m.outgoing), [false, true]);
});

test('Seen forgets the oldest ids past its limit', () => {
  const s = new Seen(2);
  s.firstTime('a'); s.firstTime('b'); s.firstTime('c');
  assert.equal(s.firstTime('a'), true);
});
