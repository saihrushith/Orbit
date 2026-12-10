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

// AU University sheet: the Date is written month/day/year (10/23/2026) -> ATS day/month/year; a blank or unreadable date becomes today (IST)
const usDateToAts = (v) => {
  const m = clean(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m || +m[1] > 12 || +m[2] > 31) return todayIst();
  return `${m[2].padStart(2, '0')}/${m[1].padStart(2, '0')}/${m[3]}`;
};
// AU University sheet phones are written many ways (07 4923 2668, +61 7 4923 2551, (07) 4930 9463, 61 (07) 3346 9872, 0 for none):
// bring them to 61 + 9 digits; a cell with no number (0), a masked one (XXXX) or too few digits gives '' and the row is left out
const auPhone = (row) => {
  const raw = pick(row, 'Mobile NO');
  if (/x/i.test(raw)) return '';
  let d = digits(raw);
  if (d.length < 8) return '';
  if (d.startsWith('61')) { let rest = d.slice(2); if (rest.startsWith('0')) rest = rest.slice(1); d = '61' + rest; }
  else if (d.startsWith('0')) d = '61' + d.slice(1);
  else if (d.length === 9) d = '61' + d;
  return d;
};

// Marketing Organic Leads sheet: a phone cell can hold two numbers ("27752453359\n+919390035466"), so the first number that looks like one is used.
// Mobiles are often typed without the country code (Philippines 9066345853 or 0912-962-6404, India 9149641734): the City tells which country code to add.
const COUNTRY_BY_CITY = [[/philippines|manila|cebu|cavite|quezon|davao|laguna|batangas|pampanga|makati|pasig|bulacan|iloilo/i, '63'], [/india/i, '91']];
const mktPhone = (row) => {
  const parts = clean(pick(row, 'Contact Number')).split(/[\n,;\/]+/).map(x => x.trim()).filter(Boolean);
  const raw = parts.find(x => digits(x).length >= 8) || parts[0] || '';
  const d = digits(raw);
  const hit = COUNTRY_BY_CITY.find(([re]) => re.test(pick(row, 'City')));
  if (!hit) return d.length === 11 && d.startsWith('09') ? '63' + d.slice(1) : d;
  const cc = hit[1];
  if (d.length === 10) return cc + d;
  if (d.length === 11 && d[0] === '0') return cc + d.slice(1);
  return d;
};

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
    // Sheet1 of the Meta Automated Lead Delivery spreadsheet (table whv_417_europe). It was the Working Holiday Visa 417 - Europe form; since 2026-12-09
    // the tab holds the Agricultural Service Technician form. Position = Service Technician, Reference = Marketing Leads.
    // The phone comes as p:+923421470063 (only the digits are kept); the WhatsApp number is used when the phone is missing.
    // created_time (2026-12-09T04:08:26-05:00) becomes its IST day through dateOnly.
    // The long question headers are stored under shortened column names (name prefix + hash), so those exact names are used here.
    trigger: 'WHV 417 Europe: row added or updated',
    ...META,
    marker: 'Source: Service Technician (Meta form)',
    reference: 'Marketing Leads',
    phoneFn: (row) => digits(pick(row, 'phone_number')) || digits(pick(row, 'whatsapp_number')),
    position: () => 'Service Technician',
    fields: [
      ['how_many_years_of_experience_do_you_have_as_a_heavy_di_23652315', 'Experience'],
      ['are_you_willing_to_relocate_to_australia,_including_re_509ed221', 'Relocate To Australia (incl. regional)'],
      ['do_you_have_experience_in_hydraulic_and_electrical_fau_d52604f1', 'Hydraulic/Electrical Fault Finding'],
      ['the_approximate_expenses_to_relocate_to_australia_are__e49e5048', 'Can Fund AUD 8,000-11,000 Relocation'],
      ['are_these_funds_currently_available_to_you,_or_would_y_08a9bacb', 'Funds Available'],
      ['what_technical_qualifications_or_certifications_do_you_hold?', 'Qualifications'],
      ['date_of_birth', 'Date of Birth'],
      ['whatsapp_number', 'WhatsApp'],
      ['country', 'Country'], ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['inbox_url', 'Inbox URL'], ['lead_status', 'Lead Status'], ['Priority', 'Priority']
    ]
  },
  {
    // Working Holiday Visa 417 - Europe (v2) Meta form (its own tab in the same spreadsheet, with the job title). Position = Working Holiday visa, Reference = Migration Leads.
    trigger: 'WHV 417 Europe v2: row added or updated',
    ...META,
    marker: 'Source: Working Holiday Visa 417 - Europe v2 (Meta form)',
    phoneFn: (row) => digits(pick(row, 'phone_number')) || digits(pick(row, 'whatsapp_number')),
    position: () => 'Working Holiday visa',
    fields: [
      ['what_is_your_primary_purpose_for_travelling_to_australia?', 'Purpose of Travel'],
      ['what_is_your_age_group?', 'Age Group'],
      ['do_you_hold_a_valid_passport?', 'Valid Passport'],
      ['have_you_previously_travelled_or_worked_overseas?', 'Travelled or Worked Overseas'],
      ['when_are_you_planning_to_travel_to_australia?', 'Travel Timeline'],
      ['job_title', 'Job Title'],
      ['whatsapp_number', 'WhatsApp'],
      ['country', 'Country'], ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['lead_status', 'Lead Status'], ['Priority', 'Priority']
    ]
  },
  {
    // Vehicle Spray Painter Meta form (Spray Painters tab). Position = Spray Painter, Reference = Marketing Leads.
    trigger: 'Spray Painters: row added or updated',
    ...META,
    marker: 'Source: Spray Painters (Meta form)',
    reference: 'Marketing Leads',
    phoneFn: (row) => digits(pick(row, 'phone_number')) || digits(pick(row, 'whatsapp_number')),
    position: () => 'Spray Painter',
    fields: [
      ['are_you_currently_working_as_a_light_vehicle_spray_painter?', 'Working As Spray Painter'],
      ['willing_to_relocate_to_melbourne_victoria_if_selected?', 'Relocate To Melbourne'],
      ['when_can_you_start_a_new_position?', 'Can Start'],
      ['years_of_experience_as_light_vehicle_spray_painter?', 'Experience'],
      ['job_title', 'Job Title'], ['city', 'City'], ['whatsapp_number', 'WhatsApp'],
      ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['lead_status', 'Lead Status'], ['Priority', 'Priority']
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
  },
  {
    // The Marketing Organic Leads sheet ("Orbit AU Organic Leads"): social media and website enquiries typed in by the team.
    // Position = the Role they wrote (General Candidate when blank), Reference = Marketing Organic Leads. A blank Date becomes today (IST).
    trigger: 'Marketing Organic Leads: row added or updated',
    marker: 'Source: Marketing Organic Leads',
    name: 'Full Name', email: 'Email Id', phone: 'Contact Number', date: 'Date',
    reference: 'Marketing Organic Leads',
    phoneFn: mktPhone,
    dateFn: (v) => dateOnly(v) || todayIst(),
    position: (row) => pick(row, 'Role').replace(/\s+/g, ' ').replace(/[.\s]+$/, '') || 'General Candidate',
    fields: [
      ['Source', 'Lead Source'], ['City', 'City'], ['New Comments', 'Message']
    ]
  },
  {
    // University contacts (AU University tab). Position = their Designation, Reference = AU University. A row with no usable phone (0) is left out.
    trigger: 'AU University: row added or updated',
    marker: 'Source: AU University (contact sheet)',
    name: 'Full name', email: 'Email ID', phone: 'Mobile NO', date: 'Date',
    reference: 'AU University',
    nameFallback: (row) => [pick(row, 'F1'), pick(row, 'F2')].filter(Boolean).join(' '),
    phoneFn: auPhone,
    dateFn: usDateToAts,
    position: (row) => pick(row, 'Designation') || 'University Contact',
    fields: [
      ['Company Name', 'Company'], ['Job Title', 'Job Title'], ['Industry', 'Industry'], ['Employee Size', 'Employee Size'],
      ['Website', 'Website'], ['Linkdln Link', 'LinkedIn'], ['Link', 'Link'], ['Source', 'Source'],
      ['Region', 'Location'], ['State', 'State'], ['Country', 'Country'], ['Valid/Invalid', 'Valid/Invalid'],
      ['Status', 'Outreach Status'], ['Response', 'Response'], ['Mailing Date', 'Mailing Date'], ['Followup Cold', 'Followup Cold']
    ]
  },
  {
    // Registered Nurse enquiries from the WhatsApp bot (Nurses tab). Position = Skilled Migration Nurses, Reference = Migration Leads.
    trigger: 'Nurses: row added or updated',
    marker: 'Source: Nurses (WhatsApp bot)',
    name: 'Name', email: 'Email', phone: 'Phone', date: 'Timestamp',
    refresh: true, // the answers grow during the chat: the block is replaced on every change, not added once
    claimPosition: true, // a lead already in the ATS under another Position (for example from the raw-data campaign mapping) is moved to this Position
    position: () => 'Skilled Migration Nurses',
    fields: [
      ['Visa_Interested', 'Visa Interested'], ['Working_As_RN', 'Working As RN'], ['Age', 'Age'],
      ['Highest_Nursing_Qualification', 'Highest Nursing Qualification'], ['Nursing_Experience_Years', 'Experience (years)'],
      ['Nursing_Registration', 'Nursing Registration'], ['Registration_Country', 'Registration Country'],
      ['English_Test', 'English Test'], ['English_Scores', 'English Scores'], ['AHPRA_Status', 'AHPRA'], ['ANMAC_Status', 'ANMAC'],
      ['Regional_Willingness', 'Regional'], ['Migration_Timeline', 'Migration Timeline'], ['Consultation_Choice', 'Consultation'],
      ['Lead_Category', 'Lead Category'], ['Outcome', 'Outcome'], ['Recruiter_Notes', 'Recruiter Notes']
    ]
  },
  {
    // Family visa enquiries from the WhatsApp bot (Family Visa tab). Position = Family Visa, Reference = Migration Leads.
    trigger: 'Family Visa: row added or updated',
    marker: 'Source: Family Visa (WhatsApp bot)',
    name: 'Name', email: 'Email', phone: 'Phone', date: 'Timestamp',
    refresh: true, // the answers grow during the chat: the block is replaced on every change, not added once
    claimPosition: true, // a lead already in the ATS under another Position (for example from the raw-data campaign mapping) is moved to this Position
    position: () => 'Family Visa',
    fields: [
      ['Visa_Interested', 'Visa Interested'], ['Current_Location', 'Current Location'], ['Immigration_Status', 'Immigration Status'],
      ['Family_Relationship', 'Family Member'], ['Family_Member_Country', 'Family Member Country'], ['Migration_Objective', 'Migration Objective'],
      ['Previous_Application', 'Previous Application'], ['Migration_Timeline', 'Migration Timeline'], ['Consultation_Choice', 'Consultation'],
      ['Appointment_Status', 'Appointment'], ['Lead_Category', 'Lead Category'], ['Outcome', 'Outcome'], ['Recruiter_Notes', 'Recruiter Notes']
    ]
  },
  {
    // Registered Nurse EOI Meta form (RN - EOI tab). Position = Skilled Migration Nurses, Reference = Migration Leads. A lead already in the ATS under another Position (still Sourced) is moved to it.
    trigger: 'RN EOI: row added or updated',
    ...META,
    marker: 'Source: RN - EOI (Meta form)',
    claimPosition: true,
    position: () => 'Skilled Migration Nurses',
    fields: [
      ['what_is_your_current_ahpra_registration_status?', 'AHPRA Status'],
      ['what_is_your_current_age?', 'Age'],
      ['what_is_your_highest_nursing_qualification?', 'Highest Nursing Qualification'],
      ['how_many_years_of_nursing_experience_do_you_have?', 'Nursing Experience'],
      ['are_you_currently_registered_with_a_nursing_council?', 'Registered With Nursing Council'],
      ['have_you_taken_an_english_language_test?', 'English Test'],
      ['have_you_completed_your_anmac_skills_assessment?', 'ANMAC Skills Assessment'],
      ['willing_to_live_and_work_in_regional_australia?', 'Regional Australia'],
      ['country', 'Country'], ['campaign_name', 'Campaign'], ['form_name', 'Form'], ['platform', 'Platform'],
      ['inbox_url', 'Inbox URL'], ['lead_status', 'Lead Status'], ['Priority', 'Priority']
    ]
  }
];

