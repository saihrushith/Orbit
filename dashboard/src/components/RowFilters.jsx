import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Filter, X } from 'lucide-react';

// Column filters for a list of sheet rows, working like the column filters of the ATS sheet: pick one or more values per column, and a
// search box looks in every column. `rows` are arrays of cell values in the order of `header`.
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
.rf-panel{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px;padding:10px;border:1px solid var(--la-border);border-radius:10px;background:var(--la-surface)}
.rf-ms{position:relative}.rf-ms .la-btn{max-width:210px}.rf-ms .la-btn b{background:var(--la-accent);color:#fff;border-radius:10px;padding:0 6px;font-size:11px}
.rf-pop{position:absolute;z-index:6;top:calc(100% + 4px);left:0;min-width:240px;max-width:320px;background:var(--la-surface);border:1px solid var(--la-border);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:8px}
.rf-opts{max-height:260px;overflow:auto;margin-top:6px}.rf-opt{display:flex;gap:8px;align-items:center;padding:4px 6px;font-size:13px;border-radius:6px;cursor:pointer}
.rf-opt:hover{background:var(--la-grid)}.rf-opt span.n{margin-left:auto;color:var(--la-muted);font-variant-numeric:tabular-nums}
`;

function ColumnSelect({ label, options, selected, onChange }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const chosen = new Set(selected || []);
  const shown = options.filter(o => o.value.toLowerCase().includes(text.trim().toLowerCase()));
  const toggle = (v) => { const next = new Set(chosen); if (next.has(v)) next.delete(v); else next.add(v); onChange([...next]); };
  return (
    <div className="rf-ms" ref={box}>
      <button type="button" className="la-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>{label}{chosen.size > 0 && <b>{chosen.size}</b>}<ChevronDown size={13} aria-hidden="true" /></button>
      {open && (
        <div className="rf-pop" role="dialog" aria-label={`${label} filter`}>
          <input type="search" placeholder={`Search ${label.toLowerCase()}`} value={text} onChange={e => setText(e.target.value)} style={{ width: '100%' }} aria-label={`Search ${label}`} />
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" className="la-btn" onClick={() => onChange(shown.map(o => o.value))}>Select shown</button>
            <button type="button" className="la-btn" onClick={() => onChange([])}>Clear</button>
          </div>
          <div className="rf-opts">
            {shown.map(o => (
              <label className="rf-opt" key={o.value}>
                <input type="checkbox" checked={chosen.has(o.value)} onChange={() => toggle(o.value)} />
                <span title={o.value}>{o.value.length > 34 ? `${o.value.slice(0, 33)}…` : o.value}</span><span className="n">{o.count}</span>
              </label>
            ))}
            {!shown.length && <p className="la-note" style={{ padding: 6 }}>No values.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function RowFilters({ header, rows, sel, onSel, q, onQ, extra }) {
  const [open, setOpen] = useState(false);
  const count = Object.values(sel || {}).filter(v => v && v.length).length;
  return (
    <>
      <style>{STYLE}</style>
      <div className="rf-bar">
        <input type="search" placeholder="Search the rows" value={q} onChange={e => onQ(e.target.value)} aria-label="Search the rows" style={{ minWidth: 220 }} />
        <button type="button" className="la-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}><Filter size={14} aria-hidden="true" />Column filters{count > 0 ? ` (${count})` : ''}</button>
        {(count > 0 || q) && <button type="button" className="la-btn" onClick={() => { onSel({}); onQ(''); }}><X size={14} aria-hidden="true" />Clear filters</button>}
        {extra}
      </div>
      {open && (
        <div className="rf-panel" role="group" aria-label="Column filters">
          {header.map((h, i) => (
            <ColumnSelect key={`${h}-${i}`} label={String(h)} options={columnOptions(rows, sel, q, i)} selected={sel?.[i]} onChange={(v) => onSel({ ...sel, [i]: v })} />
          ))}
        </div>
      )}
    </>
  );
}
