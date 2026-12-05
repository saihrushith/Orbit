// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import OutreachDeliveryHistory from './OutreachDeliveryHistory';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const load = vi.hoisted(() => vi.fn());
vi.mock('../lib/emailClient', () => ({ fetchOutreachDeliveryActivity: load }));

it('reports disabled sending and filters recorded delivery issues', async () => {
  load.mockResolvedValue({
    active: true, campaignEnabled: false, errors: [],
    deliveries: [
      { recipient: 'sent@example.test', state: 'sent', claimed_at: '2026-12-05T00:00:00Z', step: 0 },
      { recipient: 'held@example.test', state: 'needs_review', claimed_at: '2026-12-05T00:01:00Z', step: 2, error_code: 'ECONNRESET' }
    ]
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<OutreachDeliveryHistory mailbox="maria" admin />));
    expect(host.textContent).toContain('Sending disabled');
    expect(host.querySelector('a').href).toContain('/workflow/JszcI6NXAt4FYRb5');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
    await act(async () => {
      const status = host.querySelector('select');
      status.value = 'issues';
      status.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(host.querySelector('tbody').textContent).toContain('ECONNRESET');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
