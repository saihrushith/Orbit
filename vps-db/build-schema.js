// Generates schema.sql: one table per Google Sheet tab, columns named exactly like the sheet headers
// so n8n mappings and the sheet-like UI keep the same names. All columns are text (sheet data is mixed);
// types can be tightened after the data import.
const fs = require('fs');
const path = require('path');

const ATS = ['Date', 'Full Name', 'Email', 'AlternateEmail', 'PhoneNumber', 'Region', 'Position', 'References',
  'Status', 'New Comments', 'Latest Comments', 'Screening Date', 'Candidate Follow-up Date'];
const LEAD_TAIL = ['Lead_Source', 'Campaign', 'Outcome', 'Human_Handover_Required', 'Recruiter_Notes',
  'Last_Updated', 'Last_Message', 'Record_Action'];
const MEETING_FOLLOWUP = ['Meeting_Time_Melbourne', 'Meeting_Timezone_Given', 'Followup_Count',
  'Last_Followup_At', 'Followup_Status'];

const tables = [
  // ATS spreadsheet
  { name: 'ats', comment: 'ATS sheet (master candidate tracker)', cols: ATS, index: ['PhoneNumber', 'Email', 'References'] },
  { name: 'crm_sync_state', comment: 'ATS > CRM_Sync_State (Salesforce sync state)',
    cols: ['Phone', 'Salesforce_Id', 'Snapshot', 'Last_Action', 'Last_Synced'], unique: ['Phone'] },
  { name: 'ats_errors', comment: 'ATS > Error (Salesforce workflow errors)',
    cols: ['Timestamp', 'full_name', 'email', 'phone_number', 'Error_Node', 'Error_Message', 'Raw_Row_Number'] },

  // Reports spreadsheet (filled by "ATS to Reports router" by References)
  ...['health_care', 'blank', 'migration', 'organic_migration', 'scania', 'toyota'].map(t => ({
    name: `report_${t}`, comment: `Reports > ${t.replace(/_/g, ' ')}`, cols: ATS, index: ['PhoneNumber'] })),

  // Migration lead sheets
  { name: 'visa_189', comment: 'Migration leads > 189 visa', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Visa_Interested', 'Age', 'Occupation', 'Experience_Years',
      'English_Level', 'Skills_Assessment', 'EOI_Status', 'Points_Score', 'Current_Country', 'Current_Visa_Status',
      ...LEAD_TAIL, ...MEETING_FOLLOWUP] },
  { name: 'visa_485', comment: '485 visa sheet', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Current_Country', 'Study_Status', 'Course', 'Qualification_Level',
      'Institution', 'Completion_Date', 'Current_Visa', 'Visa_Expiry', 'Age', 'English_Test_Result', 'Previous_485_476',
      'Current_Visa_Status', ...LEAD_TAIL, ...MEETING_FOLLOWUP] },
  { name: 'visitor_visa', comment: 'Migration leads > Visitor Visa', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Location', 'Visa_Interested', 'Visit_Purpose', 'Stay_Duration',
      'Funds_Status', 'Employment_Status', 'Occupation', 'Travel_Timeline', 'Previous_Application', 'Australia_Contacts',
      'Passport_Status', 'Assistance_Timeline', ...LEAD_TAIL] },
  { name: 'working_holiday_visa', comment: 'Migration leads > Working Holiday Visa', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Visa_Interested', 'Citizenship_Country', 'Age', 'Valid_Passport',
      'Previous_Working_Holiday_Visa', 'Previous_Refusal_Or_Cancellation', 'Sufficient_Funds', 'Travel_Timeline',
      'Job_Interest', 'Wants_Guidance', ...LEAD_TAIL] },

  // Recruitment (WhatsApp automation) sheets
  { name: 'leads', comment: 'WhatsApp automation > Leads (healthcare recruitment)', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Profession', 'Profession_Other', 'Current_Country', 'Current_City',
      'Qualification', 'Experience', 'Current_Employment', 'Clinical_Area', 'Registration_Status', 'Registration_Date',
      'English_Test_Type', 'English_Result_Received', 'English_Scores', 'English_Open_To_Test', 'Assessment_Status',
      'CV_Status', 'CV_Link', 'Relocation_Preference', 'Preferred_Location', 'Expected_Timeline',
      'Previous_Australia_Experience', 'Lead_Source', 'Campaign', 'AI_Qualification', 'Outcome', 'Human_Handover_Required',
      'Recruiter_Notes', 'Last_Updated', 'Last_Message', 'Record_Action', ...MEETING_FOLLOWUP] },
  { name: 'radiographer', comment: 'WhatsApp automation > Radiographer', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Profession', 'AHPRA_Registered', 'Mobile_Screening_Experience',
      'Mobile_Screening_Years', 'Mammography_Experience', 'Mammography_Years', 'Lead_Source', 'Campaign', 'Outcome',
      'Recruiter_Notes', 'Last_Updated', 'Last_Message'] },
  { name: 'scania_technician', comment: 'WhatsApp automation > Scania Technician', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Scania_Experience', 'Total_Experience', 'Scania_Dealership',
      'Scania_Certification', 'Diagnostics_Experience', 'English_Level', 'Relocation_Funds', 'Current_Country',
      'Qualification', ...LEAD_TAIL] },
  { name: 'toyota_technician', comment: 'WhatsApp automation > Toyota Technician', index: ['Phone'],
    cols: ['Timestamp', 'Phone', 'Name', 'Email', 'Filipino_Citizen', 'Employment_Location', 'Work_Country',
      'Toyota_Overseas_Experience', 'Toyota_Associated', 'Total_Experience', 'Toyota_Certification', 'Age',
      'Willing_To_Relocate', 'Willing_To_Bear_Costs', 'Qualification', ...LEAD_TAIL] },
  { name: 'raw_data', comment: 'WhatsApp automation > Raw data (every WhatsApp contact, campaign mapping)', index: ['Phone'],
    cols: ['First_Contact', 'Phone', 'Name', 'Line', 'Stage', 'Lead_Source', 'Campaign', 'First_Message',
      'Last_Message', 'Message_Count', 'Last_Updated'] },
  { name: 'whatsapp_errors', comment: 'WhatsApp automation error log',
    cols: ['Logged At (IST)', 'Branch', 'Node', 'Name', 'Phone', 'Email', 'Error Message', 'Error Details',
      'Failed Row Data', 'Last Message', 'Execution ID'] },

  // Meta lead form source (Sheet1)
  { name: 'meta_leads', comment: 'Meta lead form leads (was Sheet1)', index: ['phone_number'],
    // Meta's question headers exceed Postgres's 63-char identifier limit, so they use the labels the ATS mapper gives them.
    cols: ['created_time', 'full_name', 'email', 'phone_number', 'Role Applying For',
      'Registered (AHPRA/OTBNZ/SPA/ASAR)', 'Open to Australian Work Visa', 'Years of Experience',
      'English Proficiency Test', 'Open to Relocating', 'country', 'education_level', 'inbox_url', 'Priority',
      'lead_status'] },

  // Email marketing
  { name: 'email_contacts', comment: 'Email marketing > Sheet6 (outreach contacts)', index: ['Email', 'Status'],
    cols: ['Date', 'Full name', 'First Name', 'Last Name', 'Designation', 'Role', 'Linkdln Link', 'Email', 'Company Name',
      'Website', 'Employee Size', 'Industry', 'Source', 'Link', 'Job Title', 'Region', 'Target Priority',
      'Likely Overseas Hiring', 'Number of Facilities', 'Sponsorship', 'Prospecting Hypothesis', 'State', 'Country',
      'Valid/Invalid', 'Status', 'Main Sent Date', 'Follow-up 1 Sent Date', 'Follow-up 2 Sent Date',
      'Follow-up 3 Sent Date', 'Follow-up 4 Sent Date', 'Responded Date', 'Original Message ID', 'Last Message ID',
      'Reply Type', 'Reply Snippet', 'Auto Reply Date', 'Bounce Date', 'Lead Class', 'Lead Reason', 'Input Hash',
      'Email Validation Date', 'Validation Detail', 'Reoon Status', 'Reoon Score'] },
  { name: 'email_summary', comment: 'Email marketing > Summary (daily totals)', unique: ['Date'],
    cols: ['Date', 'Total Mails Sent', 'Bounced', 'Automated Reply', 'Hot', 'Warm', 'Cold', 'Last Updated'] },
];

