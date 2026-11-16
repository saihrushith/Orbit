import React, { useCallback, useEffect, useState } from 'react';
import { getWebsiteChannels, getWebsiteTraffic } from '../lib/atsClient';
import { CHANNEL_HEAD, channelCells, groupChannels } from '../lib/websiteChannels';
import { DownloadButton, Tile, nf } from './LeadAnalytics';

// Website traffic from Google Analytics (GA4) for the Migration dashboard: visitors, where they came from, what they opened and how many of them became ATS leads.
// The numbers come from the n8n workflow "Orbit Google Analytics" through /api/ats (action analytics); nothing from Google is ever sent to the browser except these totals.

const delta = (cur, prev) => {
  if (prev === undefined || prev === null) return null;
  if (!prev) return cur ? <span className="la-note">nothing in the previous period</span> : <span className="la-note">no change vs previous period</span>;
  const p = Math.round(((cur - prev) / prev) * 100);
  if (!p) return <span className="la-note">no change vs previous period</span>;
  return <span className={`la-delta ${p > 0 ? 'up' : 'down'}`}>{p > 0 ? '▲' : '▼'} {Math.abs(p)}% <span className="la-note">vs {nf.format(prev)}</span></span>;
};
const share = (n, total) => (total ? `${Math.round((n / total) * 1000) / 10}%` : '–');

function Table({ rows, label, name }) {
  const header = [label, 'Visits', 'Visitors', 'Engaged visits', 'Key events'];
  return (
    <>
      <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 6 }}><DownloadButton name={name} header={header} rows={rows.map(r => [r.name, r.sessions, r.activeUsers, r.engagedSessions, r.keyEvents])} /></div>
      <div className="la-scroll">
        <table className="la-table aa-table">
          <thead><tr>{header.map((h, i) => <th key={h} scope="col" className={i === 0 ? 'l' : undefined}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => <tr key={r.name}><td className="l" title={r.name}>{r.name || '(not set)'}</td><td>{nf.format(r.sessions)}</td><td>{nf.format(r.activeUsers)}</td><td>{share(r.engagedSessions, r.sessions)}</td><td>{nf.format(r.keyEvents)}</td></tr>)}
            {!rows.length && <tr><td colSpan={header.length} className="l">Nothing in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// The Traffic acquisition table of Google Analytics; Cross-network, Referral and Unassigned are one row.
function ChannelTable({ channels, name }) {
  const g = groupChannels(channels?.channels, channels?.totals);
  const rows = g.rows.map(channelCells);
  const total = channelCells(g.total);
  const cell = (c) => (typeof c === 'number' ? nf.format(c) : c);
  return (
    <>
      <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 6 }}><DownloadButton name={name} header={CHANNEL_HEAD} rows={[...rows, total]} /></div>
      <div className="la-scroll">
        <table className="la-table aa-table">
          <thead><tr>{CHANNEL_HEAD.map((h, i) => <th key={h} scope="col" className={i === 0 ? 'l' : undefined}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i} className={i === 0 ? 'l' : undefined}>{cell(c)}</td>)}</tr>)}
            {rows.length > 0 && <tr style={{ fontWeight: 700 }}>{total.map((c, i) => <td key={i} className={i === 0 ? 'l' : undefined}>{cell(c)}</td>)}</tr>}
            {!rows.length && <tr><td colSpan={CHANNEL_HEAD.length} className="l">Nothing in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

// One column per day, the height is the number of visits. A table view of the same numbers is the CSV download.
function DailyVisits({ daily, name }) {
  const max = Math.max(1, ...daily.map(d => d.sessions));
  const every = Math.max(1, Math.ceil(daily.length / 12));
  return (
    <div>
      <div role="img" aria-label="Visits per day" style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 150, padding: '4px 0 0' }}>
        {daily.map(d => (
          <div key={d.date} title={`${d.date}: ${nf.format(d.sessions)} visits, ${nf.format(d.activeUsers)} visitors`} style={{ flex: 1, minWidth: 2, height: `${Math.max(2, (d.sessions / max) * 100)}%`, background: 'var(--la-accent, #1f6b52)', borderRadius: '3px 3px 0 0' }} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 2, marginTop: 4 }} aria-hidden="true">
        {daily.map((d, i) => <span key={d.date} style={{ flex: 1, minWidth: 2, fontSize: 10, color: 'var(--la-muted)', overflow: 'visible', whiteSpace: 'nowrap' }}>{i % every === 0 ? d.date.slice(5) : ''}</span>)}
      </div>
      <div className="la-dlrow"><DownloadButton name={name} header={['Date', 'Visits', 'Visitors', 'New visitors', 'Engaged visits', 'Key events']} rows={daily.map(d => [d.date, d.sessions, d.activeUsers, d.newUsers, d.engagedSessions, d.keyEvents])} /></div>
    </div>
  );
}

