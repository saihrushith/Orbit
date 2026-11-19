import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BarChart3, Download, Minus, RefreshCw, Table2 } from 'lucide-react';
import { getAtsVersion, loadAts } from '../lib/atsClient';
import { parseTimestamp } from '../lib/formatters';
import { downloadCsv } from '../lib/download';
import SavedFilters from './SavedFilters';
import {
  PIPELINE_STAGES, PRESETS, REFERENCES, REFERENCE_GROUPS, bucketedSeries, bucketsFor, change, countBy, dataQuality, inRange,
  previousRange, rangeFor, summarize, toChatLeadRecords, toCsv, todayInIst, istDayOf, topWithOther, weekdayOf
} from '../lib/leadAnalytics';

// Chart colours: validated categorical slots 1-3 plus a neutral for "everything else" (light and dark are stepped separately).
export const STYLE = `
.la-root{--la-surface:#fcfcfb;--la-page:#f9f9f7;--la-ink:#0b0b0b;--la-ink2:#52514e;--la-muted:#6b6a65;--la-grid:#e1e0d9;--la-axis:#c3c2b7;--la-border:rgba(11,11,11,.10);
--la-s1:#2a78d6;--la-s2:#eb6834;--la-s3:#1baf7a;--la-s4:#a8a79f;--la-good:#006300;--la-bad:#b32b2b;--la-accent:#2a78d6;
color:var(--la-ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--la-page);height:100%;overflow:auto;padding:20px 24px 48px}
[data-theme="dark"] .la-root{--la-surface:#1a1a19;--la-page:#0d0d0d;--la-ink:#f0efec;--la-ink2:#c3c2b7;--la-muted:#a09f98;--la-grid:#2c2c2a;--la-axis:#383835;--la-border:rgba(255,255,255,.10);
--la-s1:#3987e5;--la-s2:#d95926;--la-s3:#199e70;--la-s4:#6f6e68;--la-good:#0ca30c;--la-bad:#ec6a6a;--la-accent:#3987e5}
.la-root *{box-sizing:border-box}
.la-head{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:14px}
.la-head h2{margin:0;font-size:22px;font-weight:700}.la-head p{margin:4px 0 0;font-size:13px;color:var(--la-ink2)}
.la-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--la-border);background:var(--la-surface);color:var(--la-ink);border-radius:8px;padding:7px 12px;font-size:13px;cursor:pointer;font-family:inherit}
.la-btn:hover{background:var(--la-grid)}.la-btn:disabled{opacity:.55;cursor:default}
.la-btn:focus-visible,.la-chip:focus-visible,.la-root select:focus-visible,.la-root input:focus-visible{outline:2px solid var(--la-accent);outline-offset:2px}
.la-card{background:var(--la-surface);border:1px solid var(--la-border);border-radius:12px;padding:16px}
.la-card h3{margin:0 0 2px;font-size:14px;font-weight:600}.la-card .la-sub{margin:0 0 12px;font-size:12px;color:var(--la-muted)}
.la-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));margin-bottom:12px}
.la-grid.wide{grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
.la-label{font-size:12px;color:var(--la-ink2);font-weight:600;letter-spacing:.02em}
.la-num{font-size:32px;font-weight:700;line-height:1.1;margin:4px 0 2px}
.la-note{font-size:12px;color:var(--la-muted)}
.la-delta{display:inline-flex;align-items:center;gap:2px;font-size:12px;font-weight:600}
.la-delta.up{color:var(--la-good)}.la-delta.down{color:var(--la-bad)}.la-delta.flat,.la-delta.new{color:var(--la-ink2)}
.la-bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;position:sticky;top:-20px;z-index:3;background:var(--la-page);padding:10px 0;margin-bottom:6px}
.la-chip{border:1px solid var(--la-border);background:var(--la-surface);color:var(--la-ink);border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer;font-family:inherit}
.la-chip[aria-pressed="true"]{background:var(--la-ink);color:var(--la-surface);border-color:var(--la-ink)}
.la-root select,.la-root input[type=date]{border:1px solid var(--la-border);background:var(--la-surface);color:var(--la-ink);border-radius:8px;padding:6px 8px;font-size:13px;font-family:inherit;max-width:190px}
.la-field{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--la-ink2)}
.la-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:0 0 10px;padding:0;list-style:none;font-size:13px}
.la-legend li{display:flex;align-items:center;gap:6px}.la-sw{width:10px;height:10px;border-radius:3px;display:inline-block}
.la-chart{position:relative}.la-tip{position:absolute;pointer-events:none;background:var(--la-surface);border:1px solid var(--la-border);border-radius:8px;padding:8px 10px;font-size:12px;box-shadow:0 4px 14px rgba(0,0,0,.14);min-width:150px;z-index:2}
.la-tip b{display:block;margin-bottom:4px;font-size:12px}.la-tip div{display:flex;justify-content:space-between;gap:14px;align-items:center}
.la-list{display:flex;flex-direction:column;gap:7px}.la-row{display:grid;grid-template-columns:minmax(90px,38%) 1fr auto;gap:8px;align-items:center;font-size:13px}
.la-row .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.la-track{height:10px;background:var(--la-grid);border-radius:5px;overflow:hidden}
.la-fill{height:100%;border-radius:0 4px 4px 0;background:var(--la-s1)}.la-row .val{font-variant-numeric:tabular-nums;text-align:right;min-width:74px}.la-row .pct{color:var(--la-muted);margin-left:6px}
.la-table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
.la-table th,.la-table td{padding:7px 10px;text-align:right;border-bottom:1px solid var(--la-grid)}.la-table th:first-child,.la-table td:first-child{text-align:left}
.la-table thead th{position:sticky;top:0;background:var(--la-surface);font-weight:600;color:var(--la-ink2)}.la-table tfoot td{font-weight:700;border-top:2px solid var(--la-axis)}
.la-dl{padding:4px 10px;font-size:12px}.la-dlrow{display:flex;justify-content:flex-end;margin:8px 0 0}
.la-scroll{max-height:420px;overflow:auto}.la-seg{display:inline-flex;border:1px solid var(--la-border);border-radius:8px;overflow:hidden}
.la-seg button{border:0;background:var(--la-surface);color:var(--la-ink2);padding:6px 10px;font-size:12px;cursor:pointer;display:inline-flex;gap:5px;align-items:center;font-family:inherit}
.la-seg button[aria-pressed="true"]{background:var(--la-ink);color:var(--la-surface)}
.la-err{border:1px solid var(--la-bad);color:var(--la-bad);border-radius:10px;padding:12px;margin-bottom:12px;font-size:13px}
.la-q li{margin:4px 0}.la-q{font-size:13px;color:var(--la-ink2);padding-left:18px;margin:0}
@media (max-width:640px){.la-root{padding:14px 12px 40px}.la-num{font-size:26px}}
@media (forced-colors:active){.la-fill,.la-sw{forced-color-adjust:none}}
`;

