import React from 'react';
import { ExternalLink } from 'lucide-react';

const SOURCES = [
  ['Australian visa information', 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing'],
  ['Employer sponsorship', 'https://immi.homeaffairs.gov.au/visas/employing-and-sponsoring-someone/sponsoring-workers'],
  ['Check visa conditions in VEVO', 'https://immi.homeaffairs.gov.au/visas/already-have-a-visa/check-visa-details-and-conditions/check-conditions-online/visa-holders'],
  ['Orbit’s Australian visa services', 'https://orbitmigrationadvisory.com/visa/']
];

export default function GuideView() {
  return (
    <>
      <section className="st-panel">
        <header><h3>Choose a reader and a decision</h3><p>Employers, skilled and sponsored workers, students and graduates, families and visitors</p></header>
        <ul className="cx-guide">
          <li>Start with a situation the reader recognises. An employer defining a role needs different information from a candidate preparing their work history.</li>
          <li>Give readers a checklist, comparison, evidence example or question they can use today. Link visa claims to the relevant Home Affairs source.</li>
          <li>Use one action per post. Ask people to save a useful checklist, follow a series or message a keyword to ask an informed question.</li>
        </ul>
      </section>
      <section className="st-panel">
        <header><h3>Review the hook, caption and offer</h3></header>
        <ul className="cx-guide">
          <li><strong>Flyer.</strong> Check the logo, headline, visa or service label, subline, supporting sentence, checklist, tagline, call to action, phone and website at phone size. Use Orbit’s layered imagery, outlined headlines, visa badges, icon cards and CTA ribbons. The text check catches missing or unreadable copy before review.</li>
          <li><strong>Caption.</strong> Deliver the useful answer near the top. Explain what a direct message is for and keep personal visa documents out of inboxes and comments.</li>
          <li><strong>Promotion.</strong> Enter the approved discount, service, expiry with timezone, eligibility and exclusions, and DM keyword. Make sure the image and caption agree with the terms.</li>
          <li><strong>Results.</strong> Compare saves and shares for educational posts, follows for series, and relevant inbound conversations for DM posts.</li>
        </ul>
      </section>
      <section className="st-panel">
        <header><h3>Reference pages</h3></header>
        <div className="cx-refs">
          {SOURCES.map(([label, href]) => <a key={href} className="st-btn" href={href} target="_blank" rel="noreferrer"><ExternalLink size={14} />{label}</a>)}
        </div>
      </section>
    </>
  );
}
