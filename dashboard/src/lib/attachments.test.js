import { describe, expect, it } from 'vitest';
import { MAX_FILES, MAX_TOTAL_BYTES, attachmentProblem, cleanFileName, decodeAttachments, sizeText } from './attachments.js';

const file = (name, text = 'hello', type = 'text/plain') => ({ name, type, data: Buffer.from(text).toString('base64') });

describe('attachments', () => {
  it('checks the list in the browser before anything is sent', () => {
    expect(attachmentProblem([{ name: 'cv.pdf', size: 1000 }])).toBe('');
    expect(attachmentProblem([])).toBe('');
    expect(attachmentProblem(Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ name: `f${i}.pdf`, size: 10 })))).toMatch(`at most ${MAX_FILES}`);
    expect(attachmentProblem([{ name: 'setup.exe', size: 10 }])).toMatch('programs and scripts');
    expect(attachmentProblem([{ name: 'a.pdf', size: MAX_TOTAL_BYTES }, { name: 'b.pdf', size: 1 }])).toMatch('together');
  });

  it('turns the request\'s files into what the mail library sends', () => {
    expect(decodeAttachments(undefined)).toEqual([]);
    const [a] = decodeAttachments([file('offer letter.pdf', 'PDFDATA', 'application/pdf')]);
    expect(a).toMatchObject({ filename: 'offer letter.pdf', contentType: 'application/pdf' });
    expect(a.content.toString()).toBe('PDFDATA');
  });

  it('cleans the file name and falls back to a plain type', () => {
    expect(cleanFileName('..\\..\\evil/name?.pdf')).toBe('.._.._evil_name_.pdf');
    expect(cleanFileName('')).toBe('file');
    expect(decodeAttachments([file('a.bin', 'x', 'not a type')])[0].contentType).toBe('application/octet-stream');
  });

  it('refuses programs, scripts, damaged data, too many files and too much data', () => {
    expect(() => decodeAttachments([file('run.EXE')])).toThrow('programs and scripts');
    expect(() => decodeAttachments([file('a.pdf'), { name: 'b.pdf', data: '<<not base64>>' }])).toThrow('could not be read');
    expect(() => decodeAttachments('nope')).toThrow('Invalid attachments');
    expect(() => decodeAttachments(Array.from({ length: MAX_FILES + 1 }, (_, i) => file(`f${i}.txt`)))).toThrow('at most');
    expect(() => decodeAttachments([{ name: 'big.pdf', data: Buffer.alloc(MAX_TOTAL_BYTES + 1).toString('base64') }])).toThrow('too big');
    try { decodeAttachments([file('x.exe')]); } catch (e) { expect(e.status).toBe(400); }
  });

  it('writes sizes in plain words', () => {
    expect([500, 2048, 3 * 1024 * 1024].map(sizeText)).toEqual(['500 B', '2 KB', '3 MB']);
  });
});
