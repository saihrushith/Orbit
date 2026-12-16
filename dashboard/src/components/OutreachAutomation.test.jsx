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
  'saves %s settings under the correct mailbox and reloads the edited limit',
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
      const limit = labelInput(list);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(limit, '4');
      limit.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector('button').click());
    expect(Object.values(JSON.parse(rows.get(`email_automation_${mailbox}`).value).dailyLimits)).toEqual([4]);
    await act(async () => root.unmount());
    root = await render();
    expect(labelInput(list).value).toBe('4');
    await act(async () => root.unmount());
    host.remove();
  }
);

it.each([['maria', 'healthcare', 'Healthcare'], ['sales', 'hospitality', 'Hospitality']])(
  'saves a follow-up gap separately from the sending cadence for %s', async (mailbox, sector, label) => {
    const key = 'email_drafts_' + mailbox;
    const steps = [{ subject: 'First' }, { subject: 'Second', gap: 2 }];
    rows.set(key, { value: JSON.stringify({ lists: { [sector]: { steps } } }) });
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<OutreachAutomation mailbox={mailbox} />));
    const input = host.querySelector('[aria-label="' + label + ' follow-up 1 gap"]');
    expect(input.value).toBe('2');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '6');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Save gaps').click());
    expect(JSON.parse(rows.get(key).value).lists[sector].steps).toEqual([steps[0], { subject: 'Second', gap: 6 }]);
    await act(async () => root.unmount());
    rows.delete(key);
  }
);
