import React, { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, FileText, Image as ImageIcon, LayoutDashboard, LogOut, PenLine } from 'lucide-react';
import { TASKS_CSS } from './tasksStyles';
import { CX_CSS, useContentSheet } from './content/contentUi';
import { blogStage, socialStage } from '../lib/content';
import OverviewView from './content/OverviewView';
import SocialView from './content/SocialView';
import BlogsView from './content/BlogsView';
import CalendarView from './content/CalendarView';
import GuideView from './content/GuideView';

// The Content studio (admins only): the social posts and blogs the automations make, to read, preview, caption, post and approve.
// Same look as the other team portals (tasksStyles.js). The Google Sheets stay the source of truth for now, so the automations keep working on them.
const VIEWS = [['overview', 'Overview', LayoutDashboard], ['social', 'Social posts', ImageIcon], ['blogs', 'Blogs', FileText], ['calendar', 'Calendar', CalendarDays], ['guide', 'How it works', BookOpen]];
const SUB = {
  overview: 'What needs you, what is coming up and what the automations did · India time',
  social: 'Images the automation made, with the caption and where they are posted',
  blogs: 'Drafts to read, approve or send back, and the blogs that are live',
  calendar: 'Posts queued to go out and what went live · India time',
  guide: 'How posts and blogs are made, and the safety rules'
};
const initials = (v) => (String(v || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();

export default function ContentPortal({ member, onSwitchPortal, onLogout }) {
  const [view, setView] = useState('overview');
  const social = useContentSheet('social');
  const blogs = useContentSheet('blogs');
  const [socialOpen, setSocialOpen] = useState(null);
  const [blogOpen, setBlogOpen] = useState(null);
  const [addingSocial, setAddingSocial] = useState(false);
  const [addingBlog, setAddingBlog] = useState(false);

  const openSocial = useCallback((row) => { setView('social'); setSocialOpen(row); }, []);
  const openBlog = useCallback((row) => { setView('blogs'); setBlogOpen(row); }, []);
  const go = (v, flag) => { setView(v); if (flag === 'new') (v === 'social' ? setAddingSocial : setAddingBlog)(true); };
  const counts = useMemo(() => ({
    social: social.rows.filter(r => socialStage(r.Status).group === 'review').length,
    blogs: blogs.rows.filter(r => blogStage(r.Status).group === 'review').length
  }), [social.rows, blogs.rows]);
  const loading = (social.loading && !social.rows.length) || (blogs.loading && !blogs.rows.length);

  return (
    <div className="st cx">
      <style>{TASKS_CSS}{CX_CSS}</style>
      <nav className="st-side" aria-label="Content studio">
        <div className="st-brand"><span className="st-mark"><PenLine size={20} /></span><div><b>Content</b><span>Studio</span></div></div>
        <div className="st-group">
          <div className="st-group-title">Studio</div>
          {VIEWS.map(([key, label, Icon]) => (
            <button key={key} type="button" className="st-nav" aria-current={view === key} onClick={() => setView(key)}>
              <Icon size={16} />{label}{counts[key] > 0 && <small className="st-nav-count">{counts[key]}</small>}
            </button>
          ))}
        </div>
        <div className="st-side-foot">
          <div className="st-me"><span className="st-avatar sm">{initials(member?.name)}</span><div><b>{member?.name || 'Admin'}</b><span>Admin</span></div></div>
          {onSwitchPortal && <button type="button" className="st-nav" onClick={onSwitchPortal}><ArrowLeft size={16} />Portals</button>}
          {onLogout && <button type="button" className="st-nav" onClick={onLogout}><LogOut size={16} />Sign out</button>}
        </div>
      </nav>
      <main className="st-main">
        <header className="st-head"><div><h1>{VIEWS.find(v => v[0] === view)?.[1]}</h1><p>{SUB[view]}</p></div></header>
        {(social.error || blogs.error) && view === 'overview' && <p role="alert" className="st-alert">{social.error || blogs.error}</p>}
        {view === 'overview' && (loading ? <div className="st-empty">Loading</div> : <OverviewView social={social} blogs={blogs} go={go} onOpenSocial={openSocial} onOpenBlog={openBlog} />)}
        {view === 'social' && <SocialView sheet={social} open={socialOpen} setOpen={setSocialOpen} adding={addingSocial} setAdding={setAddingSocial} />}
        {view === 'blogs' && <BlogsView sheet={blogs} open={blogOpen} setOpen={setBlogOpen} adding={addingBlog} setAdding={setAddingBlog} />}
        {view === 'calendar' && <CalendarView social={social} blogs={blogs} onOpenSocial={openSocial} onOpenBlog={openBlog} />}
        {view === 'guide' && <GuideView />}
      </main>
    </div>
  );
}
