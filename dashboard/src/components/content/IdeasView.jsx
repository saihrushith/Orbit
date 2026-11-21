import React, { useEffect, useMemo, useState } from 'react';
import { Check, PenLine, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { contentApprove, contentFromTitles, contentIdeas, contentReject, contentUpdate } from '../../lib/atsClient';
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
          <button type="button" className="st-btn ghost" style={{ color: 'var(--st-red)' }} disabled={saver.busy} onClick={() => run(() => contentReject(item.row), onClose)}><Trash2 size={14} />Delete</button>
          {kind === 'blog' && ready && <button type="button" className="st-btn" onClick={() => setStep('rewrite')}>Ask for a rewrite</button>}
          <button type="button" className="st-btn primary" disabled={saver.busy || !ready} onClick={() => setStep('approve')}><Check size={14} />Approve</button>
        </span></>}>
      <div className="cx-form">
        {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}
        {kind === 'post' ? (
          <>
            <p className="st-hint" style={{ margin: 0 }}>The points are written by AI. Check each one is true and current before you approve it.</p>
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
            <span className="st-muted">{kind === 'post' ? 'The image is made now and waits in Social posts for you to approve the design. Only then is it scheduled for this time.' : 'It moves to Blogs and is published on orbitmigrationadvisory.com at this time.'} India time.</span>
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

// Type a title (or up to ten, one per line) and the writers make the post text and the blog from it.
function TitlesDialog({ onClose, onStarted }) {
  const [text, setText] = useState('');
  const [post, setPost] = useState(true);
  const [blog, setBlog] = useState(true);
  const [notes, setNotes] = useState('');
  const saver = useSaver(async (c) => c(), () => {});
  const titles = text.split('\n').map(t => t.trim()).filter(Boolean);
  const kinds = [post && 'post', blog && 'blog'].filter(Boolean);
  const bad = titles.length < 1 || titles.length > 10 || titles.some(t => t.length < 3 || t.length > 200) || !kinds.length;
  return (
    <Dialog title="Write from a title" onClose={onClose} narrow
      foot={<>
        <span className="st-muted" style={{ fontSize: 12 }}>{titles.length} {titles.length === 1 ? 'title' : 'titles'}{titles.length > 10 ? ' (at most 10)' : ''}</span>
        <span className="st-row">
          <button type="button" className="st-btn ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="st-btn primary" disabled={saver.busy || bad} onClick={() => saver.run(() => contentFromTitles(titles, kinds, notes.trim()), () => { onStarted(kinds); onClose(); })}><PenLine size={14} />{saver.busy ? 'Starting' : 'Write it'}</button>
        </span></>}>
      <div className="cx-form">
        {saver.error && <p role="alert" className="st-alert" style={{ margin: 0 }}>{saver.error}</p>}
        <label className="st-label">Title, one per line<textarea className="st-input cx-area" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={'491 Visa: What Counts as Regional Living and Working'} /></label>
        <div className="st-row" style={{ gap: 16 }}>
          <label className="st-row" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={post} onChange={(e) => setPost(e.target.checked)} />Post text</label>
          <label className="st-row" style={{ gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={blog} onChange={(e) => setBlog(e.target.checked)} />Blog</label>
        </div>
        <label className="st-label">Extra guidance (optional)<textarea className="st-input cx-area" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="For example: aimed at nurses, mention the regional postcode list" /></label>
        <p className="st-hint" style={{ margin: 0 }}>The post text is ready in about a minute. Each blog takes a few minutes and is checked and improved before you see it. Nothing goes out until you approve it.</p>
      </div>
    </Dialog>
  );
}

export default function IdeasView({ social, blogs, onMoved }) {
  const [tab, setTab] = useState('post');
  const [open, setOpen] = useState(null);
  const [making, setMaking] = useState(false);
  const [writing, setWriting] = useState(false);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  const sheet = tab === 'post' ? social : blogs;
  const items = sheet.rows.filter(r => r.stage === 'idea' && r.Status !== 'Rejected');
  const current = open ? items.find(r => r.row === open) : null;
  const counts = { post: social.rows.filter(r => r.stage === 'idea').length, blog: blogs.rows.filter(r => r.stage === 'idea').length };

  // Picking several ideas to delete. A deleted idea leaves the list for good, and its title is still remembered so the writer does not suggest it again.
  const [picked, setPicked] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { setPicked(new Set()); setConfirming(false); }, [tab]);
  const chosen = items.filter(r => picked.has(r.row));
  const allChosen = items.length > 0 && chosen.length === items.length;
  const toggle = (row) => { setConfirming(false); setPicked(prev => { const next = new Set(prev); if (next.has(row)) next.delete(row); else next.add(row); return next; }); };
  const toggleAll = () => { setConfirming(false); setPicked(allChosen ? new Set() : new Set(items.map(r => r.row))); };
  const removeChosen = async () => {
    setDeleting(true); setError(''); setFlash('');
    const queue = chosen.map(r => r.row);
    const total = queue.length;
    let failed = 0;
    const worker = async () => { while (queue.length) { const id = queue.shift(); try { await contentReject(id); } catch { failed += 1; } } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setDeleting(false); setConfirming(false); setPicked(new Set());
    social.reload(); blogs.reload();
    if (failed) setError(`${failed} of ${total} could not be deleted. Try again.`); else setFlash(`${total} ${total === 1 ? 'idea' : 'ideas'} deleted.`);
  };

  const generate = async () => {
    setMaking(true); setError('');
    try { await contentIdeas(tab); setFlash('New ideas are being written. They appear here within a few minutes.'); } catch (e) { setError(e.message); }
    setMaking(false);
  };
  const started = (kinds) => {
    setFlash(`Writing now. ${kinds.includes('post') ? 'The post text appears here in about a minute. ' : ''}${kinds.includes('blog') ? 'Each blog appears in the Blogs tab when it is written and checked.' : ''}`.trim());
    if (kinds.includes('post') && !kinds.includes('blog')) setTab('post'); else if (kinds.includes('blog') && !kinds.includes('post')) setTab('blog');
    for (const s of [20, 45, 90, 180]) setTimeout(() => { social.reload(); blogs.reload(); }, s * 1000);
  };
  const moved = (kind) => { setFlash(kind === 'post' ? 'Approved. The image is being made. Review the design in Social posts, where you can approve, redesign or change the words.' : 'Approved and scheduled. It is now in Blogs.'); onMoved(kind); };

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
        <button type="button" className="st-btn" disabled={making} onClick={generate}><Sparkles size={14} />{making ? 'Asking' : tab === 'post' ? 'Make post ideas now' : 'Write a blog now'}</button>
        <button type="button" className="st-btn primary" onClick={() => setWriting(true)}><PenLine size={14} />Write from a title</button>
      </div>
      {flash && <div className="cx-callout good" role="status" style={{ marginBottom: 16 }}>{flash}</div>}
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!items.length && !sheet.loading && <div className="st-empty"><b>No ideas waiting</b><p>New ideas are made every morning at 7. You can also make some now.</p></div>}
      {items.length > 0 && (
        <div className="cx-tools" style={{ marginBottom: 12 }}>
          <label className="st-row" style={{ gap: 8, cursor: 'pointer', fontSize: 13 }}>
            <input type="checkbox" checked={allChosen} onChange={toggleAll} disabled={deleting} />Select all
          </label>
          {chosen.length > 0 && <span className="st-muted" style={{ fontSize: 13 }}>{chosen.length} selected</span>}
          <span className="grow" />
          {chosen.length > 0 && !confirming && <button type="button" className="st-btn ghost" style={{ color: 'var(--st-red)' }} onClick={() => setConfirming(true)}><Trash2 size={14} />Delete selected</button>}
          {confirming && (
            <span className="st-row" role="alert" style={{ gap: 8 }}>
              <span style={{ fontSize: 13 }}>Delete {chosen.length} {chosen.length === 1 ? 'idea' : 'ideas'}? This cannot be undone.</span>
              <button type="button" className="st-btn" style={{ color: 'var(--st-red)' }} disabled={deleting} onClick={removeChosen}>{deleting ? 'Deleting' : 'Delete'}</button>
              <button type="button" className="st-btn ghost" disabled={deleting} onClick={() => setConfirming(false)}>Keep</button>
            </span>
          )}
        </div>
      )}
      <div className="cx-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))' }}>
        {items.map(item => {
          const on = picked.has(item.row);
          return (
            <div key={item.row} style={{ position: 'relative' }}>
              <input type="checkbox" aria-label={`Select ${item.Title}`} checked={on} disabled={deleting} onChange={() => toggle(item.row)} style={{ position: 'absolute', top: 14, right: 14, zIndex: 1, cursor: 'pointer' }} />
              <button type="button" className="cx-card" style={{ padding: 16, gap: 8, width: '100%', boxShadow: on ? '0 0 0 2px var(--st-accent)' : undefined }} onClick={() => setOpen(item.row)}>
                <h4 style={{ padding: 0, paddingRight: 28, fontSize: 15 }}>{item.Title}</h4>
                <span className="st-muted" style={{ fontSize: 13, lineHeight: '19px' }}>{snippet(tab === 'post' ? (item.summary || item.Content) : (item.Excerpt || item.summary || 'Being written'))}</span>
                <span className="st-muted" style={{ fontSize: 12 }}>{tab === 'post' ? 'Social post' : item['Blog (HTML)'] ? `Blog · ${wordCount(item['Blog (HTML)'])} words` : 'Blog · writing'}</span>
              </button>
            </div>
          );
        })}
      </div>
      {writing && <TitlesDialog onClose={() => setWriting(false)} onStarted={started} />}
      {current && <IdeaDialog key={current.row} item={current} kind={tab} onClose={() => setOpen(null)} reload={() => { social.reload(); blogs.reload(); }} onMoved={moved} />}
    </>
  );
}
