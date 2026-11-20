import React, { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, FileText, Image as ImageIcon, LayoutDashboard, Lightbulb, LogOut, PenLine } from 'lucide-react';
import { TASKS_CSS } from './tasksStyles';
import { CX_CSS, useContentSheet } from './content/contentUi';
import { blogStage, socialStage } from '../lib/content';
import OverviewView from './content/OverviewView';
import IdeasView from './content/IdeasView';
import SocialView from './content/SocialView';
import BlogsView from './content/BlogsView';
import CalendarView from './content/CalendarView';
import GuideView from './content/GuideView';

// The Content studio (admins only). Content: ideas the automation made, to approve and schedule. Social posts and Blogs: what was approved,
// with its image, caption and status until it goes out. Everything is kept in the database (content_items), so the screens are instant.
const VIEWS = [['overview', 'Overview', LayoutDashboard], ['ideas', 'Content', Lightbulb], ['social', 'Social posts', ImageIcon], ['blogs', 'Blogs', FileText], ['calendar', 'Calendar', CalendarDays], ['guide', 'How it works', BookOpen]];
const SUB = {
  overview: 'What needs you, what is coming up and what the automations did · India time',
  ideas: 'Ideas and drafts the automation made. Approve one and pick when it goes out',
  social: 'Approved posts with their image, caption and the time they go out',
  blogs: 'Approved blogs, the drafts you are reading and the ones that are live',
  calendar: 'Posts and blogs scheduled to go out, and what went live · India time',
  guide: 'How content is made and the safety rules'
};
const initials = (v) => (String(v || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
const active = (sheet) => ({ ...sheet, rows: sheet.rows.filter(r => r.stage === 'active') });

export default function ContentPortal({ member, onSwitchPortal, onLogout }) {
  const [view, setView] = useState('overview');
  const social = useContentSheet('social');
  const blogs = useContentSheet('blogs');
  const [socialOpen, setSocialOpen] = useState(null);
  const [blogOpen, setBlogOpen] = useState(null);
  const [addingSocial, setAddingSocial] = useState(false);
  const [addingBlog, setAddingBlog] = useState(false);

  const socialActive = useMemo(() => active(social), [social]);
  const blogsActive = useMemo(() => active(blogs), [blogs]);
  const openSocial = useCallback((row) => { setView('social'); setSocialOpen(row); }, []);
  const openBlog = useCallback((row) => { setView('blogs'); setBlogOpen(row); }, []);
  const go = (v, flag) => { setView(v); if (flag === 'new') (v === 'social' ? setAddingSocial : setAddingBlog)(true); };
  const counts = useMemo(() => ({
    ideas: social.rows.filter(r => r.stage === 'idea').length + blogs.rows.filter(r => r.stage === 'idea').length,
    social: socialActive.rows.filter(r => socialStage(r.Status).group === 'review').length,
    blogs: blogsActive.rows.filter(r => blogStage(r.Status).group === 'review').length
  }), [social.rows, blogs.rows, socialActive, blogsActive]);
  const loading = (social.loading && !social.rows.length) || (blogs.loading && !blogs.rows.length);
  const reloadBoth = () => { social.reload(); blogs.reload(); };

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
        {view === 'overview' && (loading ? <div className="st-empty">Loading</div> : <OverviewView social={socialActive} blogs={blogsActive} go={go} onOpenSocial={openSocial} onOpenBlog={openBlog} />)}
        {view === 'ideas' && <IdeasView social={social} blogs={blogs} onMoved={reloadBoth} />}
        {view === 'social' && <SocialView sheet={socialActive} open={socialOpen} setOpen={setSocialOpen} adding={addingSocial} setAdding={setAddingSocial} />}
        {view === 'blogs' && <BlogsView sheet={blogsActive} open={blogOpen} setOpen={setBlogOpen} adding={addingBlog} setAdding={setAddingBlog} />}
        {view === 'calendar' && <CalendarView social={socialActive} blogs={blogsActive} onOpenSocial={openSocial} onOpenBlog={openBlog} />}
        {view === 'guide' && <GuideView />}
      </main>
    </div>
  );
}
