import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { defaultDrafts, normalizeDrafts, outreachCodeBlock, outreachSteps, outreachTextToHtml, outreachUniq, renderOutreach } from './outreachEmail';

const row = { 'First Name': 'Priya', 'Full name ': 'Priya Shah', 'Company Name': 'St  Mary <Hospital>', Email: 'priya@stmary.org' };

describe('renderOutreach', () => {
  const drafts = defaultDrafts('maria');

  it('builds the Healthcare first email with the name, company, signature, logo and disclaimer', () => {
    const m = renderOutreach(drafts, 'healthcare', 0, row, []);
    expect(m.subject).toBe('Employer Sponsorship Support | St Mary <Hospital>');
    expect(m.html).toContain('<p>Hi Priya,</p>');
    expect(m.html).toContain('Is St Mary &lt;Hospital&gt; currently recruiting');
    expect(m.html).toContain('<p style="margin-bottom:2px;">Kind regards,<br>Maria | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>');
    expect(m.html.match(/<img /g)).toHaveLength(1);
    expect(m.html).toContain('Disclaimer: The contents');
  });

  it('quotes the earlier emails under a follow-up, newest first, with the logo only on the quoted first email', () => {
    const m = renderOutreach(drafts, 'healthcare', 2, row, ['2026-11-20T01:00:00Z', '2026-11-24T01:00:00Z']);
    expect(m.subject).toBe('Re: Visa pathways for your overseas employees');
    const i1 = m.html.indexOf('Re: Employer Sponsorship Support | St Mary &lt;Hospital&gt;');
    const i0 = m.html.indexOf('<b>Subject:</b> Employer Sponsorship Support');
    expect(i1).toBeGreaterThan(0);
    expect(i0).toBeGreaterThan(i1);
    expect(m.html).toContain('<b>Sent:</b> Tuesday, November 24, 2026, 6:30 AM');
    expect(m.html).toContain('<b>To:</b> priya@stmary.org');
    expect(m.html.match(/<img /g)).toHaveLength(1);
  });

  it('turns "- " lines into a bullet list', () => {
    const m = renderOutreach(drafts, 'healthcare', 4, row, []);
    expect(m.html).toContain('<ul><li>Employer sponsorship</li><li>Nomination applications</li>');
    expect(m.subject).toBe('RE: Should I close the loop, Priya?');
  });

  it('falls back to "there" and "your organisation", and reads Email ID for the new lists', () => {
    const d = normalizeDrafts('maria', { lists: { universities: { steps: [{ subject: 'Hello {Company Name}', body: 'Hi {First Name}' }] } } });
    const m = renderOutreach(d, 'universities', 0, { 'Email ID': 'a@uni.edu' }, []);
    expect(m.subject).toBe('Hello your organisation');
    expect(m.html).toContain('<p>Hi there</p>');
  });

  it('sends nothing from a step that has no draft, and stops a list at its first empty step', () => {
    const d = normalizeDrafts('sales', { lists: { construction: { steps: [{ subject: 'A', body: 'B' }, { subject: '', body: 'x' }, { subject: 'C', body: 'D' }] } } });
    expect(outreachSteps(d, 'construction')).toHaveLength(1);
    expect(renderOutreach(d, 'construction', 1, row, [])).toBeNull();
    expect(renderOutreach(d, 'hospitality', 0, row, [])).toBeNull();
  });
});

describe('HTML emails', () => {
  it('uses a step written in HTML as it is, fills the placeholders and still adds the footer', () => {
    const d = normalizeDrafts('maria', { lists: { universities: { steps: [{ subject: 'Hi', body: '', html: '<table><tr><td>Dear {First Name} at {Company Name}</td></tr></table>' }] } } });
    const m = renderOutreach(d, 'universities', 0, row, []);
    expect(m.html).toContain('<table><tr><td>Dear Priya at St Mary &lt;Hospital&gt;</td></tr></table>');
    expect(m.html).toContain('Kind regards,');
    expect(outreachSteps(d, 'universities')).toHaveLength(1);
  });

  it('turns a text draft into HTML with the placeholders kept', () => {
    expect(outreachTextToHtml('Hi {First Name},\n\n- one\n- two')).toBe('<p>Hi {First Name},</p>\n<ul><li>one</li><li>two</li></ul>');
  });

  it('adds the invisible 20-character send suffix', () => {
    expect(outreachUniq()).toMatch(/^[​‌]{20}$/);
  });
});

describe('normalizeDrafts', () => {
  it('keeps saved text, fills missing places from the defaults and checks emails a day', () => {
    const d = normalizeDrafts('maria', { sender: 'Rahul', footer: { signature: 'Thanks' }, lists: { healthcare: { perDay: 'lots' }, universities: { perDay: 40 } } });
    expect(d.sender).toBe('Rahul');
    expect(d.footer.signature).toBe('Thanks');
    expect(d.footer.logo).toMatch(/^https:/);
    expect(d.lists.healthcare.perDay).toBe(100);
    expect(d.lists.healthcare.steps).toHaveLength(5);
    expect(d.lists.universities.perDay).toBe(40);
    expect(d.lists.universities.steps).toHaveLength(6);
  });
});

describe('outreachCodeBlock', () => {
  it('is plain JavaScript that runs on its own (as pasted into n8n)', () => {
    const src = fs.readFileSync(path.join(__dirname, 'outreachEmail.js'), 'utf8');
    const block = outreachCodeBlock(src);
    expect(block).not.toMatch(/\bimport\b|\bexport\b/);
    const render = new Function(block + '\nreturn renderOutreach;')();
    expect(render(defaultDrafts('maria'), 'healthcare', 0, row, []).subject).toBe('Employer Sponsorship Support | St Mary <Hospital>');
  });
});
