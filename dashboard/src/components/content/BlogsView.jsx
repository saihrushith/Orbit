import React, { useMemo, useState } from 'react';
import { ArrowLeft, Copy, ExternalLink, Monitor, Plus, RefreshCw, Search, Smartphone } from 'lucide-react';
import { contentCreate, contentUpdate } from '../../lib/atsClient';
import { BLOG_GROUPS, blogChecklist, blogStage, countGroups, driveFileId, readMinutes, wordCount } from '../../lib/content';
import { Dialog, StageTag, ago, useDriveImage, useSaver } from './contentUi';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The article as a reader sees it, in its own sandboxed page: no scripts run, links open in a new tab. The look follows the Orbit blog.
export const articleDoc = (title, html) => `<!doctype html><meta charset="utf-8"><base target="_blank"><style>
body{margin:0;padding:24px 28px 48px;font:16px/1.65 'DM Sans',system-ui,-apple-system,'Segoe UI',sans-serif;color:#374151;background:#fff}
h1{font:600 30px/1.3 'Varela Round','DM Sans',system-ui,sans-serif;color:#0b2a4a;margin:0 0 16px}
h2,h3,h4{color:#0b2a4a;line-height:1.35;margin:28px 0 8px}h2{font-size:22px}h3{font-size:18px}
p{margin:0 0 14px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:4px 0}a{color:#006fbe;text-decoration:underline}img{max-width:100%;height:auto}
</style><h1>${esc(title)}</h1>${html}`;

