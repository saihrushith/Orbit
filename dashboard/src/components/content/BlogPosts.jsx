import React, { useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { contentCreate, contentUpdate } from '../../lib/atsClient';
import { BLOG_GROUPS, blogStage, countGroups, driveFileId, readMinutes, wordCount } from '../../lib/content';
import { Dialog, StatusChip, ago, useContentSheet, useDriveImage, useSaver } from './contentUi';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The article as a reader sees it, in its own sandboxed page: no scripts run, links open in a new tab.
// The look follows the Orbit blog (navy headings, gold links, DM Sans body).
const articleDoc = (title, html) => `<!doctype html><meta charset="utf-8"><base target="_blank"><style>
body{margin:0;padding:24px 28px 48px;font:16px/1.65 'DM Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:#374151;background:#fff}
h1{font:600 30px/1.3 'Varela Round','DM Sans',system-ui,sans-serif;color:#0b2a4a;margin:0 0 16px}
h2,h3,h4{color:#0b2a4a;line-height:1.35;margin:28px 0 8px}h2{font-size:22px}h3{font-size:18px}
p{margin:0 0 14px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:4px 0}a{color:#8a6d1c}img{max-width:100%;height:auto}
</style><h1>${esc(title)}</h1>${html}`;

function Banner({ link }) {
  const image = useDriveImage(link);
  if (!driveFileId(link)) return null;
  return image.url
    ? <img src={image.url} alt="Banner image" style={{ width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
    : <div className="cs-thumb" style={{ aspectRatio: '16 / 5' }}>{image.loading ? 'Loading the banner' : image.error || 'No preview'}</div>;
}

function BlogPane({ item, onBack, reload }) {
  const stage = blogStage(item.Status);
  const html = String(item['Blog (HTML)'] || '');
  const [step, setStep] = useState('');
  const [note, setNote] = useState('');
  const [imageLink, setImageLink] = useState(item['Image link (Google Drive)'] || '');
  const [brief, setBrief] = useState(item['Notes for the writer (optional)'] || '');
  const saver = useSaver((c) => contentUpdate('blogs', item, c), reload);
  const send = (c) => saver.run(c, () => { setStep(''); setNote(''); });
  const doc = useMemo(() => articleDoc(item.Title, html), [item.Title, html]);
  const group = stage.group;
  const status = item.Status;
  const canApprove = Boolean(html) && (status === 'Waiting for approval' || status === 'Error');
  const canRewrite = Boolean(html) && ['Waiting for approval', 'Published', 'Error'].includes(status);
  const detailsChanged = imageLink.trim() !== (item['Image link (Google Drive)'] || '').trim() || brief !== (item['Notes for the writer (optional)'] || '');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, overflow: 'auto', padding: 24, gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" className="cs-btn quiet cs-back" onClick={onBack}><ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />Blogs</button>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, flex: 1, minWidth: 200, lineHeight: 1.3 }}>{item.Title}</h2>
        <StatusChip stage={stage} />
      </div>
      <p className="cs-mono" style={{ margin: 0 }}>
        Sheet row {item.row}{html ? ` · ${wordCount(html)} words · ${readMinutes(html)} min read` : ''}{item['Updated at (IST)'] ? ` · updated ${item['Updated at (IST)']}` : ''}
      </p>

      {item.Error && <div className="cs-callout bad" role="alert"><b>What went wrong</b><p className="cs-note" style={{ margin: '4px 0 0', wordBreak: 'break-word' }}>{item.Error}</p></div>}
      {stage.hint && !item.Error && <p className="cs-note">{stage.hint}</p>}
      {item['WordPress link'] && <a className="cs-btn" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href={item['WordPress link']} target="_blank" rel="noreferrer"><ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />Open the live post</a>}

      <div>
        {saver.error && <p className="cs-err" role="alert" style={{ marginBottom: 8 }}>{saver.error}</p>}
        {step === 'approve' ? (
          <div className="cs-callout attention">
            <b>Publish on orbitmigrationadvisory.com</b>
            <p className="cs-note" style={{ margin: '4px 0 12px' }}>The blog goes live on the website within 5 minutes, with the banner image, the discovery call button and the internal links shown below.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="cs-btn main" disabled={saver.busy} onClick={() => send({ Status: 'Approved' })}>{saver.busy ? 'Saving' : 'Yes, publish it'}</button>
              <button type="button" className="cs-btn quiet" onClick={() => setStep('')}>Not yet</button>
            </div>
          </div>
        ) : step === 'rewrite' ? (
          <div className="cs-field-row" style={{ display: 'grid', gap: 8 }}>
            <div><label className="cs-label" htmlFor="bp-note">What should change?</label><textarea id="bp-note" className="cs-area" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: keep the structure, add the 485 visa link, shorten the introduction" /></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="cs-btn main" disabled={saver.busy || !note.trim()} onClick={() => send({ Status: 'Rewrite', 'Review note (used for Rewrite)': note.trim() })}>{saver.busy ? 'Saving' : 'Rewrite it'}</button>
              <button type="button" className="cs-btn quiet" onClick={() => setStep('')}>Cancel</button>
            </div>
            {status === 'Published' && <p className="cs-note">The new version replaces the live post after you approve it again. The link stays the same.</p>}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {canApprove && <button type="button" className="cs-btn main" onClick={() => setStep('approve')}>{status === 'Error' ? 'Approve again' : 'Approve and publish'}</button>}
            {canRewrite && <button type="button" className="cs-btn" onClick={() => setStep('rewrite')}>Ask for a rewrite</button>}
            {status === 'Waiting for approval' && <button type="button" className="cs-btn danger" disabled={saver.busy} onClick={() => send({ Status: 'Rejected' })}>Reject</button>}
            {status === 'Rejected' && <button type="button" className="cs-btn main" disabled={saver.busy} onClick={() => send({ Status: 'New' })}>Write it again</button>}
            {group === 'making' && <span className="cs-note">The automation is working on this. Nothing to do yet.</span>}
          </div>
        )}
      </div>

      <Banner link={item['Image link (Google Drive)']} />

      {html
        ? <iframe title="Blog preview" className="cs-frame" sandbox="allow-popups" srcDoc={doc} style={{ flex: 1, minHeight: 520 }} />
        : <div className="cs-empty" style={{ border: '1px dashed var(--wa-border)', borderRadius: 12 }}>The draft has not been written yet.</div>}

      <div className="cs-section" style={{ margin: 0, display: 'grid', gap: 12 }}>
        <h3 style={{ margin: 0 }}>Details</h3>
        {(item.Excerpt || item.Slug) && <p className="cs-note">{item.Excerpt}{item.Slug ? <span className="cs-mono" style={{ display: 'block', marginTop: 4 }}>/{item.Slug}</span> : null}</p>}
        <div><label className="cs-label" htmlFor="bp-img">Banner image (Google Drive link)</label><input id="bp-img" className="cs-input" value={imageLink} onChange={(e) => setImageLink(e.target.value)} placeholder="https://drive.google.com/file/d/…/view" /></div>
        <div><label className="cs-label" htmlFor="bp-brief">Notes for the writer (optional)</label><textarea id="bp-brief" className="cs-area" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></div>
        <div><button type="button" className="cs-btn" disabled={saver.busy || !detailsChanged} onClick={() => saver.run({ 'Image link (Google Drive)': imageLink.trim(), 'Notes for the writer (optional)': brief }, () => {})}>Save details</button></div>
      </div>
    </div>
  );
}

function NewBlogDialog({ onClose, reload }) {
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [image, setImage] = useState('');
  const saver = useSaver((v) => contentCreate('blogs', v), reload);
  return (
    <Dialog title="New blog" onClose={onClose} narrow>
      <div style={{ display: 'grid', gap: 12 }}>
        <div><label className="cs-label" htmlFor="nb-title">Title</label><input id="nb-title" className="cs-input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></div>
        <div><label className="cs-label" htmlFor="nb-brief">Notes for the writer (optional)</label><textarea id="nb-brief" className="cs-area" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></div>
        <div><label className="cs-label" htmlFor="nb-img">Banner image (Google Drive link, optional)</label><input id="nb-img" className="cs-input" value={image} onChange={(e) => setImage(e.target.value)} /></div>
        <p className="cs-note">The writer automation picks it up within 5 minutes. You then read the draft here and approve it.</p>
        {saver.error && <p className="cs-err" role="alert">{saver.error}</p>}
        <div><button type="button" className="cs-btn main" disabled={saver.busy || !title.trim()} onClick={() => saver.run({ Title: title.trim(), Status: 'New', 'Notes for the writer (optional)': brief, 'Image link (Google Drive)': image.trim() }, onClose)}>{saver.busy ? 'Saving' : 'Add the blog'}</button></div>
      </div>
    </Dialog>
  );
}

export default function BlogPosts() {
  const sheet = useContentSheet('blogs');
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const counts = useMemo(() => countGroups(sheet.rows, blogStage), [sheet.rows]);
  const q = query.trim().toLowerCase();
  const shown = sheet.rows.filter(r => (group === 'all' || blogStage(r.Status).group === group) && (!q || r.Title.toLowerCase().includes(q)));
  const current = (open && sheet.rows.find(r => r.row === open)) || null;

  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="cs-bar">
        <div className="cs-chips" role="group" aria-label="Filter blogs">
          {BLOG_GROUPS.filter(g => g.id === 'all' || counts[g.id]).map(g => (
            <button key={g.id} type="button" className="cs-filter" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}<span className="n">{counts[g.id] || 0}</span></button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {sheet.loadedAt > 0 && <span className="cs-note">Updated {ago(sheet.loadedAt)}</span>}
        <button type="button" className="cs-btn quiet" onClick={sheet.reload} disabled={sheet.loading}><RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />Refresh</button>
        <button type="button" className="cs-btn main" onClick={() => setAdding(true)}><Plus size={16} strokeWidth={1.5} aria-hidden="true" />New blog</button>
      </div>
      <div className={`cs-blogs${current ? ' has-open' : ''}`}>
        <div className="cs-list">
          <div style={{ padding: 12, borderBottom: '1px solid var(--wa-border)' }}><input className="cs-input" type="search" placeholder="Search titles" aria-label="Search blog titles" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          {sheet.error && <p className="cs-err" role="alert" style={{ padding: 16 }}>{sheet.error}</p>}
          {!sheet.error && sheet.loading && !sheet.rows.length && <div className="cs-empty">Loading the blogs</div>}
          {!sheet.error && !sheet.loading && !shown.length && <div className="cs-empty">{sheet.rows.length ? 'No blogs match.' : 'No blogs yet. Use New blog to add a title.'}</div>}
          {shown.map(item => (
            <button key={item.row} type="button" className="cs-row" aria-current={open === item.row} onClick={() => setOpen(item.row)}>
              <span className="t">{item.Title}</span>
              <span className="m"><StatusChip stage={blogStage(item.Status)} />{item['Blog (HTML)'] ? <span className="cs-mono">{wordCount(item['Blog (HTML)'])} words</span> : null}</span>
            </button>
          ))}
        </div>
        {current
          ? <BlogPane key={current.row} item={current} onBack={() => setOpen(null)} reload={sheet.reload} />
          : <div className="cs-empty cs-nopane">Pick a blog to read the draft and approve it.</div>}
      </div>
      {adding && <NewBlogDialog onClose={() => setAdding(false)} reload={sheet.reload} />}
    </div>
  );
}