const GROUP_COLOR = { 'Marketing Leads': 'var(--la-s1)', 'Migration Leads': 'var(--la-s2)', Organic: 'var(--la-s3)', 'Other sources': 'var(--la-s4)' };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const nf = new Intl.NumberFormat('en-AU');
export const dayLabel = (iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
export const fullDay = (iso) => `${dayLabel(iso)} ${iso.slice(0, 4)}`;
export const bucketLabel = (b) => (b.from === b.to ? dayLabel(b.from) : `${dayLabel(b.from)} – ${dayLabel(b.to)}`);
export const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%');
const plural = (n, one, many) => (n === 1 ? one : many);

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function niceMax(max) {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= max) return m * pow;
  return max;
}

// Rectangle with only the top corners rounded (the data end of a bar), 4px.
const topRounded = (x, y, w, h, r = 4) => {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
};

export function Delta({ cur, prev, label }) {
  const c = change(cur, prev);
  const text = c.direction === 'new' ? 'new' : c.direction === 'flat' ? 'no change' : `${Math.abs(c.pct)}%`;
  const Icon = c.direction === 'up' ? ArrowUpRight : c.direction === 'down' ? ArrowDownRight : Minus;
  return (
    <span className={`la-delta ${c.direction}`} title={`${nf.format(prev)} ${label}`}>
      <Icon size={14} aria-hidden="true" />{text}{c.direction === 'up' ? ' up' : c.direction === 'down' ? ' down' : ''} <span className="la-note">vs {nf.format(prev)} {label}</span>
    </span>
  );
}

