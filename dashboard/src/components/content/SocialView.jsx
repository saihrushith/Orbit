import React, { useMemo, useState } from 'react';
import { Copy, ExternalLink, LayoutGrid, Plus, RefreshCw, Search, Send, Sparkles, Kanban } from 'lucide-react';
import { contentCaption, contentCreate, contentUpdate } from '../../lib/atsClient';
import { CAPTION_LIMITS, PLATFORM_NAMES, SOCIAL_GROUPS, countGroups, driveFileId, inputToPostAt, platformList, platformsCell, postAtToInput, resultLines, socialStage } from '../../lib/content';
import { Dialog, StageTag, ago, useDriveImage, useSaver } from './contentUi';

const SKIN = {
  Instagram: { name: 'orbitmigrationadvisory', sub: 'Australia', above: false },
  Facebook: { name: 'Orbit Australia', sub: 'Just now', above: true },
  LinkedIn: { name: 'Orbit Migration Advisory', sub: 'Company page, now', above: true }
};

// How the post will look: the real image and the real caption in a plain frame (an approximation of each app, not a copy).
function PostPreview({ platform, image, caption }) {
  const s = SKIN[platform];
  const text = caption
    ? <div className="txt">{platform === 'Instagram' ? <><b>{s.name}</b> {caption}</> : caption}</div>
    : <div className="txt empty">No caption yet. Write one, or let the assistant write it.</div>;
  return (
    <div className="cx-post" aria-label={`${platform} preview`}>
      <div className="who"><span className="av" aria-hidden="true">O</span><div><div className="nm">{s.name}</div><div className="sub">{s.sub}</div></div></div>
      {s.above && text}
      {image.url ? <img src={image.url} alt="The post" /> : <div className="ph">{image.loading ? 'Loading the image' : image.error || 'The image is not ready yet'}</div>}
      {!s.above && text}
      <div className="acts"><span>Like</span><span>Comment</span><span>Share</span></div>
    </div>
  );
}

function Thumb({ link, label }) {
  const image = useDriveImage(link);
  return <div className="cx-thumb">{image.url ? <img src={image.url} alt="" loading="lazy" /> : image.loading ? 'Loading' : image.error ? 'Preview unavailable' : label || 'No image yet'}</div>;
}

// One-click starting points for a redesign. They fill the "What should change?" box, which can still be edited.
const FLYER_EXAMPLE = [
  'Headline', 'Explore Australia with the right visa guidance',
  'Tag', 'Visitor Visa – Subclass 600',
  'Subline', 'Planning a holiday or visiting family?',
  'Supporting line', 'Prepare your travel plans with visa guidance.',
  'Section heading', 'Our visa services',
  'Points', 'Visitor visa eligibility assessment', 'Document preparation assistance', 'Application lodgement support',
  'Tagline', 'Your Australian journey starts here',
  'CTA button', 'Message us to plan your visit'
].join('\n');

const REDESIGNS = [
  ['Different person and scene', 'Redesign with a different person and a different Australian backdrop. Keep every word.'],
  ['Cleaner and simpler', 'Make the layout cleaner and simpler, with more space around the text.'],
  ['Bolder and brighter', 'Make the colours bolder and brighter and the headline bigger.'],
  ['Bigger checklist text', 'Make the checklist larger and keep all the approved copy.'],
  ['Graphic, no photo of people', 'Use a flat graphic design with big icons instead of photos of people.'],
  ['Start a new design', 'Ignore the earlier look and start a completely new design: new concept, new scene, new layout. Keep every word.']
];

