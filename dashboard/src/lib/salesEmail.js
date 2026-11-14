// The first-contact email the sales team sends in one click (pure: no I/O, shared by the server and the settings screen).
// A lead's Position and Reference pick the template, the lead's Email (or AlternateEmail) is the address. The leads have no reliable first names,
// so a mail greets with "Hello," and never uses the name. The admin can change every template; these are the defaults.
export const SITE = 'https://www.orbitmigrationadvisory.com';
const SIGN = `Regards,\nTeam Orbit Migration Advisory\n${SITE}`;

// match = comma separated words; the first template (in this order) with one of them in the lead's Position or Reference is used.
// A template with no words is the fallback. In a body a line that starts with "- " is a bullet and a blank line starts a paragraph.
export const DEFAULT_TEMPLATES = [
  {
    id: 'visitor', name: 'Visitor visa', match: 'visitor, subclass 600, tourist',
    subject: 'A quick question about your Australian travel plans',
    body: `Hello,\n\nThank you for your interest in Australian Visitor Visa assistance from Orbit Migration Advisory.\n\nWe have received your enquiry and would like to understand your travel requirements.\n\nWhat is the main purpose of your planned visit to Australia?\n\nPlease reply with one of the following:\n- Tourism or holiday\n- Visiting family or friends\n- Business visit\n- Other (please specify)\n\nYour response will help our team understand your travel purpose and the information you may need about the application process.\n\n${SIGN}`
  },
  {
    id: 'graduate', name: 'Temporary Graduate – 485', match: '485, graduate visa, temporary graduate',
    subject: 'A quick question about your Australian Graduate Visa plans',
    body: `Hello,\n\nThank you for your enquiry about the Australian Temporary Graduate Visa (Subclass 485) with Orbit Migration Advisory.\n\nWe have received your initial information.\n\nTo understand your current study status, could you please tell us:\n\nHave you completed your Australian qualification, or are you still studying?\n\nPlease reply with one of the following:\n- I have completed my qualification.\n- I am currently studying.\n- I recently completed my studies.\n\nYour response will help our team understand what information may be relevant to your circumstances.\n\n${SIGN}`
  },
  {
    id: 'sponsored', name: 'Employer-sponsored – 482 / 186', match: '482, 186, sponsor',
    subject: 'A quick question about your Australian sponsorship plans',
    body: `Hello,\n\nThank you for enquiring about Australian employer-sponsored visa pathways with Orbit Migration Advisory.\n\nWe have received your initial details and would like to understand your current situation.\n\nDo you currently have an Australian employer who is willing to sponsor you?\n\nPlease reply with one of the following:\n- Yes, I have an Australian employer.\n- No, I am looking for sponsorship opportunities.\n- I am exploring my options.\n\nYour response will help our team understand your circumstances and discuss potentially relevant next steps for employer-sponsored pathways.\n\n${SIGN}`
  },
  {
    id: 'whv', name: 'Working Holiday – 417 / 462', match: 'working holiday, 417, 462',
    subject: 'A quick question about your Australian Working Holiday plans',
    body: `Hello,\n\nThank you for your interest in the Australian Working Holiday visa (Subclass 417 / 462) with Orbit Migration Advisory.\n\nWe have received your enquiry and would like to understand your situation.\n\nWhere are you currently located?\n\nPlease reply with one of the following:\n- I am currently outside Australia.\n- I am currently in Australia.\n- I am not sure yet and would like guidance.\n\nYour response will help our team understand your circumstances and discuss the information that may be relevant to you.\n\n${SIGN}`
  },
  {
    id: 'care', name: 'Aged, disability and community care', match: 'caregiver, carer, aged care, disability, nurse aide, nursing aide, healthcare assistant, support worker, assistant in nursing',
    subject: 'A quick question about your Australian care career plans',
    body: `Hello,\n\nThank you for your interest in care work opportunities in Australia with Orbit Migration Advisory.\n\nWe have received your initial professional details.\n\nTo understand your current preparation, could you tell us:\n\nDo you hold a qualification in aged care, disability support or community care?\n\nPlease reply with one of the following:\n- Yes, I hold a qualification in care work.\n- I have work experience but no formal qualification.\n- I am currently studying.\n- I am not sure.\n\nYour response will help our team understand your current stage and discuss relevant next steps.\n\n${SIGN}`
  },
  {
    id: 'health', name: 'Healthcare professionals', match: 'nurse, nursing, ahpra, midwi, radiograph, radiolog, sonograph, podiatr, therapist, speech patholog, social worker, healthcare, health care, pharmac, dental, physio, massage, doctor, allied health, paramedic, psycholog, dietit, audiolog, optom',
    subject: 'One question about your Australian healthcare career plans',
    body: `Hello,\n\nThank you for your interest in international healthcare career opportunities with Orbit Migration Advisory.\n\nWe have received your initial professional details.\n\nTo understand your current preparation for working in Australia, could you tell us:\n\nHave you started or completed the professional registration or assessment process relevant to your occupation in Australia?\n\nPlease reply with one of the following:\n- Yes, it is completed.\n- I have started the process.\n- I have not started yet.\n- I am not sure which process applies to my occupation.\n\nYour response will help our recruitment team understand your current stage and discuss relevant next steps.\n\n${SIGN}`
  },
  {
    id: 'trades', name: 'Automotive and trade technicians', match: 'technician, mechanic, automotive, automobile, electrician, spray painter, toyota, scania, diesel',
    subject: 'A quick question about your Australian trade career plans',
    body: `Hello,\n\nThank you for your interest in working in Australia with Orbit Migration Advisory.\n\nWe have received your enquiry and your initial details.\n\nTo understand your current position, could you tell us:\n\nDo you hold a trade qualification in your field, and how much work experience do you have?\n\nPlease reply with one of the following:\n- I am qualified and have more than 3 years of experience.\n- I am qualified and have up to 3 years of experience.\n- I have experience but no formal qualification.\n- I am currently studying or training.\n\nYour response will help our team understand your situation and discuss the information that may be relevant, including any skills assessment steps for your trade.\n\n${SIGN}`
  },
  {
    id: 'gsm', name: 'Skilled migration (GSM) – 189 / 190 / 491', match: '189, 190, 491, skilled migration, general skilled, gsm, permanent residen, pr eligibility',
    subject: 'One quick question about your Australian PR journey',
    body: `Hello,\n\nThank you for your interest in the Australian General Skilled Migration (GSM) pathway with Orbit Migration Advisory.\n\nWe have received your enquiry and the initial information you submitted.\n\nTo help us understand your current preparation, we have one quick question:\n\nHave you completed an English language test, such as IELTS or PTE?\n\nPlease reply with one of the following:\n- Yes, I have completed a test.\n- No, I have not taken a test yet.\n- I am planning to take a test.\n\nYour response will help our team understand the next steps to discuss for potentially relevant skilled migration pathways, including Subclass 189, 190 and 491.\n\nWe look forward to hearing from you.\n\n${SIGN}`
  },
  {
    id: 'jobseeker', name: 'International recruitment – job seekers', match: 'general candidate, job seeker, jobseeker, career',
    subject: 'One quick question about your international career plans',
    body: `Hello,\n\nThank you for registering your interest in international career opportunities with Orbit Migration Advisory.\n\nWe have received your profile and would like to understand your preferred destination.\n\nWhich country are you primarily interested in working in?\n\nPlease reply with your preferred country.\n\nYour response will help our recruitment team understand your career goals and consider whether there may be relevant opportunities to discuss.\n\n${SIGN}`
  },
  {
    id: 'employer', name: 'Recruitment and staffing – employers', match: 'employer, hiring, staffing, recruiter',
    subject: 'A quick question about your hiring requirements',
    body: `Hello,\n\nThank you for considering Orbit Migration Advisory for your recruitment and staffing requirements.\n\nWe have received your business enquiry and initial hiring information.\n\nTo help us understand your workforce needs, approximately how many positions are you currently looking to fill?\n\nPlease reply with the number of vacancies and, if possible, the main roles you need to recruit.\n\nYour response will help our team understand the scope of your hiring requirements and discuss potential recruitment support.\n\nRegards,\nBusiness Development Team\nOrbit Migration Advisory\n${SITE}`
  },
  {
    id: 'general', name: 'General migration and visa assistance', match: 'general migration, migration assistance, visa assistance, not mentioned, general enquiry',
    subject: 'One quick question about your migration plans',
    body: `Hello,\n\nThank you for contacting Orbit Migration Advisory regarding migration and visa assistance.\n\nWe have received your enquiry and the initial details submitted.\n\nTo help us direct your enquiry to the appropriate team, which country are you primarily planning to migrate to?\n\nPlease reply with your preferred destination.\n\nYour response will help us understand your plans and identify the relevant service team to assist you.\n\n${SIGN}`
  },
  {
    id: 'pathway', name: 'Migration pathway not yet specified (used when nothing else fits)', match: '',
    subject: 'What is your preferred migration pathway?',
    body: `Hello,\n\nThank you for your interest in Orbit Migration Advisory.\n\nWe have received your enquiry and would like to understand your main migration goal.\n\nWhich option best describes what you are looking for?\n\nPlease reply with one of the following:\n- Permanent Residency (PR)\n- Employer-sponsored visa\n- Temporary work visa\n- Study-to-migration pathway\n- Visitor visa\n- Not sure yet – I would like guidance\n\nYour response will help us direct your enquiry to the appropriate team.\n\n${SIGN}`
  }
];