// Saves a table as a CSV file. header = column names, rows = arrays of cell values.
export function DownloadButton({ name, header, rows, label = 'Download CSV' }) {
  return (
    <button type="button" className="la-btn la-dl" onClick={() => downloadCsv(name, header, rows)} aria-label={`${label}: ${name}`} title={`Download ${name}.csv`}>
      <Download size={13} aria-hidden="true" />{label}
    </button>
  );
}

export function Tile({ label, value, children }) {
  return (
    <div className="la-card">
      <div className="la-label">{label}</div>
      <div className="la-num">{nf.format(value)}</div>
      {children}
    </div>
  );
}

// Bars stacked by reference group, one column per day (or week for long ranges), with a hover read-out.
export function StackedBars({ series, groups, colors, height = 260, name }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const m = { l: 34, r: 8, t: 18, b: 28 };
  const iw = width - m.l - m.r;
  const ih = height - m.t - m.b;
  const max = niceMax(Math.max(1, ...series.map(s => s.total)));
  const step = iw / series.length;
  const bw = Math.max(3, Math.min(44, step * 0.72));
  const ticks = [0, 1, 2, 3, 4].map(i => (max / 4) * i);
  const every = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(iw / 58))));
  const y = (v) => m.t + ih - (v / max) * ih;
  const showTotals = series.length <= 16;
  const hs = hover !== null ? series[hover] : null;
  const hx = hover !== null ? m.l + step * hover + step / 2 : 0;
  return (
    <div className="la-chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={`Leads per ${series[0]?.bucket.from === series[0]?.bucket.to ? 'day' : 'week'}, stacked by source. A table view is available.`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--la-axis)' : 'var(--la-grid)'} />
            <text x={m.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--la-muted)">{Math.round(t * 10) / 10}</text>
          </g>
        ))}
        {hover !== null && <rect x={m.l + step * hover} y={m.t} width={step} height={ih} fill="var(--la-grid)" opacity="0.55" />}
        {series.map((s, i) => {
          const cx = m.l + step * i + step / 2;
          let acc = 0;
          const segs = groups.filter(g => s.by[g] > 0);
          return (
            <g key={s.bucket.key}>
              {segs.map((g, k) => {
                const h = (s.by[g] / max) * ih;
                const top = y(acc + s.by[g]);
                acc += s.by[g];
                const gap = k === 0 ? 0 : 2;
                const last = k === segs.length - 1;
                const hh = Math.max(1, h - gap);
                return last
                  ? <path key={g} d={topRounded(cx - bw / 2, top, bw, hh)} fill={colors[g]} />
                  : <rect key={g} x={cx - bw / 2} y={top} width={bw} height={hh} fill={colors[g]} />;
              })}
              {showTotals && s.total > 0 && <text x={cx} y={y(s.total) - 5} textAnchor="middle" fontSize="11" fill="var(--la-ink2)">{s.total}</text>}
              {i % every === 0 && <text x={cx} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--la-muted)">{dayLabel(s.bucket.from)}</text>}
              <rect x={m.l + step * i} y={m.t} width={step} height={ih} fill="transparent"
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
            </g>
          );
        })}
      </svg>
      {hs && (
        <div className="la-tip" style={{ left: Math.min(Math.max(hx, 90), width - 90), top: 0, transform: 'translateX(-50%)' }} role="status">
          <b>{bucketLabel(hs.bucket)}</b>
          {groups.map(g => (
            <div key={g}><span><span className="la-sw" style={{ background: colors[g] }} /> {g}</span><span>{hs.by[g]}</span></div>
          ))}
          <div style={{ marginTop: 4, borderTop: '1px solid var(--la-grid)', paddingTop: 4 }}><b style={{ margin: 0 }}>Total</b><b style={{ margin: 0 }}>{hs.total}</b></div>
        </div>
      )}
      {name && <div className="la-dlrow"><DownloadButton name={name} header={['From', 'To', ...groups, 'Total']} rows={series.map(s => [s.bucket.from, s.bucket.to, ...groups.map(g => s.by[g]), s.total])} /></div>}
    </div>
  );
}