// ---- One post ---------------------------------------------------------------------------------------------------------------------------
export function PostDialog({ item, onClose, reload }) {
  const stage = socialStage(item.Status);
  const group = stage.group;
  const image = useDriveImage(item['Image link']);
  const [platform, setPlatform] = useState('Instagram');
  const [caption, setCaption] = useState(item.Caption || '');
  const [chosen, setChosen] = useState(platformList(item.Platforms));
  const [at, setAt] = useState(postAtToInput(item['Post at (IST)']));
  const [changes, setChanges] = useState('');
  const [title, setTitle] = useState(item.Title || '');
  const [content, setContent] = useState(item.Content || '');
  const [step, setStep] = useState('');
  const [writing, setWriting] = useState(false);
  const [aiError, setAiError] = useState('');
  const saver = useSaver((c) => contentUpdate('social', item, c), reload);
  const send = (c) => saver.run(c, onClose);
  const results = resultLines(item['Post results']);
  const canEditText = group === 'draft' || item.Status === 'Error';
  const canPost = ['review', 'problem'].includes(group) && item.Status !== 'Error';
  const over = chosen.filter(p => caption.length > CAPTION_LIMITS[p]);
  const settings = { Caption: caption, Platforms: platformsCell(chosen), 'Post at (IST)': at ? inputToPostAt(at) : '' };
  const future = at && new Date(`${at}:00+05:30`).getTime() > Date.now();
  const blocker = !caption.trim() ? 'Write the caption first.' : !chosen.length ? 'Pick at least one platform.' : over.length ? `The caption is too long for ${over.join(' and ')}.` : !driveFileId(item['Image link']) ? 'There is no image yet.' : '';
  const toggle = (p) => setChosen(list => (list.includes(p) ? list.filter(x => x !== p) : [...list, p]));

  const write = async () => {
    setWriting(true); setAiError('');
    try { const out = await contentCaption(item.Title, item.Content || item.Title); setCaption(out.caption); } catch (e) { setAiError(e.message); }
    setWriting(false);
  };

  return (
    <Dialog title={item.Title} onClose={onClose} tag={<StageTag stage={stage} />}
      foot={<><span className="st-muted" style={{ fontSize: 12 }}>Sheet row {item.row}{item['Last updated'] ? ` · updated ${item['Last updated']}` : ''}</span>
        <span className="st-row">
          {image.url && <a className="st-btn sm" href={image.url} download={`${item.Title.slice(0, 40)}.png`}>Download image</a>}
          {driveFileId(item['Image link']) && <a className="st-btn sm" href={item['Image link']} target="_blank" rel="noreferrer"><ExternalLink size={14} />Open in Drive</a>}
        </span></>}>
      <div className="cx-split">
        <div>
          <div className="cx-tabs" role="tablist" aria-label="Preview as">
            {PLATFORM_NAMES.map(p => <button key={p} type="button" role="tab" aria-selected={platform === p} onClick={() => setPlatform(p)}>{p}</button>)}
          </div>
          <PostPreview platform={platform} image={image} caption={caption} />
          <p className="st-hint st-muted" style={{ marginTop: 8, fontSize: 12 }}>An approximate look. The image is the finished post.</p>
        </div>

        <div className="cx-form">
          <p className="st-hint" style={{ margin: 0 }}>{stage.hint}</p>
          {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}
          {group === 'problem' && item['Image link'] && !image.url && !driveFileId(item['Image link']) && <div className="cx-callout bad"><b>What went wrong</b><span className="st-muted">{item['Image link']}</span></div>}
          {results.length > 0 && (
            <div className="cx-sec"><h3>Results{item['Posted at'] ? <span className="st-muted" style={{ fontWeight: 400 }}> · {item['Posted at']}</span> : null}</h3>
              <ul className="cx-lines">{results.map((r, i) => <li key={i}><span className="p">{r.platform || 'Result'}</span><span className={r.failed ? 'bad' : ''}>{r.link ? <a href={r.link} target="_blank" rel="noreferrer">{r.link}</a> : r.text}</span></li>)}</ul>
            </div>
          )}

          {canEditText && (
            <div className="cx-sec">
              <label className="st-label">Title<input className="st-input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="st-label">Flyer copy<textarea className="st-input cx-area" rows={7} value={content} onChange={(e) => setContent(e.target.value)} /></label>
              <p className="st-hint st-muted" style={{ margin: 0 }}>Include the visa or service label, subline, checklist, tagline and CTA. Orbit’s logo, phone and website are added to the flyer.</p>
              <div><button type="button" className="st-btn primary" disabled={saver.busy || !title.trim() || content.trim().length < 10} onClick={() => send({ Title: title.trim(), Content: content, Status: 'Generate' })}>{saver.busy ? 'Saving' : item.Status === 'Error' ? 'Make the image again' : 'Make the image'}</button></div>
            </div>
          )}

          {(canPost || group === 'posting' || group === 'posted') && (
            <div className="cx-sec">
              <div className="st-row" style={{ justifyContent: 'space-between' }}>
                <h3>Caption</h3>
                {canPost && <button type="button" className="st-btn sm" disabled={writing} onClick={write}><Sparkles size={14} />{writing ? 'Writing' : caption.trim() ? 'Redraft caption' : 'Draft from brief'}</button>}
              </div>
              <textarea className="st-input cx-area" rows={8} value={caption} readOnly={!canPost} onChange={(e) => setCaption(e.target.value)} placeholder="Write the caption here. Add the phone number and website yourself, or let the assistant add them." aria-label="Caption" />
              <div className="st-row" style={{ justifyContent: 'space-between' }}>
                <span className="st-row">{PLATFORM_NAMES.map(p => <span key={p} className={`cx-count${caption.length > CAPTION_LIMITS[p] ? ' over' : ''}`}>{p} {caption.length}/{CAPTION_LIMITS[p].toLocaleString('en-AU')}</span>)}</span>
                {caption && <button type="button" className="st-btn ghost sm" onClick={() => navigator.clipboard?.writeText(caption)}><Copy size={14} />Copy</button>}
              </div>
              {aiError && <p role="alert" className="st-alert" style={{ margin: 0 }}>{aiError}</p>}
            </div>
          )}

          {canPost && (
            <div className="cx-sec">
              <h3>Where and when</h3>
              <div className="cx-checks" role="group" aria-label="Platforms">
                {PLATFORM_NAMES.map(p => <label key={p}><input type="checkbox" checked={chosen.includes(p)} onChange={() => toggle(p)} />{p}</label>)}
              </div>
              <label className="st-label" style={{ maxWidth: 280 }}>Post at, India time (leave empty to post now)<input type="datetime-local" className="st-input" value={at} onChange={(e) => setAt(e.target.value)} /></label>
              <p className="st-hint st-muted" style={{ margin: 0, fontSize: 12 }}>It stops at the first problem. Before anything is posted it checks that every chosen platform is connected.</p>
            </div>
          )}

          {canPost && (
            <div className="cx-sec">
              {blocker && <p className="st-hint st-muted" style={{ margin: 0 }}>{blocker}</p>}
              {step === 'changes' ? (
                <div className="cx-form">
                  <h3>Redesign</h3>
                  <div className="st-row" style={{ flexWrap: 'wrap', gap: 6 }}>{REDESIGNS.map(([label, text]) => <button key={label} type="button" className="st-btn sm" onClick={() => setChanges(text)}>{label}</button>)}</div>
                  <label className="st-label">What should change?<textarea className="st-input cx-area" rows={3} autoFocus value={changes} onChange={(e) => setChanges(e.target.value)} placeholder="Pick one above or write your own, for example: make the headline bigger" /></label>
                  <p className="st-hint st-muted" style={{ margin: 0 }}>A new image is made with this change and the earlier ones. That costs money. The current image stays in Drive.</p>
                  <div className="st-row"><button type="button" className="st-btn primary" disabled={saver.busy || !changes.trim()} onClick={() => send({ Changes: changes.trim(), Status: 'Revise' })}>{saver.busy ? 'Saving' : 'Make a new version'}</button><button type="button" className="st-btn ghost" onClick={() => setStep('')}>Cancel</button></div>
                </div>
              ) : step === 'words' ? (
                <div className="cx-form">
                  <h3>Change the words</h3>
                  <label className="st-label">Title<input className="st-input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
                  <label className="st-label">Flyer copy<textarea className="st-input cx-area" rows={9} autoFocus value={content} onChange={(e) => setContent(e.target.value)} /></label>
                  <p className="st-hint st-muted" style={{ margin: 0 }}>The image is drawn again with these words. That costs money.</p>
                  <div className="st-row"><button type="button" className="st-btn primary" disabled={saver.busy || !title.trim() || content.trim().length < 10} onClick={() => send({ Title: title.trim(), Content: content, Changes: 'Use the updated words on the image.', Status: 'Revise' })}>{saver.busy ? 'Saving' : 'Redraw with these words'}</button><button type="button" className="st-btn ghost" onClick={() => setStep('')}>Cancel</button></div>
                </div>
              ) : (
                <div className="st-row">
                  <button type="button" className="st-btn primary" disabled={saver.busy || Boolean(blocker)} onClick={() => send({ ...settings, 'Post at (IST)': future ? settings['Post at (IST)'] : '', Status: future ? 'Scheduled' : 'Post' })}><Send size={14} />{future ? 'Approve design and schedule' : 'Approve and post now'}</button>
                  <button type="button" className="st-btn" disabled={saver.busy} onClick={() => setStep('changes')}>Redesign</button>
                  <button type="button" className="st-btn" disabled={saver.busy} onClick={() => setStep('words')}>Change the words</button>
                  <button type="button" className="st-btn ghost" disabled={saver.busy} onClick={() => saver.run({ ...settings, Status: 'Review' }, () => {})}>Save, do not post</button>
                </div>
              )}
            </div>
          )}

          {(item.Status === 'Post' || item.Status === 'Scheduled') && <div className="cx-sec"><div className="st-row">{item.Status === 'Scheduled' && <button type="button" className="st-btn primary" disabled={saver.busy} onClick={() => send({ Status: 'Post', 'Post at (IST)': '' })}><Send size={14} />Post now</button>}<button type="button" className="st-btn" disabled={saver.busy} onClick={() => send({ Status: 'Review' })}>Cancel {item.Status === 'Scheduled' ? 'scheduling' : 'posting'}</button></div></div>}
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
    <Dialog title="New social post" onClose={onClose} narrow
      foot={<><span className="st-muted" style={{ fontSize: 12 }}>One image, made once.</span><span className="st-row"><button type="button" className="st-btn" disabled={saver.busy || !title.trim()} onClick={() => add('')}>Save as draft</button><button type="button" className="st-btn primary" disabled={saver.busy || !title.trim() || content.trim().length < 10} onClick={() => add('Generate')}>{saver.busy ? 'Saving' : 'Make the image'}</button></span></>}>
      <div className="cx-form">
        <label className="st-label">Title<input className="st-input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></label>
        <label className="st-label">Flyer copy<textarea className="st-input cx-area" rows={8} value={content} onChange={(e) => setContent(e.target.value)} placeholder={FLYER_EXAMPLE} /></label>
        <p className="st-hint st-muted" style={{ margin: 0 }}>Use the labeled example for exact on-image wording. The flyer includes Orbit’s logo, phone and website.</p>
        {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}
      </div>
    </Dialog>
  );
}

