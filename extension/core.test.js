const test = require('node:test');
const assert = require('node:assert/strict');
const { directionFromPosition, parsePrePlain, normName, directionFromAuthor, shapeOf, classifyId, parseMessageId, phoneFromTitle, ownNumber, makeEvent, buildPayload, Seen, liveMessages } = require('./core.js');

test('message ids give direction and the lead number; groups are ignored; hidden numbers have no phone yet', () => {
  assert.deepEqual(parseMessageId('true_919876543210@c.us_3EB0ABC'), { outgoing: true, phone: '+919876543210', key: 'true_919876543210@c.us_3EB0ABC' });
  assert.equal(parseMessageId('false_61400111222@c.us_AAA').outgoing, false);
  assert.equal(parseMessageId('true_120363043210987654@g.us_3EB0_919876543210@c.us'), null);
  assert.deepEqual(parseMessageId('false_123456789012345@lid_XYZ'), { outgoing: false, phone: null, key: 'false_123456789012345@lid_XYZ' });
  assert.equal(parseMessageId('garbage'), null);
  assert.equal(parseMessageId(undefined), null);
});

test('classifying ids', () => {
  assert.equal(classifyId('true_919876543210@c.us_A'), 'direct');
  assert.equal(classifyId('false_123456789012345@lid_A'), 'lid');
  assert.equal(classifyId('true_120363043210987654@g.us_A_x'), 'group');
  assert.equal(classifyId('3EB0A1B2C3D4E5F6A7B8C9'), 'plain');
  assert.equal(classifyId('x'), 'other');
});

test('a chat header that is a number gives the phone; a saved name does not', () => {
  assert.equal(phoneFromTitle('+91 98765 43210'), '+919876543210');
  assert.equal(phoneFromTitle('+61 400 111 222'), '+61400111222');
  assert.equal(phoneFromTitle('Priya Sharma'), null);
  assert.equal(phoneFromTitle(''), null);
  assert.equal(phoneFromTitle('12'), null);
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
  assert.deepEqual(JSON.parse(buildPayload('+911111111111', [])).events, []); // heartbeat
});

test('live messages count, a page of history does not, and nothing is counted twice', () => {
  const seen = new Seen();
  const history = Array.from({ length: 20 }, (_, i) => `false_919876543210@c.us_H${i}`);
  const opened = liveMessages(history, seen);
  assert.deepEqual(opened.messages, []); assert.equal(opened.history, true); assert.equal(opened.kinds.direct, 20);
  assert.equal(liveMessages(['true_919876543210@c.us_N1'], seen).messages.length, 1);
  assert.equal(liveMessages(['true_919876543210@c.us_N1'], seen).messages.length, 0); // redrawn
  assert.equal(liveMessages(history.slice(0, 1), seen).messages.length, 0);            // history row seen again
  const two = liveMessages(['false_61400111222@c.us_N2', 'true_61400111222@c.us_N3'], seen);
  assert.deepEqual(two.messages.map(m => m.outgoing), [false, true]);
});

test('hidden-number rows are returned without a phone so the page can read it from the header', () => {
  const out = liveMessages(['false_123456789012345@lid_N1', 'true_120363043210987654@g.us_G1_x'], new Seen());
  assert.equal(out.messages.length, 1); assert.equal(out.messages[0].phone, null);
  assert.deepEqual(out.kinds, { direct: 0, lid: 1, group: 1, plain: 0, other: 0 });
});

test('Seen forgets the oldest ids past its limit', () => {
  const s = new Seen(2);
  s.firstTime('a'); s.firstTime('b'); s.firstTime('c');
  assert.equal(s.firstTime('a'), true);
});

test('shapes hide every digit and letter', () => {
  assert.equal(shapeOf('true_919876543210@c.us_3EB0ABC'), 'xxxx_999999999999@x.xx_9xx9xxx');
  assert.equal(shapeOf(''), '');
});

test('plain message codes are messages whose direction and number come from the page', () => {
  const out = liveMessages(['3EB0A1B2C3D4E5F6A7B8C9'], new Seen());
  assert.deepEqual(out.messages, [{ outgoing: null, phone: null, key: '3EB0A1B2C3D4E5F6A7B8C9' }]);
  assert.equal(out.kinds.plain, 1);
});

test('bubble prefix gives the author; the author against the chat header gives the direction', () => {
  assert.deepEqual(parsePrePlain('[10:32 am, 11/7/2026] Priya Sharma: '), { stamp: '10:32 am, 11/7/2026', author: 'Priya Sharma' });
  assert.equal(parsePrePlain('hello'), null);
  assert.equal(normName('Priya  S.'), 'priyas');
  assert.equal(directionFromAuthor('Priya Sharma', 'priya sharma'), 'in');
  assert.equal(directionFromAuthor('+91 98765 43210', '+919876543210'), 'in');
  assert.equal(directionFromAuthor('Sales Team', 'Priya Sharma'), 'out');
  assert.equal(directionFromAuthor('', 'Priya'), null);
});

test('events carry the message text, trimmed and capped', () => {
  const m = { outgoing: false, phone: '+919876543210' };
  assert.equal(makeEvent(m, 0, 'x', '  Hello there ').body, 'Hello there');
  assert.equal(makeEvent(m, 0, 'x', 'a'.repeat(2000)).body.length, 1000);
  assert.equal('body' in makeEvent(m, 0, 'x', '   '), false);
  assert.equal('body' in makeEvent(m, 0, 'x'), false);
});

test('a bubble on the right of the pane was sent, on the left was received', () => {
  const pane = { left: 400, right: 1400 };
  assert.equal(directionFromPosition({ left: 1000, right: 1300 }, pane), 'out');
  assert.equal(directionFromPosition({ left: 450, right: 800 }, pane), 'in');
  assert.equal(directionFromPosition({ left: 0, right: 0 }, pane), null);   // not on screen
  assert.equal(directionFromPosition(null, pane), null);
});
