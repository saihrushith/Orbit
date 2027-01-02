import { parseClipboardTable } from './atsGrid.js';
// What the LinkedIn page shows: statuses in plain words, and reading pasted profile links.
// The server (vps-db/linkedin/queue.mjs) checks every link and time again.
export const MAX_MESSAGE = 3000;
export const MAX_FOLLOWUPS = 4;
export const FOLLOWUP_DAYS = 2; // days after the message before it, unless changed; like the sales tasks

export const stepLabel = (m) => (m.step ? `Follow-up ${m.step} of ${m.followups}` : 'First message');

export function readLinks(text) {
  const all = [...new Set(String(text || '').split(/[\s,;]+/).filter(Boolean))];
  const isProfile = (link) => /^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/in\/[^/?#]{2,}/i.test(link);
  return { links: all.filter(isProfile), wrong: all.filter(link => !isProfile(link)) };
}

export function profileLabel(url) {
  const slug = /\/in\/([^/?#]+)/.exec(url)?.[1] || url;
  try { return decodeURIComponent(slug); } catch { return slug; }
}

export const isDue = (m, now = Date.now()) => m.state === 'scheduled' && Date.parse(m.send_at) <= now
  && (!Object.hasOwn(m,'review_day') || m.review_day === new Date(now+19_800_000).toISOString().slice(0,10));

export function messageStatus(m, now) {
  if (m.state === 'sent') return m.replied_at ? { label: 'Replied', tone: 'green' } : { label: 'Sent', tone: 'green' };
  if (m.state === 'cancelled') return { label: 'Cancelled', tone: '' };
  return isDue(m, now) ? { label: 'Ready to send', tone: 'amber' } : { label: 'Scheduled', tone: 'blue' };
}

export const FILTERS = [['all', 'All messages'], ['due', 'Ready to send'], ['waiting', 'Scheduled'], ['followups', 'Follow-ups'], ['sent', 'Sent'], ['replied', 'Replied']];
export function inFilter(m, filter, now) {
  if (filter === 'due') return isDue(m, now);
  if (filter === 'waiting') return m.state === 'scheduled' && !isDue(m, now);
  if (filter === 'followups') return m.state === 'scheduled' && m.step > 0;
  if (filter === 'sent') return m.state === 'sent';
  if (filter === 'replied') return Boolean(m.replied_at);
  return true;
}

const WHEN = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
export const istWhen = (iso) => WHEN.format(new Date(iso));
// A stored time as the date and time boxes want it.
export function istInputs(iso) {
  const [date, time] = new Date(Date.parse(iso) + 19_800_000).toISOString().split('T');
  return { date, time: time.slice(0, 5) };
}

export const leadColumns = [
  ['full_name','Full Name'], ['profile_url','LinkedIn Profile URL'], ['company','Company'], ['role','Role'],
  ['custom_variable_1','Custom Variable 1']
];

export function readLeadCsv(text){
  const [head,...lines]=parseClipboardTable(String(text).replace(/^\uFEFF/,''), ',');
  if(!head)throw Error('The CSV has no header row.');
  const normal=value=>String(value).toLowerCase().replace(/[^a-z0-9]/g,'');
  const names=head.map(normal);
  const mapping=leadColumns.map(([field,label])=>[field,names.indexOf(normal(label))]);
  if(mapping[0][1]<0||mapping[1][1]<0)throw Error('Include Full Name and LinkedIn Profile URL in the header row.');
  const leads=[];
  const invalid=[];
  for(const [i,line] of lines.entries()){
    if(!line.some(cell=>String(cell??'').trim()))continue;
    const lead=Object.fromEntries(mapping.map(([field,index])=>[field,String(line[index]??'').trim()]));
    if(!lead.full_name||readLinks(lead.profile_url).links.length!==1||readLinks(lead.profile_url).wrong.length)invalid.push(i+2);
    else leads.push(lead);
  }
  if(!leads.length)throw Error('No valid leads found in the CSV.');
  return {leads,invalid};
}