export default function WebsiteTraffic({ from, to, prevFrom, prevTo, compare, leads, leadsPrev, period, periodLabel }) {
  const [data, setData] = useState(null);
  const [prev, setPrev] = useState(null);
  const [channels, setChannels] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const [cur, before, byChannel] = await Promise.all([getWebsiteTraffic(from, to), compare ? getWebsiteTraffic(prevFrom, prevTo).catch(() => null) : Promise.resolve(null), getWebsiteChannels(from, to).catch(() => null)]);
      setData(cur); setPrev(before); setChannels(byChannel);
    } catch (e) { setData(null); setError(e.message); }
    setBusy(false);
  }, [from, to, prevFrom, prevTo, compare]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="la-err" role="alert">Website traffic could not be loaded: {error} <button type="button" className="la-btn" onClick={load}>Try again</button></div>;
  if (!data) return <div className="la-card"><p className="la-note" role="status">{busy ? 'Loading the website traffic…' : 'No data.'}</p></div>;

  const t = data.totals;
  const pt = prev?.totals;
  const per100 = t.sessions ? Math.round((leads / t.sessions) * 1000) / 10 : 0;
  return (
    <>
      <p className="la-note" style={{ margin: '0 0 10px' }}>From Google Analytics (GA4) · {periodLabel}. A visit is one session on the website; key events are the actions you marked as key in Google Analytics.</p>
      <div className="la-grid">
        <Tile label="Visitors" value={t.activeUsers}>{compare && delta(t.activeUsers, pt?.activeUsers)}</Tile>
        <Tile label="Visits" value={t.sessions}>{compare && delta(t.sessions, pt?.sessions)}</Tile>
        <Tile label="New visitors" value={t.newUsers}><span className="la-note">{share(t.newUsers, t.activeUsers)} of visitors</span></Tile>
        <Tile label="Engaged visits" value={t.engagedSessions}><span className="la-note">{share(t.engagedSessions, t.sessions)} of visits</span></Tile>
        <Tile label="Key events" value={t.keyEvents}>{compare && delta(t.keyEvents, pt?.keyEvents)}</Tile>
        <Tile label="ATS leads per 100 visits" value={per100}><span className="la-note">{nf.format(leads)} Migration leads · {nf.format(t.sessions)} visits{compare && leadsPrev !== undefined ? ` · before: ${nf.format(leadsPrev)} leads` : ''}</span></Tile>
      </div>
      <section className="la-card" style={{ margin: '12px 0' }}>
        <h3>Visits per day</h3><p className="la-sub">{periodLabel}</p>
        {data.daily.length ? <DailyVisits daily={data.daily} name={`website-visits-per-day-${period}`} /> : <p className="la-note">No visits in this period.</p>}
      </section>
      {channels && <section className="la-card" style={{ margin: '0 0 12px' }}><h3>By channel</h3><p className="la-sub">Traffic acquisition, Session primary channel group. Cross-network, Referral and Unassigned are shown together.</p><ChannelTable channels={channels} name={`website-channels-${period}`} /></section>}
      <div className="la-grid wide">
        <section className="la-card"><h3>Where visitors came from</h3><p className="la-sub">Source / medium, top 15</p><Table rows={data.sourceMedium} label="Source / medium" name={`website-sources-${period}`} /></section>
        <section className="la-card"><h3>Campaigns</h3><p className="la-sub">The campaign name in the link (UTM), top 15</p><Table rows={data.campaigns} label="Campaign" name={`website-campaigns-${period}`} /></section>
        <section className="la-card"><h3>First page opened</h3><p className="la-sub">Landing page, top 15</p><Table rows={data.landingPages} label="Landing page" name={`website-landing-pages-${period}`} /></section>
        <section className="la-card"><h3>Countries</h3><p className="la-sub">Top 15</p><Table rows={data.countries} label="Country" name={`website-countries-${period}`} /></section>
      </div>
    </>
  );
}
