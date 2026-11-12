import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark, Check, Trash2 } from 'lucide-react';
import { listSavedFilters, removeSavedFilter, saveSavedFilter } from '../lib/atsClient.js';

// "Saved filters" dropdown for any screen with filters. Each person keeps their own list per `scope` (a short fixed name for the screen).
//   value    the screen's current filters, any plain JSON object (saved as it is)
//   onApply  called with a saved value when a filter is picked; the screen puts it back into its own state
//   canSave  false while nothing is filtered (there is nothing to save)
const box = 'var(--wa-border, var(--la-border, rgba(128,128,128,.35)))';
const surface = 'var(--wa-sidebar-bg, var(--la-surface, #fff))';
const ink = 'var(--wa-text-primary, var(--la-ink, #111))';
const muted = 'var(--wa-text-muted, var(--la-muted, #777))';
const button = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 8, border: `1px solid ${box}`, background: surface, color: ink, fontSize: '12.5px', cursor: 'pointer', fontFamily: 'inherit' };
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default function SavedFilters({ scope, value, onApply, canSave = true }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null); // null until loaded: [{ name, value }]
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef(null);

  const load = useCallback(async () => {
    try { setItems(await listSavedFilters(scope)); setError(''); } catch (e) { setError(e.message || 'Could not load saved filters'); setItems([]); }
  }, [scope]);

  useEffect(() => { if (open && items === null) load(); }, [open, items, load]);
  useEffect(() => { setItems(null); }, [scope]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const save = async (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    try { await saveSavedFilter(scope, n, value); setName(''); await load(); } catch (err) { setError(err.message || 'Could not save this filter'); }
    setBusy(false);
  };
  const remove = async (n) => {
    setBusy(true);
    try { await removeSavedFilter(scope, n); await load(); } catch (err) { setError(err.message || 'Could not delete this filter'); }
    setBusy(false);
  };

  return (
    <div ref={root} style={{ position: 'relative', display: 'inline-block' }}>
      <button type="button" style={button} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(o => !o)}><Bookmark size={14} aria-hidden="true" />Saved filters</button>
      {open && (
        <div role="dialog" aria-label="Saved filters" style={{ position: 'absolute', zIndex: 60, top: 'calc(100% + 6px)', left: 0, width: 280, maxWidth: '90vw', padding: 10, borderRadius: 10, border: `1px solid ${box}`, background: surface, color: ink, boxShadow: '0 8px 24px rgba(0,0,0,.18)', fontSize: '12.5px' }}>
          {items === null && <div style={{ color: muted }}>Loading…</div>}
          {items && !items.length && <div style={{ color: muted, marginBottom: 8 }}>Nothing saved yet. Set your filters, name them below and save.</div>}
          {items && items.length > 0 && (
            <ul style={{ listStyle: 'none', margin: '0 0 8px', padding: 0, maxHeight: 220, overflow: 'auto' }}>
              {items.map(it => (
                <li key={it.name} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" onClick={() => { onApply(it.value); setOpen(false); }} style={{ ...button, flex: 1, justifyContent: 'flex-start', border: 'none', background: 'transparent', textAlign: 'left', padding: '6px 4px' }}>
                    {sameValue(it.value, value) ? <Check size={14} aria-hidden="true" /> : <span style={{ width: 14 }} />}<span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</span>
                  </button>
                  <button type="button" aria-label={`Delete saved filter ${it.name}`} title="Delete" disabled={busy} onClick={() => remove(it.name)} style={{ ...button, border: 'none', background: 'transparent', padding: 4, color: muted }}><Trash2 size={14} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={save} style={{ display: 'flex', gap: 6 }}>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={canSave ? 'Name this filter' : 'Set a filter first'} aria-label="Name for the saved filter" disabled={!canSave}
              style={{ ...button, flex: 1, minWidth: 0, cursor: 'text' }} />
            <button type="submit" disabled={!canSave || !name.trim() || busy} style={{ ...button, opacity: !canSave || !name.trim() || busy ? 0.5 : 1 }}>Save</button>
          </form>
          {canSave && <div style={{ color: muted, marginTop: 6 }}>Saving an existing name replaces it. Only you see your filters.</div>}
          {error && <div role="alert" style={{ color: '#d33', marginTop: 6 }}>{error}</div>}
        </div>
      )}
    </div>
  );
}