const EMAIL = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+$/;
// The address to write to: Email, else AlternateEmail. A cell can hold stray spaces or several addresses; the first real one is used. '' = none.
export function leadEmail(lead) {
  for (const cell of [lead?.Email, lead?.AlternateEmail]) {
    const found = String(cell ?? '').split(/[\s,;]+/).map(s => s.trim()).find(s => EMAIL.test(s));
    if (found) return found;
  }
  return '';
}

const words = (match) => String(match || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
// The template for a lead: the first with one of its words in the Position or Reference, else the one with no words.
export function pickTemplate(templates, { position, reference } = {}) {
  const hay = `${position ?? ''} ${reference ?? ''}`.toLowerCase();
  const list = Array.isArray(templates) && templates.length ? templates : DEFAULT_TEMPLATES;
  return list.find(t => words(t.match).some(w => hay.includes(w))) || list.find(t => !words(t.match).length) || list[list.length - 1];
}

// Checks the templates an admin saves: [{ id, name, match, subject, body }]. Returns the clean list or throws an Error with a message.
export function cleanTemplates(list) {
  if (!Array.isArray(list) || !list.length || list.length > 40) throw new Error('Add between 1 and 40 templates');
  const seen = new Set();
  return list.map((t, i) => {
    const id = String(t?.id ?? '').trim().replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || `t${i + 1}`;
    if (seen.has(id)) throw new Error('Two templates have the same id');
    seen.add(id);
    const name = String(t?.name ?? '').trim().slice(0, 120);
    const subject = String(t?.subject ?? '').replace(/[\r\n]+/g, ' ').trim();
    const body = String(t?.body ?? '').replace(/\r\n/g, '\n').trim();
    if (!name) throw new Error(`Template ${i + 1} needs a name`);
    if (!subject || subject.length > 200) throw new Error(`"${name}" needs a subject (up to 200 characters)`);
    if (!body || body.length > 20_000) throw new Error(`"${name}" needs a message (up to 20,000 characters)`);
    return { id, name, match: words(t?.match).join(', '), subject, body };
  });
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:#1a5fb4">${u.replace(/^https?:\/\//, '')}</a>`);
// { subject, text, html } of a template.
export function renderEmail(template) {
  const lines = String(template.body).replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let para = []; let bullets = [];
  const flush = () => {
    if (para.length) html.push(`<p style="margin:0 0 14px">${para.map(link).join('<br>')}</p>`);
    if (bullets.length) html.push(`<ul style="margin:0 0 14px;padding-left:22px">${bullets.map(b => `<li style="margin:0 0 4px">${link(b)}</li>`).join('')}</ul>`);
    para = []; bullets = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    if (/^\s*-\s+/.test(line)) { if (para.length) flush(); bullets.push(line.replace(/^\s*-\s+/, '')); } else { if (bullets.length) flush(); para.push(line); }
  }
  flush();
  return {
    subject: template.subject,
    text: lines.map(l => l.replace(/^\s*-\s+/, '• ')).join('\n'),
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#222">${html.join('')}</div>`
  };
}
