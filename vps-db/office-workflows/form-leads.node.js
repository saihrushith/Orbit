// Form-lead tabs (the Meta forms of the "Australia Visa 417" spreadsheet and the website contact form) -> ATS. Runs after "Map rows to ATS" and adds its own
// appends / updates to that node's output, so the shared mapper and "Write to DB" stay as they are.
// Matching key: phone (last 9 digits) + position + references, like the other Migration Leads sources.
// ("Skip leads already in the ATS" then stops a second row for a person who is already there under another Reference.)
const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
const DEFAULT_REFERENCE = 'Migration Leads'; // a source can set its own `reference`
const DEFAULT_REGION = 'Australia';
const DEFAULT_STATUS = 'Sourced';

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
// created_time like 2026-10-11T08:50:04-05:00 -> its IST day (a timestamp with an offset is converted to IST; a plain date is kept)
const istDayOfIso = (s) => { const m = String(s).match(/^\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})$/); if (!m) return ''; const t = Date.parse(String(s).trim().replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2')); return Number.isNaN(t) ? '' : new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date(t)); };
const dateOnly = (v) => {
  const ist = istDayOfIso(clean(v)); if (ist) return ist;
  const m = clean(v).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}` : clean(v).split(/[T,\s]/)[0];
};

const todayIst = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date());

// name / email / phone / date: the column each source keeps these in
const META = { name: 'full_name', email: 'email', phone: 'phone_number', date: 'created_time' };
const SOURCES = [
  {
    trigger: 'Australia Visa 417: row added or updated',
    ...META,
    marker: 'Source: Australia Visa 417 (Meta form)',
    position: () => 'Working Holiday visa',
    fields: [
      ['do_you_hold_a_valid_passport?', 'Valid Passport'],
      ['what_is_your_age?', 'Age'],
      ['when_are_you_planning_to_travel_to_australia?', 'Travel Timeline'],
      ['have_you_previously_held_an_australian_working_holiday_visa_(subclass_417_or_462)?', 'Previous Working Holiday Visa'],
      ['do_you_have_sufficient_funds_to_support_your_initial_stay_in_australia_and_application_of_visa?', 'Sufficient Funds'],
      ['country', 'Country'], ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['inbox_url', 'Inbox URL'], ['lead_status', 'Lead Status']
    ]
  },
  {
    trigger: '417 Visa: row added or updated',
    ...META,
    marker: 'Source: 417 Visa (Meta form)',
    position: () => 'Working Holiday visa',
    fields: [
      ['do_you_currently_have_a_valid_passport?', 'Valid Passport'],
      ['what_is_your_age?', 'Age'],
      ['when_are_you_planning_to_travel_to_australia?', 'Travel Timeline'],
      ['have_you_checked_the_eligibility_requirements_for_subclass_417?', 'Checked 417 Eligibility'],
      ['do_you_have_sufficient_funds_to_support_your_initial_stay_in_australia_and_application_of_visa?', 'Sufficient Funds'],
      ['country', 'Country'], ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['inbox_url', 'Inbox URL'], ['lead_status', 'Lead Status'], ['Priority', 'Priority']
    ]
  },
  {
    trigger: 'Skilled Migration: row added or updated',
    ...META,
    marker: 'Source: Skilled Migration (Meta form)',
    // Everyone from this form is one Position; the visa they asked about is kept in the comments ("Visa Interested").
    position: () => 'Australia skilled migration',
    fields: [
      ['which_australian_skilled_visa_are_you_interested_in?', 'Visa Interested'],
      ['what_is_your_current_occupation?', 'Occupation'],
      ['what_is_your_highest_qualification?', 'Highest Qualification'],
      ['how_much_relevant_work_experience_do_you_have?', 'Relevant Experience'],
      ['what_is_your_age_group?', 'Age Group'],
      ['what_is_your_english_proficiency_status?', 'English Proficiency'],
      ['have_you_completed_a_skills_assessment_for_your_occupation?', 'Skills Assessment Completed'],
      ['when_are_you_planning_to_start_your_migration_process?', 'Planned Start'],
      ['country', 'Country'], ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['inbox_url', 'Inbox URL'], ['lead_status', 'Lead Status'], ['Priority', 'Priority']
    ]
  },
  {
    // The website contact form (Contact Form / Employer enquiries). The position is their "Are You An" answer (General Candidate when blank), under their own Reference.
    trigger: 'Organic Form Leads: row added or updated',
    marker: 'Source: Website contact form',
    name: 'Full Name', email: 'Email Id', phone: 'Contact Number', date: '',
    reference: 'Website Leads',
    position: (row) => pick(row, 'Are You An') || 'General Candidate',
    fields: [
      ['Form Name', 'Form'], ['City', 'City'], ['How Can We Help You?', 'Message']
    ]
  }
];

const passed = $input.all();
const atsByKey = new Map();
for (const r of $('Read ATS rows').all().map(i => i.json)) {
  const k = [keyPhone(pick(r, 'PhoneNumber')), norm(pick(r, 'Position')), norm(pick(r, 'References'))].join('|');
  if (keyPhone(pick(r, 'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k, r);
}

const mine = [];
for (const source of SOURCES) {
  let leadRows = [];
  try { leadRows = $(source.trigger).all().map(i => i.json).filter(r => r && Object.keys(r).length); } catch (e) { leadRows = []; }
  const commentBlock = (row) => [source.marker, ...source.fields.map(([f, label]) => [label, pick(row, f)]).filter(([, v]) => v !== '').map(([label, v]) => `${label}: ${v}`)].join('\n');

  // The latest row per phone number; the same phone can come twice in one run.
  const latest = new Map();
  for (const row of leadRows) {
    const p = digits(pick(row, source.phone));
    if (p.length >= 8) latest.set(keyPhone(p), { row, p });
  }

  for (const { row, p } of latest.values()) {
    const name = pick(row, source.name);
    const rawEmail = pick(row, source.email);
    const email = isEmail(rawEmail) ? rawEmail : '';
    const position = source.position(row);
    const reference = source.reference || DEFAULT_REFERENCE;
    const block = commentBlock(row);
    const ex = atsByKey.get([keyPhone(p), norm(position), norm(reference)].join('|'));
    if (!ex) {
      mine.push({ json: { op: 'append', 'Created Date': source.date ? dateOnly(pick(row, source.date)) : todayIst(), 'Full Name': name, 'Email': email,
        'AlternateEmail': DEFAULT_ALT_EMAIL, 'PhoneNumber': '+' + p, 'Region': DEFAULT_REGION, 'Position': position,
        'References': reference, 'Status': DEFAULT_STATUS, 'New Comments': block, 'Latest Comments': '',
        'Screening Date': '', 'Candidate Follow-up Date': '', __source: source.trigger, __update: 'phone_position' } });
      continue;
    }
    // An existing ATS row (for example from the WhatsApp bot): fill blanks and add this form's answers once, never overwrite.
    const current = { name: pick(ex, 'Full Name'), email: pick(ex, 'Email'), comments: pick(ex, 'New Comments') };
    const changed = {};
    if (!current.name && name) changed['Full Name'] = name;
    if (!current.email && email) changed['Email'] = email;
    if (!current.comments.includes(source.marker)) changed['New Comments'] = current.comments ? current.comments + '\n\n' + block : block;
    if (!Object.keys(changed).length) continue;
    mine.push({ json: { op: 'update', __source: source.trigger, __update: 'phone_position', ...changed,
      'PhoneNumber': pick(ex, 'PhoneNumber'), 'Position': pick(ex, 'Position') } });
  }
}
return [...passed, ...mine];