const q = s => '"' + s.replace(/"/g, '""') + '"';
const lit = s => "'" + s.replace(/'/g, "''") + "'";

for (const t of tables) {
  const seen = new Set();
  t.cols = t.cols.filter(c => !seen.has(c) && seen.add(c));
}
module.exports = { tables };
if (require.main !== module) return;

let sql = `-- Generated by build-schema.js. Runs once, on the database's first start.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS
'BEGIN NEW.updated_at := now(); RETURN NEW; END;';
`;
for (const t of tables) {
  sql += `\nCREATE TABLE ${t.name} (\n  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,\n`;
  sql += t.cols.map(c => `  ${q(c)} text`).join(',\n');
  sql += `,\n  created_at timestamptz NOT NULL DEFAULT now(),\n  updated_at timestamptz NOT NULL DEFAULT now()\n);\n`;
  sql += `COMMENT ON TABLE ${t.name} IS ${lit(t.comment)};\n`;
  sql += `CREATE TRIGGER ${t.name}_updated_at BEFORE UPDATE ON ${t.name} FOR EACH ROW EXECUTE FUNCTION set_updated_at();\n`;
  for (const c of t.unique || []) sql += `CREATE UNIQUE INDEX ${t.name}_${c.toLowerCase()}_key ON ${t.name} (${q(c)});\n`;
  for (const c of t.index || []) sql += `CREATE INDEX ${t.name}_${c.toLowerCase()}_idx ON ${t.name} (${q(c)});\n`;
}
fs.writeFileSync(path.join(__dirname, 'schema.sql'), sql);
console.log(`${tables.length} tables written to schema.sql`);

// docker-compose.yml embeds the schema gzipped + base64, because Hostinger's API caps compose files at 8 KB.
const gz = require('zlib').gzipSync(sql, { level: 9 }).toString('base64');
const compose = fs.readFileSync(path.join(__dirname, 'docker-compose.yml'), 'utf8')
  .replace(/^(\s+INIT_SQL_GZ: ).*$/m, `$1${gz}`);
fs.writeFileSync(path.join(__dirname, 'docker-compose.yml'), compose);
console.log(`docker-compose.yml updated (${compose.length} chars, limit 8192)`);
