import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { contentCreate, contentUpdate } from '../../lib/atsClient';
import { SOCIAL_GROUPS, countGroups, inputToPostAt, platformsMode, postAtToInput, resultLines, socialStage } from '../../lib/content';
import { Dialog, StatusChip, ago, useContentSheet, useDriveImage, useSaver } from './contentUi';

const PLATFORMS = [
  { id: 'Instagram', name: 'orbitmigrationadvisory', sub: 'Australia' },
  { id: 'Facebook', name: 'Orbit Australia', sub: 'Just now' },
  { id: 'LinkedIn', name: 'Orbit Migration Advisory', sub: 'Company page, now' }
];

// How the post will look on a platform: the real image and the real caption, in a plain frame (not an exact copy of each app).
function PostPreview({ platform, image, caption, hint }) {
  const p = PLATFORMS.find(x => x.id === platform) || PLATFORMS[0];
  const above = platform !== 'Instagram';
  const text = caption
    ? <div className="txt">{platform === 'Instagram' ? <><b>{p.name}</b> {caption}</> : caption}</div>
    : <div className="txt empty">{hint}</div>;
  return (
    <div className="cs-post" aria-label={`${platform} preview`}>
      <div className="who"><span className="av" aria-hidden="true">O</span><div><div className="nm">{p.name}</div><div className="sub">{p.sub}</div></div></div>
      {above && text}
      {image.url ? <img src={image.url} alt="The post image" /> : <div className="ph">{image.loading ? 'Loading the image' : image.error || 'The image is not ready yet'}</div>}
      {!above && text}
      <div className="acts"><span>Like</span><span>Comment</span><span>Share</span></div>
    </div>
  );
}

function Thumb({ item }) {
  const image = useDriveImage(item['Image link']);
  return <div className="cs-thumb">{image.url ? <img src={image.url} alt="" loading="lazy" /> : image.loading ? 'Loading' : image.error ? 'Preview unavailable' : 'No image yet'}</div>;
}

