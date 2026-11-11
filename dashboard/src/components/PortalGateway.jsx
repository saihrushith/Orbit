import React from 'react';
import { 
  ShieldCheck, 
  Users, 
  Sparkles, 
  ArrowRight, 
  Bot, 
  RotateCw, 
  Zap, 
  PhoneCall,
  Mail,
  FileSpreadsheet
} from 'lucide-react';
import { BRANCHES } from '../lib/teamAuth';

export default function PortalGateway({
  onSelectPortal,
  adminSession,
  salesSession,
  emailSession,
  atsSession,
  atsMarketingSession
}) {
  // The ATS is shown in two dashboards with the same features and logins: leads whose Reference has "marketing" in it are in Marketing, everything else is in Migration.
  const atsCards = [
    { id: 'ats', session: atsSession, title: 'ATS Sheet • Migration', tag: 'Every lead except Marketing', blurb: 'The ATS candidate tracker for every lead whose Reference is not Marketing, with its own analytics. Every change is saved to the Google Sheet and the Orbit database at the same time.' },
    { id: 'ats-marketing', session: atsMarketingSession, title: 'ATS Sheet • Marketing', tag: 'References containing Marketing', blurb: 'The same ATS tracker for leads whose Reference contains Marketing (Marketing Leads, Marketing Organic Leads ...), with its own analytics. Every change is saved to the Google Sheet and the Orbit database at the same time.' }
  ];
  return (
    // The app locks page scrolling (html/body overflow: hidden), so the gateway scrolls itself.
    // The auto margins on the first and last children centre the content when it fits, and let
    // it start at the top (instead of being cut off) when it is taller than the window.
    <div style={{
      width: '100%',
      height: '100vh',
      boxSizing: 'border-box',
      backgroundColor: 'var(--wa-app-bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      padding: '40px 20px',
      position: 'relative',
      overflowX: 'hidden',
      overflowY: 'auto',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      {/* Five portals: one row on very wide screens, 3 or 2 columns on laptops/tablets, stacked on phones */}
      <style>{`
        .portal-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
        @media (max-width: 1699px) { .portal-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); max-width: 1200px; } }
        @media (max-width: 1099px) { .portal-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 820px; } }
        @media (max-width: 719px) { .portal-grid { grid-template-columns: minmax(0, 1fr); max-width: 420px; } }
      `}</style>

      {/* Decorative Radial Background Luminance */}
      <div style={{
        position: 'absolute',
        width: '650px',
        height: '650px',
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(0, 168, 132, 0.09) 0%, transparent 70%)',
        pointerEvents: 'none'
      }} />

      {/* Top Brand Emblem */}
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        marginTop: 'auto',
        marginBottom: '36px',
        zIndex: 2
      }}>
        <div style={{
          width: '72px',
          height: '72px',
          borderRadius: '24px',
          background: 'linear-gradient(135deg, #00a884, #00705a)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          boxShadow: '0 12px 36px rgba(0, 168, 132, 0.35)',
          marginBottom: '16px'
        }}>
          <Sparkles size={36} />
        </div>

        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '4px 14px',
          borderRadius: '20px',
          backgroundColor: 'rgba(0, 168, 132, 0.12)',
          border: '1px solid rgba(0, 168, 132, 0.3)',
          fontSize: '11px',
          fontWeight: 800,
          color: 'var(--wa-green)',
          textTransform: 'uppercase',
          letterSpacing: '1px',
          marginBottom: '10px'
        }}>
          <span>🇦🇺</span>
          <span>Dual Branch Operations • Recruitment & Migration</span>
        </div>

        <h1 style={{
          fontSize: '34px',
          fontWeight: 800,
          color: 'var(--wa-text-primary)',
          margin: '0 0 10px 0',
          letterSpacing: '-0.6px'
        }}>
          Orbit AU • Access Gateway
        </h1>

        <p style={{
          fontSize: '15px',
          color: 'var(--wa-text-secondary)',
          maxWidth: '540px',
          lineHeight: '1.6',
          margin: 0
        }}>
          Select your operational role below. Sessions are strictly isolated so Admin and Sales Reps can work concurrently without account collisions.
        </p>
      </div>

      {/* Portal Selection Cards (Grid) */}
      <div className="portal-grid" style={{
        display: 'grid',
        gap: '24px',
        width: '100%',
        maxWidth: '1640px',
        zIndex: 2
      }}>
        {/* CARD 0: ATS SHEETS, MIGRATION AND MARKETING (EVERY APPROVED TEAM MEMBER, SAME LOGINS) */}
        {atsCards.map((card) => (
        <div
          key={card.id}
          onClick={() => onSelectPortal(card.id)}
          style={{
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1.5px solid var(--wa-border)',
            borderRadius: '20px',
            padding: '32px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: 'var(--shadow-lg)',
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative',
            overflow: 'hidden'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = '#188038';
            e.currentTarget.style.transform = 'translateY(-4px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(24, 128, 56, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--wa-border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'var(--shadow-lg)';
          }}
        >
          {card.session && (
            <div style={{
              position: 'absolute',
              top: '16px',
              right: '16px',
              backgroundColor: 'rgba(24, 128, 56, 0.15)',
              color: '#188038',
              border: '1px solid #188038',
              borderRadius: '12px',
              padding: '3px 10px',
              fontSize: '11px',
              fontWeight: 700
            }}>
              Signed in ({card.session.user?.name?.split(' ')[0]})
            </div>
          )}

          <div>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'rgba(24, 128, 56, 0.12)',
              color: '#188038',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '20px',
              border: '1px solid rgba(24, 128, 56, 0.25)'
            }}>
              <FileSpreadsheet size={30} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: '#188038', letterSpacing: '0.6px' }}>
                Whole Team
              </span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>•</span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>{card.tag}</span>
            </div>

            <h2 style={{
              fontSize: '22px',
              fontWeight: 800,
              color: 'var(--wa-text-primary)',
              margin: '0 0 10px 0'
            }}>
              {card.title}
            </h2>

            <p style={{
              fontSize: '13.5px',
              color: 'var(--wa-text-secondary)',
              lineHeight: '1.6',
              marginBottom: '20px'
            }}>
              {card.blurb}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
              {[
                'Filter and sort any column, like Sheets and Excel',
                'Your filters and sorting are yours alone',
                'Edit cells and add rows; the Google Sheet updates instantly'
              ].map((feat, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: 'var(--wa-text-primary)'
                }}>
                  <span style={{ color: '#188038' }}>✓</span>
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            id={`portal-select-${card.id}-btn`}
            style={{
              width: '100%',
              backgroundColor: '#188038',
              color: '#ffffff',
              border: 'none',
              borderRadius: '12px',
              padding: '13px 18px',
              fontSize: '14.5px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(24, 128, 56, 0.35)'
            }}
          >
            <span>{card.session ? `Open ${card.title}` : `Sign In • ${card.title}`}</span>
            <ArrowRight size={17} />
          </button>
        </div>
        ))}

        {/* CARD 1: ADMIN COMMAND CENTER */}
        <div 
          onClick={() => onSelectPortal('admin')}
          style={{
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1.5px solid var(--wa-border)',
            borderRadius: '20px',
            padding: '32px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: 'var(--shadow-lg)',
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative',
            overflow: 'hidden'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'var(--wa-green)';
            e.currentTarget.style.transform = 'translateY(-4px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(0, 168, 132, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--wa-border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'var(--shadow-lg)';
          }}
        >
          {adminSession && (
            <div style={{
              position: 'absolute',
              top: '16px',
              right: '16px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green)',
              border: '1px solid var(--wa-green)',
              borderRadius: '12px',
              padding: '3px 10px',
              fontSize: '11px',
              fontWeight: 700
            }}>
              Active Session ({adminSession.user?.name?.split(' ')[0]})
            </div>
          )}

          <div>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'rgba(0, 168, 132, 0.12)',
              color: 'var(--wa-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '20px',
              border: '1px solid rgba(0, 168, 132, 0.25)'
            }}>
              <ShieldCheck size={30} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--wa-green)', letterSpacing: '0.6px' }}>
                Full Authority
              </span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>•</span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>Executive Suite</span>
            </div>

            <h2 style={{
              fontSize: '22px',
              fontWeight: 800,
              color: 'var(--wa-text-primary)',
              margin: '0 0 10px 0'
            }}>
              Admin Command Center
            </h2>

            <p style={{
              fontSize: '13.5px',
              color: 'var(--wa-text-secondary)',
              lineHeight: '1.6',
              marginBottom: '20px'
            }}>
              Complete oversight across both branches. Track every moment of the sales team, approve new sales rep accounts, manage round-robin queues, and view all 305+ candidates.
            </p>

            {/* Feature Highlights */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
              {[
                '👀 Track Every Moment of Sales Team (Live Activity Ticker)',
                '🛡️ Approve or Reject Sales Rep Accounts with 1-click',
                '🔄 Dual Branch Round-Robin Queue Engine',
                '📊 Enterprise Operations & Conversion Funnel Telemetry'
              ].map((feat, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: 'var(--wa-text-primary)'
                }}>
                  <span style={{ color: 'var(--wa-green)' }}>✓</span>
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            id="portal-select-admin-btn"
            style={{
              width: '100%',
              backgroundColor: 'var(--wa-green)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '12px',
              padding: '13px 18px',
              fontSize: '14.5px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(0, 168, 132, 0.35)'
            }}
          >
            <span>{adminSession ? 'Resume Admin Session' : 'Enter Admin Command Center'}</span>
            <ArrowRight size={17} />
          </button>
        </div>

        {/* CARD 2: SALES TEAM WORKSPACE */}
        <div 
          onClick={() => onSelectPortal('sales')}
          style={{
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1.5px solid var(--wa-border)',
            borderRadius: '20px',
            padding: '32px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: 'var(--shadow-lg)',
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative',
            overflow: 'hidden'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = '#3b82f6';
            e.currentTarget.style.transform = 'translateY(-4px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(59, 130, 246, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--wa-border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'var(--shadow-lg)';
          }}
        >
          {salesSession && (
            <div style={{
              position: 'absolute',
              top: '16px',
              right: '16px',
              backgroundColor: 'rgba(59, 130, 246, 0.15)',
              color: '#3b82f6',
              border: '1px solid #3b82f6',
              borderRadius: '12px',
              padding: '3px 10px',
              fontSize: '11px',
              fontWeight: 700
            }}>
              Active Rep ({salesSession.user?.name?.split(' ')[0]} • {BRANCHES[salesSession.user?.branch]?.shortName})
            </div>
          )}

          <div>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'rgba(59, 130, 246, 0.12)',
              color: '#3b82f6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '20px',
              border: '1px solid rgba(59, 130, 246, 0.25)'
            }}>
              <Users size={30} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: '#3b82f6', letterSpacing: '0.6px' }}>
                Sales Reps & Agents
              </span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>•</span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>Recruitment & Migration</span>
            </div>

            <h2 style={{
              fontSize: '22px',
              fontWeight: 800,
              color: 'var(--wa-text-primary)',
              margin: '0 0 10px 0'
            }}>
              Sales Team Workspace
            </h2>

            <p style={{
              fontSize: '13.5px',
              color: 'var(--wa-text-secondary)',
              lineHeight: '1.6',
              marginBottom: '20px'
            }}>
              Direct candidate engagement platform for approved sales representatives. Leads automatically distributed via Round-Robin per branch with Shelly AI smart replies.
            </p>

            {/* Feature Highlights */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
              {[
                '🎯 Dedicated "My Assigned Leads" Round-Robin Queue',
                '💼 Recruitment Branch: Toyota, Scania & Healthcare',
                '🦘 Migration Branch: Australian Visas (189, 190, 485)',
                '🔒 Requires Admin Approval (Mail ID & Password sign-up)',
                '⚡ Shelly AI Copilot & Verified Meta WhatsApp Templates'
              ].map((feat, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: 'var(--wa-text-primary)'
                }}>
                  <span style={{ color: '#3b82f6' }}>✓</span>
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            id="portal-select-sales-btn"
            style={{
              width: '100%',
              backgroundColor: '#3b82f6',
              color: '#ffffff',
              border: 'none',
              borderRadius: '12px',
              padding: '13px 18px',
              fontSize: '14.5px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(59, 130, 246, 0.35)'
            }}
          >
            <span>{salesSession ? 'Resume Sales Session' : 'Enter Sales Team Workspace'}</span>
            <ArrowRight size={17} />
          </button>
        </div>

        {/* CARD 3: EMAIL MARKETING AUTOMATION (OUTLOOK REPLICA) */}
        <div 
          onClick={() => onSelectPortal('email')}
          style={{
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1.5px solid var(--wa-border)',
            borderRadius: '20px',
            padding: '32px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            boxShadow: 'var(--shadow-lg)',
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
            position: 'relative',
            overflow: 'hidden'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = '#0078d4';
            e.currentTarget.style.transform = 'translateY(-4px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(0, 120, 212, 0.25)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--wa-border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'var(--shadow-lg)';
          }}
        >
          {emailSession && (
            <div style={{
              position: 'absolute',
              top: '16px',
              right: '16px',
              backgroundColor: 'rgba(0, 120, 212, 0.15)',
              color: '#0078d4',
              border: '1px solid #0078d4',
              borderRadius: '12px',
              padding: '3px 10px',
              fontSize: '11px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <span>Active Session (Maria)</span>
            </div>
          )}

          <div>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'rgba(0, 120, 212, 0.12)',
              color: '#0078d4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '20px',
              border: '1px solid rgba(0, 120, 212, 0.25)'
            }}>
              <Mail size={30} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: '#0078d4', letterSpacing: '0.6px' }}>
                Dedicated Branch 3
              </span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>•</span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>Hostinger IMAP/SMTP</span>
            </div>

            <h2 style={{
              fontSize: '22px',
              fontWeight: 800,
              color: 'var(--wa-text-primary)',
              margin: '0 0 10px 0'
            }}>
              Email Automation (Outlook)
            </h2>

            <p style={{
              fontSize: '13.5px',
              color: 'var(--wa-text-secondary)',
              lineHeight: '1.6',
              marginBottom: '20px'
            }}>
              Dedicated email marketing branch replicating Microsoft Outlook desktop & web. Direct Maria account integration (IMAP 993 / SMTP 465), AI intent qualification, and live campaign analytics.
            </p>

            {/* Feature Highlights */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px' }}>
              {[
                '📧 Exact Microsoft Outlook 3-Pane Client UI',
                '📥 Inbox, Sent Items, Drafts & Bounces',
                '🧠 OpenAI Intent Classification (Hot, Warm, Cold)',
                '⚡ Direct Reply & Outreach via Hostinger SMTP',
                '📊 n8n Summary Telemetry & Campaign Analytics'
              ].map((feat, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '12px',
                  color: 'var(--wa-text-primary)'
                }}>
                  <span style={{ color: '#0078d4' }}>✓</span>
                  <span>{feat}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            id="portal-select-email-btn"
            style={{
              width: '100%',
              backgroundColor: '#0078d4',
              color: '#ffffff',
              border: 'none',
              borderRadius: '12px',
              padding: '13px 18px',
              fontSize: '14.5px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(0, 120, 212, 0.35)'
            }}
          >
            <span>{emailSession ? 'Resume Email Session' : 'Sign In • Outlook Workspace'}</span>
            <ArrowRight size={17} />
          </button>
        </div>
      </div>

      {/* Branch Architecture Information Footer */}
      <div style={{
        marginTop: '36px',
        marginBottom: 'auto',
        display: 'flex',
        alignItems: 'center',
        gap: '24px',
        flexWrap: 'wrap',
        justifyContent: 'center',
        fontSize: '12px',
        color: 'var(--wa-text-muted)',
        zIndex: 2
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>💼</span>
          <strong style={{ color: 'var(--wa-text-secondary)' }}>Branch 1 (Recruitment):</strong>
          <span>Line +61 420 746 737 • Toyota & Healthcare</span>
        </div>
        <span>•</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>🦘</span>
          <strong style={{ color: 'var(--wa-text-secondary)' }}>Branch 2 (Migration):</strong>
          <span>Line +61 424 035 081 • Visas (189, 190, 485)</span>
        </div>
        <span>•</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>📧</span>
          <strong style={{ color: 'var(--wa-text-secondary)' }}>Branch 3 (Email Outreach):</strong>
          <span>maria@orbitmigrationadvisory.com • Hostinger IMAP & Outlook</span>
        </div>
      </div>
    </div>
  );
}
