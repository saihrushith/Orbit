import React, { lazy, Suspense, useState } from 'react';

const LeadAnalytics = lazy(() => import('./LeadAnalytics'));
const AnalyticsView = lazy(() => import('./AnalyticsView'));

const TABS = [
  { id: 'leads', label: 'Lead analytics' },
  { id: 'candidates', label: 'Candidate table' }
];

// The Stats tab: the new lead counts first, the existing per-candidate table one click away.
export default function AnalyticsHub({ conversations, onSelectConversation, onLogout }) {
  const [tab, setTab] = useState('leads');
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: 'var(--wa-app-bg)' }}>
      <div role="tablist" aria-label="Statistics" style={{ display: 'flex', gap: 4, padding: '8px 16px 0', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)' }}>
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            style={{
              border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: tab === t.id ? 700 : 500,
              padding: '8px 14px', color: tab === t.id ? 'var(--wa-green)' : 'var(--wa-text-secondary)',
              borderBottom: tab === t.id ? '3px solid var(--wa-green)' : '3px solid transparent', marginBottom: -1
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        <Suspense fallback={null}>
          {tab === 'leads'
            ? <div style={{ flex: 1, minWidth: 0 }}><LeadAnalytics conversations={conversations} /></div>
            : <AnalyticsView conversations={conversations} onSelectConversation={onSelectConversation} onLogout={onLogout} />}
        </Suspense>
      </div>
    </div>
  );
}
