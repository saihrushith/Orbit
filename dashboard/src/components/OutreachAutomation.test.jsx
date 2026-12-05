// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import OutreachAutomation from './OutreachAutomation';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const rows = vi.hoisted(() => new Map());
vi.mock('../lib/dbClient', () => ({
  getDb: () => ({ from: () => ({
    select: () => ({ eq: (_, key) => ({ maybeSingle: async () => ({ data: rows.get(key) }) }) }),
    upsert: async ([row]) => { rows.set(row.key, row); return {}; }
  }) })
}));

it.each([['maria', 'Teaching', 100], ['sales', 'Hospitality', 240]])(
  'saves %s settings under the correct mailbox and reloads the edited gap',
  async (mailbox, list, interval) => {
    const host = document.createElement('div');
    document.body.append(host);
    const labelInput = text => [...host.querySelectorAll('label')].find(label => label.textContent.trim() === text).querySelector('input');
    const render = async () => {
      const root = createRoot(host);
      await act(async () => root.render(<OutreachAutomation mailbox={mailbox} />));
      return root;
    };
    let root = await render();
    expect(labelInput(list).value).toBe('');
    expect(labelInput('Seconds between send attempts').value).toBe(String(interval));
    await act(async () => {
      const gap = labelInput('Before Follow-up 2');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(gap, '4');
      gap.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector('button').click());
    expect(JSON.parse(rows.get(`email_automation_${mailbox}`).value).gaps[1]).toBe(4);
    await act(async () => root.unmount());
    root = await render();
    expect(labelInput('Before Follow-up 2').value).toBe('4');
    await act(async () => root.unmount());
    host.remove();
  }
);
