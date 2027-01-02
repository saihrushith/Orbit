import React, { useState, useEffect, useCallback, useMemo, useRef, lazy } from 'react';
import { LoadingBoundary, LoadingBoard } from './components/LoadingProgress';

import NavigationRail from './components/NavigationRail';
import SettingsModal from './components/SettingsModal';
import NewChatModal from './components/NewChatModal';
import useIsMobile from './hooks/useIsMobile';

// Enterprise Multi-Portal & Production Components

import TeamAuthModal from './components/TeamAuthModal';
import AutoFollowupModal from './components/AutoFollowupModal';
import CookieConsentBanner from './components/CookieConsentBanner';
import PrivacyPolicyModal from './components/PrivacyPolicyModal';
import TermsOfServiceModal from './components/TermsOfServiceModal';
import ThankYouModal from './components/ThankYouModal';
import NotFoundPage from './components/NotFoundPage';
import EmailAuthModal from './components/EmailAuthModal';

// The largest views load on demand so each portal only downloads what it uses
const PortalGateway = lazy(() => import('./components/PortalGateway'));
const ChatSidebar = lazy(() => import('./components/ChatSidebar'));
const ChatView = lazy(() => import('./components/ChatView'));
const CrmDashboard = lazy(() => import('./components/CrmDashboard'));
const RecruiterDemoPortal = lazy(() => import('./components/RecruiterDemoPortal'));
const AdminLeadStatuses = lazy(() => import('./components/AdminLeadStatuses'));
const LeadDetailsDrawer = lazy(() => import('./components/LeadDetailsDrawer'));
const AdminTeamApprovalsModal = lazy(() => import('./components/AdminTeamApprovalsModal'));
const AnalyticsHub = lazy(() => import('./components/AnalyticsHub'));
const EmailDashboard = lazy(() => import('./components/EmailDashboard'));
const SalesTasksPortal = lazy(() => import('./components/SalesTasksPortal'));
const AnalyticsPortal = lazy(() => import('./components/AnalyticsPortal'));
const SalesforcePortal = lazy(() => import('./components/SalesforcePortal'));
const ContentPortal = lazy(() => import('./components/ContentPortal'));
const LinkedInAlerts = lazy(() => import('./components/LinkedInAlerts'));
const LinkedInPortal = lazy(() => import('./components/LinkedInPortal'));
const OutreachPortal = lazy(() => import('./components/outreach/Outreach'));
const MailBoard = lazy(() => import('./components/MailBoard'));
const AtsSheetWorkspace = lazy(() => import('./components/AtsSheetWorkspace'));

import {
  isDbConfigured,
  loadRemoteAppSettings,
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
  getDb,
  mergeConversations,
  getLocalMessages
} from './lib/dbClient';
import {
  syncAllPreviousChatsFromSheets,
  fetchAllGoogleSheetsCandidates,
  enrichConversationsWithSheetData
} from './lib/sheetsClient';
import { resolveLeadStatus } from './lib/formatters';

// Team Auth, Round-Robin Engine & Approvals
import {
  getTeamUsers,
  refreshTeamUsers,
  getCurrentMember,
  onAuthStateChange,
  signOutTeamMember,
  canAccessPortal,
  autoAssignConversations,
  BRANCHES
} from './lib/teamAuth';

// Auto follow-ups run server-side (/api/auto-followup); the UI only shows metrics
import { getAutoFollowupMetrics } from './lib/autoFollowupEngine';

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

// Every card of the gateway (an email account sees only its own email dashboard).
// The sales@ mailbox as the email screen shows it (name in the side bar and on emails written from the dashboard).
const SALES_MAILBOX_ACCOUNT = { email: 'sales@orbitmigrationadvisory.com', displayName: 'Sales • Orbit Migration Advisory' };
const GATEWAY_PORTALS = ['crm', 'ats', 'ats-marketing', 'admin', 'sales', 'mail', 'analytics', 'content', 'outreach', 'linkedin', 'salesforce', 'email', 'email-sales'];

export default function App() {
  if (window.__orbitRecruiter) return <OrbitApp recruiter={window.__orbitRecruiter} />;
  if (new URLSearchParams(window.location.search).get('portal') === 'recruiter-demo') {
    return <LoadingBoundary><RecruiterDemoPortal /></LoadingBoundary>;
  }
  return <><OrbitApp /><LoadingBoundary><LinkedInAlerts /></LoadingBoundary></>;
}

