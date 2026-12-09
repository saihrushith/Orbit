// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { defaultDrafts, outreachFooterHtml } from '../lib/outreachEmail';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const store = vi.hoisted(() => ({ value: '' }));
const upsert = vi.hoisted(() => vi.fn());
const sendOutreachTest = vi.hoisted(() => vi.fn(async () => ({ success: true })));
vi.mock('../lib/emailClient', () => ({ sendOutreachTest }));
const appendAtsRows = vi.hoisted(() => vi.fn(async () => ({ added: 1 })));
vi.mock('../lib/atsClient', () => ({ appendAtsRows, loadAts: vi.fn(async () => ({ rows: [] })) }));
vi.mock('../lib/sectorImport', () => ({ readContactFile: vi.fn(async () => ({ columns: ['Email', 'City'], colMap: {}, rows: [{ Email: 'a@x.test', City: 'Perth' }], skipped: {} })) }));
vi.mock('../lib/dbClient', () => ({
  getDb: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: store.value }, error: null }) }) }),
      upsert
    })
  })
}));

const { default: OutreachDrafts } = await import('./OutreachDrafts');

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const button = (root, re) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent));
// React listens for the native input event; set the value through the prototype setter so it notices
const type = (el, value) => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('OutreachDrafts follow-ups', () => {
  it('deletes a follow-up (the later ones move up) and adds one back, up to the most the list can hold', async () => {
    store.value = JSON.stringify(defaultDrafts('maria'));
    upsert.mockImplementation(async (rows) => { store.value = rows[0].value; return { error: null }; });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => { root.render(<OutreachDrafts mailbox="maria" />); });
    await flush();
    expect(button(el, /^\+ Add follow-up/)).toBeDefined();   // Healthcare has 4 of its 5 possible follow-ups
    await act(async () => { button(el, /^Follow-up 2/).click(); });
    await act(async () => { button(el, /^Delete this follow-up$/).click(); });
    expect(confirm).toHaveBeenCalled();
    expect(button(el, /^Follow-up 4/)).toBeUndefined();
    await act(async () => { button(el, /^Save drafts$/).click(); });
    await flush();
    const steps = JSON.parse(store.value).lists.healthcare.steps;
    expect(steps).toHaveLength(4);
    expect(steps[2].subject).toBe('Re: Managing migration requirements at {Company Name}');   // old follow-up 3 is now 2
    await act(async () => { button(el, /^\+ Add follow-up/).click(); });
    expect(el.textContent).toContain('Healthcare · Follow-up 4');
    expect([...el.querySelectorAll('label')].find(l => l.textContent.startsWith('Subject')).querySelector('input').value).toBe('');
    confirm.mockRestore();
    act(() => root.unmount());
  });
});

const open = async (mailbox) => {
  upsert.mockReset().mockImplementation(async (rows) => { store.value = rows[0].value; return { error: null }; });
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => { root.render(<OutreachDrafts mailbox={mailbox} />); });
  await flush();
  return { el, close: () => { act(() => root.unmount()); el.remove(); } };
};
const click = (el, re) => act(async () => { button(el, re).click(); });
const field = (el, label) => [...el.querySelectorAll('label')].find(l => l.textContent.startsWith(label)).querySelector('input, textarea');
const fill = (el, label, value) => act(async () => type(field(el, label), value));

