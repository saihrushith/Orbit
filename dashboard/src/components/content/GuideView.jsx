import React from 'react';
import { ExternalLink } from 'lucide-react';

const SOURCES = [
  ['Check visa expiry and conditions in VEVO', 'https://immi.homeaffairs.gov.au/visas/already-have-a-visa/check-visa-details-and-conditions/check-conditions-online/visa-holders'],
  ['Temporary Graduate visa requirements', 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/temporary-graduate-485'],
  ['Official course completion and the 485 study requirement', 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/temporary-graduate-485/meeting-the-temporary-graduate-visa-subclass-485-study-requirement'],
  ['Orbit’s 485 visa assessment', 'https://orbitmigrationadvisory.com/subclass-485-visa-free-eligibility-assessment/']
];

export default function GuideView() {
  return (
    <>
      <section className="st-panel">
        <header><h3>Who we write for</h3><p>International students in Australia approaching course completion, and recent graduates</p></header>
        <ul className="cx-guide">
          <li>Start from a moment the student recognises, such as waiting for results, getting a completion letter or checking an approaching visa expiry.</li>
          <li>Answer one practical question. Explain what the reader can check today and what depends on their circumstances.</li>
          <li>Treat completion, graduation and visa expiry as separate dates. Ask the reader to check their actual visa details in VEVO.</li>
          <li>Link to the relevant Home Affairs source. Invite readers who need personal help to enquire about an Orbit 485 assessment.</li>
        </ul>
      </section>
      <section className="st-panel">
        <header><h3>What to check before approval</h3></header>
        <ul className="cx-guide">
          <li><strong>Blog draft.</strong> The opening answers the title, the steps are in order, and visa claims match the linked official sources.</li>
          <li><strong>Blog cover.</strong> A single editorial photo illustrates the reader’s situation. A supplied Drive cover is available in the preview, otherwise the automation draws a cover at publication.</li>
          <li><strong>Social post.</strong> The main hook reads at phone size, with the supporting detail in the caption. Review both before scheduling the post.</li>
          <li><strong>Rewrites.</strong> Name the exact claim, paragraph or scene to change. A request returns the item to the editor or designer.</li>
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
