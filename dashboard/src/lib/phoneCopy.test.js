import { describe, expect, it } from 'vitest';
import { activityTipText, copyTipText, formatDuration, formatIstTime, isPhoneColumn } from './phoneCopy.js';

describe('isPhoneColumn', () => {
  it('finds phone columns and ignores email columns', () => {
    for (const c of ['PhoneNumber', 'Phone', 'Mobile NO', 'Contact Number', 'phone_number', 'WhatsApp']) expect(isPhoneColumn(c)).toBe(true);
    for (const c of ['Email', 'AlternateEmail', 'Full Name', 'Phone Email', 'Position']) expect(isPhoneColumn(c)).toBe(false);
  });
});

describe('time text', () => {
  it('shows India time and never a zone name', () => {
    expect(formatIstTime('2026-11-04T10:12:00.000Z')).toBe('04 Nov, 3:42 pm');
  });
  it('formats durations', () => {
    expect(formatDuration(45_000)).toBe('45s');
    expect(formatDuration(270_000)).toBe('4m 30s');
    expect(formatDuration(7_500_000)).toBe('2h 5m');
    expect(formatDuration(100_000_000)).toBe('1d 3h');
  });
  it('says what happened for each case', () => {
    expect(copyTipText(undefined)).toBe('Not copied');
    const at = '2026-11-04T10:00:00.000Z';
    expect(copyTipText({ by: 'Asha', at, commentAt: '2026-11-04T10:04:30.000Z' })).toBe('Copied by Asha at 04 Nov, 3:30 pm. Comment updated 4m 30s later.');
    expect(copyTipText({ by: 'Asha', at, commentAt: null }, Date.parse(at) + 120_000)).toBe('Copied by Asha at 04 Nov, 3:30 pm. Comment not updated yet (2m 0s so far).');
  });
});

describe('activityTipText', () => {
  it('says who updated the lead last, or that nothing is recorded, or that it is still checking', () => {
    expect(activityTipText({ by: 'Vivek', what: 'Latest Comments', at: '2026-11-05T09:30:00.000Z' })).toBe(`Last updated by Vivek (Latest Comments) on ${formatIstTime('2026-11-05T09:30:00.000Z')}`);
    expect(activityTipText(null)).toBe('No update recorded for this lead');
    expect(activityTipText(undefined)).toBe('Checking who updated this lead…');
  });
});