function Banner({ link, publishedUrl }) {
  const image = useDriveImage(link);
  const url = image.url || (!driveFileId(link) && /^https:\/\/orbitmigrationadvisory\.com\//i.test(publishedUrl || '') ? publishedUrl : '');
  if (!driveFileId(link) && !url) return null;
  return url
    ? <img src={url} alt="Article cover" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
    : <div className="cx-thumb" style={{ aspectRatio: '16/5' }}>{image.loading ? 'Loading the banner' : image.error || 'No preview'}</div>;
}

function BlogPane({ item, onBack, reload }) {
  const stage = blogStage(item.Status);
  const html = String(item['Blog (HTML)'] || '');
  const [step, setStep] = useState('');
  const [note, setNote] = useState('');
  const [device, setDevice] = useState('desktop');
  const [imageLink, setImageLink] = useState(item['Image link (Google Drive)'] || '');
  const [brief, setBrief] = useState(item['Notes for the writer (optional)'] || '');
  const saver = useSaver((c) => contentUpdate('blogs', item, c), reload);
  const send = (c) => saver.run(c, () => { setStep(''); setNote(''); });
  const doc = useMemo(() => articleDoc(item.Title, html), [item.Title, html]);
  const checks = useMemo(() => (html ? blogChecklist({ ...item, 'Image link (Google Drive)': imageLink }) : []), [item, html, imageLink]);
  const status = item.Status;
  const canApprove = Boolean(html) && (status === 'Waiting for approval' || (status === 'Error' && !/^Editorial review:|^The draft was incomplete|^The AI answer|^OpenAI:/.test(item.Error || '')));
  const canRewrite = status === 'Error' || (Boolean(html) && ['Waiting for approval', 'Published'].includes(status));
  const changed = imageLink.trim() !== (item['Image link (Google Drive)'] || '').trim() || brief !== (item['Notes for the writer (optional)'] || '');
  const todo = checks.filter(c => !c.ok);

  return (
    <div className="cx-pane">
      <div className="st-row" style={{ justifyContent: 'space-between' }}>
        <div className="st-row" style={{ minWidth: 0 }}>
          <button type="button" className="st-btn ghost sm cx-back" onClick={onBack}><ArrowLeft size={14} />Blogs</button>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 500, lineHeight: 1.3 }}>{item.Title}</h2>
        </div>
        <StageTag stage={stage} />
      </div>
      <p className="st-muted" style={{ margin: 0, fontSize: 12 }}>Sheet row {item.row}{html ? ` · ${wordCount(html)} words · ${readMinutes(html)} min read` : ''}{item['Updated at (IST)'] ? ` · updated ${item['Updated at (IST)']}` : ''}</p>
      {item.Error && <div className="cx-callout bad" role="alert"><b>What went wrong</b><span className="st-muted" style={{ wordBreak: 'break-word' }}>{item.Error}</span></div>}
      {stage.hint && !item.Error && <p className="st-hint" style={{ margin: 0 }}>{stage.hint}</p>}
      {item.summary && /^Quality/.test(item.summary) && <div className="cx-callout"><b>Editorial review</b><span>{item.summary}</span></div>}
      {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}

      {step === 'approve' ? (
        <div className="cx-callout warn"><b>Publish on orbitmigrationadvisory.com</b>
          <span className="st-muted">The next available publishing run will publish this draft with its cover and assessment link.{todo.length ? ` Still open on the checklist: ${todo.map(t => t.label.toLowerCase()).join(', ')}.` : ''}</span>
          <div className="st-row" style={{ marginTop: 8 }}><button type="button" className="st-btn primary" disabled={saver.busy} onClick={() => send({ Status: 'Approved' })}>{saver.busy ? 'Saving' : 'Yes, publish it'}</button><button type="button" className="st-btn ghost" onClick={() => setStep('')}>Not yet</button></div></div>
      ) : step === 'rewrite' ? (
        <div className="cx-form">
          <label className="st-label">What should change?<textarea className="st-input cx-area" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: keep the structure, add the 485 visa link, explain the difference between completion and visa expiry" /></label>
          <div className="st-row"><button type="button" className="st-btn primary" disabled={saver.busy || !note.trim()} onClick={() => send({ Status: 'Rewrite', 'Review note (used for Rewrite)': note.trim() })}>{saver.busy ? 'Saving' : 'Rewrite it'}</button><button type="button" className="st-btn ghost" onClick={() => setStep('')}>Cancel</button></div>
          {status === 'Published' && <p className="st-hint st-muted" style={{ margin: 0 }}>The new version replaces the live post after you approve it again. The link stays the same.</p>}
        </div>
      ) : (
        <div className="st-row">
          {canApprove && <button type="button" className="st-btn primary" onClick={() => setStep('approve')}>{status === 'Error' ? 'Approve again' : 'Approve and publish'}</button>}
          {canRewrite && <button type="button" className="st-btn" onClick={() => setStep('rewrite')}>Ask for a rewrite</button>}
          {status === 'Waiting for approval' && <button type="button" className="st-btn ghost" style={{ color: 'var(--st-red)' }} disabled={saver.busy} onClick={() => send({ Status: 'Rejected' })}>Reject</button>}
          {status === 'Rejected' && <button type="button" className="st-btn primary" disabled={saver.busy} onClick={() => send({ Status: 'New' })}>Write it again</button>}
          {item['WordPress link'] && <a className="st-btn" href={item['WordPress link']} target="_blank" rel="noreferrer"><ExternalLink size={14} />Open the live post</a>}
          {html && <button type="button" className="st-btn ghost" onClick={() => navigator.clipboard?.writeText(html)}><Copy size={14} />Copy HTML</button>}
          {stage.group === 'making' && <span className="st-muted">The automation is working on this. Nothing to do yet.</span>}
        </div>
      )}

      <Banner link={imageLink} publishedUrl={item['Image URL (WordPress)']} />

      {html ? (
        <>
          <div className="st-row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Preview</h3>
            <div className="cx-tabs" style={{ margin: 0 }} role="tablist" aria-label="Preview size">
              <button type="button" role="tab" aria-selected={device === 'desktop'} onClick={() => setDevice('desktop')}><Monitor size={14} /></button>
              <button type="button" role="tab" aria-selected={device === 'phone'} onClick={() => setDevice('phone')}><Smartphone size={14} /></button>
            </div>
          </div>
          <div className="cx-device" style={{ width: device === 'phone' ? 390 : '100%' }}>
            <iframe title="Blog preview" className="cx-frame" sandbox="allow-popups" srcDoc={doc} />
          </div>
          <div className="cx-sec"><h3>Checklist</h3>
            <ul className="cx-checklist">{checks.map(c => <li key={c.label} className={c.ok ? '' : 'no'}><i /><span><b style={{ fontWeight: 500 }}>{c.label}</b> <small>{c.note}</small></span></li>)}</ul>
          </div>
        </>
      ) : <div className="st-empty" style={{ border: '1px dashed var(--st-line-2)', borderRadius: 12 }}><b>No draft yet</b><p>The writer picks up this title when a run is available.</p></div>}

      <div className="cx-sec"><h3>Details</h3>
        {(item.Excerpt || item.Slug) && <p className="st-muted" style={{ margin: 0, fontSize: 13 }}>{item.Excerpt}{item.Slug ? <span className="st-nav-count" style={{ display: 'block', marginLeft: 0, marginTop: 4 }}>/{item.Slug}</span> : null}</p>}
        <label className="st-label">Cover image from Google Drive (optional)<input className="st-input" value={imageLink} onChange={(e) => setImageLink(e.target.value)} placeholder="https://drive.google.com/file/d/…/view" /></label>
        <label className="st-label">Notes for the writer (optional)<textarea className="st-input cx-area" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></label>
        <div><button type="button" className="st-btn" disabled={saver.busy || !changed} onClick={() => saver.run({ 'Image link (Google Drive)': imageLink.trim(), 'Notes for the writer (optional)': brief }, () => {})}>Save details</button></div>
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
    <Dialog title="New blog" onClose={onClose} narrow
      foot={<><span className="st-muted" style={{ fontSize: 12 }}>Returns here for review.</span><button type="button" className="st-btn primary" disabled={saver.busy || !title.trim()} onClick={() => saver.run({ Title: title.trim(), Status: 'New', 'Notes for the writer (optional)': brief, 'Image link (Google Drive)': image.trim() }, onClose)}>{saver.busy ? 'Saving' : 'Add the blog'}</button></>}>
      <div className="cx-form">
        <label className="st-label">Title<input className="st-input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></label>
        <label className="st-label">Notes for the writer (optional)<textarea className="st-input cx-area" rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></label>
        <label className="st-label">Cover image from Google Drive (optional)<input className="st-input" value={image} onChange={(e) => setImage(e.target.value)} /></label>
        {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}
      </div>
    </Dialog>
  );
}

