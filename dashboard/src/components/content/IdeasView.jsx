import React, { useMemo, useState } from 'react';
import { Check, RefreshCw, Sparkles, X } from 'lucide-react';
import { contentApprove, contentIdeas, contentReject, contentUpdate } from '../../lib/atsClient';
import { addDays, blogChecklist, istToday, readMinutes, wordCount } from '../../lib/content';
import { istToIso } from '../../lib/contentRows';
import { articleDoc } from './BlogsView';
import { Dialog, ago, useSaver } from './contentUi';

// The Content section: ideas the automation made on its own. Posts show only the words for the image (no picture is made, so nothing is spent);
// blogs are fully written, so the real preview is shown. Approving asks when it should go out, then the item moves to Social posts or Blogs.
const nextMorning = () => `${addDays(istToday(), 1)}T10:00`;
const snippet = (text, n = 150) => { const t = String(text || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n).trim()}…` : t; };

function IdeaDialog({ item, kind, onClose, reload, onMoved }) {
  const [title, setTitle] = useState(item.Title);
  const [text, setText] = useState(item.Content || '');
  const [step, setStep] = useState('');
  const [at, setAt] = useState(nextMorning());
  const [note, setNote] = useState('');
  const saver = useSaver(async (c) => c(), reload);
  const which = kind === 'post' ? 'social' : 'blogs';
  const doc = useMemo(() => (kind === 'blog' ? articleDoc(item.Title, item['Blog (HTML)']) : ''), [item, kind]);
  const checks = useMemo(() => (kind === 'blog' ? blogChecklist(item) : []), [item, kind]);
  const edited = title.trim() !== item.Title || (kind === 'post' && text !== (item.Content || ''));
  const ready = kind === 'post' || item.Status === 'Waiting for approval';
  const iso = at ? new Date(`${at}:00+05:30`).toISOString() : '';
  const run = (fn, after) => saver.run(fn, after);

  return (
    <Dialog title={item.Title} onClose={onClose} narrow={kind === 'post'}
      foot={step === 'approve' ? null : <>
        <span className="st-muted" style={{ fontSize: 12 }}>{kind === 'post' ? 'The image is made after you approve.' : `${wordCount(item['Blog (HTML)'])} words · ${readMinutes(item['Blog (HTML)'])} min read`}</span>
        <span className="st-row">
          <button type="button" className="st-btn ghost" style={{ color: 'var(--st-red)' }} disabled={saver.busy} onClick={() => run(() => contentReject(item.row), onClose)}><X size={14} />Reject</button>
          {kind === 'blog' && ready && <button type="button" className="st-btn" onClick={() => setStep('rewrite')}>Ask for a rewrite</button>}
          <button type="button" className="st-btn primary" disabled={saver.busy || !ready} onClick={() => setStep('approve')}><Check size={14} />Approve</button>
        </span></>}>
      <div className="cx-form">
        {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}
        {kind === 'post' ? (
          <>
            <label className="st-label">Title<input className="st-input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="st-label">What the image will say<textarea className="st-input cx-area" rows={9} value={text} onChange={(e) => setText(e.target.value)} /></label>
            {edited && <div><button type="button" className="st-btn" disabled={saver.busy} onClick={() => run(() => contentUpdate(which, item, { Title: title.trim(), Content: text }))}>Save my edits</button></div>}
          </>
        ) : (
          <>
            {item.Status !== 'Waiting for approval' && <p className="st-hint" style={{ margin: 0 }}>This blog is still being written. It will be ready to read in a few minutes.</p>}
            {item['Blog (HTML)'] && <iframe title="Blog preview" className="cx-frame" style={{ height: 460 }} sandbox="allow-popups" srcDoc={doc} />}
            {item.summary && /^Quality|^Quality check/.test(item.summary) && <p className="st-hint" style={{ margin: '8px 0' }}>{item.summary}</p>}
            {checks.length > 0 && <ul className="cx-checklist">{checks.map(c => <li key={c.label} className={c.ok ? '' : 'no'}><i /><span><b style={{ fontWeight: 500 }}>{c.label}</b> <small>{c.note}</small></span></li>)}</ul>}
          </>
        )}

        {step === 'approve' && (
          <div className="cx-callout warn">
            <b>When should it go out?</b>
            <span className="st-muted">{kind === 'post' ? 'The image is made now, shows up in Social posts, and is posted at this time.' : 'It moves to Blogs and is published on orbitmigrationadvisory.com at this time.'} India time.</span>
            <label className="st-label" style={{ maxWidth: 280, marginTop: 8 }}>Date and time<input type="datetime-local" className="st-input" value={at} onChange={(e) => setAt(e.target.value)} /></label>
            <div className="st-row" style={{ marginTop: 8 }}>
              <button type="button" className="st-btn primary" disabled={saver.busy || !iso} onClick={() => run(() => contentApprove(item.row, iso), () => { onMoved(kind); onClose(); })}>{saver.busy ? 'Saving' : 'Approve and schedule'}</button>
              <button type="button" className="st-btn ghost" onClick={() => setStep('')}>Not yet</button>
            </div>
          </div>
        )}
        {step === 'rewrite' && (
          <div className="cx-form">
            <label className="st-label">What should change?<textarea className="st-input cx-area" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: shorter introduction, add the 485 visa link" /></label>
            <div className="st-row"><button type="button" className="st-btn primary" disabled={saver.busy || !note.trim()} onClick={() => run(() => contentUpdate(which, item, { Status: 'Rewrite', 'Review note (used for Rewrite)': note.trim() }), onClose)}>Rewrite it</button><button type="button" className="st-btn ghost" onClick={() => setStep('')}>Cancel</button></div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export default function IdeasView({ social, blogs, onMoved }) {
  const [tab, setTab] = useState('post');
  const [open, setOpen] = useState(null);
  const [making, setMaking] = useState(false);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const sheet = tab === 'post' ? social : blogs;
  const items = sheet.rows.filter(r => r.stage === 'idea' && r.Status !== 'Rejected');
  const current = open ? items.find(r => r.row === open) : null;
  const counts = { post: social.rows.filter(r => r.stage === 'idea').length, blog: blogs.rows.filter(r => r.stage === 'idea').length };

  const generate = async () => {
    setMaking(true); setError('');
    try { await contentIdeas(tab); setFlash('New ideas are being written. They appear here within a few minutes.'); } catch (e) { setError(e.message); }
    setMaking(false);
  };
  const moved = (kind) => { setFlash(kind === 'post' ? 'Approved. The image is being made and the post is now in Social posts.' : 'Approved and scheduled. It is now in Blogs.'); onMoved(kind); };

  return (
    <>
      <div className="cx-tools">
        <div className="st-seg" role="tablist" aria-label="Content">
          <button type="button" role="tab" aria-pressed={tab === 'post'} onClick={() => setTab('post')}>Posts<span className="st-nav-count" style={{ marginLeft: 4 }}>{counts.post}</span></button>
          <button type="button" role="tab" aria-pressed={tab === 'blog'} onClick={() => setTab('blog')}>Blogs<span className="st-nav-count" style={{ marginLeft: 4 }}>{counts.blog}</span></button>
        </div>
        <span className="grow" />
        {sheet.loadedAt > 0 && <span className="st-muted" style={{ fontSize: 12 }}>Updated {ago(sheet.loadedAt)}</span>}
        <button type="button" className="st-btn ghost" onClick={() => { social.reload(); blogs.reload(); }}><RefreshCw size={14} />Refresh</button>
        <button type="button" className="st-btn primary" disabled={making} onClick={generate}><Sparkles size={14} />{making ? 'Asking' : tab === 'post' ? 'Make post ideas now' : 'Write a blog now'}</button>
      </div>
      {flash && <div className="cx-callout good" role="status" style={{ marginBottom: 16 }}>{flash}</div>}
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!items.length && !sheet.loading && <div className="st-empty"><b>No ideas waiting</b><p>New ideas are made every morning at 7. You can also make some now.</p></div>}
      <div className="cx-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))' }}>
        {items.map(item => (
          <button key={item.row} type="button" className="cx-card" style={{ padding: 16, gap: 8 }} onClick={() => setOpen(item.row)}>
            <h4 style={{ padding: 0, fontSize: 15 }}>{item.Title}</h4>
            <span className="st-muted" style={{ fontSize: 13, lineHeight: '19px' }}>{snippet(tab === 'post' ? (item.summary || item.Content) : (item.Excerpt || item.summary || 'Being written'))}</span>
            <span className="st-muted" style={{ fontSize: 12 }}>{tab === 'post' ? 'Social post' : item['Blog (HTML)'] ? `Blog · ${wordCount(item['Blog (HTML)'])} words` : 'Blog · writing'}</span>
          </button>
        ))}
      </div>
      {current && <IdeaDialog key={current.row} item={current} kind={tab} onClose={() => setOpen(null)} reload={() => { social.reload(); blogs.reload(); }} onMoved={moved} />}
    </>
  );
}
