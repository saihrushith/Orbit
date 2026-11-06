import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { getSalesDay, loadAts } from '../lib/atsClient';
import { fetchAdContacts, fetchMeta } from '../lib/adData';
import { addDays, todayInIst } from '../lib/leadAnalytics';
import { buildMetaReport } from '../lib/metaReport';
import { periodText, reportFileName } from '../lib/metaReportXlsx';
import { downloadBlob } from '../lib/download';
import { STYLE, nf } from './LeadAnalytics';

// The "Meta ads performance" tab: pick a start and an end date, check the numbers, download them as an Excel report laid out like
// the team's template. All the work is in lib/metaReport.js (numbers) and lib/metaReportXlsx.js (the file).
const rupees = (v) => (v === null || v === undefined ? '–' : `₹${nf.format(Math.round(v * 100) / 100)}`);
const MAX_SALES_SPAN = 31;   // the sales route answers at most 31 days at a time

async function loadSalesEvents(from, to) {
  const events = [];
  for (let start = from; start <= to; start = addDays(start, MAX_SALES_SPAN)) {
    const end = addDays(start, MAX_SALES_SPAN - 1) < to ? addDays(start, MAX_SALES_SPAN - 1) : to;
    const res = await getSalesDay(start, end);
    events.push(...(res.events || []));
  }
  return events;
}

function Table({ head, rows, foot }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="la-table aa-table">
        <thead><tr>{head.map((h, i) => <th key={h} className={i ? '' : 'l'}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? '' : 'l'}>{c}</td>)}</tr>)}
          {foot && <tr style={{ fontWeight: 700 }}>{foot.map((c, j) => <td key={j} className={j ? '' : 'l'}>{c}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function MetaAdsReport() {
  const today = todayInIst();
  const [from, setFrom] = useState(() => addDays(today, -6));
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [salesEvents, setSalesEvents] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to && to <= today;

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [insights, ats, adContacts] = await Promise.all([fetchMeta(), loadAts('ats'), fetchAdContacts()]);
      setData({ insights, ats: ats.rows || [], adContacts });
    } catch (e) { setError(e?.message || 'Could not load the data.'); }
  }, []);
  useEffect(() => { loadAll(); }, [loadAll]);

  // Who commented on which lead comes from the admin-only sales route; for other logins that table is left out.
  useEffect(() => {
    if (!valid) return undefined;
    let live = true;
    setSalesEvents(null);
    loadSalesEvents(from, to).then(e => { if (live) setSalesEvents(e); }).catch(() => { if (live) setSalesEvents(null); });
    return () => { live = false; };
  }, [from, to, valid]);

  const report = useMemo(() => (data && valid ? buildMetaReport({ ...data, from, to, salesEvents }) : null), [data, from, to, valid, salesEvents]);

  const download = async () => {
    if (!report) return;
    setBusy(true);
    try {
      const ExcelJS = (await import('exceljs/dist/exceljs.min.js')).default;
      const { buildWorkbook } = await import('../lib/metaReportXlsx');
      const buffer = await buildWorkbook(ExcelJS, report).xlsx.writeBuffer();
      downloadBlob(reportFileName(from, to), new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } catch (e) { setError(e?.message || 'Could not make the file.'); }
    setBusy(false);
  };

  return (
    <div className="la-root" style={{ flex: 1, minWidth: 0 }}>
      <style>{STYLE}</style>
      <div className="la-head">
        <div>
          <h2>Meta ads performance</h2>
          <p>Pick the start and end date, check the numbers, then download the Excel report. All days are India time.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 13 }}>Start <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} aria-label="Start date" /></label>
          <label style={{ fontSize: 13 }}>End <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} aria-label="End date" /></label>
          <button type="button" className="la-btn" onClick={loadAll} aria-label="Refresh"><RefreshCw size={14} aria-hidden="true" />Refresh</button>
          <button type="button" className="la-btn" onClick={download} disabled={!report || busy}><Download size={14} aria-hidden="true" />{busy ? 'Making file…' : 'Download Excel'}</button>
        </div>
      </div>
      {error && <div className="la-card" role="alert"><p className="la-note">{error}</p></div>}
      {!valid && <div className="la-card"><p className="la-note" role="status">Pick a start date that is not after the end date, and no day in the future.</p></div>}
      {valid && !report && !error && <div className="la-card"><p className="la-note" role="status">Loading…</p></div>}
      {report && (
        <>
          <p className="la-note" style={{ margin: '0 0 8px' }}>Reporting period: {periodText(from, to)}</p>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Leads</h3>
            <Table head={['Metric', 'Current period']} rows={[
              ['Meta Leads', nf.format(report.top.metaLeads)],
              ['   Whatsapp leads (AHC AD SETS, AHPRA Registered Radiographer)', nf.format(report.top.whatsappLeads)],
              ['   Form leads (Candidates AL)', nf.format(report.top.formLeads)],
              ['Orbit AU Organic Leads', nf.format(report.top.organic)],
              ['Total Leads', nf.format(report.top.total)]
            ]} />
          </section>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Ad spend (₹)</h3>
            <Table head={['Metric', 'Current period']} rows={[
              ['Whatsapp Leads (AHC AD SETS, AHPRA Registered Radiographer)', rupees(report.spend.whatsapp)],
              ['Cost per lead (₹)', rupees(report.spend.whatsappCostPerLead)],
              ['Form Leads (Candidate AL)', rupees(report.spend.form)],
              ['Cost per lead (₹)', rupees(report.spend.formCostPerLead)],
              ['Impressions', nf.format(report.spend.impressions)],
              ['Reach (sum of ads)', nf.format(report.spend.reach)],
              ['Clicks', nf.format(report.spend.clicks)],
              ['Healthcare ad spend (₹)', rupees(report.spend.healthcare)]
            ]} />
          </section>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Leads Performance by Role</h3>
            <Table head={['Role', 'Leads (Meta)', 'ATS leads from Meta']} rows={report.roles.map(r => [r.role, nf.format(r.metaLeads), nf.format(r.atsLeads)])}
              foot={['Total', nf.format(report.roles.reduce((t, r) => t + r.metaLeads, 0)), nf.format(report.roles.reduce((t, r) => t + r.atsLeads, 0))]} />
          </section>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Cost per Qualified ATS Lead</h3>
            <Table head={['Side', 'Ad spend (₹)', 'ATS leads', 'Cost per ATS lead (₹)']} rows={report.cost.map(c => [c.side, rupees(c.spend), nf.format(c.ats), rupees(c.costPerAts)])} />
          </section>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Orbit AU Organic Leads by role</h3>
            <Table head={['Role', 'Leads']} rows={report.roles.map(r => [r.role, nf.format(r.organic)])} />
          </section>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Sales Analytics</h3>
            {report.sales
              ? <Table head={['Person', 'Total Leads added', 'Leads worked']} rows={report.sales.rows.map(p => [p.name, nf.format(p.added), nf.format(p.worked)])}
                foot={['Leads added in this period (all people)', nf.format(report.sales.totalAdded), '']} />
              : <p className="la-note" role="status">Loading who worked the leads (admins only)…</p>}
          </section>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Relevant leads</h3>
            <p className="la-sub">Only the positions OT, Radiographer, Sonographer, Speech Pathologist and Podiatrist. The rows themselves are in the Excel file.</p>
            <Table head={['List', 'Rows']} rows={[['Form leads', nf.format(report.rows.form.length)], ['Whatsapp leads', nf.format(report.rows.whatsapp.length)], ['Website leads', nf.format(report.rows.website.length)]]} />
          </section>
        </>
      )}
    </div>
  );
}
