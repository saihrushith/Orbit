import React, { useEffect, useRef, useState } from 'react';
import { Filter, X } from 'lucide-react';

// Column filters for a list of sheet rows, working like the column filters of the ATS sheet: a filter button on every column name opens the
// values of that column (pick one or more), and a search box looks in every column. `rows` are arrays of cell values in the order of the header.
const BLANK = '(Blanks)';
export const cellText = (v) => { const s = String(v === null || v === undefined ? '' : v).trim(); return s || BLANK; };

// sel = { [columnIndex]: ['value', ...] }; a column with no values picked is not filtered. `ignore` leaves one column out (to list the values it still offers).
export function applyRowFilters(rows, sel, q = '', ignore = -1) {
  const active = Object.entries(sel || {}).filter(([i, v]) => Number(i) !== ignore && v && v.length).map(([i, v]) => [Number(i), new Set(v)]);
  const needle = String(q || '').trim().toLowerCase();
  if (!active.length && !needle) return rows;
  return rows.filter(r => active.every(([i, set]) => set.has(cellText(r[i]))) && (!needle || r.some(c => String(c ?? '').toLowerCase().includes(needle))));
}

// The values a column offers over the rows the other filters leave, most common first.
export function columnOptions(rows, sel, q, index) {
  const m = new Map();
  for (const r of applyRowFilters(rows, sel, q, index)) { const v = cellText(r[index]); m.set(v, (m.get(v) || 0) + 1); }
  return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export const filterSummary = (header, sel, q) => [
  ...Object.entries(sel || {}).filter(([, v]) => v && v.length).map(([i, v]) => `${header[Number(i)]}: ${v.join(', ')}`),
  ...(String(q || '').trim() ? [`Search: ${String(q).trim()}`] : [])
].join(' | ');

const STYLE = `
.rf-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}
.rf-h{display:inline-flex;align-items:center;gap:4px;white-space:normal}
.rf-btn{display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;color:var(--la-muted);cursor:pointer;padding:2px;border-radius:4px;line-height:0}
.rf-btn:hover{background:var(--la-grid);color:var(--la-ink)}.rf-btn.on{background:var(--la-accent);color:#fff}
.rf-pop{position:fixed;z-index:80;width:260px;background:var(--la-surface);color:var(--la-ink);border:1px solid var(--la-border);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.2);padding:8px;font-weight:400;text-align:left}
.rf-opts{max-height:260px;overflow:auto;margin-top:6px}.rf-opt{display:flex;gap:8px;align-items:center;padding:4px 6px;font-size:13px;border-radius:6px;cursor:pointer}
.rf-opt:hover{background:var(--la-grid)}.rf-opt span.n{margin-left:auto;color:var(--la-muted);font-variant-numeric:tabular-nums}
`;

// The filter button that sits on a column name. `getOptions` is only called while the list is open.
export function HeaderFilter({ label, getOptions, selected, onChange }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef(null);
  const pop = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    const hide = () => setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', hide);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); window.removeEventListener('resize', hide); };
  }, [open]);
  const toggle = () => {
    if (!open && btn.current) { const r = btn.current.getBoundingClientRect(); setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 276)) }); setText(''); }
    setOpen(o => !o);
  };
  const chosen = new Set(selected || []);
  const options = open ? getOptions() : [];
  const shown = options.filter(o => o.value.toLowerCase().includes(text.trim().toLowerCase()));
  const flip = (v) => { const next = new Set(chosen); if (next.has(v)) next.delete(v); else next.add(v); onChange([...next]); };
  return (
    <>
      <button type="button" ref={btn} className={`rf-btn${chosen.size ? ' on' : ''}`} aria-label={`Filter ${label}`} aria-expanded={open} title={chosen.size ? `${label}: ${chosen.size} selected` : `Filter ${label}`} onClick={toggle}><Filter size={12} aria-hidden="true" /></button>
      {open && (
        <div ref={pop} className="rf-pop" role="dialog" aria-label={`${label} filter`} style={{ top: pos.top, left: pos.left }}>
          <input type="search" placeholder={`Search ${String(label).toLowerCase()}`} value={text} onChange={e => setText(e.target.value)} style={{ width: '100%' }} aria-label={`Search ${label}`} />
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" className="la-btn" onClick={() => onChange(shown.map(o => o.value))}>Select shown</button>
            <button type="button" className="la-btn" onClick={() => onChange([])}>Clear</button>
          </div>
          <div className="rf-opts">
            {shown.map(o => (
              <label className="rf-opt" key={o.value}>
                <input type="checkbox" checked={chosen.has(o.value)} onChange={() => flip(o.value)} />
                <span title={o.value}>{o.value.length > 30 ? `${o.value.slice(0, 29)}…` : o.value}</span><span className="n">{o.count}</span>
              </label>
            ))}
            {!shown.length && <p className="la-note" style={{ padding: 6 }}>No values.</p>}
          </div>
        </div>
      )}
    </>
  );
}

// The bar above the lists: the search over every column, Clear, and anything extra (saved filters). The column filters themselves are on the column names.
export default function RowFilters({ sel, onSel, q, onQ, extra }) {
  const count = Object.values(sel || {}).filter(v => v && v.length).length;
  return (
    <>
      <style>{STYLE}</style>
      <div className="rf-bar">
        <input type="search" placeholder="Search the rows" value={q} onChange={e => onQ(e.target.value)} aria-label="Search the rows" style={{ minWidth: 220 }} />
        {(count > 0 || q) && <button type="button" className="la-btn" onClick={() => { onSel({}); onQ(''); }}><X size={14} aria-hidden="true" />Clear filters{count > 0 ? ` (${count})` : ''}</button>}
        {extra}
      </div>
    </>
  );
}
