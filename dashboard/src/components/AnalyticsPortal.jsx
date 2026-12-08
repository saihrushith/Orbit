import React, { lazy, Suspense, useMemo, useState } from 'react';
import { ArrowLeft, LogOut } from 'lucide-react';
import { addDays } from '../lib/leadAnalytics';
import { buildMigrationReport } from '../lib/metaReport';
import { periodText } from '../lib/metaReportXlsx';
import { useReportData, useReportRange } from '../lib/useReportFeed';
import { STYLE } from './LeadAnalytics';

const MetaAdsReport = lazy(() => import('./MetaAdsReport'));
const WebsiteTraffic = lazy(() => import('./WebsiteTraffic'));
const AutoEmails = lazy(() => import('./AutoEmails'));

// The Analytics portal: Meta ads, Google Analytics and the automatic emails in one place. The tabs share one pair of dates and one load of the ATS and Meta data.
const TABS = [
  { id: 'marketing', label: 'Marketing performance' },
  { id: 'migration', label: 'Migration performance' },
  { id: 'combined', label: 'Combined' },
  { id: 'google', label: 'Google Analytics' },
  { id: 'email', label: 'Email' }
];

const dayCount = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

// Google Analytics for the picked days, compared with the same number of days just before them. "Leads per 100 visits" counts the Migration leads of each period.
function GoogleAnalyticsTab({ range, feed }) {
  const { today, from, to, setFrom, setTo, valid } = range;
  const prev = useMemo(() => {
    if (!valid) return null;
    const prevTo = addDays(from, -1);
    return { from: addDays(prevTo, -(dayCount(from, to) - 1)), to: prevTo };
  }, [from, to, valid]);
  const leads = useMemo(() => {
    if (!feed.data || !valid) return { now: 0, before: undefined };
    const count = (a, b) => buildMigrationReport({ ...feed.data, from: a, to: b }).comments.added;
    return { now: count(from, to), before: count(prev.from, prev.to) };
  }, [feed.data, from, to, prev, valid]);

  return (
    <div className="la-root" style={{ flex: 1, minWidth: 0 }}>
      <style>{STYLE}</style>
      <div className="la-head">
        <div>
          <h2>Google Analytics</h2>
          <p>Visitors to the Orbit website, where they came from and what they opened. All days are India time.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 13 }}>Start <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} aria-label="Start date" /></label>
          <label style={{ fontSize: 13 }}>End <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} aria-label="End date" /></label>
        </div>
      </div>
      {!valid && <div className="la-card"><p className="la-note" role="status">Pick a start date that is not after the end date, and no day in the future.</p></div>}
      {valid && <Suspense fallback={null}>
        <WebsiteTraffic from={from} to={to} prevFrom={prev.from} prevTo={prev.to} compare leads={leads.now} leadsPrev={feed.data ? leads.before : undefined}
          period={`${from}_to_${to}`} periodLabel={periodText(from, to)} />
      </Suspense>}
    </div>
  );
}

export default function AnalyticsPortal({ member, onSwitchPortal, onLogout }) {
  const [tab, setTab] = useState('marketing');
  const range = useReportRange();
  const feed = useReportData();

  return (
    <div style={{ width: '100%', height: '100vh', display: 'flex', flexDirection: 'column', minHeight: 0, backgroundColor: 'var(--wa-app-bg)', fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)' }}>
        <button type="button" onClick={onSwitchPortal} className="la-btn" style={btn}><ArrowLeft size={15} aria-hidden="true" />Portals</button>
        <h1 style={{ fontSize: 17, fontWeight: 800, margin: 0, color: 'var(--wa-text-primary)' }}>Analytics</h1>
        <span style={{ flex: 1 }} />
        {member?.name && <span style={{ fontSize: 13, color: 'var(--wa-text-secondary)' }}>{member.name}</span>}
        <button type="button" onClick={onLogout} style={btn}><LogOut size={15} aria-hidden="true" />Sign out</button>
      </header>
      <div role="tablist" aria-label="Analytics" style={{ display: 'flex', gap: 4, padding: '8px 16px 0', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)', overflowX: 'auto' }}>
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: tab === t.id ? 700 : 500, padding: '8px 14px', whiteSpace: 'nowrap',
              color: tab === t.id ? 'var(--wa-green)' : 'var(--wa-text-secondary)', borderBottom: tab === t.id ? '3px solid var(--wa-green)' : '3px solid transparent', marginBottom: -1 }}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {tab === 'google'
          ? <GoogleAnalyticsTab range={range} feed={feed} />
          : tab === 'email'
            ? <Suspense fallback={null}><AutoEmails range={range} canControl={member?.role === 'admin'} /></Suspense>
            : <Suspense fallback={null}><MetaAdsReport key={tab} kind={tab} range={range} feed={feed} /></Suspense>}
      </div>
    </div>
  );
}

const btn = { display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid var(--wa-border)', background: 'transparent', color: 'var(--wa-text-primary)', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };
