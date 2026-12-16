import { expect, it } from 'vitest';
import { createRecruiterTransport } from './recruiterSandbox';

const leads = [
  { id: 1, name: 'Sample Lead', date: '2026-12-14', email: 'lead-1@example.com',
    stage: 'contacted', position: 'Student visa', source: 'Website form', reason: 'Asked about next steps.' },
  { id: 2, name: 'Sample Lead II', date: '2026-12-14', email: 'lead-2@example.com', source: 'Meta lead form' },
  { id: 3, name: 'Sample Lead III', date: '2026-12-14', email: 'lead-3@example.com', source: 'Referral' }
];
const request = createRecruiterTransport(leads, 'https://orbit.example', '2026-12-15');
const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });

it('serves sample views for the existing application clients', async () => {
  const ats = await post('/api/ats', { action: 'load', table: 'ats' });
  expect((await ats.json()).rows[0]).toMatchObject({ Email: 'lead-1@example.com' });
  const messages = await post('/api/db', { request: { op: 'select', table: 'email_messages' } });
  expect((await messages.json()).data.rows[0].subject).toMatch(/your enquiry/);
  const salesforce = await post('/api/sales-board', { action: 'salesforce', op: 'list' });
  expect((await salesforce.json()).rows).toHaveLength(3);
});

it('blocks database writes, mail sending, Salesforce writes and external requests', async () => {
  const responses = await Promise.all([
    post('/api/db', { request: { op: 'upsert', table: 'app_settings' } }),
    post('/api/send-email', { action: 'send' }),
    post('/api/sales-board', { action: 'salesforce', op: 'save' }),
    post('https://external.example/api/ats', { action: 'load' })
  ]);
  expect(responses.map(response => response.status)).toEqual([403, 403, 403, 403]);
});
