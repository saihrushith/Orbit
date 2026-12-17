// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import DatabasePanel from './DatabasePanel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const request = vi.hoisted(() => vi.fn());
vi.mock('../lib/atsClient', () => ({ databaseRequest: request }));

it('displays schema and blocks discovery before Google authorization', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  request.mockResolvedValue({
    tables: [{ schema: 'public', name: 'ats', columns: [{ name: 'Email', type: 'text' }] }],
    connections: [],
    registered: [],
    connected: false,
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<DatabasePanel scope="marketing" close={() => {}} />));
    expect(host.textContent).toContain('public.ats');
    expect(host.textContent).toContain('Email');
    const button = (name) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);
    await act(async () => button('Add sheet').click());
    expect(host.textContent).toContain('Google not connected');
    expect(button('Fetch tabs').disabled).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it('hides pasted credentials, saves only on explicit click, clears the input and tests the stored key', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let saved;
  request.mockReset().mockImplementation(async (op) => {
    if (op === 'catalog')
      return { tables: [], connections: [], registered: [], vault: { email: 'test@example.org', saved } };
    if (op === 'googleSave') saved = new Date().toISOString();
    return { checks: { drive: 'Read verified' } };
  });
  try {
    await act(async () => root.render(<DatabasePanel scope="migration" close={() => {}} />));
    const button = (name) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);
    await act(async () => button('Google credentials').click());
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    const raw = '{"private_key":"fake-secret"}';
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => raw } });
    await act(async () => host.querySelector('input[placeholder]').dispatchEvent(paste));
    expect(host.innerHTML).not.toContain('fake-secret');
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => button('Save encrypted key').click());
    expect(request).toHaveBeenCalledWith('googleSave', expect.objectContaining({ raw }));
    await act(async () => button('Test connection').click());
    expect(request).toHaveBeenLastCalledWith('googleTest', expect.objectContaining({ raw: '' }));
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
