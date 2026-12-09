// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanPastedHtml, plainTextToHtml, toEditorHtml, toEmailHtml } from './emailEditorHtml';

const tags = (html) => html.replace(/ (style|class|dir|id)="[^"]*"/g, '').replace(/<\/?span>/g, '').replace(/\n/g, '');

describe('pasting', () => {
  it('turns Word lists (paragraphs with typed bullets) into real lists, nested and numbered', () => {
    const item = (level, mark, text) => `<p class="MsoListParagraph" style="mso-list:l0 level${level} lfo1"><!--[if !supportLists]--><span style="mso-list:Ignore">${mark}<span>&nbsp;&nbsp; </span></span><!--[endif]-->${text}<o:p></o:p></p>`;
    const word = `<p class="MsoNormal">We offer:</p>${item(1, '·', 'Sponsorship')}${item(2, 'o', 'Subclass 482')}${item(1, '·', 'Visas')}<p class="MsoNormal">Steps</p>${item(1, '1.', 'Call')}${item(1, '2.', 'Apply')}`;
    expect(tags(cleanPastedHtml(word))).toBe('<p>We offer:</p><ul><li>Sponsorship<ul><li>Subclass 482</li></ul></li><li>Visas</li></ul><p>Steps</p><ol><li>Call</li><li>Apply</li></ol>');
  });

  it('keeps Gmail lines together and its blank lines as new paragraphs', () => {
    const gmail = '<div dir="ltr"><div>Hi Priya,</div><div><br></div><div>First line</div><div>Second line</div><div><br></div><div><br></div><div>• one</div><div>• two</div></div>';
    expect(tags(cleanPastedHtml(gmail))).toContain('<p>Hi Priya,</p><p>First line<br>Second line</p><p></p><ul><li>one</li><li>two</li></ul>');
  });

  it('keeps Google Docs spacing and drops its fake bold wrapper', () => {
    const p = (t) => `<p style="margin-top:0pt;margin-bottom:0pt"><span style="white-space:pre-wrap">${t}</span></p>`;
    const docs = `<b id="docs-internal-guid-1" style="font-weight:normal">${p('Hello')}<br>${p('Next')}<ul><li>${p('a')}</li></ul></b>`;
    expect(tags(cleanPastedHtml(docs))).toBe('<p>Hello</p><p>Next</p><ul><li><p>a</p></li></ul>');
  });

  it('reads bullets, numbering, spacing and blank lines from plain text', () => {
    expect(plainTextToHtml('Hi,\n\nWe  help:\n• one\n  • inner\n• two\n\n\n1. call\n2. apply')).toBe(
      '<p>Hi,</p><p>We  help:</p><ul><li>one<ul><li>inner</li></ul></li><li>two</li></ul><p></p><ol><li>call</li><li>apply</li></ol>'.replace('We  help', 'We &nbsp;help'));
  });
});

describe('the emailed HTML', () => {
  it('has tight styled bullets, keeps empty lines and spaces, and leaves placeholders fillable', () => {
    const out = toEmailHtml('<p>Hi {First  Name}</p><p></p><p>a   b</p><ul><li><p>one</p></li></ul><p></p>');
    expect(out).toBe('<p>Hi {First  Name}</p><p><br></p><p>a &nbsp;&nbsp;b</p><ul style="margin:1em 0;padding-left:32px;"><li>one</li></ul>'.replace('{First  Name}', '{First  Name}'));
    expect(toEditorHtml('<p><br></p>')).toBe('<p></p>');
  });
});
