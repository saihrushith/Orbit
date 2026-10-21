// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { escapeHtml, sanitizeEmailHtml } from './security.js';

describe('sanitizeEmailHtml', () => {
  it('removes scripts and inline event handlers', () => {
    const out = sanitizeEmailHtml('<p>Hi</p><script>alert(1)</script><img src="x.png" onerror="alert(2)">');
    expect(out).not.toMatch(/script/i);
    expect(out).not.toMatch(/onerror/i);
    expect(out).toContain('<p>Hi</p>');
  });

  it('removes javascript: links and forms', () => {
    const out = sanitizeEmailHtml('<a href="javascript:steal()">x</a><form action="https://evil"><input name="p"></form>');
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toMatch(/<form|<input/i);
  });

  it('keeps formatting and makes links open safely', () => {
    const out = sanitizeEmailHtml('<a href="https://example.com" style="color:red"><strong>link</strong></a>');
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('<strong>link</strong>');
  });
});

describe('escapeHtml', () => {
  it('escapes markup', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });
});