function PostDialog({ item, onClose, reload }) {
  const stage = socialStage(item.Status);
  const image = useDriveImage(item['Image link']);
  const [platform, setPlatform] = useState('Instagram');
  const [mode, setMode] = useState(platformsMode(item.Platforms));
  const [caption, setCaption] = useState(item.Caption || '');
  const [postAt, setPostAt] = useState(postAtToInput(item['Post at (IST)']));
  const [changes, setChanges] = useState('');
  const [title, setTitle] = useState(item.Title || '');
  const [content, setContent] = useState(item.Content || '');
  const [step, setStep] = useState('');
  const saver = useSaver((c) => contentUpdate('social', item, c), reload);
  const actionsRef = useRef(null);
  useEffect(() => { if (step) actionsRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [step]);   // the confirmation sits under the settings: bring it into view
  const close = () => { onClose(); };
  const send = (c) => saver.run(c, close);

  const group = stage.group;
  const results = resultLines(item['Post results']);
  const editable = !['posted', 'posting'].includes(group);
  const canApprove = ['review'].includes(group);
  const settingsChanged = mode !== platformsMode(item.Platforms) || caption !== (item.Caption || '') || (postAt ? inputToPostAt(postAt) : '') !== String(item['Post at (IST)'] || '').trim();
  const settings = () => ({ Platforms: mode === 'preview' ? 'none' : '', Caption: caption, 'Post at (IST)': postAt ? inputToPostAt(postAt) : '' });
  const hint = group === 'posted' ? 'No caption saved.' : 'The caption is written when the post is approved. Write your own under Post settings to use it instead.';

  return (
    <Dialog title={item.Title} onClose={close} actions={<StatusChip stage={stage} />}>
      <div className="cs-split">
        <div>
          <div className="cs-tabs" role="tablist" aria-label="Preview as">
            {PLATFORMS.map(p => <button key={p.id} type="button" role="tab" className="cs-tab" aria-selected={platform === p.id} onClick={() => setPlatform(p.id)}>{p.id}</button>)}
          </div>
          <PostPreview platform={platform} image={image} caption={caption} hint={hint} />
          <p className="cs-note" style={{ marginTop: 8 }}>Approximate look. The image is the finished post.</p>
        </div>

        <div>
          {stage.hint && <p className="cs-note" style={{ marginBottom: 16 }}>{stage.hint}</p>}
          {group === 'problem' && item['Image link'] && !image.url && <div className="cs-callout bad" style={{ marginBottom: 16 }}><b>What went wrong</b><p className="cs-note" style={{ margin: '4px 0 0' }}>{item['Image link']}</p></div>}
          {results.length > 0 && (
            <div className="cs-section" style={{ marginTop: 0, borderTop: 'none', paddingTop: 0 }}>
              <h3>Post results{item['Posted at'] ? <span className="cs-mono" style={{ marginLeft: 8, fontWeight: 400 }}>{item['Posted at']}</span> : null}</h3>
              <ul className="cs-lines">{results.map((r, i) => <li key={i}><span className="p">{r.platform || 'Result'}</span><span className={r.failed ? 'bad' : ''}>{r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.link}</a> : r.text}</span></li>)}</ul>
            </div>
          )}

          {(group === 'draft' || group === 'problem') && editable && (
            <div className="cs-section cs-field-row" style={group === 'problem' ? undefined : { marginTop: 0, borderTop: 'none', paddingTop: 0 }}>
              <div><label className="cs-label" htmlFor="sp-title">Title</label><input id="sp-title" className="cs-input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div><label className="cs-label" htmlFor="sp-content">What the image should say</label><textarea id="sp-content" className="cs-area" rows={8} value={content} onChange={(e) => setContent(e.target.value)} /></div>
              <p className="cs-note">The logo, phone number and website are added to every image automatically. Do not type them here.</p>
            </div>
          )}
          {!(group === 'draft' || group === 'problem') && item.Content && (
            <div className="cs-section" style={results.length ? undefined : { marginTop: 0, borderTop: 'none', paddingTop: 0 }}>
              <h3>What the image says</h3>
              <p className="cs-note" style={{ whiteSpace: 'pre-wrap' }}>{item.Content}</p>
            </div>
          )}
          {item['Changes applied so far'] && <div className="cs-section"><h3>Changes so far (version {item.Version || 1})</h3><p className="cs-note" style={{ whiteSpace: 'pre-wrap' }}>{item['Changes applied so far']}</p></div>}

          {editable && (
            <div className="cs-section cs-field-row">
              <h3 style={{ margin: 0 }}>Post settings</h3>
              <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
                <legend className="cs-label">Where it goes</legend>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="radio" name="sp-mode" checked={mode === 'all'} onChange={() => setMode('all')} />Post to Facebook, Instagram and LinkedIn</label>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="radio" name="sp-mode" checked={mode === 'preview'} onChange={() => setMode('preview')} />Preview only, nothing is posted</label>
              </fieldset>
              <div><label className="cs-label" htmlFor="sp-caption">Your caption (optional)</label><textarea id="sp-caption" className="cs-area" rows={4} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Leave empty and the caption is written for you. Contact details are always added." /></div>
              <div><label className="cs-label" htmlFor="sp-at">Post at, India time (optional)</label><input id="sp-at" type="datetime-local" className="cs-input" style={{ maxWidth: 260 }} value={postAt} onChange={(e) => setPostAt(e.target.value)} /></div>
              <div><button type="button" className="cs-btn" disabled={saver.busy || !settingsChanged} onClick={() => saver.run(settings(), () => {})}>Save settings</button></div>
            </div>
          )}

          <div className="cs-section" ref={actionsRef}>
            {saver.error && <p className="cs-err" role="alert" style={{ marginBottom: 8 }}>{saver.error}</p>}
            {step === 'approve' ? (
              <div className="cs-callout attention">
                <b>Approve this post</b>
                <p className="cs-note" style={{ margin: '4px 0 12px' }}>It is marked approved in the sheet. The posting automation is not switched on yet, so nothing is posted to Facebook, Instagram or LinkedIn until it is.</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="cs-btn main" disabled={saver.busy} onClick={() => send({ ...(settingsChanged ? settings() : {}), Status: 'Approved' })}>{saver.busy ? 'Saving' : 'Yes, approve'}</button>
                  <button type="button" className="cs-btn quiet" onClick={() => setStep('')}>Not yet</button>
                </div>
              </div>
            ) : step === 'changes' ? (
              <div className="cs-field-row">
                <div><label className="cs-label" htmlFor="sp-changes">What should change?</label><textarea id="sp-changes" className="cs-area" rows={3} autoFocus value={changes} onChange={(e) => setChanges(e.target.value)} placeholder="For example: make the headline bigger, use a different background" /></div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="cs-btn main" disabled={saver.busy || !changes.trim()} onClick={() => send({ Changes: changes.trim(), Status: 'Revise' })}>{saver.busy ? 'Saving' : 'Make a new version'}</button>
                  <button type="button" className="cs-btn quiet" onClick={() => setStep('')}>Cancel</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {canApprove && <button type="button" className="cs-btn main" onClick={() => setStep('approve')}>Approve</button>}
                {canApprove && <button type="button" className="cs-btn" onClick={() => setStep('changes')}>Ask for changes</button>}
                {group === 'draft' && <button type="button" className="cs-btn main" disabled={saver.busy || !title.trim() || !content.trim()} onClick={() => send({ Title: title.trim(), Content: content, Status: 'Generate' })}>{saver.busy ? 'Saving' : 'Make the image'}</button>}
                {item.Status === 'Error' && <button type="button" className="cs-btn main" disabled={saver.busy} onClick={() => send({ Title: title.trim() || item.Title, Content: content, Status: 'Generate' })}>Make the image again</button>}
                {(group === 'draft' || item.Status === 'Error') && <span className="cs-note" style={{ flexBasis: '100%' }}>Each image costs money. It is made once and never retried by itself.</span>}
                {['Post error', 'Posted with issues'].includes(item.Status) && <button type="button" className="cs-btn main" disabled={saver.busy} onClick={() => send({ Status: 'Approved' })}>Post again</button>}
                {item.Status === 'Approved' && <button type="button" className="cs-btn" disabled={saver.busy} onClick={() => send({ Status: 'Review' })}>Pull back to review</button>}
                {group === 'making' && <span className="cs-note">The automation is working on this. Nothing to do yet.</span>}
                {group === 'posted' && <span className="cs-note">Posted. To use it again, copy the text into a new post.</span>}
              </div>
            )}
          </div>
          <p className="cs-mono" style={{ marginTop: 16 }}>Sheet row {item.row}{item['Last updated'] ? ` · updated ${item['Last updated']}` : ''}</p>
        </div>
      </div>
    </Dialog>
  );
}

