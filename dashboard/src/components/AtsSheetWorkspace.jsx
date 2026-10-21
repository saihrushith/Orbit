import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowUp, Check, FileSpreadsheet, Filter, LoaderCircle, LogOut, Plus, RefreshCw, Search, TriangleAlert, X
} from 'lucide-react';
import SheetsColumnFilterPopover from './SheetsColumnFilterPopover';
import useIsMobile from '../hooks/useIsMobile';
import {
  applyColumnFilter, cellText, distinctValues, filterRows, isDateColumn, normalizeView, sortRows
} from '../lib/atsGrid';
import { appendAtsRow, getAtsVersion, loadAts, saveAtsView, updateAtsCell } from '../lib/atsClient';

// The ATS Google Sheet as a shared grid. Data lives in the Orbit database (mirrored from the sheet every
// minute); edits and new rows are written to the Google Sheet and the database together by the server.
// Each person's filters, sort and column widths are their own and are saved to their account.

const ROW_H = 32;
const HEADER_H = 36;
const NUM_W = 56;
const OVERSCAN = 12;
const POLL_MS = 15_000;
const NO_COLUMNS = [];

function defaultWidth(column) {
  if (/comment|notes|message/i.test(column)) return 280;
  if (/name|email|position|references/i.test(column)) return 190;
  if (isDateColumn(column)) return 140;
  return 150;
}

const toolbarButton = {
  display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '8px',
  border: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)',
  fontSize: '12.5px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap'
};