export function BarList({ items, total, color, name }) {
  const max = Math.max(1, ...items.map(i => i.count));
  if (!items.length) return <p className="la-note">Nothing in this range.</p>;
  return (
    <div className="la-list">
      {items.map(i => (
        <div className="la-row" key={i.key}>
          <span className="name" title={i.key}>{i.key}</span>
          <span className="la-track"><span className="la-fill" style={{ display: 'block', width: `${(i.count / max) * 100}%`, background: color || undefined }} /></span>
          <span className="val">{nf.format(i.count)}<span className="pct">{pct(i.count, total)}</span></span>
        </div>
      ))}
      {name && <div className="la-dlrow"><DownloadButton name={name} header={['Name', 'Count', 'Share']} rows={items.map(i => [i.key, i.count, pct(i.count, total)])} /></div>}
    </div>
  );
}

export function DayTable({ series, groups, extraLabel, totals, name }) {
  return (
    <div>
    {name && <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 6 }}><DownloadButton name={name} header={['From', 'To', 'Total', ...groups]} rows={[...series].reverse().map(s => [s.bucket.from, s.bucket.to, s.total, ...groups.map(g => s.by[g])])} /></div>}
    <div className="la-scroll">
      <table className="la-table">
        <thead><tr><th scope="col">Date</th><th scope="col">Total</th>{groups.map(g => <th scope="col" key={g}>{g}</th>)}</tr></thead>
        <tbody>
          {[...series].reverse().map(s => (
            <tr key={s.bucket.key}><td>{bucketLabel(s.bucket)}</td><td>{s.total}</td>{groups.map(g => <td key={g}>{s.by[g]}</td>)}</tr>
          ))}
        </tbody>
        <tfoot><tr><td>{extraLabel}</td><td>{totals.total}</td>{groups.map(g => <td key={g}>{totals.by[g]}</td>)}</tr></tfoot>
      </table>
    </div>
    </div>
  );
}