function OrbitApp({ recruiter }) {
  // Determine Portal from URL Query (?portal=admin | ?portal=sales) or Gateway
  const [portalMode, setPortalMode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const p = params.get('portal');
      if (p === 'crm' || p === 'admin' || p === 'sales' || p === 'mail' || p === 'email' || p === 'email-sales' || p === 'analytics' || p === 'content' || p === 'outreach' || p === 'linkedin' || p === 'salesforce' || p === 'ats' || p === 'ats-marketing' || p === '404') return p;
    } catch {}
    return 'gateway';
  });

  // One Orbit DB Auth session; each portal is available if the member's role allows it
  const [member, setMember] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const adminSession = useMemo(() => (canAccessPortal(member, 'admin') ? { user: member, portal: 'admin' } : null), [member]);
  const salesforceSession = canAccessPortal(member, 'salesforce') ? { user: member, portal: 'salesforce' } : null;
  const chatMemberId = portalMode === 'admin' ? adminSession?.user.id : undefined;
  const salesSession = useMemo(() => (canAccessPortal(member, 'sales') ? { user: member, portal: 'sales' } : null), [member]);
  const mailSession = useMemo(() => (canAccessPortal(member, 'mail') ? { user: member, portal: 'mail' } : null), [member]);
  const emailSession = useMemo(() => (canAccessPortal(member, 'email') ? { user: member, portal: 'email' } : null), [member]);
  const emailSalesSession = useMemo(() => (canAccessPortal(member, 'email-sales') ? { user: member, portal: 'email-sales' } : null), [member]);
  const analyticsSession = useMemo(() => (canAccessPortal(member, 'analytics') ? { user: member, portal: 'analytics' } : null), [member]);
  const contentSession = useMemo(() => (canAccessPortal(member, 'content') ? { user: member, portal: 'content' } : null), [member]);
  const outreachSession = useMemo(() => (canAccessPortal(member, 'outreach') ? { user: member, portal: 'outreach' } : null), [member]);
  const atsSession = useMemo(() => (canAccessPortal(member, 'ats') ? { user: member, portal: 'ats' } : null), [member]);
  const atsMarketingSession = useMemo(() => (canAccessPortal(member, 'ats-marketing') ? { user: member, portal: 'ats-marketing' } : null), [member]);

  // Admin Dashboard View Tabs ('chats' | 'analytics' | 'hot')
  const [currentTab, setCurrentTab] = useState('chats');

  // Conversations & Round Robin Allocation
  // Cached list from this browser's last signed-in session (cleared on sign-out)
  const [conversations, setConversations] = useState(() => {
    try {
      const cached = localStorage.getItem('orbit_local_conversations');
      const parsed = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? mergeConversations(parsed, []) : [];
    } catch {
      return [];
    }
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
    } catch {}
    return null;
  });

  const [messages, setMessages] = useState(() => {
    try {
      const convId = localStorage.getItem('orbit_active_conv_id');
      const allMsgs = JSON.parse(localStorage.getItem('orbit_local_messages') || '{}');
      if (convId && allMsgs[convId] && allMsgs[convId].length > 0) return allMsgs[convId];
    } catch {}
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
  const [isLiveDb, setIsLiveDb] = useState(false);

  // The app is light only; drop any dark choice an earlier version saved in this browser.

  // Dynamic Pending Approvals Count for Admin Badge
  const [teamUsers, setTeamUsers] = useState(() => getTeamUsers());

  // Restore an existing Orbit DB session on load, and react to sign-out / expiry
  useEffect(() => {
    let cancelled = false;
    getCurrentMember()
      .then(m => { if (!cancelled) setMember(m); })
      .finally(() => { if (!cancelled) setAuthChecked(true); });
    const unsubscribe = onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setMember(null);
    });
    return () => { cancelled = true; unsubscribe(); };
  }, []);
  const pendingApprovalsCount = useMemo(() => {
    return teamUsers.filter(u => u.status === 'pending').length;
  }, [teamUsers]);

  // Live Auto-Followup Metrics for Badges & Telemetry
  const autoFollowupMetrics = useMemo(() => {
    return getAutoFollowupMetrics(conversations);
  }, [conversations]);

  // Synchronize dynamic document.title per page view (Item 3 from checklist)
  useEffect(() => {
    if (!member && portalMode !== '404') {
      document.title = 'Sign in • Orbit AU';
    } else if (portalMode === 'gateway') {
      document.title = 'Orbit AU • Workspaces';
    } else if (portalMode === 'crm') {
      document.title = 'Orbit AU • CRM';
    } else if (portalMode === 'admin') {
      document.title = adminSession 
        ? `Orbit AU • Admin Command Center (${conversations.length} Candidates)`
        : 'Sign In • Orbit AU Admin Command Center';
    } else if (portalMode === 'sales') {
      document.title = salesSession ? 'Orbit AU • Sales team tasks' : 'Sign In • Orbit AU Sales team';
    } else if (portalMode === 'mail') {
      document.title = mailSession ? 'Orbit AU • Email automation' : 'Sign In • Orbit AU Email automation';
    } else if (portalMode === 'analytics') {
      document.title = analyticsSession ? 'Orbit AU • Analytics' : 'Sign In • Orbit AU Analytics';
    } else if (portalMode === '404') {
      document.title = '404 • Route Not Found | Orbit AU Command Center';
    }
  }, [member, portalMode, adminSession, salesSession, mailSession, analyticsSession, conversations.length]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    try { localStorage.removeItem('orbit_theme'); } catch { /* private mode */ }
  }, []);

  // Listen for team users update
  useEffect(() => {
    const handleUpdate = () => setTeamUsers(getTeamUsers());
    window.addEventListener('orbit:team_users_updated', handleUpdate);
    return () => window.removeEventListener('orbit:team_users_updated', handleUpdate);
  }, []);

  // Update URL search param cleanly when portal changes
  const switchPortalMode = (newMode) => {
    setPortalMode(newMode);
    if (recruiter) return;
    try {
      const url = new URL(window.location);
      if (newMode === 'gateway') {
        url.searchParams.delete('portal');
      } else {
        url.searchParams.set('portal', newMode);
      }
      window.history.pushState({}, '', url);
    } catch {}
  };

  // Handler to select conversation
  const handleSelectConversation = useCallback((convId) => {
    setActiveConversationId(convId);
    try {
      localStorage.setItem('orbit_active_conv_id', convId);
    } catch {}

    try {
      const allMsgs = getLocalMessages();
      if (allMsgs[convId] && allMsgs[convId].length > 0) {
        setMessages(allMsgs[convId]);
      } else {
        setMessages([]);
      }
    } catch {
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
      } catch {}
      return updated;
    });
  }, []);

  // Full sync of all previous chats from Google Sheets (triggered explicitly by user)
  const handleSyncPreviousChats = useCallback(async (signal) => {
    setIsSyncingSheets(true);
    try {
      const client = getDb();
      const res = await syncAllPreviousChatsFromSheets(client);
      if (!signal?.aborted && res && res.conversations && res.conversations.length > 0) {
        const allocated = autoAssignConversations(res.conversations);
        setConversations(allocated);
        if (!isMobile) {
          setActiveConversationId(prev => prev || allocated[0].id);
        }
      }
    } catch (err) {
      console.error('Error syncing previous chats from sheets:', err);
    } finally {
      if (!signal?.aborted) setIsSyncingSheets(false);
    }
  }, [isMobile]);

  // Load conversations - Light & fast on-demand approach
  const loadConversations = useCallback(async (teamReady = Promise.resolve(), signal) => {
    setIsLoading(true);
    try {
      // The chats and the team list load together; round-robin assignment needs the team list, so it waits for it.
      const showFirstScreen = (first) => {
        if (signal?.aborted) return;
        // the 300 newest chats, shown at once; the full list replaces them when it arrives
        setConversations(autoAssignConversations(first));
        setIsLoading(false);
        setActiveConversationId(prev => {
          if (!prev && !isMobile) {
            markConversationAsRead(first[0].id, first[0]?.phone);
            return first[0].id;
          }
          return prev;
        });
      };
      const [data] = await Promise.all([fetchConversations(showFirstScreen, signal), teamReady]);
      if (signal?.aborted) return;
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
        await handleSyncPreviousChats(signal);
      }
      if (signal?.aborted) return;

      // Background lookup of the CRM sheets (ATS, 189 Visa, Visitor, Healthcare, etc.). It starts only now, after the chats are
      // on screen, so its nine calls never slow the chat list down.
      fetchAllGoogleSheetsCandidates()
        .then(({ candidatesMap }) => {
          if (!signal?.aborted && candidatesMap && candidatesMap.size > 0) {
            setConversations(prev => {
              const enriched = enrichConversationsWithSheetData(prev, candidatesMap);
              try {
                localStorage.setItem('orbit_local_conversations', JSON.stringify(enriched));
              } catch {}
              return enriched;
            });
          }
        })
        .catch(err => console.warn('[App] Background Google Sheets enrichment error:', err));
    } catch (err) {
      if (signal?.aborted) return;
      console.error('Error fetching conversations:', err);
      await handleSyncPreviousChats(signal);
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, [handleSyncPreviousChats, isMobile]);

  // WhatsApp history is only used in the admin portal.
  const loadConversationsRef = useRef(loadConversations);
  useEffect(() => {
    loadConversationsRef.current = loadConversations;
  }, [loadConversations]);
  useEffect(() => {
    if (!chatMemberId) return;
    const controller = new AbortController();
    setIsSyncingSheets(false);
    const start = setTimeout(() => {
      const team = refreshTeamUsers().catch(() => {});
      loadConversationsRef.current(team, controller.signal);
      loadRemoteAppSettings();
      setIsLiveDb(isDbConfigured());
    }, 0);
    return () => {
      clearTimeout(start);
      controller.abort();
    };
  }, [chatMemberId]);

  // Load messages when conversation changes
  useEffect(() => {
    if (!chatMemberId || !activeConversationId) return;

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
          } catch {}
          return updated;
        });
        markConversationAsRead(activeConversationId, activeConv?.phone);
      } catch (err) {
        console.error('Error loading messages:', err);
      }
    };

    loadActiveMessages();
    return () => { isMounted = false; };
  }, [activeConversationId, chatMemberId]);

  const activeChatRef = useRef(activeConversationId);
  useEffect(() => {
    activeChatRef.current = activeConversationId;
  }, [activeConversationId]);

  // Keep the polling cursor when switching conversations.
  useEffect(() => {
    if (!chatMemberId) return;
    const unsubscribe = subscribeToRealtimeUpdates({
      onNewMessage: (payload) => {
        if (payload.eventType === 'INSERT') {
          const newMsg = payload.new;
          const activeConversationId = activeChatRef.current;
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
  }, [chatMemberId]);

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
      if (err.failedMessage && activeConversationId === conversationId) {
        setMessages(prev => addOrUpdateMessage(prev, err.failedMessage));
      }
      window.alert(err.message || 'Message could not be sent.');
    }
  };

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
      try {
        await sendHumanMessage({
          conversationId: newConv.id,
          phone,
          body: initialMessage,
          senderName: 'Shelly AI (Orbit)'
        });
      } catch (err) {
        window.alert(err.message || 'Message could not be sent.');
      }
    }
  };

  // Auth Callbacks
  const handleLoginSuccess = (user) => {
    setMember(user);
  };

  // Signing out of any portal ends the Orbit DB session and clears cached candidate data
  const handleLogout = async () => {
    if (recruiter) {
      window.parent.postMessage('orbit-recruiter-signout', recruiter.origin);
      return;
    }
    await signOutTeamMember();
    setMember(null);
    setConversations([]);
    setMessages([]);
    setActiveConversationId(null);
  };

  const handleEmailLogout = async () => {
    await handleLogout();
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
  // Wait for the stored session check before showing a portal or its login screen
  if (!authChecked) {
    return <LoadingBoard label="Checking your session" />;
  }

  if (!member) {
    return <>
      <TeamAuthModal portal="gateway" onLoginSuccess={handleLoginSuccess} />
      {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
      <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
      <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
    </>;
  }

  if (portalMode === 'gateway' || !canAccessPortal(member, portalMode)) {
    return (
      <>
        <LoadingBoundary>
          <PortalGateway
            onSelectPortal={switchPortalMode}
            onLogout={handleLogout}
            allowedPortals={GATEWAY_PORTALS.filter(p => canAccessPortal(member, p))}
          />
        </LoadingBoundary>
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  // ============================================================================
  // RENDER 3: SALES TEAM PORTAL (daily tasks and followups for Vivek, Deeksha and Harry; admins see everyone's)
  // ============================================================================
  if (portalMode === 'crm') {
    return <LoadingBoundary><CrmDashboard member={member} demoRows={recruiter?.rows} onHome={() => switchPortalMode('gateway')} onLogout={async () => {
      await handleLogout();
      switchPortalMode('gateway');
    }} /></LoadingBoundary>;
  }

  if (portalMode === 'sales') {
    return (
      <>
        {salesSession ? (
          <LoadingBoundary>
            <SalesTasksPortal member={salesSession.user} onSwitchPortal={() => switchPortalMode('gateway')} onLogout={handleLogout} />
          </LoadingBoundary>
        ) : (
          <TeamAuthModal portal="sales" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />
        )}
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  // ============================================================================
  // RENDER 3c: ANALYTICS (Meta ads and Google Analytics reports; admins only, signed in with the admin login)
  // ============================================================================
  if (portalMode === 'analytics') {
    return (
      <>
        {analyticsSession ? (
          <LoadingBoundary>
            <AnalyticsPortal member={analyticsSession.user} onSwitchPortal={() => switchPortalMode('gateway')} onLogout={handleLogout} />
          </LoadingBoundary>
        ) : (
          <TeamAuthModal portal="admin" grant="analytics" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />
        )}
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  // ============================================================================
  // RENDER 3d: CONTENT STUDIO (the social posts and blogs the automations make; admins only, signed in with the admin login)
  // ============================================================================
  if (portalMode === 'salesforce') {
    return salesforceSession ? (
      <LoadingBoundary>
        <SalesforcePortal member={salesforceSession.user} onBack={() => switchPortalMode('gateway')} onLogout={handleLogout} />
      </LoadingBoundary>
    ) : <TeamAuthModal portal="salesforce" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />;
  }

  if (portalMode === 'content') {
    return (
      <>
        {contentSession ? (
          <LoadingBoundary>
            <ContentPortal member={contentSession.user} onSwitchPortal={() => switchPortalMode('gateway')} onLogout={handleLogout} />
          </LoadingBoundary>
        ) : (
          <TeamAuthModal portal="admin" grant="content" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />
        )}
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  if (portalMode === 'linkedin') {
    return <LoadingBoundary><LinkedInPortal member={member} onSwitchPortal={() => switchPortalMode('gateway')} onLogout={handleLogout} /></LoadingBoundary>;
  }

  if (portalMode === 'outreach') {
    return (
      <>
        {outreachSession ? (
          <LoadingBoundary>
            <OutreachPortal member={outreachSession.user} onSwitchPortal={() => switchPortalMode('gateway')} onLogout={handleLogout} />
          </LoadingBoundary>
        ) : (
          <TeamAuthModal portal="admin" grant="outreach" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />
        )}
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  // ============================================================================
  // RENDER 3b: EMAIL AUTOMATION (Deeksha's mailbox: drafts, contacts, replies; admins too)
  // ============================================================================
  if (portalMode === 'mail') {
    return (
      <>
        {mailSession ? (
          <LoadingBoundary>
            <div style={{ width: '100%', height: '100vh', display: 'flex', minHeight: 0 }}>
              <MailBoard member={mailSession.user} onSwitchPortal={() => switchPortalMode('gateway')} onLogout={handleLogout} />
            </div>
          </LoadingBoundary>
        ) : (
          <TeamAuthModal portal="mail" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />
        )}
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </>
    );
  }

  // ============================================================================
  // RENDER 6: ATS SHEET (SHARED GRID, OPEN TO EVERY APPROVED TEAM MEMBER)
  // ============================================================================
  // The ATS is split in two dashboards that share logins and features: Migration ('ats') and Marketing ('ats-marketing').
  if (portalMode === 'ats' || portalMode === 'ats-marketing') {
    const scope = portalMode === 'ats-marketing' ? 'marketing' : 'migration';
    const session = scope === 'marketing' ? atsMarketingSession : atsSession;
    if (!session) {
      return (
        <>
          <TeamAuthModal
            portal={portalMode}
            onLoginSuccess={handleLoginSuccess}
            onBackToGateway={() => switchPortalMode('gateway')}
          />
          {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
          <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
          <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        </>
      );
    }

    return (
      <>
        <LoadingBoundary>
          <AtsSheetWorkspace
            key={scope}
            member={session.user}
            scope={scope}
            onSwitchPortal={() => switchPortalMode('gateway')}
            onLogout={handleEmailLogout}
          />
        </LoadingBoundary>
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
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
            onLoginSuccess={handleLoginSuccess}
            onBackToGateway={() => switchPortalMode('gateway')}
          />
          {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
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
        <LoadingBoundary>
          <EmailDashboard
            member={emailSession.user}
            outreach="maria"
            onSwitchPortal={() => switchPortalMode('gateway')}
            onLogout={handleEmailLogout}
          />
        </LoadingBoundary>
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
        <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
      </div>
    );
  }

  // ============================================================================
  // RENDER 5b: EMAIL • SALES@ (Srikanth and admins): the same dashboard as Maria's on the sales@ mailbox
  // (IT companies, Construction, Hospitality lists; sl_* tables; workflow "Email Marketing automation (sales@)").
  // ============================================================================
  if (portalMode === 'email-sales') {
    if (!emailSalesSession) {
      return (
        <>
          <EmailAuthModal portal="email-sales" onLoginSuccess={handleLoginSuccess} onBackToGateway={() => switchPortalMode('gateway')} />
          {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
          <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
          <TermsOfServiceModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
        </>
      );
    }
    return (
      <div style={{ width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', backgroundColor: '#f3f2f1' }}>
        <LoadingBoundary>
          <EmailDashboard
            key="sales"
            member={emailSalesSession.user}
            mailbox="sl_"
            account={SALES_MAILBOX_ACCOUNT}
            outreach="sales"
            onSwitchPortal={() => switchPortalMode('gateway')}
            onLogout={handleEmailLogout}
          />
        </LoadingBoundary>
        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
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
            onLoginSuccess={handleLoginSuccess}
            onBackToGateway={() => switchPortalMode('gateway')}
          />
          {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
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
          {(!isMobile || currentTab === 'lead-status' || (!activeConversationId && currentTab !== 'analytics')) && (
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
              onLogout={handleLogout}
              isLiveDb={isLiveDb}
              unreadCount={totalUnread}
              onOpenTeamManagement={() => setIsTeamApprovalsOpen(true)}
              pendingApprovalsCount={pendingApprovalsCount}
              onSwitchPortal={() => switchPortalMode('gateway')}
              onOpenAutoFollowup={() => setIsAutoFollowupOpen(true)}
              autoFollowupMetrics={autoFollowupMetrics}
            />
          )}

          {/* Main Content Area based on Tab */}
          {currentTab === 'lead-status' ? (
            <LoadingBoundary><AdminLeadStatuses /></LoadingBoundary>
          ) : currentTab === 'analytics' ? (
            <LoadingBoundary>
              <AnalyticsHub
                conversations={conversations}
                onSelectConversation={(id) => {
                  handleSelectConversation(id);
                  setCurrentTab('chats');
                }}
                onLogout={handleLogout}
              />
            </LoadingBoundary>
          ) : (
            <LoadingBoundary>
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
                  onLogout={handleLogout}
                />
              )}

              {/* 3. WhatsApp Chat View: On mobile, rendered full screen with back button */}
              {(!isMobile || activeConversationId) && (
                <ChatView
                  readOnly={Boolean(recruiter)}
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
              {!recruiter && isDrawerOpen && activeConversation && (
                <LeadDetailsDrawer
                  isMobile={isMobile}
                  canAssign={member?.role === 'admin'}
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
            </LoadingBoundary>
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
            </div>
          </div>
        )}

        {/* Modals */}
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => {
            setIsSettingsOpen(false);
            setIsLiveDb(isDbConfigured());
          }}
          onRefreshData={loadConversations}
        />

        <NewChatModal
          isOpen={isNewChatOpen}
          onClose={() => setIsNewChatOpen(false)}
          onCreateChat={handleCreateChat}
        />

        {isTeamApprovalsOpen && (
          <LoadingBoundary>
            <AdminTeamApprovalsModal
              isOpen={isTeamApprovalsOpen}
              onClose={() => setIsTeamApprovalsOpen(false)}
              conversations={conversations}
              onUpdateConversations={setConversations}
              currentUser={member}
            />
          </LoadingBoundary>
        )}

        <AutoFollowupModal
          isOpen={isAutoFollowupOpen}
          onClose={() => setIsAutoFollowupOpen(false)}
          conversations={conversations}
        />

        {!recruiter && <CookieConsentBanner onOpenPrivacyPolicy={() => setIsPrivacyOpen(true)} />}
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
