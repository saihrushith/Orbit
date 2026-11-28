// Which ATS dashboard each of the three salespeople may open. Everyone else keeps the access their role gives them; admins see everything.
//   Vivek   works the Marketing leads: ATS • Marketing only
//   Deeksha and Harry work the Migration leads: ATS • Migration only
// The Sales team portal is open to all three whatever their ATS access is.
export const SALES_PROFILES = ['Vivek', 'Deeksha', 'Harry'];
export const ACCESS_PROFILES = [...SALES_PROFILES, 'maria', 'sales'];

// The email automation (Deeksha's mailbox) is for Deeksha and admins.
export const canUseMail = (member) => Boolean(member) && (member.role === 'admin' || member.accessProfile === 'Deeksha' && member.role !== 'email_lead');

// The two cold-email mailboxes and what belongs to each: the dashboard portal, the contact sheets the team pastes into
// (their own tables in Orbit DB), the mailbox's message tables and its drafts setting.
//   Maria (maria@): Healthcare + Universities, portal 'email'.  sales@: IT companies, Construction, Hospitality, portal 'email-sales'.
export const OUTREACH_MAILBOX = {
  maria: { portal: 'email', prefix: '', draftsKey: 'email_drafts_maria',
    sheets: ['email_contacts', 'email_universities', 'email_contacts_all', 'email_contacts_completed'], addable: ['email_universities', 'email_contacts_all'] },
  sales: { portal: 'email-sales', prefix: 'sl_', draftsKey: 'email_drafts_sales',
    sheets: ['sl_it_companies', 'sl_construction', 'sl_hospitality'], addable: ['sl_it_companies', 'sl_construction', 'sl_hospitality'] }
};
const MAILBOX_TABLES = ['email_messages', 'email_campaign_leads', 'email_daily_summaries'];

// An email account (role email_lead) works in one mailbox and sees nothing else: Srikanth the sales@ one, everyone
// else (Rahul) Maria's. null for other roles (admins open every mailbox).
export function emailMailboxOf(member) {
  if (!member || member.role !== 'email_lead') return null;
  return ['sales', 'maria'].includes(member.accessProfile) ? member.accessProfile : null;
}

// May this member read or change this database table (api/db.js) or sheet (api/ats.js)? Only email accounts are limited.
export function emailTableAllowed(member, table, kind) {
  const box = emailMailboxOf(member);
  if (!box) return member?.role !== 'email_lead';
  const cfg = OUTREACH_MAILBOX[box];
  if (kind === 'sheet') return cfg.sheets.includes(table);
  return MAILBOX_TABLES.map(t => cfg.prefix + t).includes(table) || table === 'app_settings' || table === 'team_members';
}

// The ATS portals this person may not open.
export function blockedPortals(member) {
  if (!member || member.role === 'admin') return [];
  const name = member.accessProfile;
  if (name === 'Vivek') return ['ats'];
  if (name === 'Deeksha' || name === 'Harry') return ['ats-marketing'];
  return [];
}

// The only kind of ATS rows this person may see ('marketing' | 'migration'), or null for no limit.
export function restrictedScope(member) {
  if (!member || member.role === 'admin') return null;
  const name = member.accessProfile;
  if (name === 'Vivek') return 'marketing';
  if (name === 'Deeksha' || name === 'Harry') return 'migration';
  return null;
}