export default function LeadAnalytics({ conversations = [] }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState(null);
  const [today, setToday] = useState(() => todayInIst());
  const [preset, setPreset] = useState('last7');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [reference, setReference] = useState('all');
  const [position, setPosition] = useState('all');
  const [compare, setCompare] = useState(true);
  const [view, setView] = useState('chart');
  const version = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await loadAts('ats');
      setRows(res.rows || []);
      setError('');
      setLoadedAt(new Date());
      version.current = (await getAtsVersion('ats').catch(() => ({}))).version ?? null;
    } catch (e) {
      setError(e.message || 'Could not load the leads.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(() => { setLoading(true); load(); }, [load]);
  useEffect(() => { load(); }, [load]);
  // Refresh by itself when the leads change, and roll "today" over at midnight (IST).
  useEffect(() => {
    const t = setInterval(async () => {
      setToday(todayInIst());
      try {
        const v = (await getAtsVersion('ats')).version;
        if (version.current !== null && v !== version.current) load();
      } catch { /* the next tick tries again */ }
    }, 60000);
    return () => clearInterval(t);
  }, [load]);

  const all = useMemo(() => toChatLeadRecords(conversations, rows || [], parseTimestamp), [conversations, rows]);
  const earliest = useMemo(() => all.reduce((m, r) => (r.date && (!m || r.date < m) ? r.date : m), null), [all]);
  const range = useMemo(() => rangeFor(preset, today, { custom, earliest }), [preset, today, custom, earliest]);
  const prev = useMemo(() => previousRange(range), [range]);

  const positions = useMemo(() => countBy(all, r => r.position).filter(p => p.key !== 'No position').slice(0, 25), [all]);
  const filtered = useMemo(() => all.filter(r => (reference === 'all' || r.reference === reference) && (position === 'all' || r.position === position)), [all, reference, position]);
  const inR = useMemo(() => inRange(filtered, range), [filtered, range]);
  const inPrev = useMemo(() => inRange(filtered, prev), [filtered, prev]);
  const sum = useMemo(() => summarize(inR), [inR]);
  const sumPrev = useMemo(() => summarize(inPrev), [inPrev]);

  // "At a glance" is fixed (today, yesterday, 7 days, this month) and ignores the filters on purpose.
  const glance = useMemo(() => [
    ['Today', rangeFor('today', today)], ['Yesterday', rangeFor('yesterday', today)],
    ['Last 7 days', rangeFor('last7', today)], ['This month', rangeFor('thisMonth', today)]
  ].map(([label, r]) => ({ label, r, s: summarize(inRange(all, r)) })), [all, today]);

  const buckets = useMemo(() => bucketsFor(range), [range]);
  const series = useMemo(() => bucketedSeries(inR, buckets, r => r.group, REFERENCE_GROUPS), [inR, buckets]);
  const totals = useMemo(() => ({ total: inR.length, by: Object.fromEntries(REFERENCE_GROUPS.map(g => [g, inR.filter(r => r.group === g).length])) }), [inR]);

  const byReference = useMemo(() => countBy(inR, r => r.reference), [inR]);
  const byPosition = useMemo(() => topWithOther(countBy(inR, r => r.position), 10), [inR]);
  const stageCounts = useMemo(() => {
    const c = new Map(countBy(inR, r => r.stage).map(x => [x.key, x.count]));
    return [...PIPELINE_STAGES, 'Other (free text)', 'No status'].map(key => ({ key, count: c.get(key) || 0 })).filter(x => x.count > 0 || PIPELINE_STAGES.includes(x.key));
  }, [inR]);
  const bySource = useMemo(() => countBy(inR, r => r.source), [inR]);
  const byWeekday = useMemo(() => {
    const c = new Map();
    for (const r of inR) c.set((weekdayOf(r.date) + 6) % 7, (c.get((weekdayOf(r.date) + 6) % 7) || 0) + 1);
    return WEEKDAYS.map((key, i) => ({ key, count: c.get(i) || 0 }));
  }, [inR]);
  const quality = useMemo(() => dataQuality(all), [all]);

  // WhatsApp chats (from the chat list, by the IST day of each chat's first message).
  const chats = useMemo(() => (conversations || []).map(c => {
    const t = parseTimestamp(c.created_at);
    return { date: istDayOf(t), temp: c.lead_status || 'cold', handover: Boolean(c.human_handover_required), screening: Boolean(c.screening_date || c.meeting_time_melbourne) };
  }), [conversations]);
  const chatsIn = useMemo(() => inRange(chats, range), [chats, range]);
  const chatsPrev = useMemo(() => inRange(chats, prev), [chats, prev]);
  const chatSeries = useMemo(() => bucketedSeries(chatsIn, buckets, () => 'Chats started', ['Chats started']), [chatsIn, buckets]);
  const temp = (t) => chatsIn.filter(c => c.temp === t).length;

  const exportCsv = () => {
    const header = ['Date', 'Total', ...REFERENCE_GROUPS];
    const body = series.map(s => [bucketLabel(s.bucket) + (s.bucket.from === s.bucket.to ? ' ' + s.bucket.from.slice(0, 4) : ''), s.total, ...REFERENCE_GROUPS.map(g => s.by[g])]);
    body.push(['Total', totals.total, ...REFERENCE_GROUPS.map(g => totals.by[g])]);
    const url = URL.createObjectURL(new Blob([toCsv(header, body)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `leads-${range.from}_to_${range.to}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const periodLabel = range.from === range.to ? fullDay(range.from) : `${fullDay(range.from)} – ${fullDay(range.to)}`;
  const period = `${range.from}_to_${range.to}`;
  const prevLabel = 'in the previous period';
  const filterNote = reference !== 'all' || position !== 'all';

  return (
    <div className="la-root">
      <style>{STYLE}</style>
      <div className="la-head">
        <div>
          <h2>Lead analytics</h2>
          <p>Every WhatsApp lead, counted by the IST day of their first message. {loadedAt ? `Updated ${loadedAt.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' })}.` : ''}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="la-btn" onClick={exportCsv} disabled={!rows}><Download size={14} aria-hidden="true" />Export CSV</button>
          <button type="button" className="la-btn" onClick={refresh} disabled={loading}><RefreshCw size={14} aria-hidden="true" style={loading ? { animation: 'spin 1s linear infinite' } : undefined} />{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
      </div>

      {error && <div className="la-err" role="alert">{error} <button type="button" className="la-btn" onClick={refresh}>Try again</button></div>}
      {!rows && !error && <div className="la-card"><p className="la-note" role="status">Loading leads…</p></div>}

      {rows && (
        <>
          <div className="la-grid" aria-label="At a glance">
            {glance.map(({ label, r, s }) => (
              <Tile key={label} label={label} value={s.total}>
                <div className="la-note">{r.from === r.to ? fullDay(r.from) : `${dayLabel(r.from)} – ${dayLabel(r.to)}`}</div>
                <div className="la-note" style={{ marginTop: 6 }}>
                  <span className="la-sw" style={{ background: GROUP_COLOR['Marketing Leads'] }} /> Marketing <b>{s.marketing}</b>{' · '}
                  <span className="la-sw" style={{ background: GROUP_COLOR['Migration Leads'] }} /> Migration <b>{s.migration}</b>
                </div>
              </Tile>
            ))}
          </div>

          <div className="la-bar" role="group" aria-label="Filters">
            {PRESETS.map(p => <button type="button" key={p.id} className="la-chip" aria-pressed={preset === p.id} onClick={() => setPreset(p.id)}>{p.label}</button>)}
            {preset === 'date' && (
              <label className="la-field">Date <input type="date" value={custom.from || today} max={today} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} /></label>
            )}
            {preset === 'custom' && (
              <>
                <label className="la-field">From <input type="date" value={custom.from} max={today} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} /></label>
                <label className="la-field">To <input type="date" value={custom.to} max={today} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} /></label>
              </>
            )}
            <label className="la-field">Source
              <select value={reference} onChange={e => setReference(e.target.value)}>
                <option value="all">All sources</option>
                {[...REFERENCES, 'Other', 'No reference'].map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            <label className="la-field">Position
              <select value={position} onChange={e => setPosition(e.target.value)}>
                <option value="all">All positions</option>
                {positions.map(p => <option key={p.key} value={p.key}>{p.key} ({p.count})</option>)}
              </select>
            </label>
            <label className="la-field"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} /> Compare with previous period</label>
            <SavedFilters scope="lead-analytics" value={{ preset, custom, reference, position, compare }}
              onApply={(v) => { if (v.preset) setPreset(v.preset); setCustom(v.custom || { from: '', to: '' }); setReference(v.reference || 'all'); setPosition(v.position || 'all'); setCompare(v.compare !== false); }} />
          </div>
          <p className="la-note" style={{ margin: '0 0 12px' }}>Showing <b>{periodLabel}</b>{filterNote ? ' · filtered' : ''}. The four tiles above always show today, yesterday, the last 7 days and this month for all leads.</p>

          <div className="la-grid">
            <Tile label="Leads in this period" value={sum.total}>{compare && <Delta cur={sum.total} prev={sumPrev.total} label={prevLabel} />}</Tile>
            <Tile label="Marketing Leads" value={sum.marketing}>{compare ? <Delta cur={sum.marketing} prev={sumPrev.marketing} label={prevLabel} /> : <span className="la-note">{pct(sum.marketing, sum.total)} of leads</span>}</Tile>
            <Tile label="Migration Leads" value={sum.migration}>{compare ? <Delta cur={sum.migration} prev={sumPrev.migration} label={prevLabel} /> : <span className="la-note">{pct(sum.migration, sum.total)} of leads</span>}</Tile>
            <Tile label="Organic leads" value={sum.organic}><span className="la-note">Organic Leads + Organic Leads Migration + Marketing Organic Leads + Orbit AU Website</span></Tile>
            <Tile label="Toyota, Scania, LinkedIn & others" value={sum.otherSources}><span className="la-note">{pct(sum.otherSources, sum.total)} of leads</span></Tile>
            <Tile label="Screenings booked" value={sum.screenings}><span className="la-note">{pct(sum.screenings, sum.total)} of leads</span></Tile>
            <Tile label="Follow-up date set" value={sum.followUps}><span className="la-note">{pct(sum.followUps, sum.total)} of leads</span></Tile>
            <Tile label="Leads with an email" value={sum.withEmail}><span className="la-note">{pct(sum.withEmail, sum.total)} of leads</span></Tile>
          </div>

          <section className="la-card" style={{ marginBottom: 12 }} aria-label="Leads per day">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div><h3>Leads per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</h3><p className="la-sub">{periodLabel} · {nf.format(sum.total)} leads</p></div>
              <div className="la-seg" role="group" aria-label="Chart or table">
                <button type="button" aria-pressed={view === 'chart'} onClick={() => setView('chart')}><BarChart3 size={13} aria-hidden="true" />Chart</button>
                <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 size={13} aria-hidden="true" />Table</button>
              </div>
            </div>
            <ul className="la-legend">
              {REFERENCE_GROUPS.map(g => <li key={g}><span className="la-sw" style={{ background: GROUP_COLOR[g] }} />{g} <b>{nf.format(totals.by[g])}</b></li>)}
            </ul>
            {view === 'chart' ? <StackedBars series={series} groups={REFERENCE_GROUPS} colors={GROUP_COLOR} name={`leads-per-${buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}-${period}`} /> : <DayTable series={series} groups={REFERENCE_GROUPS} extraLabel="Total" totals={totals} name={`leads-per-${buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}-${period}`} />}
          </section>

          <div className="la-grid wide">
            <section className="la-card"><h3>By source</h3><p className="la-sub">The Reference column, every value</p><BarList items={byReference} total={sum.total} name={`leads-by-source-${period}`} /></section>
            <section className="la-card"><h3>By position</h3><p className="la-sub">Top 10 positions</p><BarList items={byPosition} total={sum.total} name={`leads-by-position-${period}`} /></section>
            <section className="la-card"><h3>Pipeline stage</h3><p className="la-sub">Status column; links and notes typed there show as free text</p><BarList items={stageCounts} total={sum.total} name={`leads-by-stage-${period}`} /></section>
            <section className="la-card"><h3>Where they found us</h3><p className="la-sub">"Lead Source" written in the comments</p><BarList items={bySource} total={sum.total} name={`leads-found-us-via-${period}`} /></section>
            <section className="la-card"><h3>Leads by weekday</h3><p className="la-sub">Which days bring the most leads</p><BarList items={byWeekday} total={sum.total} name={`leads-by-weekday-${period}`} /></section>
          </div>

          <section className="la-card" style={{ marginBottom: 12 }} aria-label="WhatsApp chats">
            <h3>WhatsApp chats</h3>
            <p className="la-sub">Chats that started in this period, from the chat list ({nf.format(conversations.length)} chats loaded)</p>
            <div className="la-grid">
              <Tile label="Chats started" value={chatsIn.length}>{compare && <Delta cur={chatsIn.length} prev={chatsPrev.length} label={prevLabel} />}</Tile>
              <Tile label="Hot" value={temp('hot')}><span className="la-note">{pct(temp('hot'), chatsIn.length)} of chats</span></Tile>
              <Tile label="Warm" value={temp('warm')}><span className="la-note">{pct(temp('warm'), chatsIn.length)} of chats</span></Tile>
              <Tile label="Cold" value={temp('cold')}><span className="la-note">{pct(temp('cold'), chatsIn.length)} of chats</span></Tile>
              <Tile label="Need a human" value={chatsIn.filter(c => c.handover).length}><span className="la-note">Handover requested</span></Tile>
              <Tile label="Screening booked" value={chatsIn.filter(c => c.screening).length}><span className="la-note">Has a screening date</span></Tile>
            </div>
            <StackedBars series={chatSeries} groups={['Chats started']} colors={{ 'Chats started': 'var(--la-s1)' }} height={200} name={`whatsapp-chats-started-${period}`} />
          </section>

          {view === 'chart' && (
            <section className="la-card" style={{ marginBottom: 12 }} aria-label="Day by day">
              <h3>Day by day</h3><p className="la-sub">The same numbers as a table, newest first</p>
              <DayTable series={series} groups={REFERENCE_GROUPS} extraLabel="Total" totals={totals} name={`day-by-day-${period}`} />
            </section>
          )}

          <section className="la-card" aria-label="Data quality">
            <h3>Gaps in the data</h3>
            <p className="la-sub">Counted over all {nf.format(quality.total)} leads. These rows still count in the totals but cannot be placed on a day or in a stage.</p>
            <ul className="la-q">
              <li><b>{nf.format(quality.noDate)}</b> {plural(quality.noDate, 'lead has', 'leads have')} no Date, so {quality.noDate === 1 ? 'it never appears' : 'they never appear'} in a day or date range.</li>
              <li><b>{nf.format(quality.noPosition)}</b> {plural(quality.noPosition, 'lead has', 'leads have')} no Position.</li>
              <li><b>{nf.format(quality.freeTextStatus)}</b> {plural(quality.freeTextStatus, 'lead has', 'leads have')} free text in Status (links, "whatsapp"…) instead of a pipeline stage, and {nf.format(quality.noStatus)} {plural(quality.noStatus, 'has', 'have')} none.</li>
              <li><b>{nf.format(quality.noReference)}</b> {plural(quality.noReference, 'lead has', 'leads have')} no Reference or one that is not in the usual list.</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
