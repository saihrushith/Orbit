import fields from './salesforceEnquiryFields.json' with { type: 'json' };
export { fields };

export const DEFAULT_FIELDS = {
  Source__c: 'Australia Email marketing Automotive',
  Region__c: 'New Zealand',
  Location__c: 'New Zealand',
  Status__c: 'Call initiated',
  Prospect_Industry__c: 'Automobile'
};

export const crmId = value => typeof value === 'string' && /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/.test(value);
export const TIMES = Array.from({ length: 96 }, (_, n) => [Math.floor(n / 4), (n % 4) * 15].map(v => String(v).padStart(2, '0')).join(':'));
const nz = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export function followupParts(value) {
  const date = new Date(value || NaN);
  if (!Number.isFinite(+date)) return { day: '', time: '' };
  const parts = Object.fromEntries(nz.formatToParts(date).map(part => [part.type, part.value]));
  return { day: [parts.year, parts.month, parts.day].join('-'), time: [parts.hour, parts.minute].join(':') };
}

export function followupTimestamp(day, time) {
  if (!day && !time) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !TIMES.includes(time)) throw new Error('Choose a date and a quarter-hour time.');
  const utc = Date.parse(day + 'T' + time + ':00Z');
  if (!Number.isFinite(utc)) throw new Error('Choose a valid follow-up date.');
  const matches = [12, 13].map(offset => new Date(utc - offset * 3_600_000).toISOString())
    .filter(value => {
      const formatted = followupParts(value);
      return formatted.day === day && formatted.time === time;
    });
  if (matches.length !== 1) throw new Error('Choose a follow-up time outside the New Zealand clock change.');
  return matches[0];
}

export function fieldOptions(field, values) {
  if (!field.controllerName) return field.options;
  const controller = fields.find(candidate => candidate.name === field.controllerName);
  const index = controller?.options.findIndex(option => option.value === values[field.controllerName]) ?? -1;
  if (index < 0) return [];
  return field.options.filter(option => {
    const bits = option.validFor ? atob(option.validFor) : '';
    return Boolean(bits.charCodeAt(index >> 3) & (128 >> (index % 8)));
  });
}

export function titleForCode(row) {
  return row.values.Name || row.source_code || 'Unnamed enquiry';
}

// One Excel row per enquiry with every field, as the form shows it. Follow-ups are New Zealand time like the form; "Last changed" is India time.
const ist = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const changedText = value => (value ? ist.format(new Date(value)).replace(',', '') : '');
export function reportSheet(rows, { opportunity, period }) {
  const cell = (row, field) => {
    const value = row.values[field.name] ?? '';
    if (field.type === 'reference') return value && value === opportunity?.id ? opportunity.name : value;
    if (field.type === 'datetime') {
      const { day, time } = followupParts(value);
      return day ? day.split('-').reverse().join('/') + ' ' + time : '';
    }
    return value;
  };
  return {
    name: 'Enquiries',
    title: 'Salesforce enquiries: ' + period,
    header: ['Code', 'Last changed (India time)', 'Times changed', 'Salesforce sync', 'Sync problem',
      ...fields.map(field => (field.type === 'datetime' ? field.label + ' (New Zealand time)' : field.label)), 'Salesforce record ID'],
    rows: rows.map(row => [row.source_code || '', changedText(row.changed_at), row.changes, SYNC_LABELS[row.sync_state] || row.sync_state, row.sync_error || '',
      ...fields.map(field => cell(row, field)), row.salesforce_id || ''])
  };
}
export const SYNC_LABELS = { synced: 'Synced', pending: 'Pending sync', sending: 'Sync in progress', failed: 'Needs review', conflict: 'CRM changed' };
