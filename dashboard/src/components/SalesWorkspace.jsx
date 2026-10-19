import React, { useState, useMemo, useEffect } from 'react';
import ChatSidebar from './ChatSidebar';
import ChatView from './ChatView';
import LeadDetailsDrawer from './LeadDetailsDrawer';
import SalesAnalyticsView from './SalesAnalyticsView';
import useIsMobile from '../hooks/useIsMobile';
import { 
  BRANCHES, 
  logTeamActivity,
  determineLeadBranch
} from '../lib/teamAuth';
import { fetchMessages, getLocalMessages } from '../lib/supabaseClient';
import { ALL_HISTORICAL_MESSAGES } from '../lib/allHistoricalLeads';
import { 
  Building2, 
  LogOut, 
  ArrowLeftRight, 
  Flame, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  Shield, 
  MessageSquare,
  Sparkles,
  PhoneCall,
  BarChart3,
  Zap,
  Mail
} from 'lucide-react';
import OutlookEmailWorkspace from './OutlookEmailWorkspace';

export default function SalesWorkspace({
  salesSession,
  conversations = [],
  activeConversationId,
  onSelectConversation,
  messages = [],
  onSendMessage,
  onDeleteMessage,
  onDeleteConversation,
  onUpdateStatus,
  onUpdateNotes,
  onToggleHandover,
  onUpdateLead,
  onLogout,
  onSwitchPortal,
  onOpenAutoFollowup,
  autoFollowupMetrics
}) {
  const rep = salesSession?.user || {
    id: 'unknown',
    name: 'Sales Rep',
    branch: 'recruitment'
  };

  const branchInfo = BRANCHES[rep.branch] || BRANCHES.recruitment;

  // Filter conversations for this sales rep:
  // 1. Leads assigned to this rep
  // 2. Unassigned leads belonging to this rep's branch
  const [salesFilter, setSalesFilter] = useState('my_assigned'); 
  // 'my_assigned' | 'branch_unassigned' | 'hot' | 'handover' | 'all_branch'

  const isMobile = useIsMobile();
  const [salesViewMode, setSalesViewMode] = useState('chats'); // 'chats' | 'analytics'
  const [activeConvId, setActiveConvId] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      return null; // On mobile, show list of leads first
    }
    return activeConversationId || null;
  });
  const [workspaceMessages, setWorkspaceMessages] = useState([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      return false; // Closed by default on mobile
    }
    return true;
  });
  const [searchQuery, setSearchQuery] = useState('');

  // Keep activeConvId in sync with parent activeConversationId (only if not mobile or explicit)
  useEffect(() => {
    if (activeConversationId && !isMobile) {
      setActiveConvId(activeConversationId);
    }
  }, [activeConversationId, isMobile]);

  // Partitioned lists
  const myAssignedLeads = useMemo(() => {
    return conversations.filter(c => {
      if (c.assigned_to_user_id === rep.id) return true;
      if (rep.email && c.assigned_to_email && c.assigned_to_email.toLowerCase() === rep.email.toLowerCase()) return true;
      if (rep.name && c.assigned_to_name && c.assigned_to_name.toLowerCase() === rep.name.toLowerCase()) return true;
      return false;
    });
  }, [conversations, rep.id, rep.email, rep.name]);

  const branchUnassignedLeads = useMemo(() => {
    return conversations.filter(c => {
      // Must not be assigned to anyone
      const isAssigned = c.assigned_to_user_id && c.assigned_to_name;
      if (isAssigned) return false;
      // Must match branch
      const leadBranch = determineLeadBranch(c);
      return leadBranch === rep.branch;
    });
  }, [conversations, rep.branch]);

  const allBranchLeads = useMemo(() => {
    return conversations.filter(c => {
      if (c.assigned_to_user_id === rep.id) return true;
      if (rep.email && c.assigned_to_email && c.assigned_to_email.toLowerCase() === rep.email.toLowerCase()) return true;
      return determineLeadBranch(c) === rep.branch;
    });
  }, [conversations, rep.branch, rep.id, rep.email]);

  // Leads matching the active sales filter
  const displayedLeads = useMemo(() => {
    let base = myAssignedLeads;
    if (salesFilter === 'branch_unassigned') base = branchUnassignedLeads;
    if (salesFilter === 'all_branch') base = allBranchLeads;
    if (salesFilter === 'hot') base = myAssignedLeads.filter(c => c.lead_status === 'hot');
    if (salesFilter === 'handover') base = myAssignedLeads.filter(c => c.human_handover_required);

    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(c => 
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.phone && c.phone.includes(q)) ||
      (c.last_message && c.last_message.toLowerCase().includes(q))
    );
  }, [salesFilter, myAssignedLeads, branchUnassignedLeads, allBranchLeads, searchQuery]);

  // Selected Conversation
  const activeConversation = useMemo(() => {
    if (activeConvId) {
      const match = conversations.find(c => c.id === activeConvId);
      if (match) return match;
    }
    if (isMobile) {
      return null; // On mobile, do not fallback to first conversation so list stays visible
    }
    return displayedLeads[0] || conversations[0] || null;
  }, [activeConvId, displayedLeads, conversations, isMobile]);

  // Load messages for currently selected lead
  useEffect(() => {
    if (!activeConversation) return;

    let isMounted = true;

    // 1. Immediately check local cache or historical leads
    try {
      const allMsgs = getLocalMessages ? getLocalMessages() : JSON.parse(localStorage.getItem('orbit_local_messages') || '{}');
      const cached = allMsgs[activeConversation.id] || ALL_HISTORICAL_MESSAGES?.[activeConversation.id];
      if (cached && Array.isArray(cached) && cached.length > 0) {
        setWorkspaceMessages(cached);
      }
    } catch (e) {}

    // 2. Fetch live messages from Supabase
    fetchMessages(activeConversation.id, activeConversation.phone).then(msgs => {
      if (isMounted && msgs && msgs.length > 0) {
        setWorkspaceMessages(msgs);
      }
    }).catch(err => {
      console.warn('Error fetching messages for sales lead:', err);
    });

    // 3. Notify parent so Admin and Sales states stay aligned
    if (onSelectConversation && activeConversation.id !== activeConversationId) {
      onSelectConversation(activeConversation.id);
    }

    return () => { isMounted = false; };
  }, [activeConversation?.id, activeConversation?.phone]);

  // Handle lead selection
  const handleSelectLead = (conv) => {
    if (!conv) return;
    setActiveConvId(conv.id);
    if (onSelectConversation) {
      onSelectConversation(conv.id);
    }
  };

  // Claim an unassigned lead for this sales rep
  const handleClaimLead = (lead) => {
    if (!lead) return;
    if (onUpdateLead) {
      onUpdateLead(lead.id, lead.phone, {
        assigned_to_user_id: rep.id,
        assigned_to_name: rep.name,
        assigned_to_email: rep.email,
        assigned_branch: rep.branch,
        assigned_at: new Date().toISOString()
      });
    }

    logTeamActivity({
      userId: rep.id,
      userName: rep.name,
      userEmail: rep.email,
      branch: rep.branch,
      actionType: 'lead_claimed',
      leadName: lead.name,
      leadPhone: lead.phone,
      details: `${rep.name} claimed unassigned lead from ${branchInfo.shortName} queue`
    });
  };

  // Wrapped Send Message to record real-time activity for Admin Tracker
  const handleSalesSendMessage = (msgPayload) => {
    // Optimistic message append
    if (activeConversation) {
      const optimisticMsg = {
        id: `msg-${Date.now()}`,
        conversation_id: activeConversation.id,
        business_phone_number_id: activeConversation.business_phone_number_id || branchInfo.businessPhoneNumberId,
        sender_phone: activeConversation.phone,
        sender_type: 'human',
        sender_name: `${rep.name} (${branchInfo.shortName})`,
        body: msgPayload.body,
        status: 'sent',
        created_at: new Date().toISOString()
      };
      setWorkspaceMessages(prev => [...prev, optimisticMsg]);
    }

    if (onSendMessage) {
      onSendMessage({
        ...msgPayload,
        senderName: `${rep.name} (${branchInfo.shortName})`
      });
    }

    logTeamActivity({
      userId: rep.id,
      userName: rep.name,
      userEmail: rep.email,
      branch: rep.branch,
      actionType: 'message_sent',
      leadName: activeConversation?.name,
      leadPhone: activeConversation?.phone,
      details: `Replied: "${(msgPayload.body || '').slice(0, 40)}..."`
    });
  };

  // Combine workspace messages with prop messages
  const currentChatMessages = useMemo(() => {
    if (workspaceMessages && workspaceMessages.length > 0) return workspaceMessages;
    if (messages && messages.length > 0) return messages;
    return [];
  }, [workspaceMessages, messages]);

  // Wrapped Status Update
  const handleSalesUpdateStatus = (convId, newStatus, isManual) => {
    if (onUpdateStatus) {
      onUpdateStatus(convId, newStatus, isManual);
    }

    logTeamActivity({
      userId: rep.id,
      userName: rep.name,
      userEmail: rep.email,
      branch: rep.branch,
      actionType: 'status_locked',
      leadName: activeConversation?.name,
      leadPhone: activeConversation?.phone,
      details: `Locked lead temperature to ${newStatus.toUpperCase()}`
    });
  };

  return (
    <div style={{
      width: '100vw',
      height: '100vh',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: 'var(--wa-app-bg)',
      overflow: 'hidden',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      {/* 1. TOP SALES COMMAND HEADER BAR */}
      <div style={{
        height: isMobile ? '50px' : '56px',
        backgroundColor: 'var(--wa-header-bg)',
        borderBottom: '1px solid var(--wa-border)',
        padding: isMobile ? '0 10px' : '0 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0,
        zIndex: 20
      }}>
        {/* Left: Rep Badge & Branch */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '14px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '24px',
            padding: isMobile ? '3px 8px 3px 4px' : '4px 14px 4px 6px'
          }}>
            <div style={{
              width: isMobile ? '24px' : '28px',
              height: isMobile ? '24px' : '28px',
              borderRadius: '50%',
              backgroundColor: branchInfo.badgeBg,
              color: branchInfo.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: isMobile ? '11px' : '12.5px',
              fontWeight: 800
            }}>
              {rep.name.charAt(0)}
            </div>
            <div>
              <span style={{ fontSize: isMobile ? '11.5px' : '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                {isMobile ? rep.name.split(' ')[0] : rep.name}
              </span>
              <span style={{ fontSize: '11px', color: branchInfo.color, fontWeight: 700, marginLeft: '4px' }}>
                • {branchInfo.shortName}
              </span>
            </div>
          </div>

          {!isMobile && (
            <>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '11.5px',
                color: 'var(--wa-green)',
                backgroundColor: 'rgba(0, 168, 132, 0.1)',
                padding: '3px 10px',
                borderRadius: '12px',
                fontWeight: 700
              }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--wa-green)', boxShadow: '0 0 6px var(--wa-green)' }} />
                <span>Shift Active • Round-Robin Ready</span>
              </div>

              <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                WhatsApp Line: <strong style={{ color: 'var(--wa-text-secondary)' }}>{branchInfo.phoneLine}</strong>
              </span>
            </>
          )}
        </div>

        {/* Center: View Switcher (Chats vs Sales Analytics) */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          backgroundColor: 'var(--wa-sidebar-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '10px',
          padding: '2px',
          gap: '2px'
        }}>
          <button
            id="sales-view-chats-btn"
            onClick={() => setSalesViewMode('chats')}
            style={{
              padding: isMobile ? '5px 8px' : '5px 14px',
              borderRadius: '7px',
              border: 'none',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor: salesViewMode === 'chats' ? 'var(--wa-green)' : 'transparent',
              color: salesViewMode === 'chats' ? '#ffffff' : 'var(--wa-text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 0.15s ease'
            }}
          >
            <MessageSquare size={13} />
            {!isMobile && <span>Workspace Chats</span>}
          </button>

          <button
            id="sales-view-analytics-btn"
            onClick={() => setSalesViewMode('analytics')}
            style={{
              padding: isMobile ? '5px 8px' : '5px 14px',
              borderRadius: '7px',
              border: 'none',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              backgroundColor: salesViewMode === 'analytics' ? 'var(--wa-green)' : 'transparent',
              color: salesViewMode === 'analytics' ? '#ffffff' : 'var(--wa-text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              transition: 'all 0.15s ease'
            }}
          >
            <BarChart3 size={13} />
            {!isMobile && <span>My Sales Analytics & Quota</span>}
          </button>
        </div>

        {/* Right: Quick Switch Portal & Logout */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '10px' }}>
          {onOpenAutoFollowup && (
            <button
              onClick={onOpenAutoFollowup}
              title="Automated Follow-Up Engine (3h Inactivity • Zero Meta Fees)"
              style={{
                padding: isMobile ? '6px 8px' : '6px 12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(0, 168, 132, 0.1)',
                border: '1px solid rgba(0, 168, 132, 0.25)',
                color: '#00a884',
                fontSize: '12px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer'
              }}
            >
              <Zap size={13} />
              {!isMobile && <span>Auto-Followups</span>}
              {autoFollowupMetrics?.eligibleCount > 0 && (
                <span style={{
                  backgroundColor: '#00a884',
                  color: '#fff',
                  borderRadius: '10px',
                  padding: '1px 6px',
                  fontSize: '10px'
                }}>
                  {autoFollowupMetrics.eligibleCount}
                </span>
              )}
            </button>
          )}

          <button
            onClick={onSwitchPortal}
            title="Switch to Admin Gateway"
            style={{
              padding: isMobile ? '6px 8px' : '6px 12px',
              borderRadius: '8px',
              backgroundColor: 'var(--wa-sidebar-bg)',
              border: '1px solid var(--wa-border)',
              color: 'var(--wa-text-secondary)',
              fontSize: '12px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <ArrowLeftRight size={13} />
            {!isMobile && <span>Switch Role / Portal</span>}
          </button>

          <button
            onClick={onLogout}
            title="Sign out of Sales Workspace"
            style={{
              padding: isMobile ? '6px 8px' : '6px 12px',
              borderRadius: '8px',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#ef4444',
              fontSize: '12px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <LogOut size={13} />
            {!isMobile && <span>Sign Out</span>}
          </button>
        </div>
      </div>

      {/* 2. SALES WORKSPACE BODY */}
      {salesViewMode === 'analytics' ? (
        <SalesAnalyticsView
          salesSession={salesSession}
          conversations={conversations}
          onSelectLead={(lead) => {
            handleSelectLead(lead);
            setSalesViewMode('chats');
          }}
          onReturnToChats={() => setSalesViewMode('chats')}
        />
      ) : (
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
          {/* Left Sales Sidebar: On mobile, only rendered when browsing list */}
          {(!isMobile || !activeConvId) && (
            <div style={{
              width: isMobile ? '100vw' : '380px',
              height: '100%',
              backgroundColor: 'var(--wa-sidebar-bg)',
              borderRight: isMobile ? 'none' : '1px solid var(--wa-border)',
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0
            }}>
          {/* Quick Filter Metrics Bar */}
          <div style={{
            padding: '12px 14px',
            borderBottom: '1px solid var(--wa-border)',
            backgroundColor: 'var(--wa-header-bg)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              {/* My Assigned */}
              <button
                onClick={() => setSalesFilter('my_assigned')}
                style={{
                  padding: '8px 6px',
                  borderRadius: '8px',
                  border: `1.5px solid ${salesFilter === 'my_assigned' ? 'var(--wa-green)' : 'var(--wa-border)'}`,
                  backgroundColor: salesFilter === 'my_assigned' ? 'rgba(0, 168, 132, 0.12)' : 'var(--card-bg)',
                  color: salesFilter === 'my_assigned' ? 'var(--wa-green)' : 'var(--wa-text-primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  cursor: 'pointer'
                }}
              >
                <span style={{ fontSize: '16px', fontWeight: 800 }}>{myAssignedLeads.length}</span>
                <span style={{ fontSize: '10px', fontWeight: 600 }}>My Leads</span>
              </button>

              {/* Branch Unassigned */}
              <button
                onClick={() => setSalesFilter('branch_unassigned')}
                style={{
                  padding: '8px 6px',
                  borderRadius: '8px',
                  border: `1.5px solid ${salesFilter === 'branch_unassigned' ? '#3b82f6' : 'var(--wa-border)'}`,
                  backgroundColor: salesFilter === 'branch_unassigned' ? 'rgba(59, 130, 246, 0.12)' : 'var(--card-bg)',
                  color: salesFilter === 'branch_unassigned' ? '#3b82f6' : 'var(--wa-text-primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  cursor: 'pointer'
                }}
              >
                <span style={{ fontSize: '16px', fontWeight: 800 }}>{branchUnassignedLeads.length}</span>
                <span style={{ fontSize: '10px', fontWeight: 600 }}>Unassigned</span>
              </button>

              {/* Hot Leads */}
              <button
                onClick={() => setSalesFilter('hot')}
                style={{
                  padding: '8px 6px',
                  borderRadius: '8px',
                  border: `1.5px solid ${salesFilter === 'hot' ? '#ef4444' : 'var(--wa-border)'}`,
                  backgroundColor: salesFilter === 'hot' ? 'rgba(239, 68, 68, 0.12)' : 'var(--card-bg)',
                  color: salesFilter === 'hot' ? '#ef4444' : 'var(--wa-text-primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  cursor: 'pointer'
                }}
              >
                <span style={{ fontSize: '16px', fontWeight: 800 }}>
                  {myAssignedLeads.filter(c => c.lead_status === 'hot').length}
                </span>
                <span style={{ fontSize: '10px', fontWeight: 600 }}>🔥 Hot Leads</span>
              </button>
            </div>

            {/* Search Input */}
            <input
              type="text"
              placeholder="Search candidate name, phone or skill..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                backgroundColor: 'var(--input-bg)',
                border: '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '8px 12px',
                fontSize: '12.5px',
                color: 'var(--wa-text-primary)',
                outline: 'none'
              }}
            />
          </div>

          {/* Conversations List */}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {displayedLeads.length === 0 ? (
              <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--wa-text-muted)' }}>
                <p style={{ fontSize: '13px', fontWeight: 600 }}>No candidates in this view</p>
                <p style={{ fontSize: '11.5px' }}>
                  {salesFilter === 'branch_unassigned' 
                    ? 'All leads in your branch are currently assigned.' 
                    : 'Switch filters or wait for new round-robin assignments.'}
                </p>
              </div>
            ) : (
              displayedLeads.map(conv => {
                const isSelected = activeConversation?.id === conv.id;
                const isUnassigned = !conv.assigned_to_user_id;

                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectLead(conv)}
                    style={{
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      cursor: 'pointer',
                      borderBottom: '1px solid var(--wa-border)',
                      backgroundColor: isSelected ? 'var(--wa-active-bg)' : 'transparent',
                      borderLeft: isSelected ? '4px solid var(--wa-green)' : '4px solid transparent',
                      transition: 'background-color 0.15s ease'
                    }}
                  >
                    <div style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--wa-header-bg)',
                      color: 'var(--wa-text-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '15px',
                      flexShrink: 0
                    }}>
                      {(conv.name || conv.phone || '#').charAt(0).toUpperCase()}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--wa-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {conv.name || conv.phone}
                        </span>
                        {conv.lead_status && (
                          <span style={{
                            fontSize: '9.5px',
                            fontWeight: 800,
                            padding: '1px 5px',
                            borderRadius: '4px',
                            backgroundColor: conv.lead_status === 'hot' ? 'rgba(239, 68, 68, 0.15)' : conv.lead_status === 'warm' ? 'rgba(234, 179, 8, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                            color: conv.lead_status === 'hot' ? '#ef4444' : conv.lead_status === 'warm' ? '#eab308' : '#3b82f6'
                          }}>
                            {conv.lead_status === 'hot' ? '🔥' : conv.lead_status === 'warm' ? '☀️' : '❄️'} {conv.lead_status.toUpperCase()}
                          </span>
                        )}
                      </div>

                      <div style={{
                        fontSize: '12px',
                        color: 'var(--wa-text-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        marginTop: '2px'
                      }}>
                        {conv.last_message || 'Candidate connected on WhatsApp'}
                      </div>

                      {isUnassigned && (
                        <div style={{ marginTop: '6px' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleClaimLead(conv);
                            }}
                            style={{
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '10.5px',
                              fontWeight: 700,
                              backgroundColor: '#3b82f6',
                              color: '#ffffff',
                              border: 'none',
                              cursor: 'pointer'
                            }}
                          >
                            + Claim Lead for Me
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
        )}

        {/* Center WhatsApp Chat View */}
        {(!isMobile || activeConvId) && (
          <ChatView
            isMobile={isMobile}
            conversation={activeConversation}
            messages={currentChatMessages}
            onSendMessage={handleSalesSendMessage}
            onDeleteMessage={onDeleteMessage}
            onDeleteConversation={onDeleteConversation}
            onToggleDrawer={() => setIsDrawerOpen(!isDrawerOpen)}
            isDrawerOpen={isDrawerOpen}
            onUpdateStatus={handleSalesUpdateStatus}
            onBackToList={() => setActiveConvId(null)}
          />
        )}

        {/* Right Lead Details Drawer */}
        {isDrawerOpen && activeConversation && (
          <LeadDetailsDrawer
            isMobile={isMobile}
            conversation={activeConversation}
            isOpen={isDrawerOpen}
            onClose={() => setIsDrawerOpen(false)}
            onUpdateStatus={handleSalesUpdateStatus}
            onUpdateNotes={(id, notes) => {
              if (onUpdateNotes) onUpdateNotes(id, notes);
              logTeamActivity({
                userId: rep.id,
                userName: rep.name,
                userEmail: rep.email,
                branch: rep.branch,
                actionType: 'note_saved',
                leadName: activeConversation.name,
                leadPhone: activeConversation.phone,
                details: `Updated recruiter comments`
              });
            }}
            onToggleHandover={onToggleHandover}
            onDeleteLead={onDeleteConversation}
            onUpdateLead={onUpdateLead}
          />
        )}
      </div>
      )}
    </div>
  );
}
