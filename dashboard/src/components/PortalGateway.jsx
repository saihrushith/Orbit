import React from 'react';
import { ArrowRight, BarChart3, ContactRound, Database, FileSpreadsheet, ListChecks, Mail, MailCheck, MessageSquareShare, PenSquare, ShieldCheck } from 'lucide-react';

// The front door: one short card per workspace. "Signed in" comes from the one Orbit DB session.
// The ATS is shown in two dashboards with the same features and logins: leads whose Reference has "marketing" in it
// are in Marketing, everything else is in Migration.
export default function PortalGateway({
  onSelectPortal,
  onLogout,
  allowedPortals
}) {
  const portals = [
    { id: 'crm', title: 'CRM', text: 'Lead pipeline, conversion, follow-ups and stage history.', Icon: ContactRound, color: '#6653db' },
    { id: 'ats', title: 'ATS • Migration', text: 'Candidate tracker for every lead except Marketing.', Icon: FileSpreadsheet, color: '#188038' },
    { id: 'ats-marketing', title: 'ATS • Marketing', text: 'Candidate tracker for Marketing leads.', Icon: FileSpreadsheet, color: '#0d9488' },
    { id: 'admin', title: 'Admin', text: 'Team oversight, approvals and analytics.', Icon: ShieldCheck, color: '#00a884' },
    { id: 'sales', title: 'Sales team', text: 'Daily tasks and followups for Vivek, Deeksha and Harry.', Icon: ListChecks, color: '#3b82f6' },
    { id: 'mail', title: 'Email • Deeksha', text: 'Drafts, contacts and replies for Deeksha\'s mailbox.', Icon: MailCheck, color: '#b7791f' },
    { id: 'analytics', title: 'Analytics', text: 'Meta ads and Google Analytics: marketing, migration and combined reports.', Icon: BarChart3, color: '#e8590c' },
    { id: 'salesforce', title: 'Salesforce Data', text: 'Create and manage business enquiries.', Icon: Database, color: '#226594' },
    { id: 'content', title: 'Content studio', text: 'Social posts and blogs: preview, approve and send back.', Icon: PenSquare, color: '#7c3aed' },
    { id: 'linkedin', title: 'LinkedIn Outreach', text: 'Review leads, personalized drafts and replies.', Icon: MessageSquareShare, color: '#0a66c2' },
    { id: 'outreach', title: 'Orbit Outreach', text: 'Check contact lists, preview drafts and test mailing schedules.', Icon: MessageSquareShare, color: '#0a66c2' },
    { id: 'email', title: 'Email • Maria', text: 'Healthcare and Universities campaigns, drafts and replies.', Icon: Mail, color: '#0078d4' },
    { id: 'email-sales', title: 'Email • Sales', text: 'IT companies, Construction and Hospitality campaigns from sales@.', Icon: Mail, color: '#5b4bc4' }
  ];

  return (
    // The app locks page scrolling (html/body overflow: hidden), so the gateway scrolls itself.
    // The auto margins on the first and last children centre the content when it fits and let it start at the top when it does not.
    <div style={{
      width: '100%',
      height: '100vh',
      boxSizing: 'border-box',
      backgroundColor: 'var(--wa-app-bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      padding: '40px 24px',
      overflowX: 'hidden',
      overflowY: 'auto',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      <style>{`
        .portal-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); }
        #portal-select-crm-btn { background: linear-gradient(140deg, #ece8ff, #f9f7ff 72%); border-color: #cec3ff; }
        .portal-card { transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease; }
        .portal-card:hover, .portal-card:focus-visible { transform: translateY(-3px); box-shadow: 0 12px 28px rgba(15, 23, 42, 0.12); border-color: var(--portal-color); outline: none; }
        .portal-card:hover .portal-go, .portal-card:focus-visible .portal-go { color: var(--portal-color); }
        @media (prefers-reduced-motion: reduce) { .portal-card { transition: none; } .portal-card:hover, .portal-card:focus-visible { transform: none; } }
      `}</style>

      <div style={{ textAlign: 'center', marginTop: 'auto', marginBottom: '36px' }}>
        <h1 style={{ fontSize: '32px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: '0 0 8px', letterSpacing: '-0.5px' }}>
          Orbit AU
        </h1>
        <p style={{ fontSize: '15px', color: 'var(--wa-text-secondary)', margin: 0 }}>
          Choose where to work.
        </p>
      </div>

      <div className="portal-grid" style={{ display: 'grid', gap: '16px', width: '100%', maxWidth: '1420px', marginBottom: 24 }}>
        {portals.filter(p => allowedPortals.includes(p.id)).map(({ id, title, text, Icon, color }) => (
          <button
            key={id}
            id={`portal-select-${id}-btn`}
            type="button"
            className="portal-card"
            onClick={() => onSelectPortal(id)}
            style={{
              '--portal-color': color,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '6px',
              textAlign: 'left',
              padding: '22px 20px 18px',
              backgroundColor: 'var(--wa-sidebar-bg)',
              border: '1.5px solid var(--wa-border)',
              borderRadius: '16px',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
              cursor: 'pointer',
              font: 'inherit',
              color: 'inherit'
            }}
          >
            <span style={{ width: '44px', height: '44px', borderRadius: '12px', backgroundColor: `${color}1f`, color, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px' }}>
              <Icon size={24} aria-hidden="true" />
            </span>
            <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>{title}</span>
            <span style={{ fontSize: '13.5px', lineHeight: 1.5, color: 'var(--wa-text-secondary)', flex: 1 }}>{text}</span>
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginTop: '14px', fontSize: '13px', fontWeight: 700 }}>
              <span className="portal-go" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--wa-text-muted)' }}>
                Open <ArrowRight size={15} aria-hidden="true" />
              </span>
            </span>
          </button>
        ))}
      </div>
      {!allowedPortals.length && <p>No workspaces are assigned to this account.</p>}
      <button type="button" onClick={onLogout} style={{ marginBottom: 'auto', padding: '8px 16px', border: '1px solid var(--wa-border)', borderRadius: 8, background: 'var(--wa-sidebar-bg)', color: 'var(--wa-text-primary)', cursor: 'pointer' }}>Sign out</button>
    </div>
  );
}
