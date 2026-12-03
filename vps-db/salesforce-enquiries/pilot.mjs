import { DEFAULT_FIELDS, crmId } from '../../dashboard/src/lib/salesforceEnquiries.js';

export const SOURCE_SHEET = '1ox313Sqj3CIto2Z2s1YG56ayOWfR_zVaI_mceiQuZag';
export const SOURCE_RANGE = 'Sheet1!A1:I6';
const EXPECTED_CODES = ['CAN-04', 'AUK-09', 'NLD-01', 'AUK-10', 'MBH-01'];
const columns = ['Code', 'Member', 'Company', 'Owner(s)', 'Main Contact (FOH)', 'Owners Email', 'Address'];
const email = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/;

export function buildPilot(sheetRows, opportunityId, emailPolicy) {
  if (!crmId(opportunityId)) throw new Error('A verified Opportunity ID is required.');
  if (!Array.isArray(sheetRows) || sheetRows.length !== 6) throw new Error('The pilot requires exactly five Sheet rows.');
  const [header, ...entries] = sheetRows;
  const indexes = Object.fromEntries(columns.map(name => [name, header.indexOf(name)]));
  if (Object.values(indexes).includes(-1)) throw new Error('The source headers have changed.');
  return entries.map((row, i) => {
    const get = name => String(row[indexes[name]] ?? '').trim();
    const code = get('Code');
    if (code !== EXPECTED_CODES[i]) throw new Error('The reviewed pilot rows have moved. Check Sheet1 again.');
    const emails = get('Owners Email').split(';').map(v => v.trim()).filter(Boolean);
    if (emails.length > 2 || emails.length === 0 || emails.some(address => !email.test(address))) throw new Error('Invalid owner email for ' + code);
    if (emails.length === 2 && !['first', 'alternate'].includes(emailPolicy)) throw new Error('Choose how to handle two owner emails.');
    const values = {
      ...DEFAULT_FIELDS,
      Name: get('Company') || get('Member'),
      Opportunity_Name__c: opportunityId,
      SCSCHAMPS__Address__c: get('Address') || null,
      SCSCHAMPS__Last_Name__c: get('Owner(s)'),
      SCSCHAMPS__MobilePhone__c: get('Main Contact (FOH)'),
      SCSCHAMPS__Email__c: emails[0],
      ...(emails.length === 2 && emailPolicy === 'alternate' ? { SCSCHAMPS__Alternate_Email__c: emails[1] } : {})
    };
    if (!values.Name || !values.SCSCHAMPS__Last_Name__c || !values.SCSCHAMPS__MobilePhone__c) throw new Error('Missing field for ' + code);
    return { code, values };
  });
}
