import { describe, expect, it } from 'vitest';
import { isFlatWrapper, readableText } from './emailText.js';

const flat = 'No urgent action needed. Install your next kernel update and restart your VPS when it is available. Hostinger Security update. A new Linux kernel vulnerability was found. Hello, On October 29, a security vulnerability was announced in the Linux kernel (CVE-2026-98432 ( https://clicks.example.com/f/a/abc~~/def~/ ) ). It affects how Linux handles new network connections. We have already protected your VPS.';

describe('readableText', () => {
  it('puts paragraph breaks and links on their own lines in a one-line mail', () => {
    const out = readableText(flat);
    expect(out.split('\n').length).toBeGreaterThan(4);
    expect(out).toContain('https://clicks.example.com/f/a/abc~~/def~/');
    expect(out.split('\n').some(l => /^\(?\s*https:\/\/clicks/.test(l.trim()))).toBe(true);
  });
  it('leaves text that already has line breaks, and short text, alone', () => {
    expect(readableText('Hello\n\nThanks for your reply. Call me on Monday.')).toBe('Hello\n\nThanks for your reply. Call me on Monday.');
    expect(readableText('Short one-liner. Fine.')).toBe('Short one-liner. Fine.');
  });
});

describe('isFlatWrapper', () => {
  it('spots the old one-line wrapper but not real html', () => {
    expect(isFlatWrapper('<div style="font-family:sans-serif;font-size:13px;line-height:1.5;">one line</div>')).toBe(true);
    expect(isFlatWrapper('<div style="font-family:sans-serif;font-size:13px;line-height:1.5;">a<br/>b</div>')).toBe(false);
    expect(isFlatWrapper('<html><body><p>hi</p></body></html>')).toBe(false);
  });
});
