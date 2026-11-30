import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { contentImage, contentList } from '../../lib/atsClient';
import { driveFileId, isItem, newestFirst } from '../../lib/content';

// Shared parts of the Content studio. The look is the shared portal look (tasksStyles.js: sidebar, navy hero, strip, panels) with the Email blue;
// the few extra styles are below. Status colours carry meaning only.
export const CX_CSS = `
.st.cx{--st-accent:#2f6aa3;--st-accent-ink:#245482;--st-accent-soft:rgba(47,106,163,.1)}
.st.cx .st-hero{background:#173a5c}
.st.cx .st-hero .st-btn:not(.primary){background:transparent;border-color:rgba(255,255,255,.4);color:#fff}
.st.cx .st-hero .st-btn:not(.primary):hover:not(:disabled){background:rgba(255,255,255,.1)}
.cx-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:16px}
.cx-tools .grow{flex:1}
.cx-editorial{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:20px 24px;margin-bottom:20px;background:#173a5c;border-radius:12px;color:#fff}
.cx-editorial h2{margin:0 0 6px;font-size:22px;line-height:1.25;font-weight:650}
.cx-editorial p{margin:0;max-width:62ch;line-height:1.5;color:#e2ecf6}
.cx-editorial .st-btn{flex-shrink:0}
.cx-guide{display:grid;gap:12px;margin:0;padding:16px 28px 20px 40px;line-height:1.55}
.cx-refs{display:flex;gap:8px;flex-wrap:wrap;padding:16px}
.cx-editorial-notes{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--st-ink-2);line-height:1.55}
.mm-mail{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:center;width:100%;padding:12px 16px;border:0;border-bottom:1px solid var(--st-line);background:transparent;text-align:left;cursor:pointer;color:inherit;font:inherit}
.mm-mail:hover{background:var(--st-hover)}
.mm-mail .mm-sub{grid-column:2;color:var(--st-ink-3);font-size:12px;line-height:16px}
.mm-mail .mm-when{grid-row:1;grid-column:3;color:var(--st-ink-3);font-size:12px}
.cx-mini .th .cx-thumb{padding:0;aspect-ratio:auto;height:100%;border-radius:4px;font-size:0}
.cx-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(208px,1fr))}
.cx-card{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);text-align:left;cursor:pointer;font:inherit;color:inherit}
.cx-card:hover{border-color:var(--st-line-2);background:var(--st-hover)}
.cx-card h4{margin:0;padding:0 4px;font-size:14px;font-weight:500;line-height:20px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cx-card .meta{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 4px 4px}
.cx-thumb{aspect-ratio:4/5;border-radius:8px;background:var(--st-raised);display:grid;place-items:center;overflow:hidden;color:var(--st-ink-3);font-size:12px;text-align:center;padding:12px}
.cx-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.cx-thumb:has(img){padding:0}
.cx-board{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(232px,1fr);gap:12px;overflow-x:auto;padding-bottom:8px}
.cx-col{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-hover);align-content:start;min-height:140px}
.cx-col>h4{display:flex;justify-content:space-between;margin:0;padding:4px 4px 0;font-size:12px;font-weight:500;color:var(--st-ink-2)}
.cx-mini{display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px;align-items:center;padding:8px;border:1px solid var(--st-line);border-radius:8px;background:var(--st-surface);text-align:left;cursor:pointer;font:inherit;color:inherit}
.cx-mini:hover{border-color:var(--st-line-2)}
.cx-mini .t{display:block;font-size:13px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cx-mini .th{width:44px;aspect-ratio:4/5;border-radius:4px;background:var(--st-raised);overflow:hidden}
.cx-mini .th img{width:100%;height:100%;object-fit:cover;display:block}
.cx-split{display:grid;grid-template-columns:minmax(0,380px) minmax(0,1fr);gap:24px;align-items:start}
.cx-tabs{display:inline-flex;gap:2px;padding:2px;border-radius:8px;background:var(--st-raised);border:1px solid var(--st-line);margin-bottom:12px}
.cx-tabs button{height:28px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--st-ink-2);font-size:13px;cursor:pointer}
.cx-tabs button[aria-selected=true]{background:var(--st-surface);color:var(--st-ink);font-weight:500;box-shadow:0 0 0 1px var(--st-line)}
.cx-post{border:1px solid var(--st-line-2);border-radius:12px;background:#fff;color:#111;overflow:hidden;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px}
.cx-post .who{display:flex;align-items:center;gap:8px;padding:12px}
.cx-post .av{width:32px;height:32px;border-radius:50%;background:#173a5c;color:#fff;display:grid;place-items:center;font-size:13px;font-weight:600}
.cx-post .nm{font-weight:600;line-height:1.2}.cx-post .sub{color:#65676b;font-size:12px}
.cx-post .txt{padding:0 12px 12px;white-space:pre-wrap;word-break:break-word;line-height:1.45}
.cx-post .txt.empty{color:#65676b}
.cx-post img{display:block;width:100%}
.cx-post .ph{aspect-ratio:4/5;background:#eef1f4;color:#65676b;display:grid;place-items:center;padding:24px;text-align:center;font-size:13px}
.cx-post .acts{padding:8px 12px;color:#65676b;font-size:12px;border-top:1px solid #e4e6eb;display:flex;gap:16px}
.cx-form{display:grid;gap:16px}
.cx-sec{display:grid;gap:8px;padding-top:16px;border-top:1px solid var(--st-line)}
.cx-sec:first-child{padding-top:0;border-top:0}
.cx-sec h3{margin:0;font-size:13px;font-weight:500}
.cx-area{min-height:132px;padding:8px;line-height:1.5;resize:vertical;height:auto}
.cx-count{font-family:var(--st-mono);font-size:11px;color:var(--st-ink-3)}.cx-count.over{color:var(--st-red)}
.cx-checks{display:flex;gap:16px;flex-wrap:wrap}
.cx-checks label{display:inline-flex;align-items:center;gap:8px;font-size:13px}
.cx-callout{padding:12px;border:1px solid var(--st-line);border-left:3px solid var(--st-taupe);border-radius:8px;background:var(--st-hover);display:grid;gap:4px}
.cx-callout.bad{border-left-color:var(--st-red)}.cx-callout.warn{border-left-color:var(--st-amber-dot)}
.cx-lines{margin:0;padding:0;list-style:none;display:grid;gap:4px}
.cx-lines li{display:flex;gap:8px;font-size:13px}.cx-lines .p{width:80px;flex:none;color:var(--st-ink-2);font-weight:500}
.cx-lines .bad{color:var(--st-red)}.cx-lines a{color:var(--st-blue);word-break:break-all}
.cx-blogs{display:grid;grid-template-columns:minmax(0,340px) minmax(0,1fr);border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:hidden;height:calc(100vh - 220px);min-height:540px}
.cx-list{display:flex;flex-direction:column;overflow:auto;border-right:1px solid var(--st-line)}
.cx-row{display:flex;flex-direction:column;gap:4px;padding:12px 16px;border:0;border-bottom:1px solid var(--st-line);background:transparent;text-align:left;cursor:pointer;font:inherit;color:inherit}
.cx-row:hover{background:var(--st-hover)}
.cx-row[aria-current=true]{background:var(--st-accent-soft);box-shadow:inset 3px 0 0 var(--st-accent)}
.cx-row .t{font-weight:500;line-height:18px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cx-row .m{display:flex;gap:8px;align-items:center;flex-wrap:wrap;color:var(--st-ink-3);font-size:12px}
.cx-pane{display:grid;gap:16px;align-content:start;overflow:auto;padding:20px;min-width:0}
.cx-pane .cx-back{display:none}
.cx-frame{display:block;width:100%;height:560px;border:1px solid var(--st-line);border-radius:12px;background:#fff}
.cx-device{margin:0 auto;max-width:100%}
.cx-checklist{margin:0;padding:0;list-style:none;display:grid;gap:4px}
.cx-checklist li{display:flex;gap:8px;align-items:baseline;font-size:13px}
.cx-checklist i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--st-green);transform:translateY(-1px)}
.cx-checklist li.no i{background:var(--st-amber-dot)}
.cx-checklist small{color:var(--st-ink-3)}
.cx-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border:1px solid var(--st-line);border-radius:12px;overflow:hidden;background:var(--st-surface)}
.cx-cal .h{padding:8px;font-size:12px;color:var(--st-ink-3);border-bottom:1px solid var(--st-line);background:var(--st-hover)}
.cx-day{min-height:104px;padding:6px;border-right:1px solid var(--st-line);border-bottom:1px solid var(--st-line);display:flex;flex-direction:column;gap:4px;font-size:12px}
.cx-day:nth-child(7n){border-right:0}
.cx-day.off{background:var(--st-hover);color:var(--st-ink-3)}
.cx-day .d{font-family:var(--st-mono);color:var(--st-ink-3)}.cx-day.today .d{color:var(--st-accent-ink);font-weight:600}
.cx-ev{display:block;width:100%;padding:2px 6px;border:0;border-radius:4px;text-align:left;font:inherit;font-size:12px;line-height:18px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--st-accent-soft);color:var(--st-accent-ink)}
.cx-ev.good{background:rgba(31,107,82,.12);color:var(--st-green)}.cx-ev.blog{background:var(--st-raised);color:var(--st-ink-2)}
.cx-step{display:grid;grid-template-columns:32px minmax(0,1fr);gap:12px}
.cx-step b{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--st-accent-soft);color:var(--st-accent-ink);font-weight:500}
@media (max-width:860px){.cx-split{grid-template-columns:minmax(0,1fr)}.cx-blogs{grid-template-columns:minmax(0,1fr);height:auto}.cx-blogs.has-open .cx-list,.cx-blogs .cx-nopane{display:none}.cx-pane .cx-back{display:inline-flex}.cx-list{border-right:0}}
`;

