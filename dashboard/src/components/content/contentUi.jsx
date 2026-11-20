import React, { useCallback, useEffect, useRef, useState } from 'react';
import { contentImage, contentList } from '../../lib/atsClient';
import { driveFileId, isItem, newestFirst } from '../../lib/content';

// Shared parts of the Content studio: the look, the status chip, loading a sheet and loading a Drive image.
// Look: quiet neutral surfaces from the app's own variables, one accent (the app green) for the main action, status colours only for meaning.
export const CSS = `
.cs-root { --cs-good: #1a7f4b; --cs-bad: #b42318; --cs-attn: #8a5a00; --cs-info: #2f5d9e; --cs-muted: var(--wa-text-muted); --cs-line: var(--wa-border); --cs-raise: var(--wa-sidebar-bg);
  font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif; color: var(--wa-text-primary); font-size: 14px; line-height: 1.5; }
[data-theme="dark"] .cs-root { --cs-good: #4cc38a; --cs-bad: #f1827a; --cs-attn: #e2b04a; --cs-info: #7fa8e6; }
.cs-root *, .cs-root *::before, .cs-root *::after { box-sizing: border-box; }
.cs-root button, .cs-root input, .cs-root textarea, .cs-root select { font: inherit; color: inherit; }
.cs-root button { cursor: pointer; }
.cs-root :focus-visible { outline: 2px solid var(--wa-green); outline-offset: 2px; }
.cs-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px 24px; border-bottom: 1px solid var(--cs-line); background: var(--wa-header-bg); }
.cs-chips { display: flex; gap: 4px; flex-wrap: wrap; }
.cs-filter { border: 1px solid transparent; background: transparent; color: var(--wa-text-secondary); padding: 4px 12px; border-radius: 8px; font-size: 13px; }
.cs-filter:hover { background: var(--wa-hover-bg); }
.cs-filter[aria-pressed="true"] { background: var(--wa-hover-bg); border-color: var(--cs-line); color: var(--wa-text-primary); font-weight: 600; }
.cs-filter .n { margin-left: 6px; color: var(--cs-muted); font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.cs-btn { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--cs-line); background: transparent; border-radius: 8px; padding: 8px 12px; font-size: 13px; font-weight: 500; }
.cs-btn:hover:not(:disabled) { background: var(--wa-hover-bg); }
.cs-btn:disabled { opacity: .55; cursor: default; }
.cs-btn.main { background: var(--wa-green); border-color: var(--wa-green); color: #fff; font-weight: 600; }
.cs-btn.main:hover:not(:disabled) { background: var(--wa-green-hover); }
.cs-btn.quiet { border-color: transparent; color: var(--wa-text-secondary); }
.cs-btn.danger { color: var(--cs-bad); }
.cs-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 6px; white-space: nowrap; color: var(--cs-muted); background: var(--wa-hover-bg); border: 1px solid var(--cs-line); }
.cs-chip::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.cs-chip.good { color: var(--cs-good); } .cs-chip.bad { color: var(--cs-bad); } .cs-chip.attention { color: var(--cs-attn); } .cs-chip.info { color: var(--cs-info); }
.cs-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--cs-muted); font-variant-numeric: tabular-nums; }
.cs-note { color: var(--wa-text-secondary); font-size: 13px; margin: 0; }
.cs-label { display: block; font-size: 12px; font-weight: 600; color: var(--wa-text-secondary); margin: 0 0 4px; }
.cs-input, .cs-area { width: 100%; border: 1px solid var(--cs-line); border-radius: 8px; background: var(--wa-app-bg); padding: 8px 12px; }
.cs-area { resize: vertical; min-height: 80px; line-height: 1.5; }
.cs-callout { border: 1px solid var(--cs-line); border-left: 3px solid var(--cs-muted); border-radius: 8px; padding: 12px 16px; background: var(--cs-raise); }
.cs-callout.bad { border-left-color: var(--cs-bad); } .cs-callout.attention { border-left-color: var(--cs-attn); } .cs-callout.good { border-left-color: var(--cs-good); }
.cs-section { border-top: 1px solid var(--cs-line); padding-top: 16px; margin-top: 16px; }
.cs-section h3 { font-size: 13px; font-weight: 700; margin: 0 0 8px; }
.cs-grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); padding: 24px; }
.cs-card { text-align: left; border: 1px solid var(--cs-line); background: var(--cs-raise); border-radius: 12px; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
.cs-card:hover { border-color: var(--wa-text-muted); }
.cs-thumb { aspect-ratio: 4 / 5; border-radius: 8px; overflow: hidden; background: var(--wa-hover-bg); display: flex; align-items: center; justify-content: center; color: var(--cs-muted); font-size: 12px; text-align: center; padding: 12px; }
.cs-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cs-card h4 { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.3; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.cs-card .meta { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 0 4px 4px; }
.cs-scrim { position: fixed; inset: 0; background: rgba(15, 23, 42, .5); display: flex; align-items: center; justify-content: center; padding: 24px; z-index: 50; }
.cs-dialog { width: min(1080px, 100%); max-height: 100%; background: var(--wa-app-bg); border: 1px solid var(--cs-line); border-radius: 16px; display: flex; flex-direction: column; overflow: hidden; }
.cs-dialog.narrow { width: min(520px, 100%); }
.cs-dialog > header { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--cs-line); }
.cs-dialog > header h2 { margin: 0; font-size: 16px; font-weight: 700; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-body { overflow: auto; padding: 24px; }
.cs-split { display: grid; grid-template-columns: minmax(0, 380px) minmax(0, 1fr); gap: 24px; align-items: start; }
.cs-tabs { display: flex; gap: 4px; margin-bottom: 12px; }
.cs-tab { border: none; background: transparent; padding: 4px 12px; border-radius: 6px; color: var(--wa-text-secondary); font-size: 13px; }
.cs-tab[aria-selected="true"] { background: var(--wa-hover-bg); color: var(--wa-text-primary); font-weight: 600; }
.cs-post { border: 1px solid var(--cs-line); border-radius: 12px; background: #fff; color: #111; overflow: hidden; font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; }
.cs-post .who { display: flex; align-items: center; gap: 8px; padding: 12px; }
.cs-post .av { width: 32px; height: 32px; border-radius: 50%; background: #0b2a4a; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; }
.cs-post .nm { font-weight: 600; line-height: 1.2; } .cs-post .sub { color: #65676b; font-size: 12px; }
.cs-post .txt { padding: 0 12px 12px; white-space: pre-wrap; word-break: break-word; }
.cs-post .txt.empty { color: #65676b; font-style: normal; }
.cs-post img { display: block; width: 100%; }
.cs-post .ph { aspect-ratio: 4 / 5; background: #eef1f4; color: #65676b; display: flex; align-items: center; justify-content: center; padding: 24px; text-align: center; font-size: 13px; }
.cs-post .acts { padding: 8px 12px; color: #65676b; font-size: 12px; border-top: 1px solid #e4e6eb; display: flex; gap: 16px; }
.cs-field-row { display: grid; gap: 12px; }
.cs-lines { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
.cs-lines li { display: flex; gap: 8px; align-items: baseline; font-size: 13px; }
.cs-lines .p { width: 76px; flex: none; color: var(--wa-text-secondary); font-weight: 600; }
.cs-lines .bad { color: var(--cs-bad); }
.cs-lines a { color: var(--cs-info); word-break: break-all; }
.cs-empty { padding: 64px 24px; text-align: center; color: var(--wa-text-secondary); }
.cs-list { display: flex; flex-direction: column; overflow: auto; border-right: 1px solid var(--cs-line); }
.cs-row { text-align: left; border: none; border-bottom: 1px solid var(--cs-line); background: transparent; padding: 12px 16px; display: flex; flex-direction: column; gap: 4px; }
.cs-row:hover { background: var(--wa-hover-bg); }
.cs-row[aria-current="true"] { background: var(--wa-hover-bg); box-shadow: inset 3px 0 0 var(--wa-green); }
.cs-row .t { font-weight: 600; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.cs-row .m { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.cs-blogs { flex: 1; min-height: 0; display: grid; grid-template-columns: 360px minmax(0, 1fr); }
.cs-blogs .cs-back { display: none; }
@media (max-width: 860px) { .cs-blogs { grid-template-columns: minmax(0, 1fr); } .cs-blogs.has-open .cs-list, .cs-blogs .cs-nopane { display: none; } .cs-blogs .cs-back { display: inline-flex; } }
.cs-frame { width: 100%; border: 1px solid var(--cs-line); border-radius: 12px; background: #fff; display: block; }
.cs-err { color: var(--cs-bad); font-size: 13px; margin: 0; }
@media (max-width: 860px) { .cs-split { grid-template-columns: minmax(0, 1fr); } .cs-bar { padding: 8px 16px; } .cs-grid { padding: 16px; } .cs-body { padding: 16px; } }
@media (prefers-reduced-motion: no-preference) { .cs-card, .cs-btn, .cs-filter, .cs-row { transition: background-color .15s ease, border-color .15s ease; } }
`;

export function StatusChip({ stage }) {
  return <span className={`cs-chip ${stage.tone}`}>{stage.label || 'No status'}</span>;
}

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

// Escape closes a dialog; the dialog has a label and keeps focus inside the page's own tab order.
export function Dialog({ title, onClose, children, narrow, actions }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="cs-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`cs-dialog${narrow ? ' narrow' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2>{actions}<button type="button" className="cs-btn quiet" onClick={onClose} aria-label="Close">Close</button></header>
        <div className="cs-body">{children}</div>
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
  return { busy, error, run, clear: () => setError('') };
}

export const ago = (ms) => {
  const m = Math.round((Date.now() - ms) / 60_000);
  return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : `${m} minutes ago`;
};
