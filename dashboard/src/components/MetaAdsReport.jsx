import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { getWebsiteChannels } from '../lib/atsClient';
import { buildMetaReport, buildMigrationReport } from '../lib/metaReport';
import { buildCombinedReport } from '../lib/combinedReport';
import { useReportData, useReportRange } from '../lib/useReportFeed';
import { periodText } from '../lib/metaReportXlsx';
import { downloadBlob, downloadCsv } from '../lib/download';
import { STYLE, nf } from './LeadAnalytics';
import RowFilters, { HeaderFilter, applyRowFilters, columnOptions, filterSummary } from './RowFilters';
import SavedFilters from './SavedFilters';

// The "Marketing performance", "Migration performance" and "Combined" tabs: pick a start and an end date, check the numbers, download them as an Excel
// report. All the numbers come from lib/metaReport.js (one `layout` per report) and the file from lib/metaReportXlsx.js; this only draws the layout.
const BUILDERS = { marketing: buildMetaReport, migration: buildMigrationReport, combined: buildCombinedReport };
const HEADINGS = { marketing: 'Marketing performance', migration: 'Migration performance', combined: 'Combined performance' };
const NEEDS_TRAFFIC = ['migration', 'combined']; // these reports carry the Google Analytics website traffic

const TILE_STYLE = `
.mr-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:0 0 14px}
.mr-tile{border-radius:14px;padding:16px 18px;color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.12)}
.mr-tile .t{font-size:13px;font-weight:600;opacity:.92;letter-spacing:.2px}
.mr-tile .n{font-size:38px;font-weight:800;line-height:1.1;margin:4px 0 2px;font-variant-numeric:tabular-nums}
.mr-tile .s{font-size:12px;opacity:.9}
.mr-blue{background:linear-gradient(135deg,#1d4ed8,#3b82f6)}
.mr-green{background:linear-gradient(135deg,#047857,#10b981)}
.mr-orange{background:linear-gradient(135deg,#c2410c,#f59e0b)}
.mr-slate{background:linear-gradient(135deg,#334155,#64748b)}
.mr-rows{max-height:380px;overflow:auto;border:1px solid var(--la-border);border-radius:10px}
.mr-rows th{position:sticky;top:0;background:var(--la-surface)}
`;

const rupees = (v) => (v === null || v === undefined ? '–' : `₹${nf.format(Math.round(v * 100) / 100)}`);
// A layout cell: text as it is, a number with thousands separators, { money } in rupees, a dash when empty.
const show = (c) => {
  if (c === null || c === undefined) return '–';
  if (typeof c === 'object' && 'money' in c) return rupees(c.money);
  return typeof c === 'number' ? nf.format(c) : String(c);
};

