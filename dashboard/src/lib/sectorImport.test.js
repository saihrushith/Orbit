import { describe, expect, it } from 'vitest';
import { parseCsv, sectorContacts } from './sectorImport';

describe('sector contact files', () => {
  it('reads quoted CSV cells and semicolon files', () => {
    expect(parseCsv('﻿Email,Company\r\na@x.test,"Smith, ""Co"""\n')).toEqual([['Email', 'Company'], ['a@x.test', 'Smith, "Co"'], ['']]);
    expect(parseCsv('Email;City\na@x.test;Perth')[1]).toEqual(['a@x.test', 'Perth']);
  });
  it('finds the email column, names columns for {placeholders} and skips bad or repeated addresses', () => {
    const result = sectorContacts([['E-mail ID', 'first name', 'Status', 'No. of staff (approx)', 'City', 'city'],
      ['A@X.test', 'Ann', 'old', '5', 'Perth', 'p'], ['a@x.test', 'Dup'], ['not-an-email', 'Bob'], ['', '', '', '', '', '']]);
    expect(result.columns).toEqual(['First Name', 'File Status', 'No. of staff approx', 'City', 'city 2']);
    expect(result.rows).toEqual([{ Email: 'a@x.test', 'First Name': 'Ann', 'File Status': 'old', 'No. of staff approx': '5', City: 'Perth', 'city 2': 'p' }]);
    expect(result.skipped).toEqual({ noEmail: 1, duplicate: 1 });
  });
  it('says when there is no email column', () => {
    expect(() => sectorContacts([['Name'], ['Ann']])).toThrow(/email column/i);
  });
});
