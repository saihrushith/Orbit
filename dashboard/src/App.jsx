import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import NavigationRail from './components/NavigationRail';
import ChatSidebar from './components/ChatSidebar';
import ChatView from './components/ChatView';
import LeadDetailsDrawer from './components/LeadDetailsDrawer';
import AnalyticsView from './components/AnalyticsView';
import SettingsModal from './components/SettingsModal';
import NewChatModal from './components/NewChatModal';
import useIsMobile from './hooks/useIsMobile';

// Enterprise Multi-Portal & Production Components
import PortalGateway from './components/PortalGateway';
import TeamAuthModal from './components/TeamAuthModal';
import SalesWorkspace from './components/SalesWorkspace';
import AdminTeamApprovalsModal from './components/AdminTeamApprovalsModal';
import AutoFollowupModal from './components/AutoFollowupModal';
import CookieConsentBanner from './components/CookieConsentBanner';
import PrivacyPolicyModal from './components/PrivacyPolicyModal';
import TermsOfServiceModal from './components/TermsOfServiceModal';
import ThankYouModal from './components/ThankYouModal';
import NotFoundPage from './components/NotFoundPage';
import OutlookEmailWorkspace from './components/OutlookEmailWorkspace';
import EmailAuthModal from './components/EmailAuthModal';

import {
  checkAuth,
  isSupabaseConfigured,
  fetchConversations,
  fetchMessages,
  sendHumanMessage,
  markConversationAsRead,
  deleteMessage,
  deleteConversation,
  updateLeadStatus,
  updateRecruiterNotes,
  toggleHumanHandover,
  updateLeadDetails,
  subscribeToRealtimeUpdates,
  getSupabaseInstance,
  mergeConversations,
  getLocalMessages,
  saveLocalConversations
} from './lib/supabaseClient';
import { 
  syncAllPreviousChatsFromSheets, 
  fetchAllGoogleSheetsCandidates, 
  enrichConversationsWithSheetData,
  getGlobalSheetCandidatesMap
} from './lib/sheetsClient';
import { ALL_HISTORICAL_CONVERSATIONS, ALL_HISTORICAL_MESSAGES } from './lib/allHistoricalLeads';
import { resolveLeadStatus } from './lib/formatters';

// Team Auth, Round-Robin Engine & Approvals
import {
  getActiveSession,
  clearActiveSession,
  getTeamUsers,
  autoAssignConversations,
  logTeamActivity,
  BRANCHES
} from './lib/teamAuth';

// Client-Side Automated Follow-Up Engine (Runs directly in the Application)
import {
  runAutoFollowupCycle,
  getAutoFollowupMetrics,
  isAutoFollowupEnabled,
  FOLLOWUP_CONFIG
} from './lib/autoFollowupEngine';

// Helper to deduplicate messages
const isDuplicateMessage = (existingMsg, candidateMsg) => {
  if (!existingMsg || !candidateMsg) return false;
  if (existingMsg.id && candidateMsg.id && existingMsg.id === candidateMsg.id) return true;
  if (existingMsg.temp_id && candidateMsg.temp_id && existingMsg.temp_id === candidateMsg.temp_id) return true;
  if (existingMsg.message_id && candidateMsg.message_id && existingMsg.message_id === candidateMsg.message_id) return true;
  if (
    existingMsg.conversation_id === candidateMsg.conversation_id &&
    existingMsg.sender_type === candidateMsg.sender_type &&
    existingMsg.body === candidateMsg.body
  ) {
    const timeA = new Date(existingMsg.created_at).getTime();
    const timeB = new Date(candidateMsg.created_at).getTime();
    if (!isNaN(timeA) && !isNaN(timeB) && Math.abs(timeA - timeB) < 5000) {
      return true;
    }
  }
  return false;
};

const addOrUpdateMessage = (prevMessages, newMsg) => {
  const index = prevMessages.findIndex(m => isDuplicateMessage(m, newMsg));
  if (index >= 0) {
    const copy = [...prevMessages];
    copy[index] = { ...copy[index], ...newMsg };
    return copy;
  }
  return [...prevMessages, newMsg];
};

