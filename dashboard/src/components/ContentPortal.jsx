import React, { lazy, Suspense, useState } from 'react';
import { ArrowLeft, LogOut } from 'lucide-react';
import { CSS } from './content/contentUi';

const SocialPosts = lazy(() => import('./content/SocialPosts'));
const BlogPosts = lazy(() => import('./content/BlogPosts'));

// The Content studio (admins only): the social posts and the blogs the automations make, to read, preview, approve and send back.
// The Google Sheets stay the source of truth for now, so the automations keep working on them and nothing is lost.
const TABS = [
  { id: 'social', label: 'Social posts' },
  { id: 'blogs', label: 'Blogs' }
];

export default function ContentPortal({ member, onSwitchPortal, onLogout }) {
  const [tab, setTab] = useState('social');
  return (
    <div className="cs-root" style={{ width: '100%', height: '100vh', display: 'flex', flexDirection: 'column', minHeight: 0, backgroundColor: 'var(--wa-app-bg)' }}>
      <style>{CSS}</style>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 24px', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)' }}>
        <button type="button" className="cs-btn quiet" onClick={onSwitchPortal}><ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />Portals</button>
        <h1 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>Content studio</h1>
        <span style={{ flex: 1 }} />
        {member?.name && <span className="cs-note">{member.name}</span>}
        <button type="button" className="cs-btn quiet" onClick={onLogout}><LogOut size={16} strokeWidth={1.5} aria-hidden="true" />Sign out</button>
      </header>
      <div role="tablist" aria-label="Content" style={{ display: 'flex', gap: 4, padding: '8px 24px 0', borderBottom: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-header-bg)', overflowX: 'auto' }}>
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            style={{ border: 'none', background: 'transparent', fontSize: 14, fontWeight: tab === t.id ? 700 : 500, padding: '8px 16px', whiteSpace: 'nowrap', cursor: 'pointer',
              color: tab === t.id ? 'var(--wa-green)' : 'var(--wa-text-secondary)', borderBottom: tab === t.id ? '3px solid var(--wa-green)' : '3px solid transparent', marginBottom: -1 }}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <Suspense fallback={<div className="cs-empty" style={{ flex: 1 }}>Loading</div>}>
          {tab === 'social' ? <SocialPosts /> : <BlogPosts />}
        </Suspense>
      </div>
    </div>
  );
}
