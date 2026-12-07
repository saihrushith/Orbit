import test from 'node:test';
import assert from 'node:assert/strict';
import { outreachSchedule, outreachScheduleDefaults, sendDelayMs } from '../../dashboard/src/lib/outreachAutomation.js';

test('runs start the set seconds apart plus 0-4 s, counting the time the run took', () => {
  assert.equal(sendDelayMs(30, 0, () => 0), 30000);
  assert.equal(sendDelayMs(30, 0, () => 0.5306), 32122);
  assert.equal(sendDelayMs(30, 7000, () => 0.5), 25000);
  assert.equal(sendDelayMs(5, 20000, () => 0.5), 0);
});

test('any gap from 1 second is accepted', () => {
  assert.equal(outreachSchedule('maria', { ...outreachScheduleDefaults('maria'), cadenceSeconds: 30 }).cadenceSeconds, 30);
  assert.throws(() => outreachSchedule('maria', { ...outreachScheduleDefaults('maria'), cadenceSeconds: 0 }), /between 1 and/);
});
