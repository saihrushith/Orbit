import { describe, expect, it } from 'vitest';
import { parseCsv, sectorContacts } from './sectorImport';

describe('sector contact files', () => {
  it('reads quoted CSV cells and semicolon files', () => {
    expect(parseCsv('﻿Email,Company\r\na@x.test,"Smith, ""Co"""\n')).toEqual([['Email', 'Company'], ['a@x.test', 'Smith, "Co"'], ['']]);
    expect(parseCsv('Email;City\na@x.test;Perth')[1]).toEqual(['a@x.test', 'Perth']);
  });
  it("keeps the file's column names and order, and skips bad or repeated addresses", () => {
    const result = sectorContacts([['City', 'E-mail', 'first name', 'status', 'No. of staff (approx)', 'city', 'id'],
      ['Perth', 'A@X.test', 'Ann', 'safe', '5', 'p', '9'], ['', 'a@x.test', 'Dup'], ['', 'not-an-email', 'Bob'], ['', '', '', '', '', '', '']]);
    expect(result.columns).toEqual(['City', 'E-mail', 'first name', 'Status', 'No. of staff (approx)', 'city 2', 'File id']);
    expect(result.colMap).toEqual({ Email: 'E-mail' });
    expect(result.rows).toEqual([{ City: 'Perth', 'E-mail': 'a@x.test', 'first name': 'Ann', Status: 'safe', 'No. of staff (approx)': '5', 'city 2': 'p', 'File id': '9' }]);
    expect(result.skipped).toEqual({ noEmail: 1, duplicate: 1 });
  });
  it("reads the team's sheet layout: Mailing Date and F, F1, F2 are the sent dates", () => {
    const result = sectorContacts([['F1', 'Email ID', 'Response', 'Mailing Date', 'F', 'F1', 'Followup Cold'],
      ['Cat', 'a@x.test', '', '12/5/2026', '25/12/2026', '', '']]);
    expect(result.columns).toEqual(['F1', 'Email ID', 'Response', 'Mailing Date', 'F', 'F1 2', 'Followup Cold']);
    expect(result.colMap).toEqual({ Email: 'Email ID', 'Main Sent Date': 'Mailing Date', 'Follow-up 1 Sent Date': 'F', 'Follow-up 2 Sent Date': 'F1 2', 'Follow-up 5 Sent Date': 'Followup Cold', 'Lead Class': 'Response' });
    expect(result.rows).toEqual([{ F1: 'Cat', 'Email ID': 'a@x.test', 'Mailing Date': '2026-12-05', F: '2026-12-25' }]);
  });
  it('says when there is no email column', () => {
    expect(() => sectorContacts([['Name'], ['Ann']])).toThrow(/email column/i);
  });
});
