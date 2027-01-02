// Which ATS dashboard each of the three salespeople may open. Everyone else keeps the access their role gives them; admins see everything.
//   Vivek   works the Marketing leads: ATS • Marketing only
//   Deeksha and Harry work the Migration leads: ATS • Migration only
// The Sales team portal is open to all three whatever their ATS access is.
import { ATS_SCOPES, scopeOfRow } from './atsScope.js';

export const SALESFORCE_ONLY_ROLE = 'salesforce_only';

// A login an admin created with hand-picked dashboards (Admin > Team > Logins). Its grants are saved in app_settings under
// accessKey(id) and arrive on the member as `access`. None of the name-based rules below apply to it; no grants means no access.
export const CUSTOM_ROLE = 'custom';
export const OUTREACH_OWNER_ID = 'db987e70-5a2a-42db-a58b-9c6bf3c0443c';
export const OUTREACH_OWNER_EMAIL = 'superadmin@orbit.com';
export const isOutreachOwner = member => member?.id === OUTREACH_OWNER_ID;
export const isCustom = (member) => member?.role === CUSTOM_ROLE;
export const accessKey = (id) => `access:${id}`;
// The Sales team portal is not here: it holds the daily tasks of Vivek, Deeksha and Harry themselves.
export const GRANTABLE_PORTALS = [
  ['ats', 'ATS • Migration'],
  ['ats-marketing', 'ATS • Marketing'],
  ['analytics', 'Analytics'],
  ['mail', 'Email • Deeksha'],
  ['email', 'Email • Marketing (Maria)'],
  ['email-sales', 'Email • sales@'],
  ['salesforce', 'Sales Force'],
  ['content', 'Content studio']
];
export const hasPortal = (member, portal) => isCustom(member) && !isOutreachOwner(member) && Boolean(member.access?.portals?.includes(portal));
export const hasAtsPortal = (member) => hasPortal(member, 'ats') || hasPortal(member, 'ats-marketing');

export const plain = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const list = (v) => [...new Set((Array.isArray(v) ? v : []).map(plain).filter(Boolean))];
// What gets saved: known dashboards only, and the Reference / Position limits only when an ATS dashboard is granted.
export function cleanAccess(raw) {
  const portals = GRANTABLE_PORTALS.map(([id]) => id).filter(id => Array.isArray(raw?.portals) && raw.portals.includes(id));
  const ats = portals.includes('ats') || portals.includes('ats-marketing');
  return { portals, references: ats ? list(raw.references) : [], positions: ats ? list(raw.positions) : [], addRows: ats && raw?.addRows === true };
}

// May this custom login add leads to the ATS (Admin > Team > Logins, "Can add rows")?
export const canAddAtsRows = (member) => hasAtsPortal(member) && member.access?.addRows === true;

// The rows a custom login adds must be leads it could see afterwards: its dashboards' side and its References / Positions.
// A blank Reference takes the side's default when the login has one side and no Reference limit. Assigned To is left to the
// normal arrival rules (a custom login cannot hand leads to people). Returns { rows } or { problem }.
export function prepareCustomRows(rows, member) {
  const { references = [], positions = [] } = member?.access || {};
  const sides = [hasPortal(member, 'ats') && 'migration', hasPortal(member, 'ats-marketing') && 'marketing'].filter(Boolean);
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const row = { ...rows[i] };
    delete row['Assigned To'];
    if (!String(row.References ?? '').trim() && !references.length && sides.length === 1 && ATS_SCOPES[sides[0]].reference) row.References = ATS_SCOPES[sides[0]].reference;
    if (!customRows([row], member).length) {
      const allowed = [references.length && `References: ${references.join(', ')}`, positions.length && `Positions: ${positions.join(', ')}`].filter(Boolean).join('; ');
      return { problem: `Row ${i + 1} (Reference "${row.References || ''}", Position "${row.Position || ''}") is outside your access${allowed ? ` (${allowed})` : ''}. Fill those columns with values you can see.` };
    }
    out.push(row);
  }
  return { rows: out };
}

// The ATS rows a custom login may see: its dashboards, then its References and Positions (none picked = all of them).
export function customRows(rows, member) {
  const { references = [], positions = [] } = member?.access || {};
  const sides = [hasPortal(member, 'ats') && 'migration', hasPortal(member, 'ats-marketing') && 'marketing'].filter(Boolean);
  return (rows || []).filter(row => sides.includes(scopeOfRow(row))
    && (!references.length || references.includes(plain(row.References)))
    && (!positions.length || positions.includes(plain(row.Position))));
}

