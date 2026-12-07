import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { getCustomers } from '../lib/atsClient';
import { rateText, summarizeCustomers } from '../lib/customers';
import { daysBetween } from '../lib/leadAnalytics';
import { salesDayOf } from '../lib/taskRules';
import { scopeOfReference } from '../lib/atsScope';
import LeadSort, { useLeadSort } from './LeadSort';
import { sortLeads } from '../lib/leadSort';
import { formatIstTime } from '../lib/phoneCopy';

// The Customers tab of the Sales team portal: the leads that were converted (the Converted comment), who converted them and when,
// and the conversion numbers. A sales person sees their own side (Marketing for Vivek, Migration for Deeksha and Harry), an admin sees everything.
const nf = new Intl.NumberFormat('en-IN');
const days = (n) => (n === null || n === undefined ? '–' : `${(Math.round(n * 10) / 10).toLocaleString('en-IN')} days`);
const dayText = (iso) => (iso ? formatIstTime(iso).split(',')[0] : '–');
const monthLabel = (month) => new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));
const dayLabel = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }).format(new Date(`${day}T12:00:00+05:30`));
const GREEN = '#0f7a4f';

function Bars({ items, color = GREEN }) {
  const top = Math.max(1, ...items.map(i => i.n));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {items.map(i => (
        <div key={i.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px,170px) minmax(0,1fr) 48px', gap: 12, alignItems: 'center' }}>
          <span className="st-muted" style={{ fontSize: 13 }}>{i.label}</span>
          <div className="st-bar" style={{ height: 10 }}><i style={{ width: `${(i.n / top) * 100}%`, background: color, minWidth: i.n ? 3 : 0 }} /></div>
          <span style={{ textAlign: 'right' }}>{nf.format(i.n)}</span>
        </div>
      ))}
    </div>
  );
}

const SIDES = [['all', 'All'], ['marketing', 'Marketing'], ['migration', 'Migration']];
const SIDE_PEOPLE = { marketing: ['Vivek'], migration: ['Deeksha', 'Harry'] };

