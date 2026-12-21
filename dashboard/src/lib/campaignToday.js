// Today's numbers and the all-time numbers of an email campaign, in one shape for the Today and Overall tables.
// Maria and sales@ come from the mail worker (vps-db/email-outreach/today.mjs), Deeksha's first emails from api/_lib/autoMail.js today().
export const stepName = (step) => (step ? `Follow-up ${step}` : 'First email');
const IST = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const hourName = (h) => IST.format(new Date(Date.UTC(2026, 0, 1, h, 0) - 19_800_000));

// rows: [{ group, step, toSend, sent, pending, failed, sentAll, toCome, replied, bounced }]; groups: [{ key, label }].
export function fromWorker(report) {
  const label = new Map((report.lists || []).map(l => [l.key, l.label]));
  const groups = [...new Set((report.rows || []).map(r => r.list))].map(key => ({ key, label: label.get(key) || key }));
  return {
    today: report.today, groups, rows: (report.rows || []).map(({ list, ...r }) => ({ group: list, ...r })), finish: report.finish, pool: report.pool || 0,
    off: report.paused ? 'Sending is paused.' : report.sendsToday === false ? 'Today is not a sending day.' : '',
    hours: report.startHour != null ? `${hourName(report.startHour)} to ${report.endHour === 24 ? 'midnight' : hourName(report.endHour)}` : ''
  };
}
export function fromAutoMail(report) {
  return {
    today: report.today, groups: report.rows.map(r => ({ key: r.position, label: r.position })), groupName: 'Position',
    rows: report.rows.map(({ position, ...r }) => ({ group: position, step: 0, toCome: null, ...r })), stillToCome: report.stillToCome,
    finish: report.finish, off: report.on ? '' : 'Sending is switched off.', hours: `${report.from} to ${report.to}`, single: true
  };
}

const FIELDS = ['toSend', 'sent', 'pending', 'failed', 'sentAll', 'toCome', 'replied', 'bounced'];
// One line per step (and a total) for the picked group, or all groups added up.
export function byStep(data, group = 'all') {
  const steps = new Map();
  for (const r of data.rows) {
    if (group !== 'all' && r.group !== group) continue;
    const line = steps.get(r.step) || { step: r.step, ...Object.fromEntries(FIELDS.map(f => [f, 0])) };
    for (const f of FIELDS) line[f] = r[f] == null || line[f] == null ? null : line[f] + r[f];
    steps.set(r.step, line);
  }
  const lines = [...steps.values()].sort((a, b) => a.step - b.step);
  const total = Object.fromEntries(FIELDS.map(f => [f, lines.some(l => l[f] == null) ? null : lines.reduce((n, l) => n + l[f], 0)]));
  if (data.stillToCome != null && group === 'all') total.toCome = data.stillToCome;
  return { lines, total };
}

// "At the current speed, today's emails finish around 4:30 pm" in plain words.
export function finishText(finish, off) {
  if (off) return off;
  if (!finish || finish.done) return 'Everything planned for today has gone.';
  if (finish.reason === 'not_today') return `${finish.left} wait for the next sending day.`;
  const at = finish.at ? IST.format(new Date(finish.at)) : '';
  if (finish.left) return `Sending stops at ${at} with about ${finish.left} still waiting. They go on the next sending day.`;
  return `At the current speed, today's emails finish around ${at} (India time).`;
}
