import React from 'react';
import { ExternalLink } from 'lucide-react';

const SOCIAL_SHEET = 'https://docs.google.com/spreadsheets/d/19qaeRKFjjuTyo-dREvO-LK3IaQsVwpqB4SHFAOVTEgM/edit';
const BLOG_SHEET = 'https://docs.google.com/spreadsheets/d/1Df_U9Nh20wBhmYoHkC-HBAuK40H_McBAOiImVM6w-1A/edit';

const Steps = ({ items }) => (
  <div style={{ display: 'grid', gap: 16, padding: 16 }}>
    {items.map(([title, text], i) => <div key={title} className="cx-step"><b>{i + 1}</b><div><div style={{ fontWeight: 500 }}>{title}</div><div className="st-muted" style={{ fontSize: 13 }}>{text}</div></div></div>)}
  </div>
);
const Rules = ({ items }) => <ul style={{ margin: 0, padding: '16px 16px 16px 36px', display: 'grid', gap: 8, fontSize: 13 }}>{items.map(t => <li key={t}>{t}</li>)}</ul>;

// How the automations behind the Content studio work and which safety rules they follow.
export default function GuideView() {
  return (
    <>
      <section className="st-panel">
        <header><h3>How a social post is made</h3><p>From idea to posted</p></header>
        <Steps items={[
          ['Write it', 'Add a title and the words the image should show. Use New post. The logo and the contact details are added for you.'],
          ['Make the image', 'The image automation checks everything that is free first, writes an art-direction prompt, then draws the image once with your logo attached. The finished image appears in Needs review.'],
          ['Write the caption', 'Write it yourself in the post, or press Write it for me. You see how it looks on Facebook, Instagram and LinkedIn.'],
          ['Post it', 'Choose the platforms and post now, or set a time. Before anything goes out it checks that every chosen platform is connected, and it stops at the first problem.']
        ]} />
      </section>
      <section className="st-panel">
        <header><h3>How a blog is made</h3><p>From title to live</p></header>
        <Steps items={[
          ['Add a title', 'Use New blog. Add notes for the writer and a banner image link from the Drive folder if you have them.'],
          ['Read the draft', 'Within 5 minutes the writer produces the blog. Read it in the preview, on desktop and phone width, and check the checklist.'],
          ['Approve or ask for a rewrite', 'Approve to publish live on orbitmigrationadvisory.com, or write what should change and it is rewritten. A published blog can be rewritten and the same post is updated.']
        ]} />
      </section>
      <section className="st-panel">
        <header><h3>Safety rules</h3><p>Because images cost money</p></header>
        <Rules items={[
          'An image is drawn last, only after every free check has passed: the text is filled in, the logo and the Drive folder can be reached, and the art-direction prompt was written.',
          'An image is made once. If anything fails, it stops, the reason is shown on the post, and nothing is retried by itself.',
          'The drawn image is saved to Drive straight away, before anything else can go wrong.',
          'Only one image is made at a time, and there is a daily limit of 20 images.',
          'Posting checks every chosen platform first and stops at the first problem. It never posts to some platforms and silently skips the others.',
          'Every save checks that the item did not change while you were looking at it.'
        ]} />
      </section>
      <section className="st-panel">
        <header><h3>The sheets</h3><p>The automations still work on these</p></header>
        <div className="st-row" style={{ padding: 16 }}>
          <a className="st-btn" href={SOCIAL_SHEET} target="_blank" rel="noreferrer"><ExternalLink size={14} />Image Studio sheet</a>
          <a className="st-btn" href={BLOG_SHEET} target="_blank" rel="noreferrer"><ExternalLink size={14} />Blog Studio sheet</a>
        </div>
      </section>
    </>
  );
}
