import { createHash, timingSafeEqual } from 'node:crypto';
import { assertSameOrigin, HttpError, rateLimit, sendError } from './server.js';

const firstNames = ['Asha', 'Rohan', 'Meera', 'Dev', 'Kavya', 'Neel', 'Leela', 'Ishan', 'Anika', 'Tara'];
const lastNames = ['Rao', 'Sethi', 'Das'];
const owners = ['Demo Advisor 1', 'Demo Advisor 2', 'Demo Advisor 3'];
const scenarios = [
  ['qualified', 'Eligibility confirmed and consultation scheduled.', 'WhatsApp', 'Skilled migration'],
  ['contacted', 'First call completed. Requested a callback.', 'Website form', 'Student visa'],
  ['converted', 'Consultation completed and engagement accepted.', 'Referral', 'Skilled migration'],
  ['lost', 'Chose to defer the application.', 'Meta lead form', 'Visitor visa'],
  ['new', 'Enquiry received. Awaiting first contact.', 'Website form', 'Student visa'],
  ['contacted', 'Shared next steps and requested supporting documents.', 'WhatsApp', 'Visitor visa'],
  ['qualified', 'Requirements confirmed. Awaiting document review.', 'Meta lead form', 'Skilled migration'],
  ['lost', 'Closed after the final follow-up without a reply.', 'WhatsApp', 'Student visa'],
  ['new', 'Referral queued for an initial call.', 'Referral', 'Visitor visa'],
  ['contacted', 'Asked for more information about the timeline.', 'Website form', 'Skilled migration']
];

function demoRows(now = Date.now()) {
  const dateAt = offset => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  return lastNames.flatMap((lastName, batch) => firstNames.map((firstName, index) => {
    const id = batch * firstNames.length + index + 1;
    const [stage, reason, source, position] = scenarios[(index + batch * 2) % scenarios.length];
    return {
      id, name: `${firstName} ${lastName}`, email: `lead-${id}@example.com`, position,
      stage, qualified: ['qualified', 'converted'].includes(stage), reason, source,
      owner: owners[(index + batch) % owners.length], date: dateAt(-id),
      due: ['contacted', 'qualified'].includes(stage) ? dateAt(id % 7 + 1) : ''
    };
  }));
}

export default function handleRecruiterDemo(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    assertSameOrigin(req);
    const ip = (req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0];
    rateLimit(`recruiter-demo:${ip}`, 12, 60_000);
    const digest = process.env.ORBIT_RECRUITER_DEMO_SHA256 || '';
    const { username, password } = req.body;
    if (!/^[a-f0-9]{64}$/.test(digest) || username !== 'recruiter' || typeof password !== 'string' || password.length > 256
        || !timingSafeEqual(createHash('sha256').update(password).digest(), Buffer.from(digest, 'hex'))) {
      throw new HttpError(401, 'Recruiter sign-in failed.');
    }
    return res.status(200).json({ rows: demoRows() });
  } catch (err) {
    return sendError(res, err);
  }
}