export default function AtsSheetWorkspace({ member, onSwitchPortal, onLogout }) {
  const [data, setData] = useState(null); // { pk, columns, rows }
  const [view, setView] = useState({ filters: {}, sort: null, widths: {} });
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);
  const [selected, setSelected] = useState(null); // { rowId, column }
  const [editing, setEditing] = useState(null); // { rowId, column, draft, original }
  const [pending, setPending] = useState(() => new Set());
  const [filterColumn, setFilterColumn] = useState(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [toast, setToast] = useState(null);
  // Like Google Sheets, a row you just edited stays on screen until the filters, sort or search change.
  const [keepVisible, setKeepVisible] = useState(() => new Set());
  const [scroll, setScroll] = useState({ top: 0, height: 600 });

  const scrollRef = useRef(null);
  const versionRef = useRef(null);
  const viewLoadedRef = useRef(false);
  const saveTimerRef = useRef(null);
  const busyRef = useRef(false);
  // The editor can finish twice (Enter, then the blur as it closes); this ref makes the second a no-op.
  const editingRef = useRef(null);
  const viewRef = useRef(view);
  useEffect(() => {
    busyRef.current = Boolean(editing) || pending.size > 0;
    editingRef.current = editing;
    viewRef.current = view;
  }, [editing, pending, view]);

  const showToast = useCallback((kind, text) => {
    setToast({ kind, text, at: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setIsRefreshing(true);
    try {
      const payload = await loadAts();
      const [pk, ...columns] = payload.columns || [];
      setData({ pk, columns, rows: payload.rows || [] });
      versionRef.current = payload.version;
      // The saved view is applied on the first load only; after that, this screen's view wins.
      const isFirstLoad = !viewLoadedRef.current;
      viewLoadedRef.current = true;
      setView(prev => normalizeView(isFirstLoad ? payload.view : prev, columns));
      setLastSynced(new Date());
      setLoadError('');
    } catch (err) {
      if (!quiet) setLoadError(err.message);
    } finally {
      if (!quiet) setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => refresh(), 0);
    return () => clearTimeout(first);
  }, [refresh]);

  // Pick up changes from teammates, workflows and the Google Sheet without disturbing an edit in progress.
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden || busyRef.current || !versionRef.current) return;
      try {
        const version = await getAtsVersion();
        if (version !== versionRef.current && !busyRef.current) await refresh({ quiet: true });
        else setLastSynced(new Date());
      } catch { /* the next poll retries */ }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const updateView = useCallback((next) => {
    setView(next);
    setKeepVisible(new Set());
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveAtsView(next).catch(() => showToast('error', 'Your filters could not be saved to your account. They still apply on this screen.'));
    }, 800);
  }, [showToast]);

  useEffect(() => () => clearTimeout(saveTimerRef.current), []);

  const columns = data?.columns || NO_COLUMNS;
  const pk = data?.pk;
  const widths = useMemo(() => columns.map(c => view.widths[c] || defaultWidth(c)), [columns, view.widths]);
  const offsets = useMemo(() => {
    const out = [];
    let x = NUM_W;
    for (const w of widths) { out.push(x); x += w; }
    return out;
  }, [widths]);
  const totalWidth = NUM_W + widths.reduce((s, w) => s + w, 0);

  const visibleRows = useMemo(() => {
    if (!data) return [];
    const matching = filterRows(data.rows, columns, view, search);
    if (keepVisible.size) {
      const shown = new Set(matching.map(r => Number(r[pk])));
      for (const r of data.rows) if (keepVisible.has(Number(r[pk])) && !shown.has(Number(r[pk]))) matching.push(r);
    }
    return sortRows(matching, view.sort, pk);
  }, [data, columns, view, search, pk, keepVisible]);

  const rowIndexById = useMemo(() => {
    const m = new Map();
    visibleRows.forEach((r, i) => m.set(Number(r[pk]), i));
    return m;
  }, [visibleRows, pk]);

  const hasFilters = Object.keys(view.filters).length > 0 || Boolean(view.sort) || Boolean(search.trim());

  // ---- scrolling / virtualisation ----
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const measure = () => setScroll({ top: el.scrollTop, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);

  const first = Math.max(0, Math.floor(scroll.top / ROW_H) - OVERSCAN);
  const last = Math.min(visibleRows.length, Math.ceil((scroll.top + scroll.height) / ROW_H) + OVERSCAN);

  const scrollCellIntoView = useCallback((rowIndex, colIndex) => {
    const el = scrollRef.current;
    if (!el) return;
    const top = HEADER_H + rowIndex * ROW_H;
    if (top < el.scrollTop + HEADER_H) el.scrollTop = top - HEADER_H;
    else if (top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H - el.clientHeight;
    const left = offsets[colIndex];
    const right = left + widths[colIndex];
    if (left < el.scrollLeft + NUM_W) el.scrollLeft = left - NUM_W;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
  }, [offsets, widths]);

  // ---- editing ----
  const startEdit = useCallback((rowId, column, initialDraft) => {
    const row = data?.rows.find(r => Number(r[pk]) === rowId);
    if (!row) return;
    const original = cellText(row[column]);
    setSelected({ rowId, column });
    setEditing({ rowId, column, original, draft: initialDraft ?? original });
  }, [data, pk]);

  const setCellLocally = useCallback((rowId, column, value) => {
    setData(prev => prev && ({
      ...prev,
      rows: prev.rows.map(r => (Number(r[prev.pk]) === rowId ? { ...r, [column]: value === '' ? null : value } : r))
    }));
  }, []);

  const saveCell = useCallback(async (rowId, column, original, value) => {
    if (value === original) return;
    const key = `${rowId}|${column}`;
    setKeepVisible(prev => new Set(prev).add(rowId));
    setPending(prev => new Set(prev).add(key));
    setCellLocally(rowId, column, value);
    try {
      const { row } = await updateAtsCell(rowId, column, value, original);
      if (row) setData(prev => prev && ({ ...prev, rows: prev.rows.map(r => (Number(r[prev.pk]) === rowId ? row : r)) }));
    } catch (err) {
      setCellLocally(rowId, column, original);
      showToast('error', err.message);
      if (err.conflict || err.status >= 500) refresh({ quiet: true });
    } finally {
      setPending(prev => { const next = new Set(prev); next.delete(key); return next; });
    }
  }, [refresh, setCellLocally, showToast]);

  const moveSelection = useCallback((dRow, dCol) => {
    if (!selected || !visibleRows.length) return;
    const ri = rowIndexById.get(selected.rowId) ?? 0;
    const ci = Math.max(0, columns.indexOf(selected.column));
    const nr = Math.min(visibleRows.length - 1, Math.max(0, ri + dRow));
    const nc = Math.min(columns.length - 1, Math.max(0, ci + dCol));
    setSelected({ rowId: Number(visibleRows[nr][pk]), column: columns[nc] });
    scrollCellIntoView(nr, nc);
  }, [selected, visibleRows, rowIndexById, columns, pk, scrollCellIntoView]);

  const commitEdit = useCallback((move) => {
    const current = editingRef.current;
    if (!current) return;
    editingRef.current = null;
    setEditing(null);
    saveCell(current.rowId, current.column, current.original, current.draft);
    if (move) moveSelection(move[0], move[1]);
    scrollRef.current?.focus({ preventScroll: true });
  }, [saveCell, moveSelection]);

  const cancelEdit = useCallback(() => {
    editingRef.current = null;
    setEditing(null);
    scrollRef.current?.focus({ preventScroll: true });
  }, []);

  const handleGridKeyDown = (e) => {
    if (editing || !selected) return;
    const keys = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (keys[e.key]) { e.preventDefault(); moveSelection(...keys[e.key]); return; }
    if (e.key === 'Tab') { e.preventDefault(); moveSelection(0, e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(selected.rowId, selected.column); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); startEdit(selected.rowId, selected.column, ''); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      const row = data.rows.find(r => Number(r[pk]) === selected.rowId);
      navigator.clipboard?.writeText(cellText(row?.[selected.column])).catch(() => {});
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      startEdit(selected.rowId, selected.column, e.key);
    }
  };

  const handleGridPaste = (e) => {
    if (editing || !selected) return;
    const text = e.clipboardData.getData('text/plain');
    if (/\t/.test(text)) { showToast('error', 'Paste one cell at a time.'); return; }
    e.preventDefault();
    const row = data.rows.find(r => Number(r[pk]) === selected.rowId);
    saveCell(selected.rowId, selected.column, cellText(row?.[selected.column]), text.replace(/\r?\n$/, ''));
  };

  // ---- column resizing ----
  const startResize = (e, column, startWidth) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    let latest = startWidth;
    const onMove = (ev) => {
      latest = Math.min(800, Math.max(48, startWidth + ev.clientX - startX));
      setView(v => ({ ...v, widths: { ...v.widths, [column]: latest } }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      updateView({ ...viewRef.current, widths: { ...viewRef.current.widths, [column]: latest } });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // ---- filter popover ----
  const filterValues = useMemo(() => {
    if (!filterColumn || !data) return [];
    return distinctValues(filterRows(data.rows, columns, view, search, filterColumn), filterColumn);
  }, [filterColumn, data, columns, view, search]);

  if (!data) {
    return (
      <Shell member={member} onSwitchPortal={onSwitchPortal} onLogout={onLogout}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '12px', color: 'var(--wa-text-secondary)', padding: '24px', textAlign: 'center' }}>
          {loadError ? (
            <>
              <TriangleAlert size={28} color="#ef4444" />
              <div style={{ fontSize: '14px', maxWidth: '420px' }}>The ATS sheet could not be loaded. {loadError}</div>
              <button style={toolbarButton} onClick={() => refresh()}><RefreshCw size={14} />Try again</button>
            </>
          ) : (
            <>
              <LoaderCircle size={26} style={{ animation: 'spin 1s linear infinite' }} />
              <div style={{ fontSize: '14px' }}>Loading the ATS sheet…</div>
            </>
          )}
        </div>
      </Shell>
    );
  }

  const editingIndex = editing ? rowIndexById.get(editing.rowId) : undefined;
  const editingCol = editing ? columns.indexOf(editing.column) : -1;

  return (
    <Shell member={member} onSwitchPortal={onSwitchPortal} onLogout={onLogout}>
      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderBottom: '1px solid var(--wa-border)', flexWrap: 'wrap', backgroundColor: 'var(--wa-header-bg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: 'var(--wa-sidebar-bg)', border: '1px solid var(--wa-border)', borderRadius: '8px', padding: '6px 10px', minWidth: '220px', flex: '0 1 320px' }}>
          <Search size={14} color="var(--wa-text-muted)" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setKeepVisible(new Set()); }}
            placeholder="Search all columns"
            aria-label="Search all columns"
            style={{ border: 'none', outline: 'none', background: 'transparent', color: 'var(--wa-text-primary)', fontSize: '13px', width: '100%' }}
          />
          {search && (
            <button onClick={() => { setSearch(''); setKeepVisible(new Set()); }} aria-label="Clear search" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--wa-text-muted)', padding: 0, display: 'flex' }}><X size={13} /></button>
          )}
        </div>
        <span style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', whiteSpace: 'nowrap' }}>
          {visibleRows.length === data.rows.length ? `${data.rows.length} rows` : `${visibleRows.length} of ${data.rows.length} rows`}
        </span>
        {hasFilters && (
          <button style={toolbarButton} onClick={() => { setSearch(''); updateView({ ...view, filters: {}, sort: null }); }}>
            <X size={13} />Clear filters
          </button>
        )}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)', whiteSpace: 'nowrap' }} title="The sheet refreshes automatically">
          {pending.size > 0 ? 'Saving to Google Sheet…' : lastSynced ? `Up to date · ${lastSynced.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
        </span>
        <button style={toolbarButton} onClick={() => refresh()} disabled={isRefreshing} title="Refresh now">
          <RefreshCw size={14} style={isRefreshing ? { animation: 'spin 1s linear infinite' } : undefined} />Refresh
        </button>
        <button style={{ ...toolbarButton, backgroundColor: 'var(--wa-green)', borderColor: 'var(--wa-green)', color: '#ffffff' }} onClick={() => setIsAddOpen(true)}>
          <Plus size={14} />Add row
        </button>
      </div>

      {/* Grid */}
      <div
        ref={scrollRef}
        tabIndex={0}
        role="grid"
        aria-label="ATS sheet"
        aria-rowcount={visibleRows.length}
        onKeyDown={handleGridKeyDown}
        onPaste={handleGridPaste}
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
        style={{ flex: 1, overflow: 'auto', position: 'relative', outline: 'none', backgroundColor: 'var(--wa-sidebar-bg)' }}
      >
        <div style={{ width: totalWidth, height: HEADER_H + visibleRows.length * ROW_H, position: 'relative' }}>
          {/* Header */}
          <div style={{ position: 'sticky', top: 0, zIndex: 3, display: 'flex', height: HEADER_H, width: totalWidth }}>
            <div style={{ position: 'sticky', left: 0, zIndex: 4, width: NUM_W, flexShrink: 0, backgroundColor: 'var(--wa-header-bg)', borderRight: '1px solid var(--wa-border-strong)', borderBottom: '1px solid var(--wa-border-strong)' }} />
            {columns.map((col, ci) => {
              const filtered = Boolean(view.filters[col]);
              const sorted = view.sort?.column === col ? view.sort.direction : null;
              return (
                <div key={col} role="columnheader" style={{ width: widths[ci], flexShrink: 0, position: 'relative', display: 'flex', alignItems: 'center', gap: '4px', padding: '0 6px 0 10px', backgroundColor: filtered || sorted ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)', borderRight: '1px solid var(--wa-border)', borderBottom: '1px solid var(--wa-border-strong)', fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={col}>{col}</span>
                  {sorted === 'asc' && <ArrowUp size={13} color="var(--wa-green)" />}
                  {sorted === 'desc' && <ArrowDown size={13} color="var(--wa-green)" />}
                  <button
                    onClick={() => setFilterColumn(col)}
                    aria-label={`Filter and sort ${col}`}
                    title="Filter and sort"
                    style={{ display: 'flex', padding: '3px', borderRadius: '4px', border: 'none', cursor: 'pointer', backgroundColor: filtered ? 'var(--wa-green)' : 'transparent', color: filtered ? '#ffffff' : 'var(--wa-icon-default)' }}
                  >
                    <Filter size={12} />
                  </button>
                  <div onMouseDown={(e) => startResize(e, col, widths[ci])} style={{ position: 'absolute', right: -3, top: 0, bottom: 0, width: 6, cursor: 'col-resize', zIndex: 2 }} />
                </div>
              );
            })}
          </div>

          {/* Rows (only the ones on screen are drawn) */}
          {visibleRows.slice(first, last).map((row, i) => {
            const index = first + i;
            const rowId = Number(row[pk]);
            const isSelectedRow = selected?.rowId === rowId;
            return (
              <div key={rowId} role="row" style={{ position: 'absolute', top: HEADER_H + index * ROW_H, left: 0, height: ROW_H, width: totalWidth, display: 'flex' }}>
                <div style={{ position: 'sticky', left: 0, zIndex: 2, width: NUM_W, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', color: 'var(--wa-text-muted)', backgroundColor: isSelectedRow ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)', borderRight: '1px solid var(--wa-border-strong)', borderBottom: '1px solid var(--wa-border)' }} title={`Sheet row ${rowId}`}>
                  {rowId}
                </div>
                {columns.map((col, ci) => {
                  const text = cellText(row[col]);
                  const isSel = isSelectedRow && selected.column === col;
                  const isPending = pending.has(`${rowId}|${col}`);
                  return (
                    <div
                      key={col}
                      role="gridcell"
                      aria-selected={isSel}
                      onMouseDown={() => setSelected({ rowId, column: col })}
                      onDoubleClick={() => startEdit(rowId, col)}
                      title={text.length > 30 ? text : undefined}
                      style={{
                        width: widths[ci], flexShrink: 0, padding: '0 8px', lineHeight: `${ROW_H - 1}px`, fontSize: '12.5px',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'cell',
                        color: 'var(--wa-text-primary)', opacity: isPending ? 0.55 : 1,
                        borderRight: '1px solid var(--wa-border)', borderBottom: '1px solid var(--wa-border)',
                        boxShadow: isSel ? 'inset 0 0 0 2px var(--wa-green)' : 'none',
                        backgroundColor: isSel ? 'var(--wa-active-bg)' : 'transparent'
                      }}
                    >
                      {text}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* In-cell editor */}
          {editing && editingIndex !== undefined && editingCol >= 0 && (
            <CellEditor
              key={`${editing.rowId}|${editing.column}`}
              top={HEADER_H + editingIndex * ROW_H}
              left={offsets[editingCol]}
              width={Math.max(widths[editingCol], 260)}
              value={editing.draft}
              onChange={(draft) => setEditing(ed => ed && { ...ed, draft })}
              onCommit={commitEdit}
              onCancel={cancelEdit}
            />
          )}
        </div>

        {visibleRows.length === 0 && (
          <div style={{ position: 'sticky', left: 0, padding: '40px 20px', textAlign: 'center', color: 'var(--wa-text-secondary)', fontSize: '13.5px' }}>
            No rows match your filters.{' '}
            <button style={{ ...toolbarButton, display: 'inline-flex', marginLeft: '6px' }} onClick={() => { setSearch(''); updateView({ ...view, filters: {}, sort: null }); }}>Clear filters</button>
          </div>
        )}
      </div>

      {filterColumn && (
        <SheetsColumnFilterPopover
          isOpen
          columnKey={filterColumn}
          columnTitle={filterColumn}
          allValues={filterValues}
          selectedValues={view.filters[filterColumn] ? new Set(view.filters[filterColumn]) : null}
          currentSort={view.sort?.column === filterColumn ? view.sort.direction : null}
          isDateColumn={isDateColumn(filterColumn)}
          onApply={(selectedSet, sortDir) => updateView(applyColumnFilter(view, filterColumn, selectedSet, sortDir))}
          onClose={() => setFilterColumn(null)}
        />
      )}

      {isAddOpen && (
        <AddRowPanel
          columns={columns}
          onClose={() => setIsAddOpen(false)}
          onAdded={(row) => {
            setIsAddOpen(false);
            showToast('success', `Added to the Google Sheet as row ${row?.[pk] ?? ''}.`);
            refresh({ quiet: true });
          }}
        />
      )}

      {toast && (
        <div role="status" style={{ position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)', zIndex: 10000, maxWidth: 'min(560px, calc(100vw - 32px))', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderRadius: '10px', backgroundColor: toast.kind === 'error' ? '#7f1d1d' : '#065f46', color: '#ffffff', fontSize: '13px', boxShadow: '0 10px 30px rgba(0,0,0,0.3)' }}>
          {toast.kind === 'error' ? <TriangleAlert size={16} /> : <Check size={16} />}
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex', padding: 0 }}><X size={14} /></button>
        </div>
      )}
    </Shell>
  );
}

function Shell({ member, onSwitchPortal, onLogout, children }) {
  const isMobile = useIsMobile();
  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', backgroundColor: 'var(--wa-app-bg)' }}>
      <style>{'@keyframes spin { to { transform: rotate(360deg); } }'}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)' }}>
        <button style={toolbarButton} onClick={onSwitchPortal} title="Back to portals"><ArrowLeft size={14} />Portals</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
          <FileSpreadsheet size={20} color="var(--wa-green)" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>ATS</div>
            {!isMobile && <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Synced with the ATS Google Sheet</div>}
          </div>
        </div>
        {member?.name && !isMobile && <span style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', whiteSpace: 'nowrap' }}>{member.name}</span>}
        <button style={toolbarButton} onClick={onLogout} aria-label="Sign out" title="Sign out"><LogOut size={14} />{!isMobile && 'Sign out'}</button>
      </div>
      {children}
    </div>
  );
}

function CellEditor({ top, left, width, value, onChange, onCommit, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(ROW_H, el.scrollHeight))}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => onCommit()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
        else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) { e.preventDefault(); onCommit([1, 0]); }
        else if (e.key === 'Tab') { e.preventDefault(); onCommit([0, e.shiftKey ? -1 : 1]); }
      }}
      aria-label="Edit cell"
      style={{
        position: 'absolute', top, left, width, zIndex: 5, resize: 'none', boxSizing: 'border-box',
        padding: '6px 8px', fontSize: '12.5px', lineHeight: '18px', fontFamily: 'inherit',
        color: 'var(--wa-text-primary)', backgroundColor: 'var(--wa-sidebar-bg)',
        border: '2px solid var(--wa-green)', borderRadius: '2px', outline: 'none', boxShadow: '0 6px 18px rgba(0,0,0,0.18)'
      }}
    />
  );
}

function AddRowPanel({ columns, onClose, onAdded }) {
  const [values, setValues] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const hasValue = Object.values(values).some(v => v.trim());

  const submit = async (e) => {
    e.preventDefault();
    if (!hasValue || isSaving) return;
    setIsSaving(true);
    setError('');
    try {
      const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''));
      const { row } = await appendAtsRow(filled);
      onAdded(row);
    } catch (err) {
      setError(err.message);
      setIsSaving(false);
    }
  };

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget && !isSaving) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 9000, backgroundColor: 'rgba(0,0,0,0.3)', display: 'flex', justifyContent: 'flex-end' }}>
      <form onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape' && !isSaving) onClose(); }} style={{ width: 'min(440px, 100vw)', height: '100%', backgroundColor: 'var(--wa-sidebar-bg)', borderLeft: '1px solid var(--wa-border)', display: 'flex', flexDirection: 'column', animation: 'slideInRight 0.2s ease' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid var(--wa-border)' }}>
          <div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>Add a row</div>
            <div style={{ fontSize: '12px', color: 'var(--wa-text-muted)' }}>Added to the bottom of the ATS Google Sheet</div>
          </div>
          <button type="button" onClick={onClose} disabled={isSaving} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--wa-text-muted)', display: 'flex' }}><X size={18} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {columns.map((col, i) => {
            const long = /comment|notes|message/i.test(col);
            const common = {
              id: `ats-add-${i}`,
              value: values[col] || '',
              onChange: (e) => setValues(v => ({ ...v, [col]: e.target.value })),
              autoFocus: i === 0,
              style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--input-border, var(--wa-border))', backgroundColor: 'var(--input-bg, var(--wa-header-bg))', color: 'var(--wa-text-primary)', fontSize: '13px', fontFamily: 'inherit', resize: 'vertical' }
            };
            return (
              <label key={col} htmlFor={common.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                {col}
                {long ? <textarea rows={3} {...common} /> : <input type="text" {...common} placeholder={isDateColumn(col) ? 'dd/mm/yyyy' : undefined} />}
              </label>
            );
          })}
        </div>
        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--wa-border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {error && <div role="alert" style={{ fontSize: '12.5px', color: '#ef4444' }}>{error}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button type="button" style={toolbarButton} onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" disabled={!hasValue || isSaving} style={{ ...toolbarButton, backgroundColor: 'var(--wa-green)', borderColor: 'var(--wa-green)', color: '#ffffff', opacity: !hasValue || isSaving ? 0.6 : 1, cursor: !hasValue || isSaving ? 'not-allowed' : 'pointer' }}>
              {isSaving ? <LoaderCircle size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Plus size={14} />}
              {isSaving ? 'Adding…' : 'Add to sheet'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
