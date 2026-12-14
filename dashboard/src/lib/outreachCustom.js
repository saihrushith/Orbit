// Helpers of the email dashboards' Custom engine page. All dates and times are India time.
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

export const filterContacts = (contacts, { list = '', step = '', search = '' }) => {
  const words = search.trim().toLowerCase();
  return contacts.filter(item => (!list || item.list === list) && (step === '' || item.step === Number(step))
    && (!words || `${item.recipient} ${item.name} ${item.company}`.toLowerCase().includes(words)));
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
