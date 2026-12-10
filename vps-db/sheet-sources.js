// Which Google Sheet tab feeds which table. Shared by the import and mirror workflow builders.
const ATS = '15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y';
const REPORTS = '1OcNudZ0cCWPqzl0MD7Wtm6Q-MNpYLopYXJLCRHpqztI';
const MIGRATION = '1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic';
const VISA_485 = '1QlnBYhbh3aKjXpcf21pSA3teTipWIAwSU54uk1hTjzY';
const WHATSAPP = '1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8';
const WA_ERRORS = '1xCq0U6pvlzw3yXeaFmYdWLYw4uIzJTA0L2aPA8sfsow';
const META = '1TgxpLed08mxseLZ5alQQl5l8ow5mnNQP_Nlv1eyRJww';
const AU_FORM = '10e640_br5RqKeFT9Eht1eiq7KiWBO3ziSxQ_2_UPBaw';
const WHV_417 = '1NzM3BgfaAW3qrDIZ-FCzQHatEpvje0QExriFTUx77FY';
const ORG_FORM = '10Irv8iL9PdkhK52H9a886BdZfEc0Fof9dgW8gTVHI9o';
const EMAIL = '1YBDM3mpUFIjIHSc9ALRahRYVyx7A5j34HCsHKaI6kT0';
// Lead sheets kept by two people outside the team spreadsheets (read by Leads -> ATS).
const ANNIE = '1a79V2t2I4JeUMnm-0RC_Ra-AVytXZmnbeIBoTxoorv4';
const DURGAPRASAD = '1NPZad0ULmikSy-9y7qQ7ATMHgc57vNdYh2Eeram3Dzs';
// University contacts sheet (a native Google Sheet copy of the DB Au Healthcare Excel file); read by Leads -> ATS.
const AU_UNI = '14DGZeIb7bOMn6Mosa5Tijp-_3hxRE0GjLcdXySb-NqE';

// Registered Nurse enquiries (the WhatsApp bot's Nurses branch writes here); read by Leads -> ATS as Position Nurse.
const NURSES = '1AY_HsSdPEM5BBeChu2cLOvDwOZLCAcR8Z2oE-trlZS4';

// Family visa enquiries (the WhatsApp bot's Family Visa branch writes here); read by Leads -> ATS as Position Family Visa.
const FAMILY = '1RhWFuDETS75Sb8--02cYJSaN45ijSXIWasl4XDO8kWA';

// Marketing Organic Leads (people type here: social media and website enquiries); read by Leads -> ATS with the reference Marketing Organic Leads.
const MKT_ORGANIC = '14zakTRpZM6nNdxMYBbS222a3y1d-pBXhbLelN9xfxBg';

// table -> [spreadsheet id, tab name]
const SOURCES = {
  ats: [ATS, 'ATS'], crm_sync_state: [ATS, 'CRM_Sync_State'], ats_errors: [ATS, 'Error'],
  report_health_care: [REPORTS, 'Health Care'], report_blank: [REPORTS, 'Blank'],
  report_migration: [REPORTS, 'Migration'], report_organic_migration: [REPORTS, 'Organic Migration'],
  report_scania: [REPORTS, 'Scania'], report_toyota: [REPORTS, 'Toyota'],
  visa_189: [MIGRATION, '189 visa'], visitor_visa: [MIGRATION, 'Visitor Visa'],
  working_holiday_visa: [MIGRATION, 'Working Holiday Visa'], visa_485: [VISA_485, '485 visa'],
  leads: [WHATSAPP, 'Leads'], radiographer: [WHATSAPP, 'Radiographer'],
  scania_technician: [WHATSAPP, 'Scania Technician'], toyota_technician: [WHATSAPP, 'Toyota Technician'],
  raw_data: [WHATSAPP, 'Raw data'], whatsapp_errors: [WA_ERRORS, 'Errors'],
  meta_leads: [META, 'Sheet1'], working_holiday_417: [WHV_417, 'Australia Visa 417'],
  skilled_migration: [WHV_417, 'Skilled Migration'], organic_form_leads: [ORG_FORM, 'Sheet1'],
  visa_417_form: [WHV_417, '417 Visa'],
  au_candidates_form: [AU_FORM, 'AU Candidates Form for AI'], poss_copy: [AU_FORM, 'POSS-copy'], email_contacts: [EMAIL, 'Sheet6'], email_summary: [EMAIL, 'Summary'],
  email_contacts_all: [EMAIL, 'Contact Pool'], email_contacts_completed: [EMAIL, 'Completed Contact'],
  annie_leads: [ANNIE, 'Leads'], durgaprasad_leads: [DURGAPRASAD, 'Sheet1'], au_university: [AU_UNI, 'AU University'], nurses: [NURSES, 'Nurses'], rn_eoi: [WHV_417, 'RN - EOI'], family_visa: [FAMILY, 'Family Visa'],
  marketing_organic_leads: [MKT_ORGANIC, 'Orbit AU Organic Leads'],
  // Tab Sheet1 of the Meta Automated Lead Delivery spreadsheet. It held the 'Working Holiday Visa 417 - Europe' form; since 2026-12-09 it holds the
  // 'Agricultural Service Technician' form. The table keeps its old name; Leads -> ATS reads it as Service Technician / Marketing Leads.
  whv_417_europe: [WHV_417, 'Sheet1'],
  // Meta form 'Working Holiday Visa 417 - Europe (v2)' (same spreadsheet, adds job_title); read by Leads -> ATS as Working Holiday visa / Migration Leads.
  whv_417_europe_v2: [WHV_417, 'Working Holiday Visa 417 - Europe (v2)'],
  // Meta form 'Vehicle Spray Painter – Melbourne' (same spreadsheet); read by Leads -> ATS as Spray Painter / Marketing Leads.
  spray_painters: [WHV_417, 'Spray Painters'],
};