describe('OutreachDrafts sectors and versions', () => {
  it('removes and restores a sector without a separate save', async () => {
    store.value = JSON.stringify(defaultDrafts('maria'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { el, close } = await open('maria');
    await click(el, /^Teaching/);
    await click(el, /^Remove sector$/);
    expect(JSON.parse(store.value).lists.teaching.archived).toBe(true);
    await click(el, /^Restore Teaching$/);
    expect(JSON.parse(store.value).lists.teaching.archived).toBeUndefined();
    confirm.mockRestore();
    close();
  });

  it('adds a sector from a file: saved first, then its contacts', async () => {
    store.value = JSON.stringify(defaultDrafts('maria'));
    const page = await open('maria');
    await click(page.el, /^\+ Add sector$/);
    await fill(page.el, 'Sector name', 'Aged care');
    const file = page.el.querySelector('input[type="file"]');
    Object.defineProperty(file, 'files', { value: [{ name: 'a.csv' }] });
    await act(async () => { file.dispatchEvent(new Event('change', { bubbles: true })); });
    // jsdom cannot fill a real file input, so submit past its "required" check
    expect(button(page.el, /^Create sector$/).disabled).toBe(false);
    await act(async () => { file.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await flush();
    expect(JSON.parse(store.value).lists.m_aged_care).toMatchObject({ label: 'Aged care', columns: ['Email', 'City'], colMap: {} });
    expect(appendAtsRows).toHaveBeenCalledWith('el_m_aged_care', [{ Email: 'a@x.test', City: 'Perth' }]);
    expect(page.el.textContent).toContain('Aged care · First email');
    await fill(page.el, 'Subject', 'Hello {Suburb}');
    expect(page.el.textContent).toContain('{Suburb} is not a column');
    page.close();
  });

  it('saves a version B with its own subject, and a follow-up gap', async () => {
    store.value = JSON.stringify(defaultDrafts('maria'));
    const page = await open('maria');
    await click(page.el, /^\+ Add version B$/);
    await fill(page.el, 'Subject', 'Another subject');
    await click(page.el, /^Follow-up 1/);
    await fill(page.el, 'Working days after the previous email', '5');
    await click(page.el, /^Save drafts$/);
    await flush();
    const healthcare = JSON.parse(store.value).lists.healthcare;
    expect(healthcare.versions).toEqual(['A', 'B']);
    expect(healthcare.steps[0].alt.B.subject).toBe('Another subject');
    expect(healthcare.steps[0].subject).toContain('Employer Sponsorship');
    expect(healthcare.steps[1].gap).toBe(5);
    page.close();
  });
});

describe('OutreachDrafts', () => {
  it('shows each list, previews the email with the footer, and saves an edit', async () => {
    store.value = JSON.stringify(defaultDrafts('maria'));
    upsert.mockImplementation(async (rows) => { store.value = rows[0].value; return { error: null }; });
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => { root.render(<OutreachDrafts mailbox="maria" />); });
    await flush();
    expect(el.textContent).toContain('Healthcare · First email');
    const frame = () => el.querySelector('iframe');
    expect(frame().getAttribute('srcdoc')).toContain('Hi Priya,');
    expect(frame().getAttribute('srcdoc')).toContain('Disclaimer:');

    // a follow-up preview quotes the first email under it
    await act(async () => { button(el, /^Follow-up 2/).click(); });
    expect(frame().getAttribute('srcdoc')).toContain('<b>Subject:</b> Employer Sponsorship Support | Sample Organisation');

    // Universities starts empty: no preview, nothing sent; writing it shows the email
    await act(async () => { button(el, /^Universities/).click(); });
    expect(frame()).toBeNull();
    const [subject] = el.querySelectorAll('input.st-input');
    const write = (value) => act(async () => { el.querySelector('.re-page').editor.commands.setContent(value, { emitUpdate: true }); });
    await act(async () => { type(subject, 'Partnering with {Company Name}'); });
    await write('<p>Hi {First Name},</p><p>Hello.</p>');
    expect(frame().getAttribute('srcdoc')).toContain('<p>Hi Priya,</p><p>Hello.</p>');
    expect(frame().getAttribute('srcdoc').match(/Kind regards,/g)).toHaveLength(1);
    await act(async () => { button(el, /^Save drafts$/).click(); });
    await flush();
    expect(upsert).toHaveBeenCalled();
    expect(JSON.parse(store.value).lists.universities.steps[0].subject).toBe('Partnering with {Company Name}');

    // a test goes out exactly like the real email: same subject (plus the invisible suffix) and HTML, no "test" anywhere
    const testTo = el.querySelector('input[aria-label="Test email address"]');
    await act(async () => { type(testTo, 'me@orbit.com'); });
    await act(async () => { button(el, /^Send test$/).click(); });
    await flush();
    const sent = sendOutreachTest.mock.calls[0][0];
    expect(sent.mailbox).toBe('maria');
    expect(sent.to).toBe('me@orbit.com');
    expect(sent.subject).toMatch(/^Partnering with Sample Organisation[​‌]{20}$/);
    expect(sent.html).toBe(frame().getAttribute('srcdoc'));
    expect(`${sent.subject} ${sent.html}`).not.toMatch(/test/i);

    // the HTML view holds the words only; the mailbox footer is added when sending
    await click(el, /^HTML code$/);
    const html = el.querySelector('textarea');
    expect(html.value).toBe('<p>Hi {First Name},</p><p>Hello.</p>');
    await act(async () => { type(html, '<h2>Hello {First Name}</h2>'); });
    expect(frame().getAttribute('srcdoc')).toContain('<h2>Hello Priya</h2>');
    expect(frame().getAttribute('srcdoc').match(/Kind regards,/g)).toHaveLength(1);

    // any {Column} typed in the draft gets a sample box, and the preview uses it
    await act(async () => { type(el.querySelector('textarea'), '<p>We help Australian {Industry}</p>'); });
    const industry = el.querySelector('input[aria-label="Sample value for Industry"]');
    expect(industry).not.toBeNull();
    await act(async () => { type(industry, 'universities'); });
    expect(frame().getAttribute('srcdoc')).toContain('<p>We help Australian universities</p>');

    // the plain text follows the HTML
    await act(async () => { button(el, /^Save drafts$/).click(); });
    await flush();
    expect(JSON.parse(store.value).lists.universities.steps[0]).toMatchObject({ body: 'We help Australian {Industry}', html: '<p>We help Australian {Industry}</p>', htmlFull: false });
    act(() => root.unmount());
  });
});

const mounted = async (drafts) => {
  store.value = JSON.stringify(drafts);
  return open('maria');
};

it('saves formatted writing without copying the footer into the email', async () => {
  const page = await mounted(defaultDrafts('maria'));
  expect(JSON.parse(store.value).lists.healthcare.steps[0].html).toBeFalsy();
  await act(async () => { page.el.querySelector('.re-page').editor.commands.setContent('<p><strong>Clinical hiring update</strong></p><ul><li><p>Nurses</p></li></ul>', { emitUpdate: true }); });
  await click(page.el, /^Save drafts$/);
  await flush();
  const draft = JSON.parse(store.value).lists.healthcare.steps[0];
  expect(draft.html).toContain('<strong>Clinical hiring update</strong>');
  expect(draft.html).toContain('<li>Nurses</li>');
  expect(draft.html).not.toContain('Kind regards');
  expect(draft.htmlFull).toBe(false);
  expect(draft.body).toContain('- Nurses');
  expect(page.el.querySelector('iframe').getAttribute('srcdoc')).toContain('Kind regards');
  page.close();
});

it('takes the mailbox footer out of an email that was saved with it, and leaves a hand-made design as code', async () => {
  const drafts = defaultDrafts('maria');
  const footer = outreachFooterHtml(drafts, 0, name => `{${name}}`);
  drafts.lists.healthcare.steps[0] = { subject: 'A', body: 'Hi', html: `<p>Hi</p>\n${footer}`, htmlFull: true };
  drafts.lists.healthcare.steps[1] = { subject: 'B', body: 'Design', html: '<div style="padding:20px">Design</div>', htmlFull: true };
  const page = await mounted(drafts);
  expect(page.el.querySelector('.re-page').textContent).toBe('Hi');
  expect(page.el.textContent).toContain('Saved');   // opening an email does not change it
  await click(page.el, /^Follow-up 1/);
  expect(page.el.querySelector('.re-page')).toBeNull();
  expect(page.el.querySelector('textarea').value).toBe('<div style="padding:20px">Design</div>');
  page.close();
});