// split: the admin's view, with the customers divided into Marketing and Migration (by the reference of the lead).
export default function CustomersView({ rev = 0, split = false }) {
  const [side, setSide] = useState('all');
  const leadSort = useLeadSort(side);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const load = async () => {
    setBusy(true); setError('');
    try { setData(await getCustomers()); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  useEffect(() => { load(); }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = data?.today || salesDayOf();
  const sideRows = useMemo(() => (data?.rows || []).filter(r => side === 'all' || scopeOfReference(r.reference) === side), [data, side]);
  const sideLeads = useMemo(() => Object.fromEntries(Object.entries(data?.leadsByPerson || {}).filter(([p]) => side === 'all' || SIDE_PEOPLE[side].includes(p))), [data, side]);
  const s = useMemo(() => summarizeCustomers(sideRows, sideLeads, today), [sideRows, sideLeads, today]);
  const needle = q.trim().toLowerCase();
  const shown = sortLeads(sideRows.filter(r => !needle || `${r.name} ${r.reference} ${r.position} ${r.converted_by} ${r.note}`.toLowerCase().includes(needle)), leadSort.sort, {
    now: leadSort.now, locationOf: row => row.location, nameOf: row => row.name, dateOf: row => row.converted_at
  });
  const isAll = data?.scope === 'all';

  return (
    <>
      <div className="st-head-tools" style={{ marginBottom: 14 }}>
        {split && (
          <div className="st-seg" role="group" aria-label="Side">
            {SIDES.map(([key, label]) => <button key={key} type="button" aria-pressed={side === key} onClick={() => setSide(key)}>{label}{data ? <small style={{ marginLeft: 6 }}>{nf.format(key === 'all' ? data.rows.length : data.rows.filter(r => scopeOfReference(r.reference) === key).length)}</small> : null}</button>)}
          </div>
        )}
        <label className="st-search"><Search size={16} /><input type="search" className="st-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, position, note" aria-label="Search customers" /></label>
        <LeadSort {...leadSort} />
        <button type="button" className="st-btn" onClick={load} disabled={busy}><RefreshCw size={16} className={busy ? 'st-spin' : ''} />Refresh</button>
      </div>
      {error && <p role="alert" className="st-alert">{error}</p>}
      {!data && !error && <p className="st-hint">Loading the customers</p>}
      {data && (
        <>
          <dl className="st-strip">
            <div><dt><i className="st-dot green" />Customers</dt><dd>{nf.format(s.total)}</dd></div>
            <div><dt>Conversion rate</dt><dd>{rateText(s.total, s.leads)}<small>of {nf.format(s.leads)} leads worked</small></dd></div>
            <div><dt>Last 7 days</dt><dd>{nf.format(s.last7)}</dd></div>
            <div><dt>Last 30 days</dt><dd>{nf.format(s.last30)}</dd></div>
            <div><dt>Lead to customer</dt><dd>{days(s.avgDays)}<small>{s.medianDays === null ? 'average' : `average, median ${days(s.medianDays)}`}</small></dd></div>
          </dl>

          <div className="st-grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16, marginBottom: 16 }}>
            <section className="st-panel">
              <header><h3>Conversion by person</h3><p>Customers out of the leads each person worked</p></header>
              <div className="st-scroll" style={{ maxHeight: 'none' }}>
                <table className="st-table">
                  <thead><tr><th>Person</th><th className="r">Customers</th><th className="r">Leads worked</th><th className="r">Conversion rate</th></tr></thead>
                  <tbody>
                    {s.byPerson.map(p => <tr key={p.person} style={{ cursor: 'default' }}><td>{p.person}</td><td className="r">{nf.format(p.customers)}</td><td className="r">{nf.format(p.leads)}</td><td className="r">{rateText(p.customers, p.leads)}</td></tr>)}
                    {s.byPerson.length > 1 && <tr style={{ cursor: 'default' }}><td><b>All</b></td><td className="r"><b>{nf.format(s.total)}</b></td><td className="r"><b>{nf.format(s.leads)}</b></td><td className="r"><b>{rateText(s.total, s.leads)}</b></td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="st-panel">
              <header><h3>Customers each month</h3><p>The last six months · India time</p></header>
              <div className="st-body" style={{ padding: 16 }}><Bars items={s.monthly.map(m => ({ label: monthLabel(m.month), n: m.n }))} /></div>
            </section>
            <section className="st-panel">
              <header><h3>Where customers came from</h3><p>By reference</p></header>
              <div className="st-body" style={{ padding: 16 }}>{s.byReference.length ? <Bars items={s.byReference} /> : <p className="st-hint">No customers yet</p>}</div>
            </section>
            <section className="st-panel">
              <header><h3>Positions that convert</h3><p>The most common positions</p></header>
              <div className="st-body" style={{ padding: 16 }}>{s.byPosition.length ? <Bars items={s.byPosition} /> : <p className="st-hint">No customers yet</p>}</div>
            </section>
          </div>
          <section className="st-panel" style={{ marginBottom: 16 }}>
            <header><h3>Customers in the last 14 days</h3><p>Leads converted each day</p></header>
            <div className="st-body" style={{ padding: 16 }}><Bars items={s.daily.map(d => ({ label: dayLabel(d.day), n: d.n }))} /></div>
          </section>

          <section className="st-panel">
            <header><h3>All customers</h3><p>{nf.format(shown.length)} of {nf.format(sideRows.length)}{isAll ? '' : ' on your side'}</p></header>
            <div className="st-scroll">
              <table className="st-table">
                <thead><tr><th>Customer</th><th>Reference</th><th>Position</th><th>Converted by</th><th>Converted on</th><th className="r">Days to convert</th><th>Note</th></tr></thead>
                <tbody>
                  {shown.map(r => (
                    <tr key={r.lead_id} style={{ cursor: 'default' }}>
                      <td>{r.name || 'No name'}</td><td>{r.reference || '–'}</td><td>{r.position || '–'}</td><td>{String(r.converted_by || '').split(' ')[0] || '–'}</td>
                      <td>{dayText(r.converted_at)}</td>
                      <td className="r">{r.came && r.converted_at ? daysFromCame(r) : '–'}</td>
                      <td style={{ overflowWrap: 'anywhere' }}>{r.note || <span className="st-muted">–</span>}</td>
                    </tr>
                  ))}
                  {!shown.length && <tr style={{ cursor: 'default' }}><td colSpan={7} className="st-muted" style={{ padding: 16 }}>{needle ? 'No customer matches this search.' : 'No customer yet. Choose Converted when you save a comment on a lead that became a customer.'}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

// Whole days from the day the lead came to the day it was converted (never negative).
function daysFromCame(r) {
  return Math.max(0, daysBetween(r.came, salesDayOf(Date.parse(r.converted_at))));
}
