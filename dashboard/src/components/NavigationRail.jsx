import React from 'react';
import { 
  MessageSquare, 
  BarChart3, 
  Flame, 
  Settings, 
  LogOut, 
  Sparkles,
  Database,
  Sun,
  Moon,
  ShieldCheck,
  ArrowLeftRight,
  Zap
} from 'lucide-react';

export default function NavigationRail({ 
  currentTab, 
  setCurrentTab, 
  openSettings, 
  onLogout,
  isLiveSupabase,
  unreadCount = 0,
  theme = 'light',
  onToggleTheme,
  onOpenTeamManagement,
  pendingApprovalsCount = 0,
  onSwitchPortal,
  onOpenAutoFollowup,
  autoFollowupMetrics
}) {
  return (
    <div style={{
      width: '64px',
      height: '100%',
      backgroundColor: 'var(--wa-sidebar-bg)',
      borderRight: '1px solid var(--wa-border)',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '12px 0',
      flexShrink: 0,
      zIndex: 20
    }}>
      {/* Top Brand Emblem & Navigation Icons */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', width: '100%' }}>
        {/* Orbit AU Brand Emblem */}
        <div 
          title="Orbit AU WhatsApp AI Command Center"
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #00a884 0%, #059669 100%)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '19px',
            fontFamily: 'var(--font-display)',
            boxShadow: '0 4px 14px rgba(0, 168, 132, 0.38)',
            marginBottom: '6px',
            position: 'relative'
          }}
        >
          <span>O</span>
          <span style={{
            position: 'absolute',
            bottom: '-2px',
            right: '-2px',
            width: '10px',
            height: '10px',
            backgroundColor: '#10b981',
            borderRadius: '50%',
            border: '2px solid var(--wa-sidebar-bg)',
            boxShadow: '0 0 8px rgba(16, 185, 129, 0.6)'
          }} />
        </div>

        {/* Chats Tab */}
        <button
          id="nav-chats-btn"
          title="WhatsApp Chats (Press to switch)"
          onClick={() => setCurrentTab('chats')}
          className="hover-scale"
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            backgroundColor: currentTab === 'chats' ? 'var(--wa-active-bg)' : 'transparent',
            color: currentTab === 'chats' ? 'var(--wa-green)' : 'var(--wa-icon-default)',
            borderLeft: currentTab === 'chats' ? '3px solid var(--wa-green)' : '3px solid transparent',
            boxShadow: currentTab === 'chats' ? '0 2px 10px rgba(0, 168, 132, 0.2)' : 'none'
          }}
        >
          <MessageSquare size={22} />
          {unreadCount > 0 && (
            <span style={{
              position: 'absolute',
              top: '4px',
              right: '4px',
              minWidth: '16px',
              height: '16px',
              padding: '0 3px',
              backgroundColor: 'var(--wa-green)',
              color: '#ffffff',
              fontSize: '10px',
              fontWeight: 800,
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid var(--wa-sidebar-bg)'
            }}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {/* Analytics & Leads CRM Tab */}
        <button
          id="nav-analytics-btn"
          title="Executive Analytics & Conversion Funnel"
          onClick={() => setCurrentTab('analytics')}
          className="hover-scale"
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: currentTab === 'analytics' ? 'var(--wa-active-bg)' : 'transparent',
            color: currentTab === 'analytics' ? 'var(--wa-green)' : 'var(--wa-icon-default)',
            borderLeft: currentTab === 'analytics' ? '3px solid var(--wa-green)' : '3px solid transparent',
            boxShadow: currentTab === 'analytics' ? '0 2px 10px rgba(0, 168, 132, 0.2)' : 'none'
          }}
        >
          <BarChart3 size={22} />
        </button>

        {/* Hot Leads Quick Tab */}
        <button
          id="nav-hotleads-btn"
          title="Hot Qualified Leads (Strict 5+ Messages & Screening)"
          onClick={() => setCurrentTab('hot')}
          className="hover-scale"
          style={{
            width: '46px',
            height: '46px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: currentTab === 'hot' ? 'var(--lead-hot-bg)' : 'transparent',
            color: currentTab === 'hot' ? 'var(--lead-hot-text)' : 'var(--wa-icon-default)',
            borderLeft: currentTab === 'hot' ? '3px solid #ef4444' : '3px solid transparent',
            boxShadow: currentTab === 'hot' ? '0 2px 10px rgba(239, 68, 68, 0.25)' : 'none'
          }}
        >
          <Flame size={22} />
        </button>

        {/* Team Management & User Approvals Button */}
        {onOpenTeamManagement && (
          <button
            id="nav-team-approvals-btn"
            title="Sales Team Approvals, Dual Branches & Live Activity Telemetry"
            onClick={onOpenTeamManagement}
            className="hover-scale"
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              backgroundColor: pendingApprovalsCount > 0 ? 'rgba(239, 68, 68, 0.12)' : 'transparent',
              color: pendingApprovalsCount > 0 ? '#ef4444' : 'var(--wa-icon-default)',
              border: pendingApprovalsCount > 0 ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid transparent'
            }}
          >
            <ShieldCheck size={22} />
            {pendingApprovalsCount > 0 && (
              <span style={{
                position: 'absolute',
                top: '4px',
                right: '4px',
                minWidth: '16px',
                height: '16px',
                padding: '0 3px',
                backgroundColor: '#ef4444',
                color: '#ffffff',
                fontSize: '10px',
                fontWeight: 800,
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid var(--wa-sidebar-bg)'
              }}>
                {pendingApprovalsCount}
              </span>
            )}
          </button>
        )}

        {/* Automated Follow-Up Engine (3h–24h) Button */}
        {onOpenAutoFollowup && (
          <button
            id="nav-auto-followup-btn"
            title="Automated Follow-Up Engine (3h Inactivity • Zero Meta Fees)"
            onClick={onOpenAutoFollowup}
            className="hover-scale"
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              backgroundColor: 'rgba(0, 168, 132, 0.1)',
              color: '#00a884',
              border: '1px solid rgba(0, 168, 132, 0.25)',
              cursor: 'pointer'
            }}
          >
            <Zap size={20} />
            {autoFollowupMetrics?.eligibleCount > 0 && (
              <span style={{
                position: 'absolute',
                top: '4px',
                right: '4px',
                minWidth: '16px',
                height: '16px',
                padding: '0 3px',
                backgroundColor: '#00a884',
                color: '#ffffff',
                fontSize: '10px',
                fontWeight: 800,
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid var(--wa-sidebar-bg)'
              }}>
                {autoFollowupMetrics.eligibleCount}
              </span>
            )}
          </button>
        )}

        {/* Orbit AI Autonomous Status Indicator */}
        <div 
          title="Orbit AU Shelly AI Autonomous Assistant Active"
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#a855f7',
            backgroundColor: 'rgba(168, 85, 247, 0.09)',
            cursor: 'default',
            marginTop: '2px'
          }}
        >
          <Sparkles size={20} className="animate-pulse-glow" />
        </div>
      </div>

      {/* Bottom Actions */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', width: '100%' }}>
        {/* Supabase Connection Status Dot */}
        <button
          id="nav-supabase-status-btn"
          title={isLiveSupabase ? "Supabase Live Connected (Realtime Broadcaster Active)" : "Local Storage Mode (Click to configure Supabase)"}
          onClick={openSettings}
          className="hover-scale"
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            color: isLiveSupabase ? '#34d399' : '#fbbf24',
            backgroundColor: isLiveSupabase ? 'rgba(52, 211, 153, 0.12)' : 'rgba(251, 191, 36, 0.12)',
            transition: 'all 0.15s ease'
          }}
        >
          <Database size={20} />
          <span style={{
            position: 'absolute',
            bottom: '7px',
            right: '7px',
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: isLiveSupabase ? '#10b981' : '#f59e0b',
            boxShadow: isLiveSupabase ? '0 0 6px #10b981' : 'none'
          }} />
        </button>

        {/* Theme Toggle (Light / Dark Mode) */}
        <button
          id="nav-theme-toggle-btn"
          title={theme === 'light' ? "Switch to Dark Mode" : "Switch to Light Mode"}
          onClick={onToggleTheme}
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--wa-icon-default)',
            transition: 'all 0.15s ease'
          }}
        >
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
        </button>

        {/* Settings Button */}
        <button
          id="nav-settings-btn"
          title="Settings & Supabase Configuration"
          onClick={openSettings}
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--wa-icon-default)',
            transition: 'all 0.15s ease'
          }}
        >
          <Settings size={22} />
        </button>

        {/* Switch Portal Button */}
        {onSwitchPortal && (
          <button
            id="nav-switch-portal-btn"
            title="Switch Workspace / Gateway (Portal Select)"
            onClick={onSwitchPortal}
            className="hover-scale"
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--wa-icon-default)',
              backgroundColor: 'transparent',
              border: 'none',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
          >
            <ArrowLeftRight size={20} />
          </button>
        )}

        {/* Admin Badge */}
        <div
          title="Admin HQ (admin@orbit.com.au)"
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            backgroundColor: 'rgba(0, 168, 132, 0.15)',
            color: 'var(--wa-green)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: '11px',
            border: '1.5px solid var(--wa-green)',
            marginTop: '2px'
          }}
        >
          HQ
        </div>

        {/* Proper Prominent Admin Logout Button */}
        <button
          id="nav-admin-logout-btn"
          title="Log Out of Admin Command Center"
          onClick={onLogout}
          className="hover-scale"
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ef4444',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1.5px solid rgba(239, 68, 68, 0.35)',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            boxShadow: '0 2px 8px rgba(239, 68, 68, 0.2)'
          }}
        >
          <LogOut size={20} />
        </button>
      </div>
    </div>
  );
}