const passed = $input.all();
const atsByKey = new Map();
for (const r of $('Read ATS rows').all().map(i => i.json)) {
  const k = [keyPhone(pick(r, 'PhoneNumber')), norm(pick(r, 'Position')), norm(pick(r, 'References'))].join('|');
  if (keyPhone(pick(r, 'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k, r);
}

// The first (oldest) ATS row of each phone number, for sources that move a lead to their own Position.
const atsByPhone = new Map();
for (const r of $('Read ATS rows').all().map(i => i.json)) {
  const k = keyPhone(pick(r, 'PhoneNumber'));
  if (k && !atsByPhone.has(k)) atsByPhone.set(k, r);
}
const atsByPhonePos = new Map();
for (const r of $('Read ATS rows').all().map(i => i.json)) {
  const k = keyPhone(pick(r, 'PhoneNumber')) + '|' + norm(pick(r, 'Position'));
  if (keyPhone(pick(r, 'PhoneNumber')) && !atsByPhonePos.has(k)) atsByPhonePos.set(k, r);
}
// The comment block of one source inside New Comments (it runs to the next blank line) is replaced by the fresh one.
const swapBlock = (current, marker, block) => {
  const start = current.indexOf(marker);
  const rest = current.slice(start);
  const end = rest.indexOf('\n\n');
  return current.slice(0, start) + block + (end === -1 ? '' : rest.slice(end));
};

const mine = [];
for (const source of SOURCES) {
  let leadRows = [];
  try { leadRows = $(source.trigger).all().map(i => i.json).filter(r => r && Object.keys(r).length); } catch (e) { leadRows = []; }
  const commentBlock = (row) => [source.marker, ...source.fields.map(([f, label]) => [label, pick(row, f)]).filter(([, v]) => v !== '').map(([label, v]) => `${label}: ${v}`)].join('\n');

  // The latest row per phone number; the same phone can come twice in one run.
  const latest = new Map();
  for (const row of leadRows) {
    const p = source.phoneFn ? source.phoneFn(row) : digits(pick(row, source.phone));
    if (p.length >= 8) latest.set(keyPhone(p), { row, p });
  }

  for (const { row, p } of latest.values()) {
    const name = pick(row, source.name) || (source.nameFallback ? source.nameFallback(row) : '');
    const rawEmail = pick(row, source.email);
    const email = isEmail(rawEmail) ? rawEmail : '';
    const position = source.position(row);
    const reference = source.reference || DEFAULT_REFERENCE;
    const block = commentBlock(row);
    let ex = atsByKey.get([keyPhone(p), norm(position), norm(reference)].join('|'));
    if (!ex && source.claimPosition) ex = atsByPhonePos.get(keyPhone(p) + '|' + norm(position)); // already there under this Position (another Reference)
    if (!ex && source.claimPosition) {
      const any = atsByPhone.get(keyPhone(p));
      const state = norm(pick(any || {}, 'Status'));
      if (any && norm(pick(any, 'Position')) !== norm(position) && (!state || state === 'sourced')) {
        const cur = pick(any, 'New Comments');
        const claim = { op: 'update', __source: source.trigger, __update: 'row_claim', row_number: any.row_number, 'Position': position, 'References': reference,
          'New Comments': cur.includes(source.marker) ? swapBlock(cur, source.marker, block) : (cur ? cur + '\n\n' + block : block) };
        const claimName = pick(any, 'Full Name') || name; if (claimName) claim['Full Name'] = claimName;
        const claimEmail = pick(any, 'Email') || email; if (claimEmail) claim['Email'] = claimEmail;
        mine.push({ json: claim });
        continue;
      }
    }
    if (!ex) {
      mine.push({ json: { op: 'append', 'Created Date': source.dateFn ? source.dateFn(pick(row, source.date)) : (source.date ? dateOnly(pick(row, source.date)) : todayIst()), 'Full Name': name, 'Email': email,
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
    else if (source.refresh) {
      const next = swapBlock(current.comments, source.marker, block);
      if (next !== current.comments) changed['New Comments'] = next;
    }
    if (!Object.keys(changed).length) continue;
    mine.push({ json: ex.row_number ? { op: 'update', __source: source.trigger, __update: 'row_edit', row_number: ex.row_number, ...changed }
      : { op: 'update', __source: source.trigger, __update: 'phone_position', ...changed, 'PhoneNumber': pick(ex, 'PhoneNumber'), 'Position': pick(ex, 'Position') } });
  }
}
return [...passed, ...mine];
