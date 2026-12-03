import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPilot } from './pilot.mjs';
import { fields, fieldOptions, followupParts, followupTimestamp, TIMES } from '../../dashboard/src/lib/salesforceEnquiries.js';
import { validateEnquiryRequest } from '../../dashboard/api/_lib/salesforceEnquiries.js';

const opp = 'a0R000000000000AAA';
const headers = ['Code', 'Member', 'Company', 'Owner(s)', 'Main Contact (FOH)', 'Owners Email', 'Address'];
const codes = ['CAN-04', 'AUK-09', 'NLD-01', 'AUK-10', 'MBH-01'];
const source = () => [headers, ...codes.map((code, i) => [code, 'Member ' + i, i ? 'Company ' + i : ' ', 'Owner', '021 123 4567',
  i === 2 || i === 4 ? 'a@example.test; b@example.test' : 'a@example.test', 'NZ'])];

test('pilot stays bounded and maps Company, Member and both owner emails', () => {
  const rows = buildPilot(source(), opp, 'alternate');
  assert.deepEqual(rows.map(row => row.code), codes);
  assert.equal(rows[0].values.Name, 'Member 0');
  assert.equal(rows[1].values.Name, 'Company 1');
  assert.equal(rows[4].values.SCSCHAMPS__Alternate_Email__c, 'b@example.test');
  assert.equal(rows[4].values.SCSCHAMPS__Email__c, 'a@example.test');
  assert.equal(rows[0].values.Location__c, 'New Zealand');
  assert.throws(() => buildPilot(source().slice(0, 5), opp, 'alternate'), /exactly five/);
  assert.throws(() => buildPilot(source(), opp), /two owner emails/);
  assert.throws(() => buildPilot(source(), 'Keerthana', 'alternate'), /verified Opportunity ID/);
  const moved = source();
  [moved[2], moved[3]] = [moved[3], moved[2]];
  assert.throws(() => buildPilot(moved, opp, 'alternate'), /rows have moved/);
});

test('CRM dependent picklists and New Zealand quarter-hour times', () => {
  const interest = fields.find(field => field.name === 'Prospect_Interest_Area__c');
  assert(fieldOptions(interest, { Prospect_Industry__c: 'Automobile' }).some(item => item.value === 'Vehicle Sales'));
  assert(!fieldOptions(interest, { Prospect_Industry__c: 'Automobile' }).some(item => item.value === 'Medical Equipment'));
  assert.equal(TIMES.length, 96);
  assert.deepEqual(followupParts(followupTimestamp('2026-12-04', '23:45')), { day: '2026-12-04', time: '23:45' });
  assert.throws(() => followupTimestamp('2026-09-27', '02:15'), /clock change/);
  assert.throws(() => followupTimestamp('2026-04-05', '02:15'), /clock change/);
});

test('dashboard rejects invalid field values before queuing edits', () => {
  const values = buildPilot(source(), opp, 'alternate')[2].values;
  const base = { op: 'save', requestId: '11111111-1111-4111-8111-111111111111', values };
  assert.deepEqual(validateEnquiryRequest(base).values, values);
  assert.throws(() => validateEnquiryRequest({ ...base, values: { ...values, Prospect_Interest_Area__c: 'Medical Equipment' } }), /active value/);
  assert.throws(() => validateEnquiryRequest({ ...base, values: { ...values, Opportunity_Name__c: 'Keerthana' } }), /Select an Opportunity/);
  assert.throws(() => validateEnquiryRequest({ ...base, values: { ...values, SCSCHAMPS__Email__c: 'a@example.test;b@example.test' } }), /single email/);
});
