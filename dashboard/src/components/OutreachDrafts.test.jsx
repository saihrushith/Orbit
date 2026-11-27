// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { defaultDrafts } from '../lib/outreachEmail';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const store = vi.hoisted(() => ({ value: '' }));
const upsert = vi.hoisted(() => vi.fn());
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
    await act(async () => { type(subject, 'Partnering with {Company Name}'); type(el.querySelector('textarea'), 'Hi {First Name},\n\nHello.'); });
    expect(frame().getAttribute('srcdoc')).toContain('<p>Hi Priya,</p>');
    await act(async () => { button(el, /^Save drafts$/).click(); });
    await flush();
    expect(upsert).toHaveBeenCalled();
    expect(JSON.parse(store.value).lists.universities.steps[0].subject).toBe('Partnering with {Company Name}');
    act(() => root.unmount());
  });
});