export default function App() {
  // Determine Portal from URL Query (?portal=admin | ?portal=sales) or Gateway
  const [portalMode, setPortalMode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const p = params.get('portal');
      if (p === 'admin' || p === 'sales' || p === 'email' || p === '404') return p;
    } catch (e) {}
    return 'gateway';
  });

  // Isolated Role Sessions (Zero Collision between Admin and Sales Rep!)
  const [adminSession, setAdminSession] = useState(() => getActiveSession('admin'));
  const [salesSession, setSalesSession] = useState(() => getActiveSession('sales'));
  const [emailSession, setEmailSession] = useState(() => getActiveSession('email'));

  // Admin Dashboard View Tabs ('chats' | 'analytics' | 'hot')
  const [currentTab, setCurrentTab] = useState('chats');

  // Conversations & Round Robin Allocation
  const [conversations, setConversations] = useState(() => {
    let initialList = [];
    try {
      const cached = localStorage.getItem('orbit_local_conversations');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length >= 10) {
          initialList = mergeConversations(parsed, ALL_HISTORICAL_CONVERSATIONS || []);
        }
      }
    } catch (e) {}
    if (initialList.length === 0) {
      initialList = mergeConversations([], ALL_HISTORICAL_CONVERSATIONS || []);
    }
    // Auto-allocate leads through round robin engine
    return autoAssignConversations(initialList);
  });

  const isMobile = useIsMobile();

  const [activeConversationId, setActiveConversationId] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      return null; // On mobile, show the chat list first
    }
    try {
      const saved = localStorage.getItem('orbit_active_conv_id');
      if (saved) return saved;
      const cached = localStorage.getItem('orbit_local_conversations');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed[0]?.id;
        }
      }
    } catch (e) {}
    return ALL_HISTORICAL_CONVERSATIONS?.[0]?.id || null;
  });

  const [messages, setMessages] = useState(() => {
    try {
      const convId = localStorage.getItem('orbit_active_conv_id') || ALL_HISTORICAL_CONVERSATIONS?.[0]?.id;
      const allMsgs = JSON.parse(localStorage.getItem('orbit_local_messages') || '{}');
      if (convId && allMsgs[convId] && allMsgs[convId].length > 0) return allMsgs[convId];
      if (convId && ALL_HISTORICAL_MESSAGES?.[convId]) return ALL_HISTORICAL_MESSAGES[convId];
    } catch (e) {}
    return [];
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);

  // Modals & Compliance States
  const [isDrawerOpen, setIsDrawerOpen] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      return false; // On mobile, keep drawer closed until tapped
    }
    return true;
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [isTeamApprovalsOpen, setIsTeamApprovalsOpen] = useState(false);
  const [isAutoFollowupOpen, setIsAutoFollowupOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [thankYouConfig, setThankYouConfig] = useState(null);
  const [isLiveSupabase, setIsLiveSupabase] = useState(false);

  // Theme
  const [theme, setTheme] = useState(() => localStorage.getItem('orbit_theme') || 'light');

  // Dynamic Pending Approvals Count for Admin Badge
  const [teamUsers, setTeamUsers] = useState(() => getTeamUsers());
  const pendingApprovalsCount = useMemo(() => {
    return teamUsers.filter(u => u.status === 'pending').length;
  }, [teamUsers]);

  // Live Auto-Followup Metrics for Badges & Telemetry
  const autoFollowupMetrics = useMemo(() => {
    return getAutoFollowupMetrics(conversations);
  }, [conversations]);

  // Synchronize dynamic document.title per page view (Item 3 from checklist)
  useEffect(() => {
    if (portalMode === 'gateway') {
      document.title = 'Orbit AU • Access Gateway | Dual-Branch WhatsApp CRM';
    } else if (portalMode === 'admin') {
      document.title = adminSession 
        ? `Orbit AU • Admin Command Center (${conversations.length} Candidates)`
        : 'Sign In • Orbit AU Admin Command Center';
    } else if (portalMode === 'sales') {
      const rep = salesSession?.user;
      document.title = rep 
        ? `Orbit AU • Sales Workspace (${rep.name} • ${BRANCHES[rep.branch]?.shortName})`
        : 'Sign In • Orbit AU Sales Team Workspace';
    } else if (portalMode === '404') {
      document.title = '404 • Route Not Found | Orbit AU Command Center';
    }
  }, [portalMode, adminSession, salesSession, conversations.length]);

  // Apply Theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('orbit_theme', theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  // Listen for team users update
  useEffect(() => {
    const handleUpdate = () => setTeamUsers(getTeamUsers());
    window.addEventListener('orbit:team_users_updated', handleUpdate);
    return () => window.removeEventListener('orbit:team_users_updated', handleUpdate);
  }, []);

  // Update URL search param cleanly when portal changes
  const switchPortalMode = (newMode) => {
    setPortalMode(newMode);
    try {
      const url = new URL(window.location);
      if (newMode === 'gateway') {
        url.searchParams.delete('portal');
      } else {
        url.searchParams.set('portal', newMode);
      }
      window.history.pushState({}, '', url);
    } catch (e) {}
  };

  // Handler to select conversation
  const handleSelectConversation = useCallback((convId) => {
    setActiveConversationId(convId);
    try {
      localStorage.setItem('orbit_active_conv_id', convId);
    } catch (e) {}

    try {
      const allMsgs = getLocalMessages();
      if (allMsgs[convId] && allMsgs[convId].length > 0) {
        setMessages(allMsgs[convId]);
      } else if (ALL_HISTORICAL_MESSAGES && ALL_HISTORICAL_MESSAGES[convId]) {
        setMessages(ALL_HISTORICAL_MESSAGES[convId]);
      } else {
        setMessages([]);
      }
    } catch (e) {
      setMessages([]);
    }

    setConversations(prev => {
      const activeConv = prev.find(c => c.id === convId);
      markConversationAsRead(convId, activeConv?.phone);
      const updated = prev.map(c => 
        c.id === convId ? { ...c, unread_count: 0 } : c
      );
      try {
        localStorage.setItem('orbit_local_conversations', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  }, []);

  // Full sync of all previous chats from Google Sheets (triggered explicitly by user)
  const handleSyncPreviousChats = useCallback(async () => {
    setIsSyncingSheets(true);
    try {
      const client = getSupabaseInstance();
      const res = await syncAllPreviousChatsFromSheets(client);
      if (res && res.conversations && res.conversations.length > 0) {
        const allocated = autoAssignConversations(res.conversations);
        setConversations(allocated);
        if (!isMobile) {
          setActiveConversationId(prev => prev || allocated[0].id);
        }
      }
    } catch (err) {
      console.error('Error syncing previous chats from sheets:', err);
    } finally {
      setIsSyncingSheets(false);
    }
  }, [isMobile]);

  // Load conversations - Light & fast on-demand approach
  const loadConversations = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchConversations();
      if (data && data.length > 0) {
        const allocated = autoAssignConversations(data);
        setConversations(allocated);
        setActiveConversationId(prev => {
          if (!prev && !isMobile) {
            const firstId = allocated[0].id;
            markConversationAsRead(firstId, allocated[0]?.phone);
            return firstId;
          }
          return prev;
        });
      } else {
        await handleSyncPreviousChats();
      }

      // Non-blocking background sync with live Google Sheets ecosystem
      // Enriches all 571+ conversations with verified CRM sheet data across all sectors (ATS, 189 Visa, Visitor, Healthcare, etc.)
      fetchAllGoogleSheetsCandidates()
        .then(({ candidatesMap }) => {
          if (candidatesMap && candidatesMap.size > 0) {
            setConversations(prev => {
              const enriched = enrichConversationsWithSheetData(prev, candidatesMap);
              try {
                localStorage.setItem('orbit_local_conversations', JSON.stringify(enriched));
              } catch (e) {}
              return enriched;
            });
          }
        })
        .catch(err => console.warn('[App] Background Google Sheets enrichment error:', err));
    } catch (err) {
      console.error('Error fetching conversations:', err);
      await handleSyncPreviousChats();
    } finally {
      setIsLoading(false);
    }
  }, [handleSyncPreviousChats, isMobile]);

  // Initial load on mount only (breaks any re-render infinite loops)
  useEffect(() => {
    loadConversations();
    setIsLiveSupabase(isSupabaseConfigured());
  }, []);

  // Load messages when conversation changes
  useEffect(() => {
    if (!activeConversationId) return;

    let isMounted = true;
    const loadActiveMessages = async () => {
      try {
        const activeConv = conversations.find(c => c.id === activeConversationId);
        const msgs = await fetchMessages(activeConversationId, activeConv?.phone);
        if (!isMounted) return;
        setMessages(Array.isArray(msgs) ? msgs : []);
        setConversations(prev => {
          const updated = prev.map(c => 
            c.id === activeConversationId ? { ...c, unread_count: 0 } : c
          );
          try {
            localStorage.setItem('orbit_local_conversations', JSON.stringify(updated));
          } catch (e) {}
          return updated;
        });
        markConversationAsRead(activeConversationId, activeConv?.phone);
      } catch (err) {
        console.error('Error loading messages:', err);
      }
    };

    loadActiveMessages();
    return () => { isMounted = false; };
  }, [activeConversationId]);

  // Realtime subscription
  useEffect(() => {
    const unsubscribe = subscribeToRealtimeUpdates({
      onNewMessage: (payload) => {
        if (payload.eventType === 'INSERT') {
          const newMsg = payload.new;
          const isCandidate = newMsg.sender_type === 'candidate';

          if (newMsg.conversation_id === activeConversationId) {
            setMessages(prev => addOrUpdateMessage(prev, newMsg));
            markConversationAsRead(activeConversationId, newMsg.sender_phone);
          }

          setConversations(prev => prev.map(c => {
            if (c.id === newMsg.conversation_id) {
              const newCount = (c.candidate_msg_count || 0) + (isCandidate ? 1 : 0);
              const resolved = resolveLeadStatus({ ...c, candidate_msg_count: newCount, last_message: newMsg.body }, newCount, null, [newMsg]);
              const finalStatus = (c.is_manual_status && c.lead_status) ? c.lead_status : resolved.status;

              if (isCandidate && !c.is_manual_status) {
                updateLeadStatus(c.id, finalStatus, newMsg.sender_phone, false);
              }

              return {
                ...c,
                last_message: newMsg.body,
                last_message_at: newMsg.created_at,
                candidate_msg_count: newCount,
                lead_status: finalStatus,
                lead_score: resolved.score,
                is_manual_status: Boolean(c.is_manual_status),
                unread_count: c.id === activeConversationId ? 0 : (c.unread_count || 0)
              };
            }
            return c;
          }));
        }
      }
    });

    return () => { if (unsubscribe) unsubscribe(); };
  }, [activeConversationId]);

  // Messaging Handlers
  const handleSendMessage = async ({ conversationId, phone, body, senderName, businessPhoneNumberId }) => {
    try {
      const newMsg = await sendHumanMessage({ conversationId, phone, body, senderName, businessPhoneNumberId });
      if (activeConversationId === conversationId) {
        setMessages(prev => addOrUpdateMessage(prev, newMsg));
      }

      setConversations(prev => prev.map(c => 
        c.id === conversationId ? { 
          ...c, 
          last_message: body, 
          last_message_at: newMsg.created_at, 
          business_phone_number_id: businessPhoneNumberId,
          unread_count: 0
        } : c
      ));
    } catch (err) {
      console.error('Failed to send human message:', err);
    }
  };

  // Keep conversations ref up to date to prevent timer re-creations
  const conversationsRef = useRef(conversations);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Client-Side Automated Follow-Up Engine: Only runs when explicitly enabled
  // Scans for 3h-24h stalled leads, drafts natural reminder, and dispatches via WhatsApp API
  useEffect(() => {
    if (!isAutoFollowupEnabled()) return;

    // Recurring scan every 60 seconds
    const interval = setInterval(() => {
      if (isAutoFollowupEnabled() && conversationsRef.current && conversationsRef.current.length > 0) {
        runAutoFollowupCycle(conversationsRef.current, handleSendMessage);
      }
    }, FOLLOWUP_CONFIG.INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [handleSendMessage]);

  const handleDeleteMessage = async (messageId, conversationId) => {
    try {
      await deleteMessage(messageId, conversationId);
      setMessages(prev => prev.filter(m => m.id !== messageId));
    } catch (err) {
      console.error('Failed to delete message:', err);
    }
  };

  const handleDeleteConversation = async (conversationId) => {
    try {
      await deleteConversation(conversationId);
      setConversations(prev => prev.filter(c => c.id !== conversationId));
      if (activeConversationId === conversationId) {
        setActiveConversationId(conversations[0]?.id || null);
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    }
  };

  const handleUpdateStatus = async (conversationId, newStatus, isManual = true) => {
    try {
      // 1. Instantly update React state with lock flags so UI responds with 0 latency and 0 bounce
      setConversations(prev => prev.map(c => 
        c.id === conversationId ? { 
          ...c, 
          lead_status: newStatus, 
          lead_status_override: isManual ? newStatus : null,
          is_manual_status: isManual,
          lead_status_source: isManual ? 'recruiter' : 'ai_score'
        } : c
      ));

      // 2. Persist to storage & database with manual lock
      const target = conversations.find(c => c.id === conversationId);
      await updateLeadStatus(conversationId, newStatus, target?.phone, isManual);
    } catch (err) {
      console.error('Failed to update lead status:', err);
    }
  };

  const handleUpdateNotes = async (conversationId, notes) => {
    try {
      await updateRecruiterNotes(conversationId, notes);
      setConversations(prev => prev.map(c => 
        c.id === conversationId ? { ...c, recruiter_notes: notes } : c
      ));
    } catch (err) {
      console.error('Failed to update notes:', err);
    }
  };

  const handleToggleHandover = async (conversationId, required) => {
    try {
      await toggleHumanHandover(conversationId, required);
      setConversations(prev => prev.map(c => 
        c.id === conversationId ? { ...c, human_handover_required: required } : c
      ));
    } catch (err) {
      console.error('Failed to toggle handover:', err);
    }
  };

  const handleUpdateLead = async (conversationId, phoneOrFields, updatedFields, changedFields, skipSheetsSync = false) => {
    try {
      let effPhone = phoneOrFields;
      let effUpdated = updatedFields;
      let effChanged = changedFields;
      let effSkip = skipSheetsSync;

      // Handle (conversationId, fields) signature from ChatView
      if (phoneOrFields && typeof phoneOrFields === 'object' && !updatedFields) {
        effUpdated = phoneOrFields;
        effChanged = phoneOrFields;
        const target = conversations.find(c => c.id === conversationId);
        effPhone = target?.phone || '';
      }

      const res = await updateLeadDetails(conversationId, effPhone, effUpdated, effChanged, effSkip);
      setConversations(prev => prev.map(c => 
        c.id === conversationId ? { ...c, ...effUpdated } : c
      ));
      return res;
    } catch (err) {
      console.error('Failed to update lead details:', err);
      return { success: false, error: err.message };
    }
  };

  const handleCreateChat = async (phone, name, initialMessage) => {
    const newConv = {
      id: `conv_${Date.now()}`,
      phone,
      name,
      lead_status: 'warm',
      last_message: initialMessage || 'Direct inquiry initiated',
      last_message_at: new Date().toISOString(),
      unread_count: 0
    };
    const allocated = autoAssignConversations([newConv, ...conversations]);
    setConversations(allocated);
    setActiveConversationId(newConv.id);

    if (initialMessage) {
      await sendHumanMessage({
        conversationId: newConv.id,
        phone,
        body: initialMessage,
        senderName: 'Shelly AI (Orbit)'
      });
    }
  };

  // Auth Callbacks
  const handleAdminLoginSuccess = (user) => {
    setAdminSession({ user, portal: 'admin' });
  };

  const handleSalesLoginSuccess = (user) => {
    setSalesSession({ user, portal: 'sales' });
  };

  const handleAdminLogout = () => {
    clearActiveSession('admin');
    setAdminSession(null);
  };

  const handleSalesLogout = () => {
    clearActiveSession('sales');
    setSalesSession(null);
  };

  const handleEmailLoginSuccess = (user) => {
    setEmailSession(getActiveSession('email'));
  };

  const handleEmailLogout = () => {
    clearActiveSession('email');
    setEmailSession(null);
    switchPortalMode('gateway');
  };

  // Active Chat Object & Unread
  const activeConversation = conversations.find(c => c.id === activeConversationId);
  const totalUnread = conversations.reduce((acc, c) => acc + (c.unread_count || 0), 0);

  // ============================================================================
  // RENDER 1: 404 NOT FOUND ROUTE (Item 1 from checklist)
  // ============================================================================
  if (portalMode === '404') {
    return <NotFoundPage onReturnHome={() => switchPortalMode('gateway')} />;
  }

  // ============================================================================
  // RENDER 2: PORTAL GATEWAY (Item 2 from checklist: Primary CTA above fold)
  // ============================================================================
  if (portalMode === 'gateway') {
    return (
      <>
        <PortalGateway
          onSelectPortal={(chosen) => switchPortalMode(chosen)}
          adminSession={adminSession}
          salesSession={salesSession}
          emailSession={emailSession}
        />
        <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  // ============================================================================
  // RENDER 3: SALES TEAM PORTAL (ISOLATED ROLE)
  // ============================================================================
  if (portalMode === 'sales') {
    if (!salesSession) {
      return (
        <>
          <TeamAuthModal
            portal="sales"
            onLoginSuccess={handleSalesLoginSuccess}
            onBackToGateway={() => switchPortalMode('gateway')}
          />
          <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
          <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
          <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        </>
      );
    }

    return (
      <>
        <SalesWorkspace
          salesSession={salesSession}
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={handleSelectConversation}
          messages={messages}
          onSendMessage={handleSendMessage}
          onDeleteMessage={handleDeleteMessage}
          onDeleteConversation={handleDeleteConversation}
          onUpdateStatus={handleUpdateStatus}
          onUpdateNotes={handleUpdateNotes}
          onToggleHandover={handleToggleHandover}
          onUpdateLead={handleUpdateLead}
          onLogout={handleSalesLogout}
          onSwitchPortal={() => switchPortalMode('gateway')}
          onOpenAutoFollowup={() => setIsAutoFollowupOpen(true)}
          autoFollowupMetrics={autoFollowupMetrics}
        />
        <AutoFollowupModal
          isOpen={isAutoFollowupOpen}
          onClose={() => setIsAutoFollowupOpen(false)}
          conversations={conversations}
          onSendMessage={handleSendMessage}
        />
        <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        <ThankYouModal 
          isOpen={Boolean(thankYouConfig)}
          onClose={() => setThankYouConfig(null)}
          title={thankYouConfig?.title}
          message={thankYouConfig?.message}
        />
      </>
    );
  }

  // ============================================================================
  // RENDER 5: EMAIL MARKETING AUTOMATION BRANCH (DEDICATED OUTLOOK WORKSPACE)
  // ============================================================================
  if (portalMode === 'email') {
    if (!emailSession) {
      return (
        <>
          <EmailAuthModal
            onLoginSuccess={handleEmailLoginSuccess}
            onBackToGateway={() => switchPortalMode('gateway')}
          />
          <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
          <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
          <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        </>
      );
    }

    return (
      <div style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundColor: '#f3f2f1'
      }}>
        <OutlookEmailWorkspace
          onSwitchPortal={() => switchPortalMode('gateway')}
          isAdmin={true}
          onLogout={handleEmailLogout}
        />
        <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </div>
    );
  }

  // ============================================================================
  // RENDER 4: ADMIN COMMAND CENTER (ISOLATED ROLE)
  // ============================================================================
  if (portalMode === 'admin') {
    if (!adminSession) {
      return (
        <>
          <TeamAuthModal
            portal="admin"
            onLoginSuccess={handleAdminLoginSuccess}
            onBackToGateway={() => switchPortalMode('gateway')}
          />
          <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
          <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
          <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        </>
      );
    }

    return (
      <div style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundColor: 'var(--wa-app-bg)'
      }}>
        {/* Main Work Area */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
          {/* 1. Navigation Rail (Desktop: left rail. Mobile: bottom bar when browsing conversation list) */}
          {(!isMobile || (!activeConversationId && currentTab !== 'analytics')) && (
            <NavigationRail
              isMobile={isMobile}
              currentTab={currentTab}
              setCurrentTab={(tab) => {
                if (tab === 'hot') {
                  setActiveFilter('hot');
                  setCurrentTab('chats');
                } else {
                  setCurrentTab(tab);
                }
              }}
              openSettings={() => setIsSettingsOpen(true)}
              onLogout={handleAdminLogout}
              isLiveSupabase={isLiveSupabase}
              unreadCount={totalUnread}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onOpenTeamManagement={() => setIsTeamApprovalsOpen(true)}
              pendingApprovalsCount={pendingApprovalsCount}
              onSwitchPortal={() => switchPortalMode('gateway')}
              onOpenAutoFollowup={() => setIsAutoFollowupOpen(true)}
              autoFollowupMetrics={autoFollowupMetrics}
            />
          )}

          {/* Main Content Area based on Tab */}
          {currentTab === 'analytics' ? (
            <AnalyticsView
              conversations={conversations}
              onSelectConversation={(id) => {
                handleSelectConversation(id);
                setCurrentTab('chats');
              }}
              onLogout={handleAdminLogout}
            />
          ) : (
            <>
              {/* 2. Chats Sidebar: On mobile, rendered full width when no chat is open */}
              {(!isMobile || !activeConversationId) && (
                <ChatSidebar
                  isMobile={isMobile}
                  conversations={conversations}
                  activeConversationId={activeConversationId}
                  onSelectConversation={handleSelectConversation}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  activeFilter={activeFilter}
                  setActiveFilter={setActiveFilter}
                  onRefresh={loadConversations}
                  onOpenNewChat={() => setIsNewChatOpen(true)}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onSyncPreviousChats={handleSyncPreviousChats}
                  isSyncingSheets={isSyncingSheets}
                  onLogout={handleAdminLogout}
                />
              )}

              {/* 3. WhatsApp Chat View: On mobile, rendered full screen with back button */}
              {(!isMobile || activeConversationId) && (
                <ChatView
                  isMobile={isMobile}
                  conversation={activeConversation}
                  messages={messages}
                  onSendMessage={handleSendMessage}
                  onDeleteMessage={handleDeleteMessage}
                  onDeleteConversation={handleDeleteConversation}
                  onToggleDrawer={() => setIsDrawerOpen(!isDrawerOpen)}
                  isDrawerOpen={isDrawerOpen}
                  onUpdateStatus={handleUpdateStatus}
                  onBackToList={() => setActiveConversationId(null)}
                />
              )}

              {/* 4. Lead Intelligence CRM Side Drawer (Full screen modal on mobile) */}
              {isDrawerOpen && activeConversation && (
                <LeadDetailsDrawer
                  isMobile={isMobile}
                  conversation={activeConversation}
                  isOpen={isDrawerOpen}
                  onClose={() => setIsDrawerOpen(false)}
                  onUpdateStatus={handleUpdateStatus}
                  onUpdateNotes={handleUpdateNotes}
                  onToggleHandover={handleToggleHandover}
                  onDeleteLead={handleDeleteConversation}
                  onUpdateLead={handleUpdateLead}
                />
              )}
            </>
          )}
        </div>

        {/* Real Australian Corporate Entity Footer (Item 19 from checklist) - Hidden on mobile for maximum chat real estate */}
        {!isMobile && (
          <div style={{
            height: '24px',
            backgroundColor: 'var(--wa-header-bg)',
            borderTop: '1px solid var(--wa-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 16px',
            fontSize: '10.5px',
            color: 'var(--wa-text-muted)',
            flexShrink: 0
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>🏢 Orbit AU Recruitment Pty Ltd • Level 18, 120 Collins St, Melbourne VIC 3000</span>
              <span>•</span>
              <span>ABN: 48 623 891 405</span>
              <span>•</span>
              <span>Labour Hire: #VIC-84920</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button 
                onClick={() => setIsPrivacyOpen(true)} 
                style={{ background: 'none', border: 'none', color: 'var(--wa-text-muted)', cursor: 'pointer', padding: 0, fontSize: '10.5px' }}
              >
                Privacy Policy
              </button>
              <button 
                onClick={() => setIsTermsOpen(true)} 
                style={{ background: 'none', border: 'none', color: 'var(--wa-text-muted)', cursor: 'pointer', padding: 0, fontSize: '10.5px' }}
              >
                Terms of Service
              </button>
              <button 
                onClick={() => switchPortalMode('sales')} 
                style={{ background: 'none', border: 'none', color: 'var(--wa-green)', cursor: 'pointer', padding: 0, fontSize: '10.5px', fontWeight: 600 }}
              >
                Open Sales Portal ↗
              </button>
            </div>
          </div>
        )}

        {/* Modals */}
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => {
            setIsSettingsOpen(false);
            setIsLiveSupabase(isSupabaseConfigured());
          }}
          onRefreshData={loadConversations}
        />

        <NewChatModal
          isOpen={isNewChatOpen}
          onClose={() => setIsNewChatOpen(false)}
          onCreateChat={handleCreateChat}
        />

        <AdminTeamApprovalsModal
          isOpen={isTeamApprovalsOpen}
          onClose={() => setIsTeamApprovalsOpen(false)}
          conversations={conversations}
          onUpdateConversations={(updated) => setConversations(updated)}
        />

        <AutoFollowupModal
          isOpen={isAutoFollowupOpen}
          onClose={() => setIsAutoFollowupOpen(false)}
          conversations={conversations}
          onSendMessage={handleSendMessage}
        />

        <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        <ThankYouModal 
          isOpen={Boolean(thankYouConfig)}
          onClose={() => setThankYouConfig(null)}
          title={thankYouConfig?.title}
          message={thankYouConfig?.message}
        />
      </div>
    );
  }

  return null;
}
