import { createHmac } from 'node:crypto';

// How the dashboard proves itself to this service. dashboard/api/_lib/linkedin.js makes the same value; its test compares the two.
export const apiKey = secret => createHmac('sha256', secret).update('orbit-linkedin').digest('hex');
