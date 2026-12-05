import { addDays, rangeFor, weekdayOf } from './leadAnalytics.js';
import { decodeCall, isHandedOver, salesDayOf } from './taskRules.js';

export const ASSIGNMENT_TABS = ['assigned', 'new', 'due', 'first', 'followups', 'followupMade', 'positive', 'dead', 'closed', 'meeting', 'nurses'];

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

export const taskDay = (at) => at ? salesDayOf(Date.parse(at)) : null;
export const matchesDay = (day, { from, to }) => Boolean(day && (!from || from <= day) && day <= to);

export function scheduledFollowup(task, previousCall) {
  if (['nurses', 'positive'].includes(task.pool) || task.state !== 'active' || !task.due_date) return null;
  const hadFollowup = previousCall && (previousCall.outcome !== 'meeting' || previousCall.dueDay);
  return hadFollowup || task.step > 0 ? task.due_date : null;
}

export function groupQueueActivity(events) {
  const groups = new Map();
  for (const event of events) {
    const id = event.lead_id;
    const group = groups.get(id) || { calls: [], assignments: [], reopened: null };
    if (event.kind === 'saved') {
      const call = decodeCall(event.detail);
      group.calls.push({ ...event, ...call, phase: call.phase || (group.calls.length ? 'followup' : 'first') });
    } else if (event.kind === 'reopened') group.reopened = event.at;
    else if (event.kind === 'marketing_review' && decodeCall(event.detail).operation === 'followup') group.marketingFollowup = event.at;
    else if (event.kind === 'assigned' && !/^(positive to |leave cover for |back from leave cover)/.test(event.detail || '')) group.assignments.push(event);
    groups.set(id, group);
  }
  return groups;
}

export function taskQueues(rows, events, range, today, dueRange = range, positiveRange = range) {
  const activity = groupQueueActivity(events);
  const queues = { new: [], due: [], first: [], followups: [], followupMade: [], positive: [], dead: [], closed: [], meeting: [], assigned: [], nurses: [] };
  for (const row of rows) {
    const { task } = row;
    const group = activity.get(task.lead_id);
    const calls = group?.calls || [];
    const saved = calls.filter(e => matchesDay(taskDay(e.at), range));
    const receipt = taskDay(task.created_at);
    const arrived = isReceipt(task) && matchesDay(receipt, range);
    const add = (key, day, queueCalls = saved, queueRange = range) => {
      queues[key].push({ ...row, queueDay: day, queueCalls, arrived: isReceipt(task) && matchesDay(receipt, queueRange) });
    };
    const addOutcome = (key, outcome, fallback, outcomeRange = range) => {
      const matching = calls.filter(e => e.outcome === outcome && matchesDay(taskDay(e.at), outcomeRange));
      const day = matching.length ? taskDay(matching.at(-1).at)
        : fallback && !calls.some(e => e.outcome === outcome) ? taskDay(task.updated_at) : null;
      if (matchesDay(day, outcomeRange)) {
        add(key, day, matching.length ? matching : calls.filter(e => matchesDay(taskDay(e.at), outcomeRange)), outcomeRange);
      }
    };
    const assignments = group?.assignments.filter(e => e.person === task.owner) || [];
    const lastAssignment = assignments.at(-1);
    const assignedDay = taskDay(lastAssignment?.at);
    const assignmentTab = decodeCall(lastAssignment?.detail).tab;
    const pendingAssignment = task.state === 'active' && lastAssignment &&
      (!calls.length || Date.parse(lastAssignment.at) > Date.parse(calls.at(-1).at));
    if (arrived) add('new', receipt);
    else if (assignmentTab === 'new' && matchesDay(assignedDay, range)) add('new', assignedDay);
    addOutcome('dead', 'dead', task.closed_reason === 'dead');
    addOutcome('positive', 'positive', task.closed_reason === 'positive' || (task.pool === 'positive' && task.state === 'active'), positiveRange);
    addOutcome('meeting', 'meeting', false);
    addOutcome('closed', 'closed', task.state === 'closed' && ['closed', 'finished'].includes(task.closed_reason));
    const assignmentRange = assignmentTab === 'positive' ? positiveRange : range;
    if (['first', 'followupMade', 'positive', 'dead', 'closed', 'meeting'].includes(assignmentTab) && matchesDay(assignedDay, assignmentRange)
      && !saved.some(call => (assignmentTab === 'first' && call.phase === 'first') || (assignmentTab === 'followupMade' && call.phase === 'followup'))
      && queues[assignmentTab].at(-1)?.task.lead_id !== task.lead_id) {
      add(assignmentTab, assignedDay, [], assignmentRange);
    }
    if (task.pool === 'nurses') {
      const receivedOrAssigned = taskDay(lastAssignment?.at) || receipt;
      if (task.state === 'active' && matchesDay(receivedOrAssigned, range)) add('nurses', receivedOrAssigned);
      continue;
    }
    // An uncalled lead is due at the start of the next IST calendar day.
    if (task.pool === 'new' && task.state === 'active' && !calls.length && !group?.reopened && !group?.marketingFollowup && !task.step && receipt && receipt < today) {
      const dueDay = addDays(receipt, 1);
      if (matchesDay(dueDay, dueRange)) add('due', dueDay);
    }
    const assignedDue = pendingAssignment && assignedDay && (assignmentTab === 'due' ? assignedDay
      : assignmentTab === 'new' && assignedDay < today ? addDays(assignedDay, 1) : null);
    if (matchesDay(assignedDue, dueRange)) add('due', assignedDue);
    const first = saved.filter(e => e.phase === 'first');
    if (first.length) add('first', taskDay(first[0].at), first);
    const followup = saved.filter(e => e.phase === 'followup');
    if (followup.length) add('followupMade', taskDay(followup.at(-1).at), followup);
    const lastCall = calls.at(-1);
    const previousCall = group?.reopened && (!lastCall || Date.parse(group.reopened) > Date.parse(lastCall.at)) ? { outcome: 'reopened' } : lastCall;
    const customFollowup = group?.marketingFollowup && (!lastCall || Date.parse(group.marketingFollowup) > Date.parse(lastCall.at));
    const dueDay = scheduledFollowup(task, customFollowup ? { outcome: 'reopened' } : previousCall);
    if (dueDay && dueDay < today && matchesDay(dueDay, dueRange)) add('due', dueDay);
    const dueCalls = calls.filter(e => e.phase === 'followup' && matchesDay(e.dueDay, range));
    const matchedDue = [...new Set([...(matchesDay(dueDay, range) ? [dueDay] : []), ...dueCalls.map(e => e.dueDay)])].sort();
    if (matchedDue.length) queues.followups.push({ ...row, queueDay: matchedDue[0], queueCalls: saved, arrived, followupDays: matchedDue });
    const assignment = assignments.findLast(e => matchesDay(taskDay(e.at), range));
    if (assignment) add('assigned', taskDay(assignment.at));
    else if (!lastAssignment && isHandedOver(task)) {
      const day = taskDay(task.updated_at || task.created_at);
      if (matchesDay(day, range)) add('assigned', day);
    }
  }
  return queues;
}

const isReceipt = task => task.state !== 'held' && ['new', 'positive'].includes(task.pool);

// Receipt totals stay independent of the lead’s outcome.
export function countLeadArrivals(rows, range) {
  return rows.filter(({ task }) => isReceipt(task) && matchesDay(taskDay(task.created_at), range)).length;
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
