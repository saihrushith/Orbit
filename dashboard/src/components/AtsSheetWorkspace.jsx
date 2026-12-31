import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowUp, BarChart3, Check, Copy, Download, FileSpreadsheet, Filter, LoaderCircle, LogOut, Pin, Plus, RefreshCw, Search, Trash2, TriangleAlert, X
} from 'lucide-react';
import SheetsColumnFilterPopover from './SheetsColumnFilterPopover';
import useIsMobile from '../hooks/useIsMobile';
import {
  applyColumnFilter, buildPastedRows, cellText, defaultMapping, detectHeaderRow, distinctValues, filterRows, isDateColumn,
  normalizeView, parseClipboardTable, sortRows, toClipboardTable
} from '../lib/atsGrid';
import { toCsv, todayInIst } from '../lib/leadAnalytics';
import { ATS_SCOPES, prepareScopedRows } from '../lib/atsScope';
import { appendAtsRows, deleteAtsRows, getAtsVersion, getCopyStatus, getLeadActivity, listSheets, loadAts, logPhoneCopy, saveAtsView, updateAtsCell } from '../lib/atsClient';
import SavedFilters from './SavedFilters';
import { canAddAtsRows, isCustom, isDbOnlySheet } from '../lib/portalAccess';
import { activityTipText, copyTipText, isPhoneColumn } from '../lib/phoneCopy';
import { cellSelected, colTouched, copyBlock, isWholeRows, jumpTarget, makeRange, pasteTargets, rowTouched, selectedCells, wholeRowIndexes } from '../lib/gridSelection';

// The Google Sheets (ATS pinned first, Reports never listed) as shared grids. Data lives in the Orbit database,
// mirrored from each sheet; edits and new rows are written to the Google Sheet and the database together by
// the server. Each person's filters, sort and column widths are their own, per sheet, saved to their account.

const ROW_H = 32;
const HEADER_H = 36;
const NUM_W = 56;
const OVERSCAN = 12;
const POLL_MS = 10_000;
// Google Sheets' selection colours.
const SEL_BLUE = '#1a73e8';
const SEL_FILL = 'rgba(26, 115, 232, 0.14)';
const SEL_HEADER = 'rgba(26, 115, 232, 0.22)';
// Headers and row numbers stay on an opaque background; the selection tint is a layer on top, so rows scrolling under them never show through.
const SEL_HEADER_TINT = `linear-gradient(${SEL_HEADER}, ${SEL_HEADER})`;
// The mirror checks the ATS Google Sheet every 20 seconds and each other sheet about every 7 minutes;
// longer than this without a check means it stopped.
const staleAfterMs = (sheet) => (sheet === 'ats' ? 2 * 60_000 : 20 * 60_000);
const PINNED_SHEET = 'ats';
const DatabasePanel = lazy(() => import("./DatabasePanel"));
const AtsAnalytics = lazy(() => import('./AtsAnalytics'));
const SalesBoard = lazy(() => import('./SalesBoard'));
const MetaAdsReport = lazy(() => import('./MetaAdsReport'));
const CallTracking = lazy(() => import('./CallTracking'));
const LAST_SHEET_KEY = 'orbit_last_sheet';

function rememberedSheet() {
  try { return localStorage.getItem(LAST_SHEET_KEY) || PINNED_SHEET; } catch { return PINNED_SHEET; }
}

// How long ago the mirror last confirmed this data matches the Google Sheet, using the server's clock.
function readSheetSync(payload) {
  const checked = Date.parse(payload.sheet_checked_at);
  const server = Date.parse(payload.server_time);
  return { lagMs: Number.isNaN(checked) || Number.isNaN(server) ? null : Math.max(0, server - checked), at: Date.now() };
}

// e.g. "Added 248 rows to ATS (2 matched existing candidates and filled them in). They appear in the Google Sheet within a minute."
export function addedMessage({ added, merged = 0, firstRow, lastRow }, sheetLabel) {
  const rows = (n) => (n === 1 ? '1 row' : `${n} rows`);
  if (firstRow) {
    return added === 1 ? `Added to the ${sheetLabel} Google Sheet as row ${firstRow}.` : `Added ${added} rows to the ${sheetLabel} Google Sheet (rows ${firstRow}–${lastRow}).`;
  }
  const parts = [];
  if (added) parts.push(`Added ${rows(added)} to ${sheetLabel}`);
  if (merged) parts.push(`${added ? '' : `Nothing new for ${sheetLabel}: `}${rows(merged)} matched existing records and ${merged === 1 ? 'was' : 'were'} filled in instead of duplicated`);
  return parts.join('; ') + '. Changes appear in the Google Sheet within a minute.';
}

function formatAge(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}
const NO_COLUMNS = [];
const NO_SHEETS = [];

