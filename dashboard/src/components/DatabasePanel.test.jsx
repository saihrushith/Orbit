// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import DatabasePanel from './DatabasePanel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const request = vi.hoisted(() => vi.fn());
vi.mock('../lib/atsClient', () => ({ databaseRequest: request }));

it('displays schema and blocks discovery before Google authorization', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  request.mockResolvedValue({
    tables: [{ schema: 'public', name: 'ats', columns: [{ name: 'Email', type: 'text' }] }],
    connections: [], registered: [], connected: false
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<DatabasePanel scope="marketing" close={() => {}} />));
    expect(host.textContent).toContain('public.ats');
    expect(host.textContent).toContain('Email');
    const button = name => [...host.querySelectorAll('button')].find(b => b.textContent === name);
    await act(async () => button('Add sheet').click());
    expect(host.textContent).toContain('Google not connected');
    expect(button('Fetch tabs').disabled).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