// The cold-email mailboxes a custom login was given.
export const grantedMailboxes = (member) => ['maria', 'sales'].filter(box => hasPortal(member, OUTREACH_MAILBOX[box].portal));

const firstName = (member) => String(member?.name ?? '').trim().split(/\s+/)[0].toLowerCase();

// The email automation (Deeksha's mailbox) is for Deeksha and admins.
export const canUseMail = (member) => (isCustom(member) ? hasPortal(member, 'mail') : Boolean(member) && (member.role === 'admin' || firstName(member) === 'deeksha'));

// The two cold-email mailboxes and what belongs to each: the dashboard portal, the contact sheets the team pastes into
// (their own tables in Orbit DB), the mailbox's message tables and its drafts setting.
//   Maria (maria@): Healthcare + Universities, portal 'email'.  sales@: IT companies, Construction, Hospitality, portal 'email-sales'.
export const OUTREACH_MAILBOX = {
  maria: { portal: 'email', prefix: '', draftsKey: 'email_drafts_maria',
    sheets: ['email_contacts', 'email_universities', 'email_teaching', 'email_contacts_all', 'email_contacts_completed'], addable: ['email_universities', 'email_teaching', 'email_contacts_all'] },
  sales: { portal: 'email-sales', prefix: 'sl_', draftsKey: 'email_drafts_sales',
    sheets: ['sl_it_companies', 'sl_construction', 'sl_hospitality', 'sl_completed'], addable: ['sl_it_companies', 'sl_construction', 'sl_hospitality'] }
};
// Contact lists that live only in Orbit DB (no Google Sheet behind them): no "not synced" warning for these.
export const DB_ONLY_SHEETS = ['email_universities', 'email_teaching', 'sl_it_companies', 'sl_construction', 'sl_hospitality', 'sl_completed'];
// The table of a sector added from the dashboard: el_m_* belongs to Maria, el_s_* to sales@.
export const isSectorTable = (mailbox, table) => new RegExp('^el_' + (mailbox === 'sales' ? 's' : 'm') + '_[a-z0-9_]{1,30}$').test(table);
export const isDbOnlySheet = (table) => DB_ONLY_SHEETS.includes(table) || String(table).startsWith('el_');
const MAILBOX_TABLES =['email_messages', 'email_campaign_leads', 'email_daily_summaries'];

// An email account (role email_lead) works in one mailbox and sees nothing else: Srikanth the sales@ one, everyone
// else (Rahul) Maria's. null for other roles (admins open every mailbox).
export function emailMailboxOf(member) {
  if (!member || member.role !== 'email_lead') return null;
  return firstName(member) === 'srikanth' ? 'sales' : 'maria';
}

// Rahul can paste directly into Maria's active contacts list.
export function emailAddableTables(member) {
  if (isCustom(member)) return grantedMailboxes(member).flatMap(name => OUTREACH_MAILBOX[name].addable);
  const box = emailMailboxOf(member);
  if (!box) return [];
  const tables = OUTREACH_MAILBOX[box].addable;
  return box === 'maria' && firstName(member) === 'rahul' ? [...tables, 'email_contacts'] : tables;
}

// May this member read or change this database table (api/db.js) or sheet (api/ats.js)? Only email accounts are limited.
export function emailTableAllowed(member, table, kind) {
  const box = emailMailboxOf(member);
  if (!box) return true;
  const cfg = OUTREACH_MAILBOX[box];
  if (kind === 'sheet') return cfg.sheets.includes(table) || isSectorTable(box, table);
  return MAILBOX_TABLES.map(t => cfg.prefix + t).includes(table) || table === 'app_settings' || table === 'team_members';
}

// The ATS portals this person may not open.
export function blockedPortals(member) {
  if (!member || member.role === 'admin' || isCustom(member)) return [];
  const name = firstName(member);
  if (name === 'vivek') return ['ats'];
  if (name === 'deeksha' || name === 'harry') return ['ats-marketing'];
  return [];
}

// The only kind of ATS rows this person may see ('marketing' | 'migration'), or null for no limit.
export function restrictedScope(member) {
  if (!member || member.role === 'admin' || isCustom(member)) return null;
  const name = firstName(member);
  if (name === 'vivek') return 'marketing';
  if (name === 'deeksha' || name === 'harry') return 'migration';
  return null;
}

export function canUseOrbitOutreach(member) {
  return isOutreachOwner(member) && member.role === 'admin' && member.email === OUTREACH_OWNER_EMAIL &&
    member.status === 'approved' && member.is_active !== false && !member.recruiterDemo;
}