// Postgres column names max out at 63 bytes. Meta's question headers are longer, so they need a shorter name.
// Any other header over the limit stops that tab with the header named, instead of being cut.
// The AU Candidates form sheet has the same question headers as the Meta sheet.
const META_LONG = {
  'are_you_registered_(or_in_progress)_with_the_relevant_body_for_your_profession_—_ahpra,_occupational_therapy_board_of_nz,_spa,_or_asar?': 'are_you_registered_with_ahpra_otbnz_spa_or_asar?',
  'are_you_genuinely_open_to_pursuing_an_australian_work_visa_if_offered_a_role?': 'are_you_open_to_an_australian_work_visa_if_offered_a_role?',
};
const LONG_HEADER_NAMES = {
  spray_painters: {
    'are_you_willing_to_relocate_to_melbourne,_victoria,_if_selected?': 'willing_to_relocate_to_melbourne_victoria_if_selected?',
    'how_many_years_of_experience_do_you_have_as_an_automotive_/_light_vehicle_spray_painter?': 'years_of_experience_as_light_vehicle_spray_painter?',
  },
  rn_eoi: {
    'are_you_willing_to_live_and_work_in_regional_australia_if_required?': 'willing_to_live_and_work_in_regional_australia?',
  },
  au_candidates_form: META_LONG,
  poss_copy: META_LONG,
  visa_417_form: {
    'do_you_have_sufficient_funds_to_support_your_initial_stay_in_australia_and_application_of_visa?': 'do_you_have_sufficient_funds_for_stay_and_visa?',
  },
  working_holiday_417: {
    'have_you_previously_held_an_australian_working_holiday_visa_(subclass_417_or_462)?': 'previously_held_working_holiday_visa_417_or_462?',
    'do_you_have_sufficient_funds_to_support_your_initial_stay_in_australia_and_application_of_visa?': 'do_you_have_sufficient_funds_for_stay_and_visa?',
  },
  meta_leads: {
    'are_you_registered_(or_in_progress)_with_the_relevant_body_for_your_profession_—_ahpra,_occupational_therapy_board_of_nz,_spa,_or_asar?': 'are_you_registered_with_ahpra_otbnz_spa_or_asar?',
    'are_you_genuinely_open_to_pursuing_an_australian_work_visa_if_offered_a_role?': 'are_you_open_to_an_australian_work_visa_if_offered_a_role?',
  },
};



// Every tab is in two-way sync with its table (hidden _orbit_id column), so edits on either side are never lost.
// (The engine still supports mode 'mirror', sheet -> table only, for a tab that must never be written.)
const SYNC_TABLES = Object.keys(SOURCES);

// Tabs where duplicate merging stays off. The WhatsApp bot now reads and writes the lead tabs in the database
// (matching on Phone), so merging could be switched on for them; it is left off because merging deletes rows.
// The email run now marks Sheet6 rows in the database too (by id), so merging could be switched on there as well.
// (Leads -> ATS still keeps duplicates out of ATS.)
const NO_MERGE = ['leads', 'radiographer', 'scania_technician', 'toyota_technician', 'raw_data', 'whatsapp_errors', 'email_contacts', 'working_holiday_417', 'au_candidates_form', 'poss_copy', 'au_university', 'nurses', 'rn_eoi', 'family_visa', 'marketing_organic_leads', 'skilled_migration', 'organic_form_leads', 'visa_417_form', 'email_contacts_all', 'email_contacts_completed', 'whv_417_europe', 'whv_417_europe_v2', 'spray_painters'];

const jobs = Object.entries(SOURCES).map(([table, [doc, tab]]) => ({
  table, doc, tab, longHeaderNames: LONG_HEADER_NAMES[table] || {}, mode: SYNC_TABLES.includes(table) ? 'sync' : 'mirror',
  ...(NO_MERGE.includes(table) ? { keyTable: '' } : {}),
}));

const SHEETS_CRED = { googleSheetsOAuth2Api: { id: '0cnpxUKUB0Clt7xV', name: 'Google Sheets account' } };
const PG_CRED = { postgres: { id: 'OjaCgTrMLtNRd2ca', name: 'Orbit DB' } };

const DRIVE_CRED = { googleDriveOAuth2Api: { id: '1hWoRofNsIXb1a3C', name: 'Google Drive account' } };

module.exports = { jobs, SYNC_TABLES, SHEETS_CRED, DRIVE_CRED, PG_CRED };
