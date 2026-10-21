import { describe, expect, it } from 'vitest';
import { evaluateConversationFollowup, generateFollowupMessage, isChatCompleted } from './followupRules.js';

const NOW = Date.parse('2026-10-21T12:00:00Z');
const hoursAgo = h => new Date(NOW - h * 3600_000).toISOString();

const stalled = (overrides = {}) => ({
  id: 'c1',
  phone: '61400000000',
  outcome: 'In progress',
  last_inbound_at: hoursAgo(5),
  last_message_at: hoursAgo(4),
  auto_followup_count: 0,
  last_auto_followup_at: null,
  ...overrides
});

describe('evaluateConversationFollowup', () => {
  it('is eligible after 3h of inactivity inside the 24h window', () => {
    const res = evaluateConversationFollowup(stalled(), NOW);
    expect(res.eligible).toBe(true);
    expect(res.followupNumber).toBe(1);
  });

  it('measures the 24h window from the candidate\'s last message, not our own follow-ups', () => {
    // Our follow-up 3.5h ago refreshed last_message_at, but the candidate went quiet 25h ago.
    const res = evaluateConversationFollowup(stalled({
      last_inbound_at: hoursAgo(25),
      last_message_at: hoursAgo(3.5),
      last_auto_followup_at: hoursAgo(3.5),
      auto_followup_count: 7
    }), NOW);
    expect(res.eligible).toBe(false);
    expect(res.windowExpired).toBe(true);
  });

  it('waits when there was any activity within the last 3h', () => {
    expect(evaluateConversationFollowup(stalled({ last_message_at: hoursAgo(1) }), NOW).eligible).toBe(false);
  });

  it('enforces a 3h gap between follow-ups', () => {
    const res = evaluateConversationFollowup(stalled({ last_auto_followup_at: hoursAgo(2) }), NOW);
    expect(res.eligible).toBe(false);
  });

  it('numbers the next follow-up from the stored count', () => {
    const res = evaluateConversationFollowup(stalled({ auto_followup_count: 2, last_auto_followup_at: hoursAgo(4) }), NOW);
    expect(res.followupNumber).toBe(3);
  });

  it('skips candidates who never messaged (outside the WhatsApp service window)', () => {
    expect(evaluateConversationFollowup(stalled({ last_inbound_at: null }), NOW).eligible).toBe(false);
  });

  it('leaves completed chats alone', () => {
    expect(evaluateConversationFollowup(stalled({ outcome: 'Completed - Needs consultant review' }), NOW).eligible).toBe(false);
  });
});

describe('isChatCompleted', () => {
  it('treats a provided candidate email as completion', () => {
    expect(isChatCompleted({ email: 'someone@example.com' })).toBe(true);
  });

  it('ignores the internal fallback marketing email', () => {
    expect(isChatCompleted({ email: 'mkleads@gmail.com' })).toBe(false);
  });
});

describe('generateFollowupMessage', () => {
  it('never exceeds the last template', () => {
    expect(generateFollowupMessage(99)).toBe(generateFollowupMessage(7));
  });
});