export default function BlogsView({ sheet, open, setOpen, adding, setAdding }) {
  const [group, setGroup] = useState('all');
  const [query, setQuery] = useState('');
  const counts = useMemo(() => countGroups(sheet.rows, blogStage), [sheet.rows]);
  const q = query.trim().toLowerCase();
  const shown = sheet.rows.filter(r => (group === 'all' || blogStage(r.Status).group === group) && (!q || r.Title.toLowerCase().includes(q)));
  const current = (open && sheet.rows.find(r => r.row === open)) || null;
  return (
    <>
      <div className="cx-tools">
        <div className="st-seg" role="group" aria-label="Filter blogs">
          {BLOG_GROUPS.filter(g => g.id === 'all' || counts[g.id]).map(g => <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}<span className="st-nav-count" style={{ marginLeft: 4 }}>{counts[g.id] || 0}</span></button>)}
        </div>
        <label className="st-search" style={{ position: 'relative' }}><Search size={14} aria-hidden="true" /><input className="st-input" style={{ paddingLeft: 28 }} type="search" placeholder="Search titles" aria-label="Search blog titles" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <span className="grow" />
        {sheet.loadedAt > 0 && <span className="st-muted" style={{ fontSize: 12 }}>Updated {ago(sheet.loadedAt)}</span>}
        <button type="button" className="st-btn ghost" onClick={sheet.reload} disabled={sheet.loading}><RefreshCw size={14} />Refresh</button>
        <button type="button" className="st-btn primary" onClick={() => setAdding(true)}><Plus size={14} />New blog</button>
      </div>
      {sheet.error && <p role="alert" className="st-alert">{sheet.error}</p>}
      <div className={`cx-blogs${current ? ' has-open' : ''}`}>
        <div className="cx-list">
          {!sheet.error && sheet.loading && !sheet.rows.length && <div className="st-empty">Loading the blogs</div>}
          {!sheet.error && !sheet.loading && !shown.length && <div className="st-empty"><b>{sheet.rows.length ? 'No blogs match' : 'No blogs yet'}</b><p>{sheet.rows.length ? 'Try another filter.' : 'Use New blog to add a title.'}</p></div>}
          {shown.map(item => (
            <button key={item.row} type="button" className="cx-row" aria-current={open === item.row} onClick={() => setOpen(item.row)}>
              <span className="t">{item.Title}</span>
              <span className="m"><StageTag stage={blogStage(item.Status)} />{item['Blog (HTML)'] ? <span>{wordCount(item['Blog (HTML)'])} words</span> : null}</span>
            </button>
          ))}
        </div>
        {current ? <BlogPane key={current.row} item={current} onBack={() => setOpen(null)} reload={sheet.reload} /> : <div className="st-empty cx-nopane">Pick a blog to read the draft and approve it.</div>}
      </div>
      {adding && <NewBlogDialog onClose={() => setAdding(false)} reload={sheet.reload} />}
    </>
  );
}