const TONE = { good: 'green', bad: 'red', attention: 'amber', info: 'blue', muted: '' };
export const StageTag = ({ stage }) => <span className={`st-tag ${TONE[stage.tone] || ''}`}><i /><span>{stage.label || 'No status'}</span></span>;

// One sheet of items, newest first. Reloads itself every minute while the screen is open and visible.
export function useContentSheet(which) {
  const [state, setState] = useState({ rows: [], loading: true, error: '', loadedAt: 0 });
  const alive = useRef(true);
  const load = useCallback(async (quiet) => {
    if (!quiet) setState(s => ({ ...s, loading: true }));
    try {
      const out = await contentList(which);
      if (alive.current) setState({ rows: newestFirst((out.rows || []).filter(isItem)), loading: false, error: '', loadedAt: Date.now() });
    } catch (e) {
      if (alive.current) setState(s => ({ ...s, loading: false, error: e?.message || 'Could not load the sheet' }));
    }
  }, [which]);
  useEffect(() => {
    alive.current = true;
    load(false);
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 60_000);
    return () => { alive.current = false; clearInterval(id); };
  }, [load]);
  return { ...state, reload: () => load(false) };
}

// A picture from a Drive link, fetched through the admin API (Drive files are private) and kept for the rest of the visit.
const imageCache = new Map();
function fetchImage(fileId) {
  if (!imageCache.has(fileId)) {
    imageCache.set(fileId, contentImage(fileId).then(out => {
      const bytes = Uint8Array.from(atob(out.data), c => c.charCodeAt(0));
      return URL.createObjectURL(new Blob([bytes], { type: out.mime || 'image/jpeg' }));
    }).catch(e => { imageCache.delete(fileId); throw e; }));
  }
  return imageCache.get(fileId);
}
export function useDriveImage(link) {
  const id = driveFileId(link);
  const [state, setState] = useState({ url: '', error: '', loading: Boolean(id) });
  useEffect(() => {
    if (!id) { setState({ url: '', error: '', loading: false }); return undefined; }
    let alive = true;
    setState({ url: '', error: '', loading: true });
    fetchImage(id).then(url => alive && setState({ url, error: '', loading: false })).catch(e => alive && setState({ url: '', error: e?.message || 'Could not load the image', loading: false }));
    return () => { alive = false; };
  }, [id]);
  return state;
}

// Escape closes a dialog.
export function Dialog({ title, onClose, children, narrow, tag, foot }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="st-scrim center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="st-modal" role="dialog" aria-modal="true" aria-label={title} style={narrow ? { width: 'min(560px,100%)', height: 'auto', maxHeight: '100%' } : undefined}>
        <div className="st-d-head"><h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h2>{tag}<button type="button" className="st-btn ghost sm" onClick={onClose} aria-label="Close"><X size={16} /></button></div>
        <div className="st-d-body">{children}</div>
        {foot && <div className="st-d-foot">{foot}</div>}
      </div>
    </div>
  );
}

// An action that saves to the sheet: one place for "saving", the error message and the reload afterwards.
export function useSaver(save, after) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async (changes, done) => {
    setBusy(true); setError('');
    try { await save(changes); await after?.(); done?.(); } catch (e) { setError(e?.message || 'Could not save'); } finally { setBusy(false); }
  }, [save, after]);
  return { busy, error, run };
}

export const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : `${m} minutes ago`;
};
export const nf = new Intl.NumberFormat('en-IN');
export const dayShort = (day) => (day ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00+05:30`)) : '–');
