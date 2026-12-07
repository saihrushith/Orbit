import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { activeVersions, outreachLists, outreachSectorKey, defaultDrafts, normalizeDrafts, outreachBodyOfFull, outreachCodeBlock, outreachFullHtml, outreachHtmlToText, outreachPlaceholders, outreachStepName, outreachSteps, outreachTextToHtml, outreachUniq, renderOutreach } from './outreachEmail';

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

describe('placeholders are column names', () => {
  const draft = (body, subject = 'Hi {{First Name}}') => normalizeDrafts('sales', { lists: { construction: { steps: [{ subject, body }] } } });
  it('fills any column, with {X} or {{X}}, and leaves an empty column blank', () => {
    const contact = { 'First Name': 'Ravi', Industry: 'construction companies', State: '', Email: 'r@b.com' };
    const m = renderOutreach(draft('We work with Australian {Industry} in {State}. Does {{Company Name}} agree?'), 'construction', 0, contact, []);
    expect(m.subject).toBe('Hi Ravi');
    expect(m.html).toContain('We work with Australian construction companies in . Does your organisation agree?');
  });

  it('reads the new lists by their own headers too, and never touches CSS braces in HTML', () => {
    const d = normalizeDrafts('sales', { lists: { construction: { steps: [{ subject: 'x', body: '', html: '<style>p { margin:0 }</style><p>{Email ID}</p>' }] } } });
    const m = renderOutreach(d, 'construction', 0, { Email: 'a@b.com' }, []);
    expect(m.html).toContain('<style>p { margin:0 }</style><p>a@b.com</p>');
  });

  it('lists the placeholders of a draft once each, and "* " lines are bullets', () => {
    expect(outreachPlaceholders(['Hi {{First Name}}, {Industry}', 'Does {Company Name} / {first name}?'])).toEqual(['First Name', 'Industry', 'Company Name']);
    expect(renderOutreach(draft('Help with:\n* Visas\n* PR'), 'construction', 0, {}, []).html).toContain('<ul><li>Visas</li><li>PR</li></ul>');
  });
});

describe('adding and deleting follow-ups', () => {
  it('keeps the saved number of emails, never more than a list can hold', () => {
    const three = normalizeDrafts('maria', { lists: { healthcare: { steps: [{ subject: 'a', body: 'b' }, { subject: 'c', body: 'd' }, { subject: 'e', body: 'f' }] } } });
    expect(three.lists.healthcare.steps).toHaveLength(3);
    expect(outreachSteps(three, 'healthcare')).toHaveLength(3);
    const tooMany = normalizeDrafts('maria', { lists: { healthcare: { steps: Array.from({ length: 12 }, () => ({ subject: 's', body: 'b' })) } } });
    expect(tooMany.lists.healthcare.steps).toHaveLength(9);   // first email + the 8 follow-up columns of its sheet
    expect(normalizeDrafts('maria', { lists: { healthcare: { steps: [] } } }).lists.healthcare.steps).toHaveLength(1);
    expect(normalizeDrafts('maria', null).lists.universities.steps).toHaveLength(6);
  });

  it('names the emails First email, Follow-up 1, 2, ...', () => {
    expect([0, 1, 5].map(outreachStepName)).toEqual(['First email', 'Follow-up 1', 'Follow-up 5']);
  });
});

