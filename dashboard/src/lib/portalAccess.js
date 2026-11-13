// Which ATS dashboard each of the three salespeople may open. Everyone else keeps the access their role gives them; admins see everything.
//   Vivek   works the Marketing leads: ATS • Marketing only
//   Deeksha and Harry work the Migration leads: ATS • Migration only
// The Sales team portal is open to all three whatever their ATS access is.
const firstName = (member) => String(member?.name ?? '').trim().split(/\s+/)[0].toLowerCase();

// The email automation (Deeksha's mailbox) is for Deeksha and admins.
export const canUseMail = (member) => Boolean(member) && (member.role === 'admin' || firstName(member) === 'deeksha');

// The ATS portals this person may not open.
export function blockedPortals(member) {
  if (!member || member.role === 'admin') return [];
  const name = firstName(member);
  if (name === 'vivek') return ['ats'];
  if (name === 'deeksha' || name === 'harry') return ['ats-marketing'];
  return [];
}

// The only kind of ATS rows this person may see ('marketing' | 'migration'), or null for no limit.
export function restrictedScope(member) {
  if (!member || member.role === 'admin') return null;
  const name = firstName(member);
  if (name === 'vivek') return 'marketing';
  if (name === 'deeksha' || name === 'harry') return 'migration';
  return null;
}
