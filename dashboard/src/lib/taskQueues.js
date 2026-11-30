import { addDays, istDayOf, rangeFor, weekdayOf } from './leadAnalytics.js';
import { decodeCall, isHandedOver } from './taskRules.js';

export const QUEUE_DATES = [
  ['today', 'Today'], ['yesterday', 'Yesterday'], ['lastWeek', 'Last week'],
  ['lastMonth', 'Last month'], ['date', 'Pick a date'], ['custom', 'Custom range']
];

export function queueRange(preset, today, dates) {
  if (preset === 'all') return { from: null, to: today };
  if (preset === 'lastWeek') {
    const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
    return { from: addDays(monday, -7), to: addDays(monday, -1) };
  }
  return rangeFor(preset, today, { custom: dates });
}

export const taskDay = (at) => at ? istDayOf(Date.parse(at)) : null;
export const matchesDay = (day, { from, to }) => Boolean(day && (!from || from <= day) && day <= to);

export function scheduledFollowup(task, previousCall) {
  if (task.pool === 'nurses' || task.state !== 'active' || !task.due_date) return null;
  const hadFollowup = previousCall && (previousCall.outcome !== 'meeting' || previousCall.dueDay);
  return hadFollowup || task.step > 0 ? task.due_date : null;
}

export function groupQueueActivity(events) {
  const groups = new Map();
  for (const event of events) {
    const id = event.lead_id;
    const group = groups.get(id) || { calls: [], assigned: null, reopened: null };
    if (event.kind === 'saved') {
      const call = decodeCall(event.detail);
      group.calls.push({ ...event, ...call, phase: call.phase || (group.calls.length ? 'followup' : 'first') });
    } else if (event.kind === 'reopened') group.reopened = event.at;
    else if (event.kind === 'assigned' && !/^(positive to |leave cover for |back from leave cover)/.test(event.detail || '')) group.assigned = event.at;
    groups.set(id, group);
  }
  return groups;
}

export function taskQueues(rows, events, range, today, dueRange = range) {
  const activity = groupQueueActivity(events);
  const queues = { new: [], due: [], first: [], followups: [], followupMade: [], positive: [], dead: [], meeting: [], assigned: [], nurses: [] };
  for (const row of rows) {
    const { task } = row;
    const group = activity.get(task.lead_id);
    const calls = group?.calls || [];
    const saved = calls.filter(e => matchesDay(taskDay(e.at), range));
    const arrived = task.pool === 'new' && matchesDay(taskDay(task.created_at), range);
    const add = (key, day, queueCalls = saved) => queues[key].push({ ...row, queueDay: day, queueCalls, arrived });
    const lastOutcome = (outcome) => calls.findLast(e => e.outcome === outcome);
    if (task.closed_reason === 'dead') {
      const day = taskDay(lastOutcome('dead')?.at || task.updated_at);
      if (matchesDay(day, range)) add('dead', day);
      continue;
    }
    if (task.closed_reason === 'positive' || (task.pool === 'positive' && task.state === 'active')) {
      const day = taskDay(lastOutcome('positive')?.at || task.updated_at);
      if (matchesDay(day, range)) add('positive', day);
      continue;
    }
    if (task.closed_reason === 'converted') continue;
    const receipt = taskDay(task.created_at);
    if (task.pool === 'nurses') {
      const receivedOrAssigned = taskDay(group?.assigned) || receipt;
      if (task.state === 'active' && matchesDay(receivedOrAssigned, range)) add('nurses', receivedOrAssigned);
      continue;
    }
    if (arrived) add('new', receipt);
    // Once the arrival day ends, an untouched lead stays due until its first saved call.
    if (task.pool === 'new' && task.state === 'active' && !calls.length && !group?.reopened && !task.step && receipt && receipt < today) {
      const nextDay = addDays(receipt, 1);
      const dueDay = task.due_date > nextDay ? task.due_date : nextDay;
      if (dueDay <= today && matchesDay(dueDay, dueRange)) add('due', dueDay);
    }
    const first = saved.filter(e => e.phase === 'first');
    if (first.length) add('first', taskDay(first[0].at), first);
    const followup = saved.filter(e => e.phase === 'followup');
    if (followup.length) add('followupMade', taskDay(followup.at(-1).at), followup);
    const lastCall = calls.at(-1);
    const previousCall = group?.reopened && (!lastCall || Date.parse(group.reopened) > Date.parse(lastCall.at)) ? { outcome: 'reopened' } : lastCall;
    const dueDay = scheduledFollowup(task, previousCall);
    const dueCalls = calls.filter(e => e.phase === 'followup' && matchesDay(e.dueDay, range));
    const matchedDue = [...new Set([...(matchesDay(dueDay, range) ? [dueDay] : []), ...dueCalls.map(e => e.dueDay)])].sort();
    if (matchedDue.length) queues.followups.push({ ...row, queueDay: matchedDue[0], queueCalls: saved, arrived, followupDays: matchedDue });
    const meeting = saved.findLast(e => e.outcome === 'meeting');
    if (meeting) add('meeting', taskDay(meeting.at));
    const assigned = taskDay(group?.assigned || task.updated_at || task.created_at);
    if (task.state === 'active' && isHandedOver(task) && matchesDay(assigned, range)) add('assigned', assigned);
  }
  return queues;
}

// Receipt totals include leads that have already moved into an outcome tab.
export function countLeadArrivals(rows, range) {
  return rows.filter(({ task }) => ['new', 'positive'].includes(task.pool) && matchesDay(taskDay(task.created_at), range)).length;
}

export function queueTotals(rows) {
  let received = 0, worked = 0, saves = 0;
  const outcomes = {};
  for (const row of rows) {
    if (row.arrived) received++;
    if (row.queueCalls.length) worked++;
    for (const call of row.queueCalls) {
      saves++;
      outcomes[call.outcome] = (outcomes[call.outcome] || 0) + 1;
    }
  }
  return { received, worked, saves, outcomes };
}
