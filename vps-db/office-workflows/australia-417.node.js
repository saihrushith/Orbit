// Australia Visa 417 (Meta lead form) -> ATS. Runs after "Map rows to ATS" and adds its own appends / updates to that
// node's output, so the shared mapper and "Write to DB" stay as they are.
// Matching key: phone (last 9 digits) + position + references, like the other Migration Leads sources.
const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
const DEFAULT_REFERENCE = 'Migration Leads';
const DEFAULT_POSITION = 'Working Holiday visa';
const DEFAULT_REGION = 'Australia';
const DEFAULT_STATUS = 'Sourced';
const MARKER = 'Source: Australia Visa 417 (Meta form)';

const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
const digits = (v) => clean(v).replace(/\D/g, '');
const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
const pick = (row, name) => {
  if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
  const k = Object.keys(row).find(x => normKey(x) === normKey(name));
  return k ? clean(row[k]) : '';
};
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
const norm = (v) => clean(v).toLowerCase().replace(/\s+/g, ' ');
// created_time like 2026-10-11T08:50:04-05:00 -> 11/10/2026 (date as written in the source)
const dateOnly = (v) => {
  const m = clean(v).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}` : clean(v).split(/[T,\s]/)[0];
};

const commentFields = [
  ['do_you_hold_a_valid_passport?', 'Valid Passport'],
  ['what_is_your_age?', 'Age'],
  ['when_are_you_planning_to_travel_to_australia?', 'Travel Timeline'],
  ['have_you_previously_held_an_australian_working_holiday_visa_(subclass_417_or_462)?', 'Previous Working Holiday Visa'],
  ['do_you_have_sufficient_funds_to_support_your_initial_stay_in_australia_and_application_of_visa?', 'Sufficient Funds'],
  ['country', 'Country'],
  ['campaign_name', 'Campaign'],
  ['form_name', 'Form'],
  ['platform', 'Platform'],
  ['inbox_url', 'Inbox URL'],
  ['lead_status', 'Lead Status'],
];
const commentBlock = (row) => [MARKER, ...commentFields.map(([f, label]) => [label, pick(row, f)]).filter(([, v]) => v !== '').map(([label, v]) => `${label}: ${v}`)].join('\n');

const passed = $input.all();
let leadRows = [];
try { leadRows = $('Australia Visa 417: row added or updated').all().map(i => i.json).filter(r => r && Object.keys(r).length); } catch (e) { leadRows = []; }

const atsByKey = new Map();
for (const r of $('Read ATS rows').all().map(i => i.json)) {
  const k = [keyPhone(pick(r, 'PhoneNumber')), norm(pick(r, 'Position')), norm(pick(r, 'References'))].join('|');
  if (keyPhone(pick(r, 'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k, r);
}

// The latest row per phone number; the same phone can come twice in one run.
const latest = new Map();
for (const row of leadRows) {
  const p = digits(pick(row, 'phone_number'));
  if (p.length >= 8) latest.set(keyPhone(p), { row, p });
}

const mine = [];
for (const { row, p } of latest.values()) {
  const name = pick(row, 'full_name');
  const rawEmail = pick(row, 'email');
  const email = isEmail(rawEmail) ? rawEmail : '';
  const block = commentBlock(row);
  const ex = atsByKey.get([keyPhone(p), norm(DEFAULT_POSITION), norm(DEFAULT_REFERENCE)].join('|'));
  if (!ex) {
    mine.push({ json: { op: 'append', 'Created Date': dateOnly(pick(row, 'created_time')), 'Full Name': name, 'Email': email,
      'AlternateEmail': DEFAULT_ALT_EMAIL, 'PhoneNumber': '+' + p, 'Region': DEFAULT_REGION, 'Position': DEFAULT_POSITION,
      'References': DEFAULT_REFERENCE, 'Status': DEFAULT_STATUS, 'New Comments': block, 'Latest Comments': '',
      'Screening Date': '', 'Candidate Follow-up Date': '', __source: 'Australia Visa 417', __update: 'phone_position' } });
    continue;
  }
  // An existing ATS row (for example from the WhatsApp bot): fill blanks and add this form's answers once, never overwrite.
  const current = { name: pick(ex, 'Full Name'), email: pick(ex, 'Email'), comments: pick(ex, 'New Comments') };
  const changed = {};
  if (!current.name && name) changed['Full Name'] = name;
  if (!current.email && email) changed['Email'] = email;
  if (!current.comments.includes(MARKER)) changed['New Comments'] = current.comments ? current.comments + '\n\n' + block : block;
  if (!Object.keys(changed).length) continue;
  mine.push({ json: { op: 'update', __source: 'Australia Visa 417', __update: 'phone_position', ...changed,
    'PhoneNumber': pick(ex, 'PhoneNumber'), 'Position': pick(ex, 'Position') } });
}
return [...passed, ...mine];
