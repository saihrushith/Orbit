// Website traffic by channel, as Google Analytics shows it under Acquisition > Traffic acquisition (Session primary channel group).
// Cross-network, Referral and Unassigned are small and say little on their own, so the dashboard and the reports show them as one row.
export const OTHER_CHANNELS = ['Cross-network', 'Referral', 'Unassigned'];
export const OTHER_LABEL = 'Other (Cross-network, Referral, Unassigned)';
export const CHANNEL_HEAD = ['Channel', 'Sessions', 'Engaged sessions', 'Engagement rate', 'Average engagement time per session', 'Events per session', 'Event count', 'Key events', 'Session key event rate'];

const sum = (list, f) => list.reduce((t, r) => t + f(r), 0);
const ratio = (a, b) => (b > 0 ? a / b : 0);

// One row of the table from a list of GA channel rows (they are added together; the rates are worked out again from the sums).
function merge(name, rows) {
  const sessions = sum(rows, r => r.sessions);
  return {
    name,
    sessions,
    engagedSessions: sum(rows, r => r.engagedSessions),
    engagementRate: ratio(sum(rows, r => r.engagedSessions), sessions),
    avgEngagementSeconds: ratio(sum(rows, r => r.userEngagementDuration), sessions),
    eventsPerSession: ratio(sum(rows, r => r.eventCount), sessions),
    eventCount: sum(rows, r => r.eventCount),
    keyEvents: sum(rows, r => r.keyEvents),
    keyEventRate: ratio(sum(rows, r => r.sessionKeyEventRate * r.sessions), sessions) // sessions with a key event / sessions
  };
}

// The channels with the three small ones combined (last), biggest first, plus the total row. The total is Google Analytics' own total when it is given
// (the channel rows can add up to a few sessions more than GA's total, which counts each session once).
export function groupChannels(channels, totals = null) {
  const list = Array.isArray(channels) ? channels : [];
  const own = list.filter(c => !OTHER_CHANNELS.includes(c.name)).map(c => merge(c.name, [c]));
  const other = list.filter(c => OTHER_CHANNELS.includes(c.name));
  own.sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
  const rows = other.length ? [...own, merge(OTHER_LABEL, other)] : own;
  return { rows, total: totals && totals.sessions > 0 ? merge('Total', [{ ...totals, name: 'Total' }]) : merge('Total', list) };
}

export const percentText = (v) => `${(Math.round(v * 10000) / 100).toFixed(2)}%`;
export function durationText(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

// A table row for the reports and the screen: text and numbers only.
export const channelCells = (r) => [r.name, r.sessions, r.engagedSessions, percentText(r.engagementRate), durationText(r.avgEngagementSeconds), (Math.round(r.eventsPerSession * 100) / 100).toFixed(2), r.eventCount, r.keyEvents, percentText(r.keyEventRate)];
