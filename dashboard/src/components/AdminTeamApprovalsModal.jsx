import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Check, 
  AlertTriangle, 
  RotateCw, 
  Flame, 
  CheckCircle2, 
  Activity, 
  UserCheck, 
  Building2, 
  TrendingUp,
  Power,
  Trash2
} from 'lucide-react';
import { 
  getTeamUsers, 
  getActivityLogs, 
  approveTeamMember, 
  rejectTeamMember, 
  deleteTeamMember,
  toggleMemberActiveStatus, 
  updateUserBranch,
  BRANCHES,
  autoAssignConversations
} from '../lib/teamAuth';
import AccountAccessPanel from './AccountAccessPanel';

export default function AdminTeamApprovalsModal({ 
  isOpen, 
  onClose,
  conversations = [],
  onUpdateConversations,
  currentUser = null
}) {
  const [users, setUsers] = useState(getTeamUsers());
  const [activities, setActivities] = useState(getActivityLogs());
  const [activeTab, setActiveTab] = useState('approvals'); // 'approvals' | 'branches' | 'live_activity' | 'logins'
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all'); // 'all' | 'recruitment' | 'migration'
  const [notification, setNotification] = useState(null);

  const refreshData = () => {
    setUsers(getTeamUsers());
    setActivities(getActivityLogs());
  };

  useEffect(() => {
    const handleUsersUpdate = () => refreshData();
    const handleActivityUpdate = () => setActivities(getActivityLogs());

    window.addEventListener('orbit:team_users_updated', handleUsersUpdate);
    window.addEventListener('orbit:activity_updated', handleActivityUpdate);

    return () => {
      window.removeEventListener('orbit:team_users_updated', handleUsersUpdate);
      window.removeEventListener('orbit:activity_updated', handleActivityUpdate);
    };
  }, []);

  if (!isOpen) return null;

  const pendingUsers = users.filter(u => u.status === 'pending');
  const recruitmentReps = users.filter(u => u.role === 'sales' && u.branch === 'recruitment' && u.status === 'approved');
  const migrationReps = users.filter(u => u.role === 'sales' && u.branch === 'migration' && u.status === 'approved');
  const emailReps = users.filter(u => u.role === 'sales' && u.branch === 'email_marketing' && u.status === 'approved');
  const atsUsers = users.filter(u => u.role === 'ats' && u.status === 'approved');

  const showNotification = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3500);
  };

  // 1. Approve Rep Action
  const adminName = currentUser?.name || 'Admin HQ';

  const handleApprove = async (user) => {
    const res = await approveTeamMember(user.id, adminName);
    if (!res.success) {
      showNotification(res.error || 'Could not approve account.', 'error');
    } else {
      showNotification(user.role === 'ats'
        ? `✓ ${user.name} approved! They can now open the ATS Sheet.`
        : `✓ ${user.name} approved! They can now log in and receive round-robin leads.`);
      refreshData();
    }
  };

  // 2. Reject Rep Action
  const handleReject = async (user) => {
    const res = await rejectTeamMember(user.id, adminName);
    if (!res.success) {
      showNotification(res.error || 'Could not reject account.', 'error');
    } else {
      showNotification(`Account rejected for ${user.name}.`, 'info');
      refreshData();
    }
  };

  // 3. Toggle Shift Active Status
  const handleToggleActive = async (user) => {
    const res = await toggleMemberActiveStatus(user.id);
    if (!res.success) showNotification(res.error || 'Could not update shift status.', 'error');
    refreshData();
  };

  // 4. Change Rep Branch
  const handleChangeBranch = async (user, newBranch) => {
    const res = await updateUserBranch(user.id, newBranch);
    if (!res.success) showNotification(res.error || 'Could not change branch.', 'error');
    refreshData();
  };

  // 5. Delete Rep Account
  const handleDeleteRep = async (user) => {
    if (!window.confirm(`Are you sure you want to permanently delete the sales profile for ${user.name}?`)) return;
    const res = await deleteTeamMember(user.id, currentUser);
    if (!res.success) {
      showNotification(res.error || 'Could not delete account.', 'error');
    } else {
      showNotification(`Deleted profile for ${user.name}.`, 'info');
      refreshData();
    }
  };

  // 5. Trigger Round-Robin Allocation Across Leads
  const handleReallocateLeads = () => {
    if (onUpdateConversations && conversations.length > 0) {
      const updated = autoAssignConversations(conversations);
      onUpdateConversations(updated);
      showNotification(`✓ Round-robin allocation complete across all ${updated.length} leads!`);
    } else {
      showNotification('✓ Round-robin queue verified.');
    }
  };

  // Format relative timestamp
  const formatTimeAgo = (isoString) => {
    if (!isoString) return 'Just now';
    try {
      const diff = Date.now() - new Date(isoString).getTime();
      const mins = Math.floor(diff / (60 * 1000));
      if (mins < 1) return 'Just now';
      if (mins < 60) return `${mins}m ago`;
      const hours = Math.floor(mins / 60);
      if (hours < 24) return `${hours}h ago`;
      return `${Math.floor(hours / 24)}d ago`;
    } catch {
      return 'Recently';
    }
  };

  // Count assigned leads per rep
  const getRepLeadCount = (repId) => {
    return conversations.filter(c => c.assigned_to_user_id === repId).length;
  };

  // Filtered Activities
  const filteredActivities = activities.filter(act => {
    if (selectedBranchFilter !== 'all' && act.branch !== selectedBranchFilter) return false;
    return true;
  });

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(8, 14, 17, 0.85)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 180,
      padding: '24px',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1.5px solid var(--wa-border)',
        borderRadius: '20px',
        width: '940px',
        maxWidth: '100%',
        maxHeight: '90vh',
        boxShadow: 'var(--shadow-xl)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 28px',
          borderBottom: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid rgba(0, 168, 132, 0.3)'
            }}>
              <ShieldCheck size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                  Admin Control: Sales Teams & Lead Distribution
                </h2>
                {pendingUsers.length > 0 && (
                  <span style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '10px'
                  }}>
                    {pendingUsers.length} PENDING
                  </span>
                )}
              </div>
              <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
                Approve new sales accounts, oversee dual branches, and track sales team activity live.
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--wa-text-muted)',
              cursor: 'pointer',
              fontSize: '20px',
              padding: '6px'
            }}
          >
            ✕
          </button>
        </div>

        {/* Navigation Tabs Bar */}
        <div style={{
          padding: '10px 28px',
          borderBottom: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setActiveTab('approvals')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: activeTab === 'approvals' ? 'var(--wa-green)' : 'transparent',
                color: activeTab === 'approvals' ? '#ffffff' : 'var(--wa-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <UserCheck size={15} />
              <span>Pending Approvals ({pendingUsers.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('branches')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: activeTab === 'branches' ? 'var(--wa-green)' : 'transparent',
                color: activeTab === 'branches' ? '#ffffff' : 'var(--wa-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Building2 size={15} />
              <span>Dual Branch Teams & Round-Robin</span>
            </button>

            <button
              onClick={() => setActiveTab('live_activity')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: activeTab === 'live_activity' ? 'var(--wa-green)' : 'transparent',
                color: activeTab === 'live_activity' ? '#ffffff' : 'var(--wa-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Activity size={15} />
              <span>Live Sales Team Telemetry</span>
            </button>

            <button
              onClick={() => setActiveTab('logins')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: activeTab === 'logins' ? 'var(--wa-green)' : 'transparent',
                color: activeTab === 'logins' ? '#ffffff' : 'var(--wa-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <ShieldCheck size={15} />
              <span>Logins & Access</span>
            </button>
          </div>

          {activeTab === 'branches' && (
            <button
              onClick={handleReallocateLeads}
              className="btn-secondary"
              style={{ padding: '6px 12px', fontSize: '11.5px', fontWeight: 700 }}
            >
              <RotateCw size={13} color="var(--wa-green)" />
              <span>Re-run Round Robin Allocation</span>
            </button>
          )}
        </div>

        {/* Notification Toast */}
        {notification && (
          <div style={{
            padding: '10px 28px',
            backgroundColor: notification.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'var(--wa-active-bg)',
            color: notification.type === 'success' ? '#10b981' : 'var(--wa-text-primary)',
            fontSize: '12.5px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            borderBottom: '1px solid var(--wa-border)'
          }}>
            <CheckCircle2 size={15} />
            <span>{notification.msg}</span>
          </div>
        )}

        {/* Tab 1: PENDING APPROVALS */}
        {activeTab === 'approvals' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: 'var(--card-bg)',
              padding: '14px 18px',
              borderRadius: '12px',
              border: '1px solid var(--wa-border)'
            }}>
              <div>
                <h3 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: '0 0 2px 0' }}>
                  Account Approval Policy
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', margin: 0 }}>
                  Sales reps must be explicitly approved by an administrator before they can log in and receive candidates from the Round-Robin queue.
                </p>
              </div>

              <div style={{ fontSize: '13px', fontWeight: 700, color: pendingUsers.length > 0 ? '#ef4444' : 'var(--wa-green)' }}>
                {pendingUsers.length} Applicant{pendingUsers.length === 1 ? '' : 's'} Waiting
              </div>
            </div>

            {pendingUsers.length === 0 ? (
              <div style={{
                padding: '48px 20px',
                textAlign: 'center',
                backgroundColor: 'var(--card-bg)',
                borderRadius: '12px',
                border: '1px solid var(--wa-border)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '10px'
              }}>
                <CheckCircle2 size={40} color="var(--wa-green)" />
                <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0 }}>
                  All Sales Rep Accounts Approved!
                </h4>
                <p style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', maxWidth: '380px', margin: 0 }}>
                  There are currently no pending registration requests. When a new sales team member registers, they will appear here instantly.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {pendingUsers.map(user => {
                  const branchInfo = BRANCHES[user.branch] || BRANCHES.recruitment;
                  return (
                    <div 
                      key={user.id}
                      style={{
                        backgroundColor: 'var(--card-bg)',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        borderRadius: '12px',
                        padding: '16px 20px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '16px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div style={{
                          width: '44px',
                          height: '44px',
                          borderRadius: '50%',
                          backgroundColor: 'rgba(245, 158, 11, 0.15)',
                          color: '#f59e0b',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '16px'
                        }}>
                          {user.name.charAt(0)}
                        </div>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                              {user.name}
                            </span>
                            <span style={{
                              fontSize: '10.5px',
                              fontWeight: 700,
                              backgroundColor: branchInfo.badgeBg,
                              color: branchInfo.color,
                              padding: '2px 8px',
                              borderRadius: '6px'
                            }}>
                              {branchInfo.icon} {branchInfo.shortName}
                            </span>
                          </div>

                          <div style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', marginTop: '2px' }}>
                            {user.email} • Registered {formatTimeAgo(user.created_at)}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          onClick={() => handleReject(user)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: '8px',
                            backgroundColor: 'transparent',
                            border: '1px solid rgba(239, 68, 68, 0.4)',
                            color: '#ef4444',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Reject
                        </button>

                        <button
                          onClick={() => handleApprove(user)}
                          style={{
                            padding: '8px 18px',
                            borderRadius: '8px',
                            backgroundColor: 'var(--wa-green)',
                            border: 'none',
                            color: '#ffffff',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            boxShadow: '0 2px 8px rgba(0, 168, 132, 0.3)'
                          }}
                        >
                          <Check size={15} />
                          <span>Approve Account</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: DUAL BRANCH TEAMS & ROUND-ROBIN QUEUE */}
        {activeTab === 'branches' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* BRANCH 1: RECRUITMENT */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1.5px solid var(--wa-green)',
                paddingBottom: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '18px' }}>💼</span>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                    Branch 1: Recruitment Sales Team
                  </h3>
                  <span style={{ fontSize: '11px', color: 'var(--wa-green)', fontWeight: 700, backgroundColor: 'rgba(0, 168, 132, 0.1)', padding: '2px 8px', borderRadius: '4px' }}>
                    Line: +61 420 746 737 • Toyota, Scania & Healthcare
                  </span>
                </div>

                <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>
                  {recruitmentReps.length} Active Sales Reps
                </span>
              </div>

              {recruitmentReps.length === 0 ? (
                <div style={{
                  padding: '24px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--card-bg)',
                  border: '1px dashed var(--wa-border)',
                  textAlign: 'center',
                  color: 'var(--wa-text-secondary)',
                  fontSize: '13px'
                }}>
                  No sales reps in Branch 1 yet. Reps can sign up via <strong>Sales Team Workspace &gt; Create Sales Account</strong>.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  {recruitmentReps.map(rep => {
                    const leadCount = getRepLeadCount(rep.id);
                    return (
                      <div 
                        key={rep.id}
                        style={{
                          backgroundColor: 'var(--card-bg)',
                          border: '1px solid var(--wa-border)',
                          borderRadius: '12px',
                          padding: '14px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                              {rep.name}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                              {rep.email}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              onClick={() => handleToggleActive(rep)}
                              title={rep.is_active ? 'Pause Round-Robin shift' : 'Activate Round-Robin shift'}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '10px',
                                fontSize: '10px',
                                fontWeight: 800,
                                backgroundColor: rep.is_active ? 'rgba(0, 168, 132, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                color: rep.is_active ? 'var(--wa-green)' : '#ef4444',
                                border: `1px solid ${rep.is_active ? 'var(--wa-green)' : '#ef4444'}`,
                                cursor: 'pointer'
                              }}
                            >
                              {rep.is_active ? '● ON SHIFT' : '○ PAUSED'}
                            </button>
                            <button
                              onClick={() => handleDeleteRep(rep)}
                              title="Delete Sales Profile"
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: '4px',
                                display: 'flex',
                                alignItems: 'center'
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '11px',
                          color: 'var(--wa-text-secondary)',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--wa-border)'
                        }}>
                          <span>Assigned Leads: <strong style={{ color: 'var(--wa-green)' }}>{leadCount}</strong></span>
                          <span>Active: {formatTimeAgo(rep.last_active_at)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* BRANCH 2: MIGRATION */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1.5px solid #3b82f6',
                paddingBottom: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '18px' }}>🦘</span>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                    Branch 2: Migration Sales Team
                  </h3>
                  <span style={{ fontSize: '11px', color: '#3b82f6', fontWeight: 700, backgroundColor: 'rgba(59, 130, 246, 0.1)', padding: '2px 8px', borderRadius: '4px' }}>
                    Line: +61 424 035 081 • Visas (189, 190, 485, WHV)
                  </span>
                </div>

                <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>
                  {migrationReps.length} Active Sales Reps
                </span>
              </div>

              {migrationReps.length === 0 ? (
                <div style={{
                  padding: '24px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--card-bg)',
                  border: '1px dashed var(--wa-border)',
                  textAlign: 'center',
                  color: 'var(--wa-text-secondary)',
                  fontSize: '13px'
                }}>
                  No sales reps in Branch 2 yet. Reps can sign up via <strong>Sales Team Workspace &gt; Create Sales Account</strong>.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  {migrationReps.map(rep => {
                    const leadCount = getRepLeadCount(rep.id);
                    return (
                      <div 
                        key={rep.id}
                        style={{
                          backgroundColor: 'var(--card-bg)',
                          border: '1px solid var(--wa-border)',
                          borderRadius: '12px',
                          padding: '14px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                              {rep.name}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                              {rep.email}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              onClick={() => handleToggleActive(rep)}
                              title={rep.is_active ? 'Pause Round-Robin shift' : 'Activate Round-Robin shift'}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '10px',
                                fontSize: '10px',
                                fontWeight: 800,
                                backgroundColor: rep.is_active ? 'rgba(59, 130, 246, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                color: rep.is_active ? '#3b82f6' : '#ef4444',
                                border: `1px solid ${rep.is_active ? '#3b82f6' : '#ef4444'}`,
                                cursor: 'pointer'
                              }}
                            >
                              {rep.is_active ? '● ON SHIFT' : '○ PAUSED'}
                            </button>
                            <button
                              onClick={() => handleDeleteRep(rep)}
                              title="Delete Sales Profile"
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: '4px',
                                display: 'flex',
                                alignItems: 'center'
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '11px',
                          color: 'var(--wa-text-secondary)',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--wa-border)'
                        }}>
                          <span>Assigned Leads: <strong style={{ color: '#3b82f6' }}>{leadCount}</strong></span>
                          <span>Active: {formatTimeAgo(rep.last_active_at)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* BRANCH 3: EMAIL MARKETING & OUTREACH */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1.5px solid #0078d4',
                paddingBottom: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '18px' }}>📧</span>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                    Branch 3: Email Outreach Team (Maria • Orbit Advisory)
                  </h3>
                  <span style={{ fontSize: '11px', color: '#0078d4', fontWeight: 700, backgroundColor: 'rgba(0, 120, 212, 0.1)', padding: '2px 8px', borderRadius: '4px' }}>
                    maria@orbitmigrationadvisory.com • Hostinger IMAP/SMTP
                  </span>
                </div>

                <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>
                  {emailReps.length} Active Outreach Reps
                </span>
              </div>

              {emailReps.length === 0 ? (
                <div style={{
                  padding: '24px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--card-bg)',
                  border: '1px dashed var(--wa-border)',
                  textAlign: 'center',
                  color: 'var(--wa-text-secondary)',
                  fontSize: '13px'
                }}>
                  No sales reps in Branch 3 yet. Reps can sign up via <strong>Sales Team Workspace &gt; Create Sales Account &gt; Email Outreach</strong>.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  {emailReps.map(rep => {
                    const leadCount = getRepLeadCount(rep.id);
                    return (
                      <div 
                        key={rep.id}
                        style={{
                          backgroundColor: 'var(--card-bg)',
                          border: '1px solid var(--wa-border)',
                          borderRadius: '12px',
                          padding: '14px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div>
                            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                              {rep.name}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                              {rep.email}
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              onClick={() => handleToggleActive(rep)}
                              title={rep.is_active ? 'Pause shift' : 'Activate shift'}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '10px',
                                fontSize: '10px',
                                fontWeight: 800,
                                backgroundColor: rep.is_active ? 'rgba(0, 120, 212, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                color: rep.is_active ? '#0078d4' : '#ef4444',
                                border: `1px solid ${rep.is_active ? '#0078d4' : '#ef4444'}`,
                                cursor: 'pointer'
                              }}
                            >
                              {rep.is_active ? '● ON SHIFT' : '○ PAUSED'}
                            </button>
                            <button
                              onClick={() => handleDeleteRep(rep)}
                              title="Delete Sales Profile"
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: '4px',
                                display: 'flex',
                                alignItems: 'center'
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: '11px',
                          color: 'var(--wa-text-secondary)',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--wa-border)'
                        }}>
                          <span>Assigned Leads: <strong style={{ color: '#0078d4' }}>{leadCount}</strong></span>
                          <span>Active: {formatTimeAgo(rep.last_active_at)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ATS SHEET USERS (no leads, ATS Sheet portal only) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1.5px solid #188038',
                paddingBottom: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '18px' }}>📊</span>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                    ATS Sheet Users
                  </h3>
                  <span style={{ fontSize: '11px', color: '#188038', fontWeight: 700, backgroundColor: 'rgba(24, 128, 56, 0.1)', padding: '2px 8px', borderRadius: '4px' }}>
                    ATS Sheet only • no leads assigned
                  </span>
                </div>

                <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>
                  {atsUsers.length} {atsUsers.length === 1 ? 'User' : 'Users'}
                </span>
              </div>

              {atsUsers.length === 0 ? (
                <div style={{
                  padding: '24px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--card-bg)',
                  border: '1px dashed var(--wa-border)',
                  textAlign: 'center',
                  color: 'var(--wa-text-secondary)',
                  fontSize: '13px'
                }}>
                  No ATS Sheet users yet. They can sign up via <strong>ATS Sheet &gt; Register</strong>.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  {atsUsers.map(rep => (
                    <div
                      key={rep.id}
                      style={{
                        backgroundColor: 'var(--card-bg)',
                        border: '1px solid var(--wa-border)',
                        borderRadius: '12px',
                        padding: '14px 16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div>
                          <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                            {rep.name}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                            {rep.email}
                          </div>
                        </div>

                        <button
                          onClick={() => handleDeleteRep(rep)}
                          title="Delete ATS Sheet account"
                          aria-label={`Delete ATS Sheet account for ${rep.name}`}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#ef4444',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div style={{
                        fontSize: '11px',
                        color: 'var(--wa-text-secondary)',
                        paddingTop: '8px',
                        borderTop: '1px solid var(--wa-border)'
                      }}>
                        Active: {formatTimeAgo(rep.last_active_at)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'logins' && <AccountAccessPanel currentUser={currentUser} />}

        {/* Tab 3: LIVE SALES TEAM TELEMETRY ("Track Every Moment") */}
        {activeTab === 'live_activity' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Header & Filter Controls */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: 'var(--card-bg)',
              padding: '12px 16px',
              borderRadius: '12px',
              border: '1px solid var(--wa-border)'
            }}>
              <div>
                <h4 style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                  Realtime Sales Team Activity Feed
                </h4>
                <span style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)' }}>
                  Tracking every candidate reply, status change, and screening scheduled across branches.
                </span>
              </div>

              {/* Branch Filter Pills */}
              <div style={{ display: 'flex', gap: '4px', backgroundColor: 'var(--wa-header-bg)', padding: '2px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                {[
                  { id: 'all', label: 'All Branches' },
                  { id: 'recruitment', label: '💼 Recruitment' },
                  { id: 'migration', label: '🦘 Migration' }
                ].map(b => (
                  <button
                    key={b.id}
                    onClick={() => setSelectedBranchFilter(b.id)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                      backgroundColor: selectedBranchFilter === b.id ? 'var(--wa-green)' : 'transparent',
                      color: selectedBranchFilter === b.id ? '#ffffff' : 'var(--wa-text-secondary)'
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Events Timeline */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {filteredActivities.map(act => {
                const branchInfo = BRANCHES[act.branch] || BRANCHES.recruitment;
                return (
                  <div
                    key={act.id}
                    style={{
                      backgroundColor: 'var(--card-bg)',
                      border: '1px solid var(--wa-border)',
                      borderRadius: '10px',
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        backgroundColor: branchInfo.badgeBg,
                        color: branchInfo.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '14px'
                      }}>
                        {branchInfo.icon}
                      </div>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <strong style={{ fontSize: '13px', color: 'var(--wa-text-primary)' }}>
                            {act.user_name}
                          </strong>
                          <span style={{ fontSize: '11px', color: branchInfo.color, fontWeight: 700 }}>
                            ({branchInfo.shortName})
                          </span>
                        </div>

                        <div style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', marginTop: '2px' }}>
                          {act.details} {act.lead_name && `• Candidate: ${act.lead_name}`}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', whiteSpace: 'nowrap' }}>
                      {formatTimeAgo(act.created_at)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