describe('whole-email HTML (footer included)', () => {
  it('sends the HTML exactly, adding no footer, and quotes it as it is under a follow-up', () => {
    const d = normalizeDrafts('maria', { lists: { universities: { steps: [
      { subject: 'A', body: '', html: '<p>Hi {First Name}</p><p>Cheers, Rahul</p>', htmlFull: true },
      { subject: 'B', body: 'Again' }] } } });
    const first = renderOutreach(d, 'universities', 0, row, []);
    expect(first.html).toBe('<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;"><p>Hi Priya</p><p>Cheers, Rahul</p></div>');
    const second = renderOutreach(d, 'universities', 1, row, []);
    expect(second.html).toContain('<p>Hi Priya</p><p>Cheers, Rahul</p>');
    expect(second.html.match(/Kind regards,/g)).toHaveLength(1);   // only the text follow-up gets the mailbox footer
  });

  it('turns an HTML email saved without its footer into the whole email, so it looks the same', () => {
    const old = { lists: { universities: { steps: [{ subject: 'A', body: '', html: '<p>Hi {First Name}</p>' }] } } };
    const d = normalizeDrafts('maria', old);
    expect(d.lists.universities.steps[0].htmlFull).toBe(true);
    expect(d.lists.universities.steps[0].html).toContain('Kind regards,');
    expect(renderOutreach(d, 'universities', 0, row, []).html).toBe(renderOutreach({ ...d, lists: { universities: { steps: old.lists.universities.steps } } }, 'universities', 0, row, []).html);
  });

  it('keeps only the email\'s own words for the plain text', () => {
    const d = normalizeDrafts('maria', null);
    const full = outreachFullHtml(d, 0, '<p>Hello {First Name}</p>');
    expect(outreachBodyOfFull(d, 0, full).trim()).toBe('<p>Hello {First Name}</p>');
  });
});

describe('outreachHtmlToText', () => {
  it('turns HTML back into the editor text: paragraphs, line breaks, bullets, entities, placeholders', () => {
    const html = '<p>Hi {{First Name}},<br>We help {Industry} &amp; more.</p>\n<ul><li>Visas</li><li>PR</li></ul>\n<p><b>Thanks</b></p>';
    expect(outreachHtmlToText(html)).toBe('Hi {{First Name}},\nWe help {Industry} & more.\n- Visas\n- PR\n\nThanks');
  });

  it('gives back the same text a text draft was made from', () => {
    const text = 'Hi {First Name},\n\nWe can help with:\n- Sponsorship\n- PR\n\nThanks';
    expect(outreachHtmlToText(outreachTextToHtml(text))).toBe(text);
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

describe('sectors and versions', () => {
  const saved = { lists: { m_aged_care: { label: 'Aged care', columns: ['Suburb'], versions: ['A', 'B'], off: [], steps: [
    { subject: 'Hello {Suburb}', body: 'A body', alt: { B: { subject: 'Hey {Suburb}' } } },
    { subject: 'Again', body: 'A again', gap: 4, alt: { B: { body: 'B again' } } }] } } };

  it('keeps added sectors with their columns, gaps and versions', () => {
    const d = normalizeDrafts('maria', saved);
    expect(outreachLists('maria', d).at(-1)).toMatchObject({ key: 'm_aged_care', label: 'Aged care', table: 'el_m_aged_care' });
    expect(outreachLists('sales', d).some(l => l.custom)).toBe(false);
    expect(d.lists.m_aged_care.steps[1].gap).toBe(4);
    expect(activeVersions(d.lists.m_aged_care)).toEqual(['A', 'B']);
    expect(activeVersions({ versions: ['A', 'B'], off: ['A'] })).toEqual(['B']);
  });

  it('renders a version with its own parts and A everywhere else', () => {
    const d = normalizeDrafts('maria', saved);
    const first = renderOutreach(d, 'm_aged_care', 0, { Suburb: 'Carlton' }, [], 'B');
    expect(first.subject).toBe('Hey Carlton');
    expect(first.html).toContain('A body');
    const second = renderOutreach(d, 'm_aged_care', 1, { Suburb: 'Carlton' }, [], 'B');
    expect(second.subject).toBe('Again');
    expect(second.html).toContain('B again');
    expect(renderOutreach(d, 'm_aged_care', 1, {}, [], 'A').html).toContain('A again');
  });

  it('makes a table-safe key that is not taken', () => {
    expect(outreachSectorKey('sales', 'Aged Care & NDIS!', ['s_aged_care_ndis'])).toBe('s_aged_care_ndis_2');
  });
});
