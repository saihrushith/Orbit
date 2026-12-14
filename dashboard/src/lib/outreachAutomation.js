export const automationKey = mailbox => `email_automation_${mailbox}`;
export const outreachScheduleDefaults = mailbox => ({
  paused: false,
  cadenceSeconds: mailbox === 'maria' ? 100 : 240,
  startHour: 1,
  endHour: 24,
  weekdays: [1, 2, 3, 4, 5],
  gaps: [2, 3, 3, 3, 3],
  dailyLimits: {},
  holidays: ['2026-01-01', '2026-01-26', '2026-03-09', '2026-04-03', '2026-04-04',
    '2026-04-06', '2026-04-25', '2026-06-08', '2026-11-03', '2026-12-25', '2026-12-26']
});

export const SEND_JITTER_SECONDS = 4;
// How long to rest after a run, so that runs start the set seconds apart plus a random 0-4 s (to the millisecond).
export const sendDelayMs = (seconds, runMs = 0, random = Math.random) =>
  Math.max(0, Math.round((seconds + random() * SEND_JITTER_SECONDS) * 1000) - runMs);

const inRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

export function outreachSchedule(mailbox, value) {
  const defaults = outreachScheduleDefaults(mailbox);
  if (value == null) return defaults;
  const { paused = false, cadenceSeconds, startHour, endHour, weekdays, gaps, holidays, dailyLimits } = value;
  if (typeof paused !== 'boolean') throw new Error('Invalid pause setting.');
  if (!inRange(cadenceSeconds, 1, 3600)) throw new Error('Send interval must be between 1 and 3,600 seconds.');
  if (!inRange(startHour, 0, 23) || !inRange(endHour, 1, 24) || endHour <= startHour) throw new Error('The end hour must be after the start hour.');
  if (!Array.isArray(weekdays) || !weekdays.length || !weekdays.every(day => inRange(day, 0, 6))) throw new Error('Choose at least one sending day.');
  if (!Array.isArray(gaps) || gaps.length !== 5 || !gaps.every(gap => inRange(gap, 1, 90))) throw new Error('Each follow-up gap must be 1 to 90 working days.');
  if (!Array.isArray(holidays) || !holidays.every(day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day)) throw new Error('Enter holiday dates in YYYY-MM-DD format.');
  if (!dailyLimits || typeof dailyLimits !== 'object' || Array.isArray(dailyLimits)
    || !Object.values(dailyLimits).every(limit => inRange(limit, 0, 1000))) throw new Error('Daily limits must be between 0 and 1,000.');
  return { paused, cadenceSeconds, startHour, endHour, weekdays: [...new Set(weekdays)], gaps,
    holidays: [...new Set(holidays)].sort(), dailyLimits };
}

// The day (YYYY-MM-DD) that is this many sending days after another: weekdays chosen for sending, holidays skipped.
export function addWorkingDays(fromDay, days, { weekdays, holidays }) {
  const date = new Date(`${fromDay}T00:00:00Z`);
  for (let count = 0; count < days; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (weekdays.includes(date.getUTCDay()) && !holidays.includes(date.toISOString().slice(0, 10))) count++;
  }
  return date.toISOString().slice(0, 10);
}
