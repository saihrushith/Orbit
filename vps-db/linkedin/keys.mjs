import { createHmac } from 'node:crypto';

// How the dashboard proves itself to the worker. dashboard/api/_lib/linkedin.js makes the same values; its test compares the two.
export const apiKey = secret => createHmac('sha256', secret).update('orbit-linkedin').digest('hex');
export const ticketFor = (secret, expires, nonce) => `${expires}.${nonce}.${createHmac('sha256', secret).update(`orbit-linkedin-login|${expires}|${nonce}`).digest('hex')}`;