function Table({ head, rows, foot, headExtra }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="la-table aa-table">
        <thead><tr>{head.map((h, i) => <th key={`${h}-${i}`} className={i ? '' : 'l'}>{headExtra ? <span className="rf-h">{h}{headExtra(i)}</span> : h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? '' : 'l'}>{show(c)}</td>)}</tr>)}
          {foot && <tr style={{ fontWeight: 700 }}>{foot.map((c, j) => <td key={j} className={j ? '' : 'l'}>{show(c)}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

// `range` and `feed` (from lib/useReportFeed.js) are given by the Analytics portal so every tab shares the days and the loaded data; on its own the report keeps its own.
export default function MetaAdsReport({ kind = 'marketing', range = null, feed = null }) {
  const own = useReportRange();
  const { today, from, to, setFrom, setTo, valid } = range || own;
  const ownFeed = useReportData(!feed);
  const { data, error: loadError, reload: loadAll } = feed || ownFeed;
  const [failure, setFailure] = useState('');
  const error = failure || loadError;
  const [busy, setBusy] = useState(false);
  const [traffic, setTraffic] = useState({ key: '', data: null, error: '' }); // Google Analytics channels of the picked days (Migration only)
  const [sel, setSel] = useState({});     // column filters, one set per lead list (each list filters and counts on its own, like its own sheet)
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!NEEDS_TRAFFIC.includes(kind) || !valid) return undefined;
    let live = true;
    const key = `${from}_${to}`;
    getWebsiteChannels(from, to).then(d => { if (live) setTraffic({ key, data: d, error: '' }); }).catch(e => { if (live) setTraffic({ key, data: null, error: e?.message || 'Google Analytics did not answer.' }); });
    return () => { live = false; };
  }, [kind, from, to, valid]);
  const trafficNow = traffic.key === `${from}_${to}` ? traffic : { data: null, error: '' };
  const trafficLoading = NEEDS_TRAFFIC.includes(kind) && valid && traffic.key !== `${from}_${to}`; // the Excel waits for the website traffic so it is never missing from the file
  const report = useMemo(() => (data && valid ? BUILDERS[kind]({ ...data, from, to, ...(NEEDS_TRAFFIC.includes(kind) ? { traffic: trafficNow.data, trafficError: trafficNow.error } : {}) }) : null), [data, from, to, valid, kind, trafficNow.data, trafficNow.error]);
  const layout = report?.layout;
  const selOf = (l) => sel[l.title] || {};
  const lists = useMemo(() => (layout ? layout.lists.map(l => ({ ...l, all: l.rows.length, source: l.rows, rows: applyRowFilters(l.rows, sel[l.title] || {}, q) })) : []), [layout, sel, q]);
  const activeColumns = Object.values(sel).reduce((n, s) => n + Object.values(s).filter(v => v && v.length).length, 0);
  const filtered = activeColumns > 0 || q.trim() !== '';

  const download = async () => {
    if (!report) return;
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default;
      const { buildWorkbook } = await import('../lib/metaReportXlsx');
      // With filters on, the lead lists in the file are the filtered rows, marked as filtered, with the filters written under "How this is counted".
      const out = filtered
        ? { ...report, layout: { ...layout, fileName: layout.fileName.replace(/\.xlsx$/, '_filtered.xlsx'), lists: lists.map(l => ({ ...l, title: `${l.title} (filtered)` })), notes: [...layout.notes, ...lists.filter(l => filterSummary(report.rowHeader, selOf(l), q)).map(l => `Row filters on ${l.title}: ${filterSummary(report.rowHeader, selOf(l), q)}`)] } }
        : report;
      const buffer = await buildWorkbook(ExcelJS, out).xlsx.writeBuffer();
      downloadBlob(out.layout.fileName, new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (e) { setFailure(e?.message || 'Could not make the file.'); }
    setBusy(false);
  };

  return (
    <div className="la-root" style={{ flex: 1, minWidth: 0 }}>
      <style>{STYLE}{TILE_STYLE}</style>
      <div className="la-head">
        <div>
          <h2>{HEADINGS[kind]}</h2>
          <p>Pick the start and end date, check the numbers, then download the Excel report. All days are India time.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 13 }}>Start <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} aria-label="Start date" /></label>
          <label style={{ fontSize: 13 }}>End <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} aria-label="End date" /></label>
          <button type="button" className="la-btn" onClick={loadAll} aria-label="Refresh"><RefreshCw size={14} aria-hidden="true" />Refresh</button>
          <button type="button" className="la-btn" onClick={download} disabled={!report || busy || trafficLoading}><Download size={14} aria-hidden="true" />{busy ? 'Making file…' : filtered ? 'Download Excel (filtered)' : 'Download Excel'}</button>
        </div>
      </div>
      {error && <div className="la-card" role="alert"><p className="la-note">{error}</p></div>}
      {!valid && <div className="la-card"><p className="la-note" role="status">Pick a start date that is not after the end date, and no day in the future.</p></div>}
      {NEEDS_TRAFFIC.includes(kind) && trafficNow.error && <div className="la-card" role="status"><p className="la-note">Website traffic (Google Analytics) is not in this report: {trafficNow.error}</p></div>}
      {valid && !report && !error && <div className="la-card"><p className="la-note" role="status">Loading…</p></div>}
      {layout && (
        <>
          <p className="la-note" style={{ margin: '0 0 8px' }}>Reporting period: {periodText(from, to)}</p>
          <div className="mr-tiles" role="group" aria-label="Lead totals">
            {layout.tiles.map(t => (
              <div key={t.label} className={`mr-tile mr-${t.color}`}>
                <div className="t">{t.label}</div>
                <div className="n">{nf.format(t.value)}</div>
                <div className="s">{t.sub}</div>
              </div>
            ))}
          </div>
          {layout.blocks.map(b => (
            <section key={b.title} className="la-card" style={{ marginBottom: 12 }}>
              <h3>{b.title}</h3>
              <Table head={b.head} rows={b.rows} foot={b.total} />
              {b.note && <p className="la-sub">{b.note}</p>}
            </section>
          ))}
          {layout.lists.length > 0 && <>
            <p className="la-sub" style={{ margin: '14px 0 6px' }}>{layout.listNote}</p>
            <RowFilters count={activeColumns} onClear={() => setSel({})} q={q} onQ={setQ}
              extra={<SavedFilters scope={`report:${kind}`} canSave={filtered} value={{ sel, q }} onApply={(v) => { setSel(v.sel || {}); setQ(v.q || ''); }} />} />
          </>}
          {lists.map(l => (
            <section key={l.title} className="la-card" style={{ marginBottom: 12 }}>
              <h3>{l.title} ({nf.format(l.rows.length)}{filtered ? ` of ${nf.format(l.all)}` : ''})</h3>
              <p className="la-sub">{l.note}</p>
              {l.rows.length > 0 && <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 6 }}>
                <button type="button" className="la-btn la-dl" onClick={() => downloadCsv(`${kind}-${l.title.toLowerCase().replace(/\s+/g, '-')}-${from}_to_${to}${filtered ? '-filtered' : ''}`, report.rowHeader, l.rows)}><Download size={13} aria-hidden="true" />Download these {nf.format(l.rows.length)} rows (CSV)</button>
              </div>}
              {l.all > 0
                ? <div className="mr-rows"><Table head={report.rowHeader} rows={l.rows} headExtra={(i) => (
                  <HeaderFilter label={String(report.rowHeader[i])} getOptions={() => columnOptions(l.source, selOf(l), q, i)} selected={selOf(l)[i]} onChange={(v) => setSel(s => ({ ...s, [l.title]: { ...(s[l.title] || {}), [i]: v } }))} />
                )} /></div>
                : <p className="la-note" role="status">No leads in this period.</p>}
              {l.all > 0 && l.rows.length === 0 && <p className="la-note" role="status">No rows match the filters.</p>}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
