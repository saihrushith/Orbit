// What the LinkedIn page shows: statuses in plain words, and reading pasted profile links.
// The worker (vps-db/linkedin/queue.mjs) checks every link and limit again.
export const MAX_MESSAGE = 3000;

export function readLinks(text) {
  const all = [...new Set(String(text || '').split(/[\s,;]+/).filter(Boolean))];
  const isProfile = (link) => /^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/in\/[^/?#]{2,}/i.test(link);
  return { links: all.filter(isProfile), wrong: all.filter(link => !isProfile(link)) };
}

export function profileLabel(url) {
  const slug = /\/in\/([^/?#]+)/.exec(url)?.[1] || url;
  try { return decodeURIComponent(slug); } catch { return slug; }
}

const STATUS = {
  scheduled: ['Scheduled', 'blue'], sending: ['Sending now', 'blue'], sent: ['Sent', 'green'], tested: ['Test passed, not sent', 'green'],
  failed: ['Not sent', 'red'], needs_review: ['Check on LinkedIn', 'amber'], missed: ['Missed', 'red'], cancelled: ['Cancelled', '']
};
export function messageStatus(m) {
  if (m.state === 'sent' && m.replied_at) return { label: 'Replied', tone: 'green' };
  if (m.test_only && m.state !== 'tested' && m.state !== 'cancelled') return { label: m.state === 'failed' ? 'Test failed' : 'Testing', tone: m.state === 'failed' ? 'red' : 'blue' };
  const [label, tone] = STATUS[m.state] || [m.state, ''];
  return { label, tone };
}

export const FILTERS = [['all', 'All messages'], ['waiting', 'Scheduled'], ['sent', 'Sent'], ['replied', 'Replied'], ['problem', 'Needs attention']];
export function inFilter(m, filter) {
  if (filter === 'waiting') return ['scheduled', 'sending'].includes(m.state);
  if (filter === 'sent') return m.state === 'sent';
  if (filter === 'replied') return Boolean(m.replied_at);
  if (filter === 'problem') return ['failed', 'needs_review', 'missed'].includes(m.state);
  return true;
}

// Why nothing is being sent, and what to do about it.
export const ACCOUNT_STOPS = {
  signed_out: 'Not signed in to LinkedIn, so nothing is being sent. Sign in to start.',
  checkpoint: 'Stopped: LinkedIn is asking for a security check. Open LinkedIn and complete it.',
  restricted: 'Stopped: LinkedIn has restricted this account. Open LinkedIn to read its notice before you resume.',
  layout: 'Stopped: LinkedIn\'s page did not look as expected two times in a row. Nothing more is sent until this is fixed.',
  manual: 'Paused. Scheduled messages wait until you resume. Any more than 6 hours late will be marked missed.'
};

const WHEN = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
export const istWhen = (iso) => WHEN.format(new Date(iso));
// A stored time as the date and time boxes want it.
export function istInputs(iso) {
  const [date, time] = new Date(Date.parse(iso) + 19_800_000).toISOString().split('T');
  return { date, time: time.slice(0, 5) };
}