// The allowed sheets the service lists, plus the sectors added from the dashboard ([{ table_name, label }]).
const shownSheets = (res, allowed, extra) => [
  ...(res.tables || []).filter(t => allowed.includes(t.table_name) && !extra.some(e => e.table_name === t.table_name)),
  ...extra
];
// Without the service's list: every allowed sheet by a readable name (no row counts), sectors with their own names.
const fallbackSheets = (allowed, extra) => [
  ...allowed.filter(t => !extra.some(e => e.table_name === t)).map(t => ({
    table_name: t,
    label: t === PINNED_SHEET ? 'ATS' : t.replace(/^(sl|email|el_[ms])_/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  })),
  ...extra
];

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

// allowedTables: the sheets this screen shows (the WhatsApp dashboard shows ATS only; the email dashboard shows its contacts sheet).
// scope: 'marketing' | 'migration' shows only that dashboard's ATS rows (by Reference) and its own analytics; none shows every row.
// addableTables: sheets where this person may paste new rows even without being an admin (an email dashboard's contact lists).
export default function AtsSheetWorkspace({ member, onSwitchPortal, onLogout, allowedTables = [PINNED_SHEET], embedded = false, scope, addableTables = [], initialSheet, outreach, extraSheets = NO_SHEETS, dataSource }) {
  const [sheet, setSheet] = useState(() => { const last = initialSheet || (!dataSource && rememberedSheet()); return allowedTables.includes(last) ? last : allowedTables[0]; }); // table name of the open sheet
  const [loadedSheets, setSheets] = useState([]); // [{ table_name, label, row_count }]
  const sheets = dataSource ? extraSheets : loadedSheets;
  const [analyticsOpen, setAnalyticsOpen] = useState(false); // the Analytics tab is open instead of a sheet
  const [salesOpen, setSalesOpen] = useState(false); // the admin-only Sales analytics tab is open instead of a sheet
  const [reportOpen, setReportOpen] = useState(false); // which performance report tab is open instead of a sheet: 'marketing', 'migration', 'calls' (admins) or false
  const [data, setData] = useState(null); // { pk, columns, rows } of the open sheet
  const [view, setView] = useState({ filters: {}, sort: null, widths: {} });
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sheetSync, setSheetSync] = useState(null); // { lagMs, at } from readSheetSync
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState(null); // the active cell { rowId, column }
  const [focus, setFocus] = useState(null); // the other corner of a selected range, or null for one cell
  const draggingRef = useRef(false);
  const dragKindRef = useRef('cell'); // what a drag is selecting: 'cell' blocks, 'row' numbers or 'col' letters
  const [extra, setExtra] = useState([]); // the earlier blocks of a Ctrl / Cmd selection: [{ a: cell, b: cell }]; the newest is selected + focus
  const [editing, setEditing] = useState(null); // { rowId, column, draft, original }
  const [pending, setPending] = useState(() => new Set());
  const [filterColumn, setFilterColumn] = useState(null);
  const [addPanel, setAddPanel] = useState(null); // null = closed; { paste } = open, optionally with pasted text
  const [toast, setToast] = useState(null);
  // Like Google Sheets, a row you just edited stays on screen until the filters, sort or search change.
  const [keepVisible, setKeepVisible] = useState(() => new Set());
  const [scroll, setScroll] = useState({ top: 0, height: 600 });
  // Admin only: who copied each row's phone number and how long the Latest Comments took afterwards ({ [rowId]: { by, at, commentAt } }).
  const isAdmin = member?.role === 'admin';
  const readOnly = Boolean(member?.recruiterDemo);
  const limited = isCustom(member); // a custom login: its own leads only, no reports and no deleting
  const canAdd = !readOnly && (isAdmin || addableTables.includes(sheet) || (sheet === PINNED_SHEET && canAddAtsRows(member)));
  const [copyInfo, setCopyInfo] = useState({});
  const [copyLoaded, setCopyLoaded] = useState(false); // until the first answer arrives the hover note must not claim "Not copied"
  const tipPos = useRef({ x: 0, y: 0 });
  const tipRef = useRef(null);
  const [activity, setActivity] = useState({}); // { [rowId]: { at, data } } who updated each hovered lead last (data: { by, what, at } | null)
  const [rowTip, setRowTip] = useState(null); // the row id an admin is hovering (the note itself follows the pointer through tipRef)
  const hasPhoneColumn = Boolean(data?.columns?.some(isPhoneColumn));
  const tipsOn = isAdmin && hasPhoneColumn;

  const scrollRef = useRef(null);
  const versionRef = useRef(null);
  const viewLoadedRef = useRef(false);
  const saveTimerRef = useRef(null);
  const busyRef = useRef(false);
  const sheetSavingRef = useRef(false);
  // The editor can finish twice (Enter, then the blur as it closes); this ref makes the second a no-op.
  const editingRef = useRef(null);
  const viewRef = useRef(view);
  useEffect(() => {
    busyRef.current = Boolean(editing) || pending.size > 0 || Boolean(filterColumn);
    editingRef.current = editing;
    viewRef.current = view;
  }, [editing, pending, view, filterColumn]);

  const showToast = useCallback((kind, text) => {
    setToast({ kind, text, at: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // The open sheet for async work (a load or poll that returns after the person switched sheets is ignored).
  // Set in openSheet, the only place the sheet changes.
  const sheetRef = useRef(sheet);

  const refresh = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setIsRefreshing(true);
    try {
      const payload = await (dataSource ? dataSource.load(sheet) : loadAts(sheet, scope));
      if (sheetRef.current !== sheet) return; // the person opened another sheet meanwhile
      const [pk, ...columns] = payload.columns || [];
      setData({ pk, columns, rows: payload.rows || [] });
      versionRef.current = payload.version;
      // The saved view is applied on the first load only; after that, this screen's view wins.
      const isFirstLoad = !viewLoadedRef.current;
      viewLoadedRef.current = true;
      setView(prev => normalizeView(isFirstLoad ? payload.view : prev, columns));
      setSheetSync(readSheetSync(payload));
      setLoadError('');
    } catch (err) {
      if (!quiet && sheetRef.current === sheet) setLoadError(err.message);
    } finally {
      if (!quiet) setIsRefreshing(false);
    }
  }, [sheet, scope, dataSource]);

  // The tab list. A slow or failed answer used to leave no tabs at all (the sectors vanished "sometimes"):
  // now it is asked up to 3 times, and if it still fails the tabs are shown without row counts.
  useEffect(() => {
    if (dataSource) return;
    let off = false;
    const attempt = (n) => listSheets(outreach)
      .then(res => { if (!off) setSheets(shownSheets(res, allowedTables, extraSheets)); })
      .catch(() => {
        if (off) return;
        if (n < 3) { setTimeout(() => attempt(n + 1), 1500 * n); return; }
        setSheets(fallbackSheets(allowedTables, extraSheets));
      });
    attempt(1);
    return () => { off = true; };
  }, []);

  // Opening another sheet starts it fresh: its own data, saved view and selection.
  const openSheet = useCallback((next) => {
    if (next === sheetRef.current || sheetSavingRef.current) return;
    try { if (!dataSource) localStorage.setItem(LAST_SHEET_KEY, next); } catch { /* remembering is optional */ }
    sheetRef.current = next;
    viewLoadedRef.current = false;
    versionRef.current = null;
    setData(null);
    setLoadError('');
    setSheetSync(null);
    setSelected(null);
    setExtra([]);
    setEditing(null);
    setFilterColumn(null);
    setAddPanel(null);
    setSearch('');
    setKeepVisible(new Set());
    setView({ filters: {}, sort: null, widths: {} });
    setSheet(next);
  }, [dataSource]);

  useEffect(() => {
    const first = setTimeout(() => refresh(), 0);
    return () => clearTimeout(first);
  }, [refresh]);

  // Pick up changes from teammates, workflows and the Google Sheet without disturbing an edit in progress.
  useEffect(() => {
    let disposed = false;
    let polling = false;
    const id = setInterval(async () => {
      if (dataSource || polling || document.hidden || busyRef.current || !versionRef.current) return;
      polling = true;
      try {
        const status = await getAtsVersion(sheet);
        if (disposed || sheetRef.current !== sheet) return;
        setSheetSync(readSheetSync(status));
        if (status.version !== versionRef.current && !busyRef.current) await refresh({ quiet: true });
      } catch { /* the next poll retries */ }
      finally { polling = false; }
    }, POLL_MS);
    return () => {
      disposed = true;
      clearInterval(id);
    };
  }, [refresh, sheet, dataSource]);

  // Admins: refresh the copy tracking now and every 15 seconds. Nobody else ever asks for it.
  useEffect(() => {
    if (!isAdmin || !hasPhoneColumn) return undefined;
    let cancelled = false;
    const load = () => getCopyStatus(sheet).then(res => { if (!cancelled && sheetRef.current === sheet) { setCopyInfo(res.rows || {}); setCopyLoaded(true); } }).catch(() => { /* the next try updates it */ });
    setCopyInfo({});
    setCopyLoaded(false);
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [isAdmin, hasPhoneColumn, sheet]);

  // Copies a phone number and records it (the click never selects or edits the cell).
  const copyPhone = useCallback((rowId, text, column) => {
    const value = String(text || '').trim();
    if (!value) return;
    setSelected({ rowId, column });
    setFocus(null);
    scrollRef.current?.focus({ preventScroll: true });
    const failed = () => showToast('error', 'Could not copy. Select the number and press Ctrl+C.');
    if (!navigator.clipboard?.writeText) { failed(); return; }
    navigator.clipboard.writeText(value).then(() => {
      showToast('success', `Copied ${value}`);
      logPhoneCopy(sheet, rowId, value).catch(() => { /* the copy itself worked; tracking is best effort */ });
      if (isAdmin) setCopyInfo(prev => ({ ...prev, [String(rowId)]: { by: member?.name || member?.email || 'You', at: new Date().toISOString(), commentAt: null } }));
    }, failed);
  }, [sheet, isAdmin, member, showToast]);

  // Hovering a row asks who updated that lead last (cached for 30 seconds so moving over rows stays cheap).
  useEffect(() => {
    if (!tipsOn || !rowTip) return undefined;
    const known = activity[rowTip];
    if (known && Date.now() - known.at < 30_000) return undefined;
    let live = true;
    getLeadActivity(sheet, rowTip).then(res => { if (live) setActivity(prev => ({ ...prev, [rowTip]: { at: Date.now(), data: res.activity || null } })); })
      .catch(() => { /* the note keeps saying it is checking */ });
    return () => { live = false; };
  }, [tipsOn, rowTip, sheet]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps the "checked … ago" label current between polls.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  const sheetAge = sheetSync?.lagMs == null ? null : sheetSync.lagMs + Math.max(0, now - sheetSync.at);
  const dbOnly = Boolean(dataSource) || isDbOnlySheet(sheet);   // no Google Sheet behind it, so nothing to wait for
  const sheetStale = !readOnly && !dbOnly && Boolean(sheetSync) && (sheetAge === null || sheetAge > staleAfterMs(sheet));
  const sheetLabel = sheets.find(s => s.table_name === sheet)?.label || (sheet === PINNED_SHEET ? 'ATS' : sheet);

  const updateView = useCallback((next) => {
    setView(next);
    setKeepVisible(new Set());
    if (dataSource) return;
    clearTimeout(saveTimerRef.current);
    const savedFor = sheetRef.current;
    saveTimerRef.current = setTimeout(() => {
      saveAtsView(savedFor, next).catch(() => showToast('error', 'Your filters could not be saved to your account. They still apply on this screen.'));
    }, 800);
  }, [showToast, dataSource]);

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
    // Searching or filtering with no chosen sort lists the rows by date (oldest first), not in the sheet's row order.
    const byDate = !view.sort && (search.trim() || Object.keys(view.filters).length) ? columns.find(isDateColumn) : null;
    return sortRows(matching, byDate ? { column: byDate, direction: 'asc' } : view.sort, pk);
  }, [data, columns, view, search, pk, keepVisible]);

  const rowIndexById = useMemo(() => {
    const m = new Map();
    visibleRows.forEach((r, i) => m.set(Number(r[pk]), i));
    return m;
  }, [visibleRows, pk]);

  // The block of cells selected, as visible row / column positions (one cell when nothing is dragged).
  const range = useMemo(() => {
    if (!selected) return null;
    const end = focus || selected;
    const r1 = rowIndexById.get(selected.rowId), r2 = rowIndexById.get(end.rowId);
    const c1 = columns.indexOf(selected.column), c2 = columns.indexOf(end.column);
    if (r1 === undefined || r2 === undefined || c1 < 0 || c2 < 0) return null;
    return { r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) };
  }, [selected, focus, rowIndexById, columns]);
  const multiCell = Boolean(range && (range.r1 !== range.r2 || range.c1 !== range.c2));
  // Every selected block: the earlier Ctrl / Cmd blocks and the current one.
  const ranges = useMemo(() => {
    const earlier = extra.map((x) => {
      const r1 = rowIndexById.get(x.a.rowId), r2 = rowIndexById.get(x.b.rowId), c1 = columns.indexOf(x.a.column), c2 = columns.indexOf(x.b.column);
      return r1 === undefined || r2 === undefined || c1 < 0 || c2 < 0 ? null : makeRange(r1, c1, r2, c2);
    }).filter(Boolean);
    return range ? [...earlier, range] : earlier;
  }, [extra, range, rowIndexById, columns]);
  const manyRanges = ranges.length > 1;

  // The row number shown on the left. Rows arrive in sheet order (by id), and row 1 of the sheet is the header.
  // The id itself is not a sheet row: it keeps counting up when the sync rebuilds a table.
  const sheetRowById = useMemo(() => {
    const m = new Map();
    (data?.rows || []).forEach((r, i) => m.set(Number(r[pk]), i + 2));
    return m;
  }, [data, pk]);

  const hasFilters = Object.keys(view.filters).length > 0 || Boolean(view.sort) || Boolean(search.trim());

  // Downloads exactly what the grid shows now: the rows left by the search, filters and sort, in the column order on screen.
  const downloadCsv = () => {
    const csv = toCsv(columns, visibleRows.map(r => columns.map(c => cellText(r[c]))));
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheetLabel.replace(/[^w-]+/g, '_')}-${todayInIst()}${hasFilters ? '-filtered' : ''}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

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
    if (readOnly || sheetSavingRef.current) return;
    if (dataSource && !dataSource.editable(column)) { showToast('error', column + ' is read-only.'); return; }
    const row = data?.rows.find(r => Number(r[pk]) === rowId);
    if (!row) return;
    const original = cellText(row[column]);
    setExtra([]);
    setSelected({ rowId, column });
    setEditing({ rowId, column, original, draft: initialDraft ?? original });
  }, [data, pk, readOnly, dataSource, showToast]);

  const setCellLocally = useCallback((rowId, column, value) => {
    setData(prev => prev && ({
      ...prev,
      rows: prev.rows.map(r => (Number(r[prev.pk]) === rowId ? { ...r, [column]: value === '' ? null : value } : r))
    }));
  }, []);

  const saveSheetCells = useCallback(async (changes) => {
    if (!changes.length || sheetSavingRef.current) return;
    const activeSheet = sheetRef.current;
    sheetSavingRef.current = true;
    setPending(new Set(['sheet']));
    try {
      await dataSource.saveCells(changes);
      if (sheetRef.current === activeSheet) {
        setKeepVisible(prev => new Set([...prev, ...changes.map(cell => cell.rowId)]));
        const patches = new Map();
        for (const { rowId, column, value } of changes) {
          if (!patches.has(rowId)) patches.set(rowId, {});
          patches.get(rowId)[column] = value === '' ? null : value;
        }
        setData(prev => prev && ({
          ...prev,
          rows: prev.rows.map(row => {
            const patch = patches.get(Number(row[prev.pk]));
            return patch ? { ...row, ...patch } : row;
          })
        }));
        showToast('success', changes.length === 1 ? 'Cell saved.' : changes.length + ' cells saved.');
      }
    } catch (error) {
      if (sheetRef.current === activeSheet) {
        showToast('error', error.message);
        await refresh({ quiet: true });
      }
    } finally {
      sheetSavingRef.current = false;
      setPending(new Set());
    }
  }, [dataSource, refresh, showToast]);

  const saveCell = useCallback(async (rowId, column, original, value) => {
    if (value === original) return;
    if (dataSource) return saveSheetCells([{ rowId, column, original, value }]);
    const key = `${rowId}|${column}`;
    setKeepVisible(prev => new Set(prev).add(rowId));
    setPending(prev => new Set(prev).add(key));
    setCellLocally(rowId, column, value);
    try {
      const { row } = await updateAtsCell(sheetRef.current, rowId, column, value, original);
      if (row) setData(prev => prev && ({ ...prev, rows: prev.rows.map(r => (Number(r[prev.pk]) === rowId ? row : r)) }));
    } catch (err) {
      setCellLocally(rowId, column, original);
      showToast('error', err.message);
      if (err.conflict || err.status >= 500) refresh({ quiet: true });
    } finally {
      setPending(prev => { const next = new Set(prev); next.delete(key); return next; });
    }
  }, [refresh, setCellLocally, showToast, dataSource, saveSheetCells]);

  // Move the cursor (or, with extend, the far corner of the block) to a position.
  const moveTo = useCallback((nr, nc, extend = false) => {
    if (!selected || !visibleRows.length) return;
    const row = Math.min(visibleRows.length - 1, Math.max(0, nr));
    const col = Math.min(columns.length - 1, Math.max(0, nc));
    const cell = { rowId: Number(visibleRows[row][pk]), column: columns[col] };
    if (extend) setFocus(cell);
    else { setExtra([]); setSelected(cell); setFocus(null); }
    scrollCellIntoView(row, col);
  }, [selected, visibleRows, columns, pk, scrollCellIntoView]);
  const moveSelection = useCallback((dRow, dCol, extend = false) => {
    if (!selected || !visibleRows.length) return;
    const from = extend && focus ? focus : selected;
    moveTo((rowIndexById.get(from.rowId) ?? 0) + dRow, Math.max(0, columns.indexOf(from.column)) + dCol, extend);
  }, [selected, focus, visibleRows, rowIndexById, columns, moveTo]);

  // Mouse, like Google Sheets: click selects a cell; dragging or Shift+click selects a block; Ctrl / Cmd+click adds another block.
  // Row numbers, column letters and the top-left corner select whole rows, columns and the whole sheet, with the same Shift and Ctrl / Cmd.
  const keepCurrent = () => setExtra(x => (selected ? [...x, { a: selected, b: focus || selected }] : x));
  const beginSelect = (e, rowId, column) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no browser text selection while dragging across cells
    scrollRef.current?.focus({ preventScroll: true });
    if (e.shiftKey && selected) setFocus({ rowId, column });
    else {
      if (e.ctrlKey || e.metaKey) keepCurrent(); else setExtra([]);
      setSelected({ rowId, column }); setFocus(null);
    }
    draggingRef.current = true; dragKindRef.current = 'cell';
  };
  const selectRow = (e, rowId) => {
    if (e.button !== 0 || !columns.length) return;
    e.preventDefault();
    scrollRef.current?.focus({ preventScroll: true });
    const lastColumn = columns[columns.length - 1];
    if (e.shiftKey && selected) setSelected({ rowId: selected.rowId, column: columns[0] });
    else { if (e.ctrlKey || e.metaKey) keepCurrent(); else setExtra([]); setSelected({ rowId, column: columns[0] }); }
    setFocus({ rowId, column: lastColumn });
    draggingRef.current = true; dragKindRef.current = 'row';
  };
  const selectColumn = (e, column) => {
    if (e.button !== 0 || !visibleRows.length) return;
    e.preventDefault();
    scrollRef.current?.focus({ preventScroll: true });
    const top = Number(visibleRows[0][pk]);
    const bottom = Number(visibleRows[visibleRows.length - 1][pk]);
    if (e.shiftKey && selected) setSelected({ rowId: top, column: selected.column });
    else { if (e.ctrlKey || e.metaKey) keepCurrent(); else setExtra([]); setSelected({ rowId: top, column }); }
    setFocus({ rowId: bottom, column });
    draggingRef.current = true; dragKindRef.current = 'col';
  };
  const selectAll = (e) => {
    if (e.button !== 0 || !visibleRows.length || !columns.length) return;
    e.preventDefault();
    scrollRef.current?.focus({ preventScroll: true });
    setExtra([]);
    setSelected({ rowId: Number(visibleRows[0][pk]), column: columns[0] });
    setFocus({ rowId: Number(visibleRows[visibleRows.length - 1][pk]), column: columns[columns.length - 1] });
  };
  useEffect(() => {
    const stop = () => { draggingRef.current = false; };
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, []);

  // Ctrl+C / Cmd+C / Edit > Copy: the selected block goes on the clipboard as cells, so Sheets and Excel paste it into columns.
  const handleGridCopy = (e) => {
    if (editing || !ranges.length) return;
    e.preventDefault();
    const rows = copyBlock(ranges, (r, c) => cellText(visibleRows[r]?.[columns[c]]));
    if (!rows) { showToast('error', "Can't copy several selections unless they are in the same rows or the same columns."); return; }
    const { text, html } = toClipboardTable(rows);
    e.clipboardData.setData('text/plain', text);
    e.clipboardData.setData('text/html', html);
    // Copying phone numbers with Ctrl+C counts exactly like the copy button: each phone number copied is logged for the sales analytics.
    const phones = selectedCells(ranges)
      .filter(([r, c]) => isPhoneColumn(columns[c]) && cellText(visibleRows[r]?.[columns[c]]).trim())
      .map(([r, c]) => ({ rowId: Number(visibleRows[r][pk]), value: cellText(visibleRows[r][columns[c]]).trim() }))
      .slice(0, 200); // the server accepts 240 a minute per person
    if (phones.length) {
      phones.forEach(({ rowId, value }) => logPhoneCopy(sheet, rowId, value).catch(() => { /* the copy itself worked; tracking is best effort */ }));
      if (isAdmin) setCopyInfo(prev => ({ ...prev, ...Object.fromEntries(phones.map(({ rowId }) => [String(rowId), { by: member?.name || member?.email || 'You', at: new Date().toISOString(), commentAt: null }])) }));
      showToast('success', phones.length === 1 ? `Copied ${phones[0].value}` : `Copied ${phones.length} phone numbers`);
    }
  };

  // Whole rows selected (row numbers clicked, or Ctrl+A): Delete removes the rows themselves, not just their text.
  const rowsSelected = Boolean(ranges.length && columns.length && ranges.every(rg => isWholeRows(rg, columns.length)));
  const rowsSelectedCount = rowsSelected ? wholeRowIndexes(ranges, columns.length).length : 0;
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteSelectedRows = async () => {
    if (!rowsSelected || isDeleting || sheetSavingRef.current) return;
    const ids = wholeRowIndexes(ranges, columns.length).filter(r => visibleRows[r]).map(r => Number(visibleRows[r][pk]));
    if (!ids.length) return;
    const consequence = dataSource ? 'This stops future outreach and keeps sent history.' : 'They are removed from the Google Sheet too. This cannot be undone.';
    if (!window.confirm(`Delete ${ids.length} row${ids.length === 1 ? '' : 's'}? ${consequence}`)) return;
    setIsDeleting(true);
    if (dataSource) sheetSavingRef.current = true;
    try {
      if (dataSource) await dataSource.remove(ids);
      else await deleteAtsRows(sheetRef.current, ids);
      const gone = new Set(ids);
      setData(prev => prev && ({ ...prev, rows: prev.rows.filter(r => !gone.has(Number(r[prev.pk]))) }));
      setSelected(null); setFocus(null); setExtra([]);
      showToast('success', `${ids.length} row${ids.length === 1 ? '' : 's'} deleted.`);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      if (dataSource) sheetSavingRef.current = false;
      setIsDeleting(false);
      refresh({ quiet: true });
    }
  };

  const clearSelection = () => {
    if (readOnly) return;
    if (rowsSelected) { deleteSelectedRows(); return; }
    if (!ranges.length) return;
    if (!multiCell && !manyRanges) { startEdit(selected.rowId, selected.column, ''); return; }
    const cells = [];
    for (const [r, c] of selectedCells(ranges)) {
      const text = cellText(visibleRows[r]?.[columns[c]]);
      if (text) cells.push({ rowId: Number(visibleRows[r][pk]), column: columns[c], text });
    }
    if (!cells.length) return;
    if (dataSource && cells.some(({ column }) => !dataSource.editable(column))) {
      showToast('error', 'Select editable contact fields to clear.');
      return;
    }
    if (!window.confirm(`Clear ${cells.length} cell${cells.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    if (dataSource) {
      saveSheetCells(cells.map(({ rowId, column, text }) => ({ rowId, column, original: text, value: '' })));
      return;
    }
    // A row left with no text at all is deleted, so clearing a block never leaves empty rows behind.
    const clearedBy = new Map();
    cells.forEach(({ rowId, column }) => clearedBy.set(rowId, (clearedBy.get(rowId) || new Set()).add(column)));
    const blankIds = [...clearedBy].filter(([rowId, cols]) => {
      const row = visibleRows.find(r => Number(r[pk]) === rowId);
      return columns.every(c => cols.has(c) || !cellText(row?.[c]));
    }).map(([rowId]) => rowId);
    Promise.all(cells.map(({ rowId, column, text }) => saveCell(rowId, column, text, ''))).then(async () => {
      if (!blankIds.length) return;
      try {
        await deleteAtsRows(sheetRef.current, blankIds);
        const gone = new Set(blankIds);
        setData(prev => prev && ({ ...prev, rows: prev.rows.filter(r => !gone.has(Number(r[prev.pk]))) }));
        setSelected(null); setFocus(null);
      } catch (err) {
        showToast('error', err.message);
      }
    });
  };

  const commitEdit = useCallback((move) => {
    const current = editingRef.current;
    if (!current) return;
    editingRef.current = null;
    setEditing(null);
    saveCell(current.rowId, current.column, current.original, current.draft);
    if (move) moveSelection(move[0], move[1]);
    scrollRef.current?.focus({ preventScroll: true });
  }, [saveCell, moveSelection]);

  // Leaving the page (closing the tab, refreshing, switching away) while a cell is still being typed saves that cell too.
  useEffect(() => {
    const flush = () => { if (editingRef.current) commitEdit(); };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onHide); };
  }, [commitEdit]);

  const cancelEdit = useCallback(() => {
    editingRef.current = null;
    setEditing(null);
    scrollRef.current?.focus({ preventScroll: true });
  }, []);

  const handleGridKeyDown = (e) => {
    if (editing || !selected) return;
    const keys = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const mod = e.ctrlKey || e.metaKey;
    const here = e.shiftKey && focus ? focus : selected;
    const hr = rowIndexById.get(here.rowId) ?? 0;
    const hc = Math.max(0, columns.indexOf(here.column));
    const lastRowIndex = visibleRows.length - 1;
    const lastColIndex = columns.length - 1;
    // Ctrl / Cmd + arrow jumps to the edge of the data; with Shift it selects up to there.
    if (mod && keys[e.key]) {
      e.preventDefault();
      const t = jumpTarget((r, c) => cellText(visibleRows[r]?.[columns[c]]), visibleRows.length, columns.length, { r: hr, c: hc }, ...keys[e.key]);
      moveTo(t.r, t.c, e.shiftKey);
      return;
    }
    if (e.key === ' ' && (mod || e.shiftKey)) { // Ctrl+Space: the whole column; Shift+Space: the whole row
      e.preventDefault();
      setExtra([]);
      if (mod) { setSelected({ rowId: Number(visibleRows[0][pk]), column: selected.column }); setFocus({ rowId: Number(visibleRows[lastRowIndex][pk]), column: selected.column }); }
      else { setSelected({ rowId: selected.rowId, column: columns[0] }); setFocus({ rowId: selected.rowId, column: columns[lastColIndex] }); }
      return;
    }
    if (e.key === 'Home') { e.preventDefault(); moveTo(mod ? 0 : hr, 0, e.shiftKey); return; }
    if (e.key === 'End') { e.preventDefault(); moveTo(mod ? lastRowIndex : hr, lastColIndex, e.shiftKey); return; }
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight || 600) / ROW_H) - 1);
      moveTo(hr + (e.key === 'PageDown' ? page : -page), hc, e.shiftKey);
      return;
    }
    if (e.key === 'Escape' && (manyRanges || focus)) { e.preventDefault(); setExtra([]); setFocus(null); return; }
    if (keys[e.key]) { e.preventDefault(); moveSelection(...keys[e.key], e.shiftKey); return; }
    if (e.key === 'Tab') { e.preventDefault(); moveSelection(0, e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(selected.rowId, selected.column); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearSelection(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && visibleRows.length && columns.length) {
      e.preventDefault();
      setExtra([]);
      setSelected({ rowId: Number(visibleRows[0][pk]), column: columns[0] });
      setFocus({ rowId: Number(visibleRows[visibleRows.length - 1][pk]), column: columns[columns.length - 1] });
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      startEdit(selected.rowId, selected.column, e.key);
    }
  };

  // Paste, like Google Sheets: the copied cells go into the sheet from the selected cell, overwriting what is there. No rows are added
  // (use "Add rows" for that); cells that would fall past the last row or column are left out and the message says how many.
  const handleGridPaste = (e) => {
    if (readOnly || editing || !selected) return;
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    const table = parseClipboardTable(text);
    const { writes, clippedRows, clippedCols, to } = pasteTargets(table, ranges, visibleRows.length, columns.length);
    if (!writes.length) return;
    const changes = writes.map(({ r, c, value }) => ({ rowId: Number(visibleRows[r][pk]), column: columns[c], original: cellText(visibleRows[r]?.[columns[c]]), value }))
      .filter(w => w.value !== w.original);
    if (changes.length > 50 && !window.confirm(`Paste into ${changes.length} cells? They are overwritten and this cannot be undone.`)) return;
    if (dataSource) {
      if (changes.some(({ column }) => !dataSource.editable(column))) {
        showToast('error', 'The pasted range includes a read-only column. Paste into editable contact fields.');
        return;
      }
      saveSheetCells(changes);
    } else changes.forEach(w => saveCell(w.rowId, w.column, w.original, w.value));
    if (to && (table.length > 1 || (table[0] || []).length > 1)) { // a pasted block becomes the selection, as in Sheets
      const top = writes.reduce((m, w) => Math.min(m, w.r), Infinity), left = writes.reduce((m, w) => Math.min(m, w.c), Infinity);
      setExtra([]);
      setSelected({ rowId: Number(visibleRows[top][pk]), column: columns[left] });
      setFocus({ rowId: Number(visibleRows[to.r][pk]), column: columns[to.c] });
    }
    if (clippedRows || clippedCols) {
      showToast('error', `${clippedRows ? `${clippedRows} row${clippedRows === 1 ? '' : 's'} did not fit below the last row` : ''}${clippedRows && clippedCols ? ' and ' : ''}${clippedCols ? `${clippedCols} column${clippedCols === 1 ? '' : 's'} did not fit` : ''}, so they were not pasted. Use Add rows to add new rows.`);
    }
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

  // The Analytics tab belongs to the ATS dashboard (not the embedded email contacts); it needs the ATS to be allowed.
  const analytics = !embedded && !limited && allowedTables.includes(PINNED_SHEET) ? { open: analyticsOpen, onOpen: () => { setSalesOpen(false); setReportOpen(false); setAnalyticsOpen(true); } } : null;
  const sales = !embedded && isAdmin && allowedTables.includes(PINNED_SHEET) ? { open: salesOpen, onOpen: () => { setAnalyticsOpen(false); setReportOpen(false); setSalesOpen(true); } } : null;
  const report = !embedded && !limited && scope !== 'migration' && allowedTables.includes(PINNED_SHEET) ? { open: reportOpen === 'marketing', onOpen: () => { setAnalyticsOpen(false); setSalesOpen(false); setReportOpen('marketing'); } } : null;
  const migration = !embedded && !limited && scope !== 'marketing' && allowedTables.includes(PINNED_SHEET) ? { open: reportOpen === 'migration', onOpen: () => { setAnalyticsOpen(false); setSalesOpen(false); setReportOpen('migration'); } } : null;
  const calls = !embedded && isAdmin && allowedTables.includes(PINNED_SHEET) ? { open: reportOpen === 'calls', onOpen: () => { setAnalyticsOpen(false); setSalesOpen(false); setReportOpen('calls'); } } : null;
  const shellProps = { member, onSwitchPortal, onLogout, sheets, sheet, onOpenSheet: (next) => { setAnalyticsOpen(false); setSalesOpen(false); setReportOpen(false); openSheet(next); }, embedded, analytics, sales, report, migration, calls, scope };

  if (!data) {
    return (
      <Shell {...shellProps}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '12px', color: 'var(--wa-text-secondary)', padding: '24px', textAlign: 'center' }}>
          {loadError ? (
            <>
              <TriangleAlert size={28} color="#ef4444" />
              <div style={{ fontSize: '14px', maxWidth: '420px' }}>The {sheetLabel} sheet could not be loaded. {loadError}</div>
              <button style={toolbarButton} onClick={() => refresh()}><RefreshCw size={14} />Try again</button>
            </>
          ) : (
            <>
              <LoaderCircle size={26} style={{ animation: 'spin 1s linear infinite' }} />
              <div style={{ fontSize: '14px' }}>Loading {sheetLabel}…</div>
            </>
          )}
        </div>
      </Shell>
    );
  }

  const editingIndex = editing ? rowIndexById.get(editing.rowId) : undefined;
  const editingCol = editing ? columns.indexOf(editing.column) : -1;

  const addRowsButton = canAdd && (
    <button style={{ ...toolbarButton, backgroundColor: 'var(--wa-green)', borderColor: 'var(--wa-green)', color: '#ffffff', flexShrink: 0 }}
      onClick={() => setAddPanel({ paste: '' })}>
      <Plus size={14} />Add rows
    </button>
  );

  return (
    <Shell {...shellProps} headerAction={embedded ? addRowsButton : null}>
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
        <SavedFilters scope={`${dataSource ? dataSource.namespace : 'ats'}:${sheet}`} canSave={hasFilters}
          value={{ filters: view.filters, sort: view.sort, search: search.trim() }}
          onApply={(v) => {
            // A column that no longer exists in this sheet is dropped instead of hiding every row.
            const filters = Object.fromEntries(Object.entries(v.filters || {}).filter(([c]) => columns.includes(c)));
            setSearch(v.search || '');
            updateView({ ...view, filters, sort: v.sort && columns.includes(v.sort.column) ? v.sort : null });
          }} />
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11.5px', color: sheetStale ? '#b45309' : 'var(--wa-text-muted)', whiteSpace: 'nowrap' }} title="This screen and the Google Sheet are kept in step about once a minute">
          {pending.size > 0 ? 'Saving…' : sheetAge !== null ? `Google Sheet checked ${formatAge(sheetAge)}` : ''}
        </span>
        <button style={toolbarButton} onClick={downloadCsv} disabled={!visibleRows.length} title={hasFilters ? 'Download the rows shown, with your filters applied' : 'Download all rows'}>
          <Download size={14} />Download{hasFilters ? ' filtered' : ''} ({visibleRows.length})
        </button>
        {rowsSelected && !readOnly && (
          <button style={{ ...toolbarButton, color: '#b91c1c', borderColor: '#fca5a5' }} onClick={deleteSelectedRows} disabled={isDeleting} title={dataSource ? "Delete selected contacts" : "Delete the selected rows, here and in the Google Sheet"}>
            <Trash2 size={14} />Delete {rowsSelectedCount} row{rowsSelectedCount === 1 ? '' : 's'}
          </button>
        )}
        <button style={toolbarButton} onClick={() => refresh()} disabled={isRefreshing} title="Refresh now">
          <RefreshCw size={14} style={isRefreshing ? { animation: 'spin 1s linear infinite' } : undefined} />Refresh
        </button>
        {!embedded && addRowsButton}
      </div>

      {sheetStale && (
        <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 16px', backgroundColor: 'rgba(245, 158, 11, 0.12)', borderBottom: '1px solid rgba(245, 158, 11, 0.4)', color: 'var(--wa-text-primary)', fontSize: '12.5px', lineHeight: 1.5 }}>
          <TriangleAlert size={16} color="#b45309" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            <strong>
              {sheetAge === null
                ? 'This screen has not been synced from the Google Sheet yet.'
                : `Changes made directly in the ${sheetLabel} Google Sheet have not been copied here for ${formatAge(sheetAge).replace(' ago', '')}.`}
            </strong>{' '}
            Edits made on this screen are saved and will reach the sheet once it catches up. To fix it, check in n8n that “Sync Google Sheets &lt;-&gt; Orbit DB (two-way)” (or, for sheets not yet in two-way sync, “Mirror Google Sheets into Orbit DB”) is active and its latest executions succeeded.
          </span>
        </div>
      )}

      {/* Grid */}
      <div
        ref={scrollRef}
        tabIndex={0}
        role="grid"
        aria-label={`${sheetLabel} sheet`}
        aria-rowcount={visibleRows.length}
        onKeyDown={handleGridKeyDown}
        onPaste={readOnly ? undefined : handleGridPaste}
        onCopy={handleGridCopy}
        onScroll={(e) => { setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight }); setRowTip(null); }}
        className="ats-grid-scroll"
        style={{ flex: 1, overflow: 'scroll', position: 'relative', outline: 'none', backgroundColor: 'var(--wa-sidebar-bg)', userSelect: 'none', WebkitUserSelect: 'none' }}
      >
        <div style={{ width: totalWidth, height: HEADER_H + visibleRows.length * ROW_H, position: 'relative' }}>
          {/* Header */}
          <div style={{ position: 'sticky', top: 0, zIndex: 3, display: 'flex', height: HEADER_H, width: totalWidth }}>
            <div role="button" aria-label="Select all" title="Select all" onMouseDown={selectAll} style={{ position: 'sticky', left: 0, zIndex: 4, width: NUM_W, flexShrink: 0, cursor: 'pointer', backgroundColor: 'var(--wa-header-bg)', borderRight: '1px solid var(--wa-border-strong)', borderBottom: '1px solid var(--wa-border-strong)' }} />
            {columns.map((col, ci) => {
              const filtered = Boolean(view.filters[col]);
              const sorted = view.sort?.column === col ? view.sort.direction : null;
              return (
                <div key={col} role="columnheader" onMouseDown={(e) => selectColumn(e, col)} onMouseEnter={() => { if (draggingRef.current && dragKindRef.current === 'col') setFocus({ rowId: Number(visibleRows[visibleRows.length - 1][pk]), column: col }); }} style={{ width: widths[ci], flexShrink: 0, position: 'relative', display: 'flex', alignItems: 'center', gap: '4px', padding: '0 6px 0 10px', backgroundColor: filtered || sorted ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)', backgroundImage: colTouched(ranges, ci) ? SEL_HEADER_TINT : undefined, borderRight: '1px solid var(--wa-border)', borderBottom: '1px solid var(--wa-border-strong)', fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'default' }} title={col}>{col}</span>
                  {sorted === 'asc' && <ArrowUp size={13} color="var(--wa-green)" />}
                  {sorted === 'desc' && <ArrowDown size={13} color="var(--wa-green)" />}
                  <button
                    onClick={() => setFilterColumn(col)}
                    onMouseDown={(e) => e.stopPropagation()}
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
            const isSelectedRow = rowTouched(ranges, index);
            return (
              <div
                key={rowId}
                role="row"
                onMouseMove={tipsOn ? (e) => {
                  tipPos.current = { x: e.clientX, y: e.clientY };
                  if (tipRef.current) { tipRef.current.style.left = `${Math.min(e.clientX + 14, window.innerWidth - 330)}px`; tipRef.current.style.top = `${e.clientY + 18}px`; }
                  setRowTip(prev => (prev === rowId ? prev : rowId));
                } : undefined}
                onMouseLeave={tipsOn ? () => setRowTip(prev => (prev === rowId ? null : prev)) : undefined}
                style={{ position: 'absolute', top: HEADER_H + index * ROW_H, left: 0, height: ROW_H, width: totalWidth, display: 'flex' }}
              >
                <div style={{ position: 'sticky', left: 0, zIndex: 2, width: NUM_W, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', color: 'var(--wa-text-muted)', backgroundColor: 'var(--wa-header-bg)', backgroundImage: isSelectedRow ? SEL_HEADER_TINT : undefined, cursor: 'default', borderRight: '1px solid var(--wa-border-strong)', borderBottom: '1px solid var(--wa-border)' }} onMouseDown={(e) => selectRow(e, rowId)} onMouseEnter={() => { if (draggingRef.current && dragKindRef.current === 'row') setFocus({ rowId, column: columns[columns.length - 1] }); }} title={`Row ${sheetRowById.get(rowId)} in the Google Sheet`}>
                  {sheetRowById.get(rowId)}
                </div>
                {columns.map((col, ci) => {
                  const text = cellText(row[col]);
                  const isSel = selected?.rowId === rowId && selected.column === col; // the active cell
                  const inRange = isSelectedRow && cellSelected(ranges, index, ci);
                  const isPending = pending.has(`${rowId}|${col}`);
                  return (
                    <div
                      key={col}
                      role="gridcell"
                      aria-selected={isSel}
                      onMouseDown={(e) => beginSelect(e, rowId, col)}
                      onMouseEnter={() => { if (draggingRef.current && dragKindRef.current === 'cell') setFocus(prev => (prev && prev.rowId === rowId && prev.column === col ? prev : { rowId, column: col })); }}
                      onDoubleClick={() => startEdit(rowId, col)}
                      title={text.length > 30 ? text : undefined}
                      style={{
                        width: widths[ci], flexShrink: 0, padding: '0 8px', lineHeight: `${ROW_H - 1}px`, fontSize: '12.5px',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'cell', position: 'relative',
                        color: 'var(--wa-text-primary)', opacity: isPending ? 0.55 : 1,
                        borderRight: '1px solid var(--wa-border)', borderBottom: '1px solid var(--wa-border)',
                        backgroundColor: inRange && !isSel ? SEL_FILL : 'transparent'
                      }}
                    >
                      {text}
                      {text && isPhoneColumn(col) && (
                        <button
                          type="button"
                          aria-label={`Copy ${text}`}
                          title="Copy number"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onClick={(e) => { e.stopPropagation(); copyPhone(rowId, text, col); }}
                          style={{ position: 'absolute', right: 4, top: 5, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, padding: 0, border: 'none', borderRadius: '5px', cursor: 'pointer', backgroundColor: 'var(--wa-sidebar-bg)', color: 'var(--wa-icon-default)', lineHeight: 1 }}
                        >
                          <Copy size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* Selection outline, drawn like Google Sheets: a thin border round the block, a thick one on the active cell */}
          {ranges.map((rg, i) => (rg.r1 === rg.r2 && rg.c1 === rg.c2 && i === ranges.length - 1 ? null : (
            <div key={i} style={{ position: 'absolute', zIndex: 1, pointerEvents: 'none', boxSizing: 'border-box', border: `1px solid ${SEL_BLUE}`,
              top: HEADER_H + rg.r1 * ROW_H - 1, left: offsets[rg.c1] - 1,
              width: widths.slice(rg.c1, rg.c2 + 1).reduce((a, w) => a + w, 0) + 1, height: (rg.r2 - rg.r1 + 1) * ROW_H + 1 }} />
          )))}
          {selected && rowIndexById.has(selected.rowId) && columns.includes(selected.column) && !editing && (
            <div style={{ position: 'absolute', zIndex: 1, pointerEvents: 'none', boxSizing: 'border-box', border: `2px solid ${SEL_BLUE}`,
              top: HEADER_H + rowIndexById.get(selected.rowId) * ROW_H - 1, left: offsets[columns.indexOf(selected.column)] - 1,
              width: widths[columns.indexOf(selected.column)] + 1, height: ROW_H + 1 }} />
          )}

          {/* Admins only: what happened after this row's phone number was copied (a floating note, it never takes space in the sheet) */}
          {tipsOn && rowTip && (
            <div ref={tipRef} style={{ position: 'fixed', zIndex: 60, left: Math.min(tipPos.current.x + 14, window.innerWidth - 330), top: tipPos.current.y + 18, maxWidth: 316, padding: '7px 10px', borderRadius: '8px', pointerEvents: 'none', backgroundColor: '#1f2937', color: '#ffffff', fontSize: '12px', lineHeight: 1.4, boxShadow: '0 6px 18px rgba(0,0,0,0.25)' }}>
              <div>{copyLoaded ? copyTipText(copyInfo[String(rowTip)], now) : 'Loading…'}</div>
              <div style={{ marginTop: 3, opacity: 0.85 }}>{activityTipText(activity[rowTip]?.data)}</div>
            </div>
          )}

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

        {/* How many rows and columns are selected, bottom right like Google Sheets */}
        {range && (multiCell || manyRanges) && (
          <div style={{ position: 'sticky', left: 0, bottom: 0, height: 0, zIndex: 6, pointerEvents: 'none' }}>
            <div role="status" style={{ position: 'absolute', right: 14, bottom: 12, padding: '5px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: '#ffffff', backgroundColor: SEL_BLUE, boxShadow: '0 2px 8px rgba(0,0,0,0.25)', whiteSpace: 'nowrap' }}>
              {manyRanges
                ? `${selectedCells(ranges).length} cells in ${ranges.length} selections`
                : `${range.r2 - range.r1 + 1} ${range.r2 === range.r1 ? 'row' : 'rows'} × ${range.c2 - range.c1 + 1} ${range.c2 === range.c1 ? 'column' : 'columns'} selected`}
            </div>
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

      {addPanel && canAdd && (
        <AddRowsPanel
          sheet={sheet}
          scope={sheet === PINNED_SHEET ? scope : undefined}
          sheetLabel={sheetLabel}
          columns={dataSource ? columns.filter(dataSource.insertable) : columns}
          appendRows={dataSource?.append}
          initialPaste={addPanel.paste}
          onClose={() => setAddPanel(null)}
          onAdded={(result) => {
            setAddPanel(null);
            showToast('success', dataSource ? result.added + ' rows added' + (result.skipped ? ' · ' + result.skipped + ' already in Outreach' : '') : addedMessage(result, sheetLabel));
            refresh({ quiet: true });
            if (!dataSource) listSheets(outreach).then(res => setSheets(shownSheets(res, allowedTables, extraSheets))).catch(() => {});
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

function Shell({ member, onSwitchPortal, onLogout, sheets, sheet, onOpenSheet, embedded, analytics, sales, report, migration, calls, scope, headerAction, children }) {
  const [database, setDatabase] = useState(false);
  const isMobile = useIsMobile();
  return (
    <div style={{ width: embedded ? '100%' : '100vw', height: embedded ? '100%' : '100vh', minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', backgroundColor: 'var(--wa-app-bg)' }}>
      <style>{'@keyframes spin { to { transform: rotate(360deg); } }'}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 16px', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)' }}>
        {!embedded && <button style={toolbarButton} onClick={onSwitchPortal} title="Back to portals"><ArrowLeft size={14} />Portals</button>}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
          <FileSpreadsheet size={20} color="var(--wa-green)" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>{embedded ? 'Email contacts' : scope ? `Sheets • ${ATS_SCOPES[scope].label}` : 'Sheets'}</div>
            {!isMobile && <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{isDbOnlySheet(sheet) ? 'Saved in Orbit DB' : 'Synced with Google Sheets'}</div>}
          </div>
        </div>
        {headerAction}
        {!embedded && scope && !member?.recruiterDemo && member?.role === "admin" && <button style={toolbarButton} onClick={() => setDatabase(true)}>Database</button>}
        {database && <Suspense fallback={<span>Opening…</span>}><DatabasePanel scope={scope} close={() => setDatabase(false)} /></Suspense>}
        {!embedded && member?.name && !isMobile && <span style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', whiteSpace: 'nowrap' }}>{member.name}</span>}
        {!embedded && <button style={toolbarButton} onClick={onLogout} aria-label="Sign out" title="Sign out"><LogOut size={14} />{!isMobile && 'Sign out'}</button>}
      </div>
      <SheetTabs sheets={sheets} sheet={sheet} onOpenSheet={onOpenSheet} analytics={analytics} sales={sales} report={report} migration={migration} calls={calls} />
      {analytics?.open ? <Suspense fallback={null}><AtsAnalytics scope={scope} /></Suspense> : sales?.open ? <Suspense fallback={null}><SalesBoard scope={scope} /></Suspense> : report?.open ? <Suspense fallback={null}><MetaAdsReport key="marketing" kind="marketing" /></Suspense> : migration?.open ? <Suspense fallback={null}><MetaAdsReport key="migration" kind="migration" /></Suspense> : calls?.open ? <Suspense fallback={null}><CallTracking scope={scope} /></Suspense> : children}
    </div>
  );
}

// One tab per sheet, like the tabs along the bottom of Google Sheets. ATS is pinned first; the rest are A–Z.
function SheetTabs({ sheets, sheet, onOpenSheet, analytics, sales, report, migration, calls }) {
  const ordered = useMemo(() => {
    const pinned = sheets.filter(s => s.table_name === PINNED_SHEET);
    const rest = sheets.filter(s => s.table_name !== PINNED_SHEET).sort((a, b) => a.label.localeCompare(b.label));
    return [...pinned, ...rest];
  }, [sheets]);
  if (ordered.length < 2 && !analytics && !sales && !report && !migration && !calls) return null; // a single sheet needs no tab bar
  return (
    <div role="tablist" aria-label="Sheets" style={{ display: 'flex', gap: '2px', padding: '6px 12px 0', overflowX: 'auto', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)', flexShrink: 0 }}>
      {ordered.map(s => {
        const active = s.table_name === sheet && !analytics?.open && !sales?.open && !report?.open && !migration?.open && !calls?.open;
        const pinned = s.table_name === PINNED_SHEET;
        return (
          <button
            key={s.table_name}
            role="tab"
            aria-selected={active}
            onClick={() => onOpenSheet(s.table_name)}
            title={s.row_count === undefined ? s.label : `${s.label} · ${s.row_count} rows`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, padding: '7px 12px', cursor: 'pointer',
              border: '1px solid var(--wa-border)', borderBottom: active ? '1px solid var(--wa-sidebar-bg)' : '1px solid var(--wa-border)',
              borderRadius: '8px 8px 0 0', marginBottom: '-1px', fontSize: '12.5px', fontWeight: active ? 700 : 500,
              backgroundColor: active ? 'var(--wa-sidebar-bg)' : 'transparent',
              color: active ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)'
            }}
          >
            {pinned && <Pin size={12} color="var(--wa-green)" aria-label="Pinned" />}
            <span>{s.label}</span>
            <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)', fontVariantNumeric: 'tabular-nums' }}>{s.row_count}</span>
          </button>
        );
      })}
      {analytics && (
        <button
          role="tab"
          aria-selected={analytics.open}
          onClick={analytics.onOpen}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, padding: '7px 12px', cursor: 'pointer',
            border: '1px solid var(--wa-border)', borderBottom: analytics.open ? '1px solid var(--wa-sidebar-bg)' : '1px solid var(--wa-border)',
            borderRadius: '8px 8px 0 0', marginBottom: '-1px', fontSize: '12.5px', fontWeight: analytics.open ? 700 : 500,
            backgroundColor: analytics.open ? 'var(--wa-sidebar-bg)' : 'transparent',
            color: analytics.open ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)'
          }}
        >
          <BarChart3 size={13} color="var(--wa-green)" aria-hidden="true" />
          <span>Analytics</span>
        </button>
      )}
      {sales && (
        <button
          role="tab"
          aria-selected={sales.open}
          onClick={sales.onOpen}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, padding: '7px 12px', cursor: 'pointer',
            border: '1px solid var(--wa-border)', borderBottom: sales.open ? '1px solid var(--wa-sidebar-bg)' : '1px solid var(--wa-border)',
            borderRadius: '8px 8px 0 0', marginBottom: '-1px', fontSize: '12.5px', fontWeight: sales.open ? 700 : 500,
            backgroundColor: sales.open ? 'var(--wa-sidebar-bg)' : 'transparent',
            color: sales.open ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)'
          }}
        >
          <BarChart3 size={13} color="var(--wa-green)" aria-hidden="true" />
          <span>Sales analytics</span>
        </button>
      )}
      {report && (
        <button
          role="tab"
          aria-selected={report.open}
          onClick={report.onOpen}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, padding: '7px 12px', cursor: 'pointer',
            border: '1px solid var(--wa-border)', borderBottom: report.open ? '1px solid var(--wa-sidebar-bg)' : '1px solid var(--wa-border)',
            borderRadius: '8px 8px 0 0', marginBottom: '-1px', fontSize: '12.5px', fontWeight: report.open ? 700 : 500,
            backgroundColor: report.open ? 'var(--wa-sidebar-bg)' : 'transparent',
            color: report.open ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)'
          }}
        >
          <BarChart3 size={13} color="var(--wa-green)" aria-hidden="true" />
          <span>Marketing performance</span>
        </button>
      )}
      {migration && (
        <button
          role="tab"
          aria-selected={migration.open}
          onClick={migration.onOpen}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, padding: '7px 12px', cursor: 'pointer',
            border: '1px solid var(--wa-border)', borderBottom: migration.open ? '1px solid var(--wa-sidebar-bg)' : '1px solid var(--wa-border)',
            borderRadius: '8px 8px 0 0', marginBottom: '-1px', fontSize: '12.5px', fontWeight: migration.open ? 700 : 500,
            backgroundColor: migration.open ? 'var(--wa-sidebar-bg)' : 'transparent',
            color: migration.open ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)'
          }}
        >
          <BarChart3 size={13} color="var(--wa-green)" aria-hidden="true" />
          <span>Migration performance</span>
        </button>
      )}
      {calls && (
        <button
          role="tab"
          aria-selected={calls.open}
          onClick={calls.onOpen}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0, padding: '7px 12px', cursor: 'pointer',
            border: '1px solid var(--wa-border)', borderBottom: calls.open ? '1px solid var(--wa-sidebar-bg)' : '1px solid var(--wa-border)',
            borderRadius: '8px 8px 0 0', marginBottom: '-1px', fontSize: '12.5px', fontWeight: calls.open ? 700 : 500,
            backgroundColor: calls.open ? 'var(--wa-sidebar-bg)' : 'transparent',
            color: calls.open ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)'
          }}
        >
          <BarChart3 size={13} color="var(--wa-green)" aria-hidden="true" />
          <span>Call tracking</span>
        </button>
      )}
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
        color: 'var(--wa-text-primary)', backgroundColor: 'var(--wa-sidebar-bg)', userSelect: 'text', WebkitUserSelect: 'text',
        border: '2px solid ' + SEL_BLUE, borderRadius: '2px', outline: 'none', boxShadow: '0 6px 18px rgba(0,0,0,0.18)'
      }}
    />
  );
}

const MAX_PASTE_ROWS = 2000;
const PREVIEW_ROWS = 5;
const fieldStyle = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--input-border, var(--wa-border))', backgroundColor: 'var(--input-bg, var(--wa-header-bg))', color: 'var(--wa-text-primary)', fontSize: '13px', fontFamily: 'inherit', resize: 'vertical' };
const tabStyle = (active) => ({ flex: 1, padding: '7px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontSize: '12.5px', fontWeight: 700, backgroundColor: active ? 'var(--wa-sidebar-bg)' : 'transparent', color: active ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)', boxShadow: active ? '0 1px 4px rgba(0,0,0,0.12)' : 'none' });

// Adds rows to the bottom of the open sheet's Google Sheet tab: paste many rows copied from Excel / Google Sheets,
// or fill in one row. Pasted columns are matched to sheet columns, and the person can adjust the match.
// Also used by the Sales team portal (Leads page), so the team adds leads exactly like in the ATS dashboard: paste rows copied from a sheet, or fill in one.
export function AddRowsPanel({ sheet, scope, sheetLabel, columns, initialPaste, onClose, onAdded, appendRows }) {
  const [mode, setMode] = useState('paste');
  const [pasteText, setPasteText] = useState(initialPaste || '');
  const [headerChoice, setHeaderChoice] = useState(null); // null = detected automatically
  const [startColumn, setStartColumn] = useState(columns[0]);
  const [overrides, setOverrides] = useState(null);
  const [values, setValues] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const table = useMemo(() => parseClipboardTable(pasteText), [pasteText]);
  const hasHeader = headerChoice ?? detectHeaderRow(table, columns);
  const mapping = useMemo(
    () => overrides || defaultMapping(table, columns, hasHeader, startColumn),
    [overrides, table, columns, hasHeader, startColumn]
  );
  const pasted = useMemo(() => buildPastedRows(table, mapping, hasHeader), [table, mapping, hasHeader]);
  const duplicates = columns.filter(c => mapping.filter(m => m === c).length > 1);

  const resetMapping = (fn) => (...args) => { setOverrides(null); fn(...args); };
  const setPaste = resetMapping((text) => { setPasteText(text); setHeaderChoice(null); setError(''); });

  const pasteProblem =
    !pasted.rows.length ? 'Paste the rows you copied from Excel or Google Sheets.'
      : pasted.rows.length > MAX_PASTE_ROWS ? `Paste at most ${MAX_PASTE_ROWS.toLocaleString()} rows at a time.`
        : duplicates.length ? `Two pasted columns go into "${duplicates[0]}". Pick a different column for one of them.`
          : '';
  const singleHasValue = Object.values(values).some(v => v.trim());
  const canSubmit = !isSaving && (mode === 'paste' ? !pasteProblem : singleHasValue);

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsSaving(true);
    setError('');
    try {
      const rows = mode === 'paste'
        ? pasted.rows
        : [Object.fromEntries(Object.entries(values).filter(([, v]) => v !== ''))];
      // In a split dashboard a blank Reference gets that dashboard's default, and a Reference of the other dashboard is refused.
      const prepared = prepareScopedRows(rows, scope);
      if (prepared.problem) { setError(prepared.problem); setIsSaving(false); return; }
      const result = await (appendRows || appendAtsRows)(sheet, prepared.rows, (done, total) => setProgress(`${done} of ${total} added…`));
      onAdded(result);
    } catch (err) {
      setError(err.message);
      setIsSaving(false);
      setProgress('');
    }
  };

  const count = pasted.rows.length;
  const submitLabel = isSaving ? (progress || 'Adding…')
    : mode === 'paste' ? `Add ${count ? count.toLocaleString() + ' ' : ''}row${count === 1 ? '' : 's'} to sheet` : 'Add to sheet';
  const width = mode === 'paste' ? 'min(980px, 100vw)' : 'min(440px, 100vw)';

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget && !isSaving) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 9000, backgroundColor: 'rgba(0,0,0,0.3)', display: 'flex', justifyContent: 'flex-end' }}>
      <form onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape' && !isSaving) onClose(); }} style={{ width, height: '100%', backgroundColor: 'var(--wa-sidebar-bg)', borderLeft: '1px solid var(--wa-border)', display: 'flex', flexDirection: 'column', animation: 'slideInRight 0.2s ease' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid var(--wa-border)' }}>
          <div>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>Add rows</div>
            <div style={{ fontSize: '12px', color: 'var(--wa-text-muted)' }}>Added to the bottom of the {sheetLabel} Google Sheet</div>
          </div>
          <button type="button" onClick={onClose} disabled={isSaving} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--wa-text-muted)', display: 'flex' }}><X size={18} /></button>
        </div>

        <div style={{ padding: '12px 18px 0' }}>
          <div role="tablist" style={{ display: 'flex', gap: '4px', padding: '3px', borderRadius: '10px', backgroundColor: 'var(--wa-active-bg)', maxWidth: '420px' }}>
            <button type="button" role="tab" aria-selected={mode === 'paste'} disabled={isSaving} style={tabStyle(mode === 'paste')} onClick={() => setMode('paste')}>Paste from Excel / Sheets</button>
            <button type="button" role="tab" aria-selected={mode === 'single'} disabled={isSaving} style={tabStyle(mode === 'single')} onClick={() => setMode('single')}>Fill in one row</button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {mode === 'paste' ? (
            !pasteText ? (
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px', color: 'var(--wa-text-secondary)' }}>
                Copy the rows in Excel or Google Sheets (with or without the header row), click below and press Ctrl+V.
                <textarea
                  autoFocus
                  rows={10}
                  value=""
                  onChange={(e) => setPaste(e.target.value)}
                  placeholder="Paste here"
                  aria-label="Paste rows"
                  style={{ ...fieldStyle, fontFamily: 'var(--font-mono, monospace)', minHeight: '220px' }}
                />
              </label>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap', fontSize: '12.5px', color: 'var(--wa-text-primary)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={hasHeader} onChange={resetMapping((e) => setHeaderChoice(e.target.checked))} style={{ accentColor: 'var(--wa-green)' }} />
                    First row is column names
                  </label>
                  {!hasHeader && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      First pasted column is
                      <select value={startColumn} onChange={resetMapping((e) => setStartColumn(e.target.value))} style={{ ...fieldStyle, width: 'auto', padding: '5px 8px' }}>
                        {columns.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                  )}
                  <div style={{ flex: 1 }} />
                  <button type="button" style={toolbarButton} disabled={isSaving} onClick={() => setPaste('')}><X size={13} />Paste again</button>
                </div>

                <div style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
                  Check where each pasted column goes. Columns set to “Don’t import” are left out.
                </div>
                <div style={{ overflowX: 'auto', border: '1px solid var(--wa-border)', borderRadius: '8px' }}>
                  <table style={{ borderCollapse: 'collapse', fontSize: '12px', minWidth: '100%' }}>
                    <thead>
                      <tr>
                        {mapping.map((col, i) => (
                          <th key={i} style={{ padding: '6px', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)', textAlign: 'left', minWidth: '150px', verticalAlign: 'top' }}>
                            <select
                              value={col || ''}
                              aria-label={`Sheet column for pasted column ${i + 1}`}
                              onChange={(e) => { const next = [...mapping]; next[i] = e.target.value || null; setOverrides(next); }}
                              style={{ ...fieldStyle, padding: '5px 6px', fontWeight: 700, borderColor: col ? (duplicates.includes(col) ? '#ef4444' : 'var(--wa-green)') : 'var(--wa-border)', color: col ? 'var(--wa-text-primary)' : 'var(--wa-text-muted)' }}
                            >
                              <option value="">Don’t import</option>
                              {columns.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                            {hasHeader && <div style={{ marginTop: '4px', fontWeight: 400, color: 'var(--wa-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '180px' }} title={table[0]?.[i]}>Pasted: {table[0]?.[i] || '(no name)'}</div>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(hasHeader ? table.slice(1) : table).slice(0, PREVIEW_ROWS).map((cells, r) => (
                        <tr key={r}>
                          {mapping.map((col, i) => (
                            <td key={i} style={{ padding: '6px 8px', borderBottom: '1px solid var(--wa-border)', color: col ? 'var(--wa-text-primary)' : 'var(--wa-text-muted)', textDecoration: col ? 'none' : 'line-through', maxWidth: '220px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={cells[i]}>
                              {cells[i] || ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12.5px' }}>
                  <div style={{ color: 'var(--wa-text-primary)', fontWeight: 700 }}>
                    {count.toLocaleString()} row{count === 1 ? '' : 's'} will be added
                    {count > PREVIEW_ROWS && <span style={{ fontWeight: 400, color: 'var(--wa-text-muted)' }}> (first {PREVIEW_ROWS} shown)</span>}
                    {pasted.skippedEmpty > 0 && <span style={{ fontWeight: 400, color: 'var(--wa-text-muted)' }}> · {pasted.skippedEmpty} empty row{pasted.skippedEmpty === 1 ? '' : 's'} skipped</span>}
                  </div>
                  {pasted.unplacedCells > 0 && (
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-start', color: '#b45309' }}>
                      <TriangleAlert size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                      {pasted.unplacedCells.toLocaleString()} filled cell{pasted.unplacedCells === 1 ? ' is' : 's are'} in columns set to “Don’t import” and won’t be added.
                    </div>
                  )}
                </div>
              </>
            )
          ) : (
            columns.map((col, i) => {
              const long = /comment|notes|message/i.test(col);
              const common = {
                id: `ats-add-${i}`,
                value: values[col] || '',
                onChange: (e) => setValues(v => ({ ...v, [col]: e.target.value })),
                autoFocus: i === 0,
                style: fieldStyle
              };
              return (
                <label key={col} htmlFor={common.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  {col}
                  {long ? <textarea rows={3} {...common} /> : <input type="text" {...common} placeholder={isDateColumn(col) ? 'dd/mm/yyyy' : undefined} />}
                </label>
              );
            })
          )}
        </div>

        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--wa-border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {mode === 'paste' && pasteText && pasteProblem && !error && <div style={{ fontSize: '12.5px', color: '#ef4444' }}>{pasteProblem}</div>}
          {error && <div role="alert" style={{ fontSize: '12.5px', color: '#ef4444' }}>{error}</div>}
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button type="button" style={toolbarButton} onClick={onClose} disabled={isSaving}>Cancel</button>
            <button type="submit" disabled={!canSubmit} style={{ ...toolbarButton, backgroundColor: 'var(--wa-green)', borderColor: 'var(--wa-green)', color: '#ffffff', opacity: canSubmit || isSaving ? 1 : 0.6, cursor: canSubmit ? 'pointer' : 'not-allowed' }}>
              {isSaving ? <LoaderCircle size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Plus size={14} />}
              {submitLabel}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
