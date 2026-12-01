import { decodeCall, MAX_FOLLOWUPS } from './taskRules.js';

const protectedComment = /^(?:positive\b|converted\b)|\b(?:(?:call|meeting)\s+(?:scheduled|booked|confirmed).{0,40}\bshreya\b|shreya.{0,40}\b(?:call|meeting)\b|meeting with shreya)\b/i;

export function marketingReason(task, latestComment, events) {
  if (!['active', 'closed'].includes(task.state) || ['converted', 'positive'].includes(task.closed_reason)) return null;
  const boundary = events.findLast(event => ['reopened', 'marketing_review'].includes(event.kind));
  const calls = events.filter(event => event.kind === 'saved' && (!boundary || Number(event.id) > Number(boundary.id)));
  const latest = calls.at(-1);
  if (boundary && !latest) return null;
  const call = latest && decodeCall(latest.detail);
  if (['positive', 'meeting', 'converted'].includes(call?.outcome) || protectedComment.test(String(latestComment || ''))) return null;
  if (call?.outcome === 'dead' || task.closed_reason === 'dead' || /^dead lead\b/i.test(latestComment || '')) return 'Dead lead';
  if (call?.outcome === 'closed' || task.closed_reason === 'closed' || /^closed\b/i.test(latestComment || '')) return 'Closed';
  if (call?.outcome && call.outcome !== 'not_responding') return null;

  // Step 4 is the pending fourth follow-up. Step 5 or four recorded unanswered follow-ups confirms completion.
  const unanswered = calls
    .map((event, index) => ({ ...decodeCall(event.detail), index }))
    .filter(c => c.outcome === 'not_responding' && (c.phase ? c.phase === 'followup' : c.index > 0));
  if (task.closed_reason === 'finished' || Number(task.step) > MAX_FOLLOWUPS || unanswered.length >= MAX_FOLLOWUPS) return 'Four unanswered follow-ups';
  return null;
}
