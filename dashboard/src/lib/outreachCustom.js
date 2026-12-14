// Helpers of the email dashboards' Custom engine page. All dates and times are India time.
import { addWorkingDays } from './outreachAutomation';

export const contactKey = item => `${item.table}:${item.row}`;

export const stepLabel = step => step ? `Follow-up ${step}` : 'First email';

// Why a contact is not offered, in plain words.
export const reasonLabels = {
  stopped: 'replied, bounced or closed', sequence_complete: 'all emails sent', draft_missing: 'draft not written yet',
  already_emailed: 'already emailed', held: 'held for review', custom_queued: 'already in the queue',
  duplicate: 'listed twice', missing_email: 'no email address', invalid_sent_date: 'unreadable sent date',
  contact_changed: 'contact changed', changed: 'contact changed', already_sent: 'already sent',
  invalid_recipient: 'bad email address', needs_review: 'held for review', already_claimed: 'already sent'
};

// The India day a contact's previous email went out, '' for first emails.
export const sentDay = item => {
  const at = new Date(item.lastSent ?? NaN);
  return Number.isNaN(at.getTime()) ? '' : istToday(at);
};

export const filterContacts = (contacts, { list = '', step = '', sent = '', search = '' }) => {
  const words = search.trim().toLowerCase();
  return contacts.filter(item => (!list || item.list === list) && (step === '' || item.step === Number(step))
    && (!sent || sentDay(item) === sent)
    && (!words || `${item.recipient} ${item.name} ${item.company}`.toLowerCase().includes(words)));
};

// The dates the previous emails went out, newest first, with how many contacts each has.
export const sentDays = contacts => {
  const days = new Map();
  for (const item of contacts) {
    const day = sentDay(item);
    if (day) days.set(day, (days.get(day) ?? 0) + 1);
  }
  return [...days].sort((a, b) => b[0].localeCompare(a[0]));
};

export const dayLabel = day => day ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  .format(new Date(`${day}T00:00:00Z`)) : '';

// What happens after the picked emails go out on a day: when the automatic follow-up comes, per sector and number.
export const nextFollowups = (chosen, lists, sendDay, schedule) => {
  const groups = new Map();
  for (const item of chosen) {
    const key = `${item.list}:${item.step + 1}`;
    const group = groups.get(key) ?? { key, list: item.list, step: item.step + 1, count: 0 };
    group.count++;
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const list = lists.find(entry => entry.key === group.list);
    if (!list?.gaps) return null;
    const text = group.step >= list.total ? 'that is their last email'
      : group.step >= list.ready ? `${stepLabel(group.step)} has no draft yet, so nothing more goes until it is written`
        : `${stepLabel(group.step)} goes automatically on ${dayLabel(addWorkingDays(sendDay, list.gaps[group.step], schedule))} (gap ${list.gaps[group.step]})`;
    return { key: group.key, text: `${list.label}, ${group.count} contact${group.count === 1 ? '' : 's'}: ${text}` };
  }).filter(Boolean);
};

// Contacts whose follow-up is most overdue come first; first emails keep the sheet order.
export const byDueDay = contacts => [...contacts].sort((a, b) => String(a.due ?? '').localeCompare(String(b.due ?? '')));

export const istToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);

export const istSendAt = (date, time) => {
  const at = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
};

// How long the queue takes: emails go one at a time, the set seconds apart.
export const etaText = (count, seconds) => {
  const minutes = Math.ceil((count * (seconds + 2)) / 60);
  if (minutes < 60) return `about ${Math.max(1, minutes)} min`;
  return `about ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

// drafts with the edited gaps put in. edits: { "list:step": days }
export const applyGaps = (drafts, edits) => {
  const lists = { ...drafts.lists };
  for (const [key, days] of Object.entries(edits)) {
    const [list, step] = key.split(':');
    if (!lists[list]?.steps?.[step]) continue;
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('Each follow-up gap must be 1 to 90 working days.');
    lists[list] = { ...lists[list], steps: lists[list].steps.map((item, index) => index === Number(step) ? { ...item, gap: days } : item) };
  }
  return { ...drafts, lists };
};