// ---- The screen -------------------------------------------------------------------------------------------------------------------------
const BOARD = [['draft', 'Drafts'], ['making', 'In the making'], ['review', 'Needs review'], ['posting', 'Queued to post'], ['posted', 'Posted'], ['problem', 'Problems']];

export default function SocialView({ sheet, open, setOpen, adding, setAdding }) {
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('grid');
  const counts = useMemo(() => countGroups(sheet.rows, socialStage), [sheet.rows]);
  const q = query.trim().toLowerCase();
  const shown = sheet.rows.filter(r => (group === 'all' || socialStage(r.Status).group === group) && (!q || r.Title.toLowerCase().includes(q) || String(r.Caption || '').toLowerCase().includes(q)));
  const current = open ? sheet.rows.find(r => r.row === open) : null;
  const card = (item) => <button key={item.row} type="button" className="cx-card" onClick={() => setOpen(item.row)}><Thumb link={item['Image link']} /><h4>{item.Title}</h4><div className="meta"><StageTag stage={socialStage(item.Status)} /><span className="st-nav-count">v{item.Version || 1}</span></div></button>;

  return (
    <>
      <div className="cx-tools">
        <div className="st-seg" role="group" aria-label="Filter posts">
          {SOCIAL_GROUPS.filter(g => g.id === 'all' || counts[g.id]).map(g => <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}<span className="st-nav-count" style={{ marginLeft: 4 }}>{counts[g.id] || 0}</span></button>)}
        </div>
        <label className="st-search" style={{ position: 'relative' }}><Search size={14} aria-hidden="true" /><input className="st-input" style={{ paddingLeft: 28 }} type="search" placeholder="Search posts" aria-label="Search posts" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <span className="grow" />
        <div className="st-seg" role="group" aria-label="View">
          <button type="button" aria-pressed={mode === 'grid'} onClick={() => setMode('grid')}><LayoutGrid size={14} />Grid</button>
          <button type="button" aria-pressed={mode === 'board'} onClick={() => setMode('board')}><Kanban size={14} />Board</button>
        </div>
        {sheet.loadedAt > 0 && <span className="st-muted" style={{ fontSize: 12 }}>Updated {ago(sheet.loadedAt)}</span>}
        <button type="button" className="st-btn ghost" onClick={sheet.reload} disabled={sheet.loading}><RefreshCw size={14} />Refresh</button>
        <button type="button" className="st-btn primary" onClick={() => setAdding(true)}><Plus size={14} />New post</button>
      </div>
      {sheet.error && <p role="alert" className="st-alert">{sheet.error}</p>}
      {!sheet.error && sheet.loading && !sheet.rows.length && <div className="st-empty">Loading the posts</div>}
      {!sheet.error && !sheet.loading && !shown.length && <div className="st-empty"><b>{sheet.rows.length ? 'Nothing matches' : 'No posts yet'}</b><p>{sheet.rows.length ? 'Try another filter or search.' : 'Use New post to write the first one.'}</p></div>}
      {mode === 'grid'
        ? <div className="cx-grid">{shown.map(card)}</div>
        : <div className="cx-board">{BOARD.map(([id, label]) => { const list = shown.filter(r => socialStage(r.Status).group === id); return (
            <div key={id} className="cx-col"><h4><span>{label}</span><span className="st-nav-count">{list.length}</span></h4>
              {list.map(item => <button key={item.row} type="button" className="cx-mini" onClick={() => setOpen(item.row)}><span className="th"><Thumb link={item['Image link']} label="" /></span><span><span className="t">{item.Title}</span><span className="st-muted" style={{ fontSize: 12 }}>v{item.Version || 1}{item['Post at (IST)'] ? ` · ${item['Post at (IST)']}` : ''}</span></span></button>)}
            </div>); })}</div>}
      {current && <PostDialog key={current.row} item={current} onClose={() => setOpen(null)} reload={sheet.reload} />}
      {adding && <NewPostDialog onClose={() => setAdding(false)} reload={sheet.reload} />}
    </>
  );
}