function NewPostDialog({ onClose, reload }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const saver = useSaver((v) => contentCreate('social', v), reload);
  const add = (Status) => saver.run({ Title: title.trim(), Content: content, Status }, onClose);
  return (
    <Dialog title="New social post" onClose={onClose} narrow>
      <div className="cs-field-row">
        <div><label className="cs-label" htmlFor="np-title">Title</label><input id="np-title" className="cs-input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></div>
        <div><label className="cs-label" htmlFor="np-content">What the image should say</label><textarea id="np-content" className="cs-area" rows={8} value={content} onChange={(e) => setContent(e.target.value)} /></div>
        <p className="cs-note">Every image gets the same Orbit look, the logo, the phone number and the website. Do not type those here. Each image costs money: it is made once, and if anything fails it stops and shows the reason.</p>
        {saver.error && <p className="cs-err" role="alert">{saver.error}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="cs-btn main" disabled={saver.busy || !title.trim() || !content.trim()} onClick={() => add('Generate')}>Make the image</button>
          <button type="button" className="cs-btn" disabled={saver.busy || !title.trim()} onClick={() => add('')}>Save as draft</button>
        </div>
      </div>
    </Dialog>
  );
}

export default function SocialPosts() {
  const sheet = useContentSheet('social');
  const [group, setGroup] = useState('all');
  const [open, setOpen] = useState(null);   // the row number of the post in the dialog
  const [adding, setAdding] = useState(false);
  const counts = useMemo(() => countGroups(sheet.rows, socialStage), [sheet.rows]);
  const shown = group === 'all' ? sheet.rows : sheet.rows.filter(r => socialStage(r.Status).group === group);
  const current = open ? sheet.rows.find(r => r.row === open) : null;

  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="cs-bar">
        <div className="cs-chips" role="group" aria-label="Filter posts">
          {SOCIAL_GROUPS.filter(g => g.id === 'all' || counts[g.id]).map(g => (
            <button key={g.id} type="button" className="cs-filter" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}<span className="n">{counts[g.id] || 0}</span></button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {sheet.loadedAt > 0 && <span className="cs-note">Updated {ago(sheet.loadedAt)}</span>}
        <button type="button" className="cs-btn quiet" onClick={sheet.reload} disabled={sheet.loading}><RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />Refresh</button>
        <button type="button" className="cs-btn main" onClick={() => setAdding(true)}><Plus size={16} strokeWidth={1.5} aria-hidden="true" />New post</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {sheet.error && <div className="cs-empty"><p className="cs-err" role="alert">{sheet.error}</p></div>}
        {!sheet.error && sheet.loading && !sheet.rows.length && <div className="cs-empty">Loading the posts</div>}
        {!sheet.error && !sheet.loading && !shown.length && <div className="cs-empty">{sheet.rows.length ? 'No posts in this group.' : 'No posts yet. Use New post to write the first one.'}</div>}
        <div className="cs-grid">
          {shown.map(item => (
            <button key={item.row} type="button" className="cs-card" onClick={() => setOpen(item.row)}>
              <Thumb item={item} />
              <h4>{item.Title}</h4>
              <div className="meta"><StatusChip stage={socialStage(item.Status)} /><span className="cs-mono">v{item.Version || 1}</span></div>
            </button>
          ))}
        </div>
      </div>
      {current && <PostDialog key={current.row} item={current} onClose={() => setOpen(null)} reload={sheet.reload} />}
      {adding && <NewPostDialog onClose={() => setAdding(false)} reload={sheet.reload} />}
    </div>
  );
}
