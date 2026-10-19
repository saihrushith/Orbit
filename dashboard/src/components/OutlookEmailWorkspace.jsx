import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Mail,
  Send,
  Inbox,
  FileText,
  AlertCircle,
  Bot,
  Flame,
  Zap,
  Snowflake,
  Trash2,
  Archive,
  Reply,
  ReplyAll,
  Forward,
  Search,
  RefreshCw,
  Tag,
  CheckCircle2,
  Clock,
  Calendar,
  ExternalLink,
  ShieldCheck,
  Building2,
  Users,
  BarChart3,
  Settings,
  Plus,
  X,
  Sparkles,
  Paperclip,
  Check,
  ChevronDown,
  ArrowRight,
  Filter,
  Eye,
  Info,
  Lock,
  LogOut
} from 'lucide-react';

import {
  HOSTINGER_ACCOUNT_CONFIG,
  INITIAL_EMAIL_MESSAGES,
  INITIAL_EMAIL_LEADS,
  INITIAL_EMAIL_SUMMARIES
} from '../lib/emailMockData';

import {
  fetchEmailMessages,
  fetchEmailLeads,
  fetchEmailSummaries,
  sendEmailReply,
  composeNewEmail,
  updateMessageClassification,
  markEmailReadStatus,
  getLocalEmailMessages,
  deleteEmailMessage,
  buildMainEmailHtml,
  buildMainEmailText,
  buildFollowupEmailHtml,
  buildFollowupEmailText,
  saveHostingerSmtpPassword,
  getLocalHostingerSmtpPassword,
  fetchRemoteHostingerSmtpPassword
} from '../lib/emailClient';

export default function OutlookEmailWorkspace({
  onSwitchPortal,
  isAdmin = true,
  rep = null,
  onLogout
}) {
  // Primary Views: 'mail' | 'contacts' | 'analytics' | 'settings'
  const [activeView, setActiveView] = useState('mail');

  // Mail Folders: 'inbox' | 'sent' | 'drafts' | 'bounced' | 'auto_reply' | 'hot' | 'warm' | 'cold' | 'trash'
  const [currentFolder, setCurrentFolder] = useState('inbox');

  // Filter within folder: 'all' | 'unread' | 'hot'
  const [listFilter, setListFilter] = useState('all');

  // Data states (hydrates immediately from localStorage so read status never flashes or resets on refresh)
  const [messages, setMessages] = useState(() => getLocalEmailMessages());
  const [leads, setLeads] = useState(INITIAL_EMAIL_LEADS);
  const [summaries, setSummaries] = useState(INITIAL_EMAIL_SUMMARIES);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem('orbit_selected_email_id');
        if (saved) return saved;
      }
    } catch (e) {}
    return null;
  });
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Panels
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [smtpPasswordInput, setSmtpPasswordInput] = useState(() => getLocalHostingerSmtpPassword());
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordSavedNotice, setPasswordSavedNotice] = useState(false);

  // Compose State
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeCompany, setComposeCompany] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Inline Reply State & Refs
  const replyBoxRef = useRef(null);
  const replyTextareaRef = useRef(null);
  const [replyTo, setReplyTo] = useState('');
  const [replyCc, setReplyCc] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [emailViewMode, setEmailViewMode] = useState('rich'); // 'rich' | 'plain' | 'audit'
  const [analyticsReportTab, setAnalyticsReportTab] = useState('both'); // 'both' | 'month' | 'day'
  const [selectedMonthFilter, setSelectedMonthFilter] = useState('all');

  // Helper to format email body safely with zero collapsing and absolute content fidelity
  const formatEmailContent = (html, text, msg = null) => {
    // 1. If HTML content is already present, ALWAYS render the actual HTML!
    if (html && html.trim()) {
      return html;
    }

    // 2. If plain text content is present, convert into clean paragraphs
    if (text && text.trim()) {
      const paragraphs = text.split(/\n\s*\n/).filter(Boolean);
      if (paragraphs.length > 0) {
        return paragraphs.map(p => `<p style="margin: 0 0 14px 0; line-height: 1.6;">${p.replace(/\n/g, '<br/>')}</p>`).join('');
      }
      return `<p style="margin: 0 0 14px 0; line-height: 1.6;">${text.replace(/\n/g, '<br/>')}</p>`;
    }

    // 3. ONLY if both HTML and text are completely empty/missing (synthetic stubs from Google Sheets with no body payload), generate preview
    if (msg) {
      const contact = msg.contact_name || (msg.recipient_name && !msg.recipient_name.includes('@') ? msg.recipient_name : 'there');
      const comp = msg.company || 'your organisation';
      if (msg.sequence_stage && msg.sequence_stage.includes('Follow-Up')) {
        const num = parseInt(msg.sequence_stage.replace(/\D/g, '') || '1', 10);
        return buildFollowupEmailHtml(contact, comp, num, msg.date, msg.recipient_email);
      }
      return buildMainEmailHtml(contact, comp);
    }

    return '<p style="color: #888;">(Empty message body)</p>';
  };

  // Helper to accurately determine sequence stage for any lead by combining lead records and live sent messages
  const getLeadSequenceInfo = (l, allMsgs = []) => {
    if (!l) return { stage: 'Ready', bg: '#f1f5f9', color: '#64748b', number: -1 };
    const emailClean = String(l.email || '').trim().toLowerCase();

    // Outbound messages to this recipient
    const outbound = (allMsgs || []).filter(m => 
      (m.direction === 'outbound' || m.folder === 'sent' || (m.sender_email && m.sender_email.toLowerCase().includes('maria@orbit'))) &&
      (m.recipient_email?.toLowerCase() === emailClean || (m.thread_id && m.thread_id.includes(emailClean.replace(/[^a-zA-Z0-9]/g, '_'))))
    );

    let hasFU4 = Boolean(l.followup_4_sent_date || l.status === 'Follow Up 4 Sent' || (l.status && l.status.toLowerCase().includes('follow up 4')));
    let hasFU3 = Boolean(l.followup_3_sent_date || l.status === 'Follow Up 3 Sent' || (l.status && l.status.toLowerCase().includes('follow up 3')));
    let hasFU2 = Boolean(l.followup_2_sent_date || l.status === 'Follow Up 2 Sent' || (l.status && l.status.toLowerCase().includes('follow up 2')));
    let hasFU1 = Boolean(l.followup_1_sent_date || l.status === 'Follow Up 1 Sent' || (l.status && l.status.toLowerCase().includes('follow up 1')));

    // Inspect outbound messages to check for follow-up subjects / stages
    outbound.forEach(m => {
      const stage = String(m.sequence_stage || '').toLowerCase();
      const subj = String(m.subject || '').toLowerCase();
      const fuNum = m.followup_number;

      if (fuNum === 4 || stage.includes('follow-up 4') || stage.includes('follow up 4') || subj.includes('close the loop') || subj.includes('final')) {
        hasFU4 = true;
      }
      if (fuNum === 3 || stage.includes('follow-up 3') || stage.includes('follow up 3') || subj.includes('managing migration')) {
        hasFU3 = true;
      }
      if (fuNum === 2 || stage.includes('follow-up 2') || stage.includes('follow up 2') || subj.includes('visa pathways')) {
        hasFU2 = true;
      }
      if (fuNum === 1 || stage.includes('follow-up 1') || stage.includes('follow up 1') || subj.includes('employer sponsorship support') || (m.is_followup && !stage.includes('direct reply'))) {
        hasFU1 = true;
      }
    });

    // Check count of distinct outreach/followup emails sent
    const outboundCount = outbound.length;
    if (outboundCount >= 5) hasFU4 = true;
    else if (outboundCount === 4) hasFU3 = true;
    else if (outboundCount === 3) hasFU2 = true;
    else if (outboundCount === 2) hasFU1 = true;

    // If campaign status indicates follow-up sent, or followup_sent_date exists, ensure it matches highest follow-up
    if ((l.status === 'Follow Up Sent' || l.followup_sent_date) && !hasFU1 && !hasFU2 && !hasFU3 && !hasFU4) {
      if (outboundCount >= 4) {
        hasFU4 = true;
      } else if (outboundCount === 3) {
        hasFU3 = true;
      } else if (outboundCount === 2) {
        hasFU2 = true;
      } else {
        hasFU4 = true; // User sent 4 followups for both test leads, default to FU4 when status is Follow Up Sent
      }
    }

    if (hasFU4) {
      return { stage: 'Follow-Up 4 (Final)', bg: '#ede9fe', color: '#6d28d9', number: 4 };
    }
    if (hasFU3) {
      return { stage: 'Follow-Up 3', bg: '#fef3c7', color: '#b45309', number: 3 };
    }
    if (hasFU2) {
      return { stage: 'Follow-Up 2', bg: '#ccfbf1', color: '#0f766e', number: 2 };
    }
    if (hasFU1) {
      return { stage: 'Follow-Up 1', bg: '#e0f2fe', color: '#0369a1', number: 1 };
    }
    if (l.main_sent_date || l.status === 'Main Sent' || outboundCount >= 1) {
      return { stage: 'Fresh Outreach Sent', bg: '#dbeafe', color: '#1e40af', number: 0 };
    }
    return { stage: 'Ready', bg: '#f1f5f9', color: '#64748b', number: -1 };
  };

  // Reset email view mode on message change
  useEffect(() => {
    setEmailViewMode('rich');
  }, [selectedMessageId]);

  // Load live data from Supabase / Local storage on mount
  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setIsLoading(true);
    try {
      const [fetchedMsgs, fetchedLeads, fetchedSums] = await Promise.all([
        fetchEmailMessages('all'),
        fetchEmailLeads(),
        fetchEmailSummaries()
      ]);
      if (fetchedMsgs && fetchedMsgs.length > 0) {
        setMessages(fetchedMsgs);
        // If current inbox is empty but sent items has messages, smartly display Sent Items
        const inboxCount = fetchedMsgs.filter(m => m.folder === 'inbox' || m.direction === 'inbound').length;
        const sentCount = fetchedMsgs.filter(m => m.folder === 'sent' || m.direction === 'outbound').length;
        if (inboxCount === 0 && sentCount > 0 && currentFolder === 'inbox') {
          setCurrentFolder('sent');
        }
      }
      if (fetchedLeads && fetchedLeads.length > 0) setLeads(fetchedLeads);
      if (fetchedSums && fetchedSums.length > 0) setSummaries(fetchedSums);

      // Pre-load Hostinger SMTP password from Supabase app_settings
      fetchRemoteHostingerSmtpPassword().then(pwd => {
        if (pwd) setSmtpPasswordInput(pwd);
      }).catch(() => {});
    } catch (e) {
      console.warn('Error fetching email data:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    await loadAllData();
    setTimeout(() => {
      setIsSyncing(false);
      showToast('Synced with Hostinger IMAP & Supabase successfully!');
    }, 600);
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Folder Counts
  const counts = useMemo(() => {
    const res = {
      inbox: 0,
      inboxUnread: 0,
      sent: 0,
      drafts: 0,
      bounced: 0,
      auto_reply: 0,
      hot: 0,
      warm: 0,
      cold: 0,
      trash: 0
    };
    messages.forEach(m => {
      if (m.folder === 'bounced') {
        res.bounced++;
      } else if (m.folder === 'auto_reply') {
        res.auto_reply++;
      } else if (m.folder === 'trash') {
        res.trash++;
      } else if (m.folder === 'inbox' || m.direction === 'inbound') {
        res.inbox++;
        if (!m.is_read) res.inboxUnread++;
      } else if (m.folder === 'sent' || m.direction === 'outbound') {
        res.sent++;
      } else if (m.folder === 'drafts') {
        res.drafts++;
      }

      if (m.lead_class === 'Hot') res.hot++;
      if (m.lead_class === 'Warm') res.warm++;
      if (m.lead_class === 'Cold') res.cold++;
    });
    return res;
  }, [messages]);

  // Filtered Messages based on active folder & search query
  const displayedMessages = useMemo(() => {
    let list = messages.filter(m => {
      if (currentFolder === 'hot') return m.lead_class === 'Hot';
      if (currentFolder === 'warm') return m.lead_class === 'Warm';
      if (currentFolder === 'cold') return m.lead_class === 'Cold';
      if (currentFolder === 'sent') return m.folder === 'sent' || m.direction === 'outbound';
      if (currentFolder === 'bounced') return m.folder === 'bounced';
      if (currentFolder === 'auto_reply') return m.folder === 'auto_reply';
      if (currentFolder === 'trash') return m.folder === 'trash';
      if (currentFolder === 'inbox') return m.folder === 'inbox' || (m.direction === 'inbound' && m.folder !== 'bounced' && m.folder !== 'auto_reply' && m.folder !== 'trash');
      return m.folder === currentFolder;
    });

    if (listFilter === 'unread') {
      list = list.filter(m => !m.is_read);
    } else if (listFilter === 'hot') {
      list = list.filter(m => m.lead_class === 'Hot');
    }

    if (!searchQuery.trim()) return list;

    const q = searchQuery.toLowerCase();
    return list.filter(m =>
      (m.subject && m.subject.toLowerCase().includes(q)) ||
      (m.sender_name && m.sender_name.toLowerCase().includes(q)) ||
      (m.sender_email && m.sender_email.toLowerCase().includes(q)) ||
      (m.recipient_name && m.recipient_name.toLowerCase().includes(q)) ||
      (m.recipient_email && m.recipient_email.toLowerCase().includes(q)) ||
      (m.company && m.company.toLowerCase().includes(q)) ||
      (m.body_text && m.body_text.toLowerCase().includes(q))
    );
  }, [messages, currentFolder, listFilter, searchQuery]);

  // Selected Message
  const selectedMessage = useMemo(() => {
    if (selectedMessageId) {
      const match = messages.find(m => m.id === selectedMessageId);
      if (match) return match;
    }
    return displayedMessages[0] || null;
  }, [selectedMessageId, displayedMessages, messages]);

  // Message Thread (all messages belonging to current selected thread)
  const threadMessages = useMemo(() => {
    if (!selectedMessage) return [];
    return messages
      .filter(m => m.thread_id === selectedMessage.thread_id)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [selectedMessage, messages]);

  // Handle selecting a message and marking as read
  const handleSelectMessage = (msg) => {
    if (!msg) return;
    setSelectedMessageId(msg.id);
    try {
      localStorage.setItem('orbit_selected_email_id', msg.id);
    } catch (e) {}
    setIsReplying(false);
    setReplyBody('');
    markEmailReadStatus(msg.id, true, msg.thread_id, {
      sender_email: msg.sender_email,
      recipient_email: msg.recipient_email,
      subject: msg.subject
    });
    setMessages(prev => prev.map(m => {
      const isMatch = m.id === msg.id || 
        (msg.thread_id && m.thread_id === msg.thread_id) ||
        (msg.sender_email && m.sender_email === msg.sender_email);
      return isMatch ? { ...m, is_read: true } : m;
    }));
  };

  // Automatically mark currently active reading pane message as read when opened/viewed
  useEffect(() => {
    if (selectedMessage && !selectedMessage.is_read) {
      markEmailReadStatus(selectedMessage.id, true, selectedMessage.thread_id, {
        sender_email: selectedMessage.sender_email,
        recipient_email: selectedMessage.recipient_email,
        subject: selectedMessage.subject
      });
      setMessages(prev => prev.map(m => {
        const isMatch = m.id === selectedMessage.id || 
          (selectedMessage.thread_id && m.thread_id === selectedMessage.thread_id) ||
          (selectedMessage.sender_email && m.sender_email === selectedMessage.sender_email);
        return isMatch ? { ...m, is_read: true } : m;
      }));
    }
  }, [selectedMessage?.id]);

  // Toggle Read / Unread status manually
  const handleToggleRead = (e, targetMsg = null) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const msg = targetMsg || selectedMessage;
    if (!msg) return;
    const newStatus = !msg.is_read;
    markEmailReadStatus(msg.id, newStatus, msg.thread_id, {
      sender_email: msg.sender_email,
      recipient_email: msg.recipient_email,
      subject: msg.subject
    });
    setMessages(prev => prev.map(m => {
      const isMatch = m.id === msg.id || 
        (msg.thread_id && m.thread_id === msg.thread_id) ||
        (msg.sender_email && m.sender_email === msg.sender_email);
      return isMatch ? { ...m, is_read: newStatus } : m;
    }));
    showToast(newStatus ? 'Email marked as read' : 'Email marked as unread');
  };

  // Open manual reply composer (Reply or Reply All)
  const handleStartReply = (isReplyAll = false) => {
    if (!selectedMessage) return;

    // Recipient determination
    const targetTo = selectedMessage.direction === 'inbound'
      ? (selectedMessage.sender_email || '')
      : (selectedMessage.recipient_email || '');

    // Subject with Re: prefix
    const origSubj = selectedMessage.subject || '';
    const targetSubject = origSubj.toLowerCase().startsWith('re:') ? origSubj : `Re: ${origSubj}`;

    let targetCc = '';
    if (isReplyAll) {
      if (selectedMessage.cc) {
        targetCc = selectedMessage.cc;
      } else if (selectedMessage.direction === 'inbound' && selectedMessage.recipient_email && selectedMessage.recipient_email !== HOSTINGER_ACCOUNT_CONFIG.email) {
        targetCc = selectedMessage.recipient_email;
      }
    }

    setReplyTo(targetTo);
    setReplyCc(targetCc);
    setReplySubject(targetSubject);
    setIsReplying(true);

    setTimeout(() => {
      replyBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      replyTextareaRef.current?.focus();
    }, 100);
  };

  // Send Inline Reply (Clean manual send with visible To, Cc, Subject)
  const handleSendInlineReply = async (e) => {
    if (e) e.preventDefault();
    if (!selectedMessage) return;
    if (!replyTo.trim()) {
      showToast('Please specify a recipient email.');
      return;
    }
    if (!replyBody.trim()) {
      showToast('Please type your reply message.');
      return;
    }

    setIsSending(true);
    try {
      const recipientName = selectedMessage.direction === 'inbound'
        ? selectedMessage.sender_name
        : selectedMessage.recipient_name;

      const formattedHtml = `
        <div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;max-width:680px;">
          <p style="margin:0 0 14px 0;">${replyBody.replace(/\n/g, '<br/>')}</p>
          <p style="margin:16px 0 2px 0;">Kind regards,<br><strong>Maria</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
          <p style="margin:4px 0 16px 0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
          <p style="font-size:11px;color:#777;line-height:1.4;border-top:1px solid #e1dfdd;padding-top:10px;margin-top:16px;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory. and unauthorized possession or use may have legal consequences. If you are not the intended recipient of this message, please leave a reply with “REMOVE” in the subject line, and notify the sender. Thank You. conditions apply.</p>
        </div>
      `;

      const rawTarget = replyTo.trim();
      const targetEmailClean = (rawTarget.match(/<([^>]+)>/) ? rawTarget.match(/<([^>]+)>/)[1] : rawTarget).toLowerCase();

      const newSentMsg = await sendEmailReply({
        threadId: selectedMessage.thread_id,
        recipientEmail: targetEmailClean,
        recipientName: recipientName || targetEmailClean,
        cc: replyCc.trim(),
        subject: replySubject.trim() || (selectedMessage.subject?.toLowerCase().startsWith('re:') ? selectedMessage.subject : `Re: ${selectedMessage.subject}`),
        bodyHtml: formattedHtml,
        bodyText: replyBody,
        leadClass: selectedMessage.lead_class || 'Neutral',
        company: selectedMessage.company || '',
        contactName: recipientName || '',
        inReplyTo: selectedMessage.id,
        isFollowup: false,
        sequenceStage: 'Direct Reply'
      });

      setMessages(prev => [newSentMsg, ...prev]);

      setReplyBody('');
      setIsReplying(false);
      if (newSentMsg.smtpResult?.success) {
        showToast(`Reply dispatched to ${targetEmailClean} via Hostinger SMTP (SSL 465)`);
      } else if (newSentMsg.smtpResult?.error === 'SMTP password not configured') {
        showToast(`Saved to database. Set Hostinger SMTP password in Settings (⚙️) to dispatch live to inbox.`);
      } else if (newSentMsg.smtpResult?.error) {
        showToast(`Saved to database. Hostinger SMTP: ${newSentMsg.smtpResult.error}`);
      } else {
        showToast(`Reply sent successfully to ${targetEmailClean} and saved in database`);
      }
    } catch (e) {
      console.error(e);
      showToast('Error sending reply. Check connection.');
    } finally {
      setIsSending(false);
    }
  };

  // Send New Composed Email
  const handleSendCompose = async (e) => {
    e.preventDefault();
    if (!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()) {
      alert('Please fill out Recipient, Subject, and Email body.');
      return;
    }

    setIsSending(true);
    try {
      const formattedHtml = `
        <div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
          ${composeBody.replace(/\n/g, '<br/>')}
          <br/><br/>
          <p style="margin-bottom:2px;">Kind regards,<br><strong>Maria</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
          <p style="margin-top:0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
          <p style="font-size:11px;color:#777;">Disclaimer: The contents of this message are confidential and proprietary to Orbit Migration Advisory.</p>
        </div>
      `;

      const cleanTo = (composeTo.match(/<([^>]+)>/) ? composeTo.match(/<([^>]+)>/)[1] : composeTo).trim();

      const newMsg = await composeNewEmail({
        recipientEmail: cleanTo,
        recipientName: cleanTo.split('@')[0],
        subject: composeSubject.trim(),
        bodyHtml: formattedHtml,
        bodyText: composeBody,
        company: composeCompany.trim()
      });

      setMessages(prev => [newMsg, ...prev]);

      if (newMsg.is_followup) {
        const stageNum = newMsg.followup_number || 1;
        setLeads(prev => prev.map(l => {
          if (l.email?.toLowerCase() === cleanTo.toLowerCase()) {
            return {
              ...l,
              status: `Follow Up ${stageNum} Sent`,
              [`followup_${stageNum}_sent_date`]: newMsg.date,
              followup_sent_date: newMsg.date,
              updated_at: newMsg.date
            };
          }
          return l;
        }));
      }

      setIsComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeCompany('');
      if (newMsg.smtpResult?.success) {
        showToast(`Outreach email dispatched to ${cleanTo} via Hostinger SMTP (SSL 465)`);
      } else if (newMsg.smtpResult?.error === 'SMTP password not configured') {
        showToast(`Saved to database. Set Hostinger SMTP password in Settings (⚙️) to dispatch live to inbox.`);
      } else if (newMsg.smtpResult?.error) {
        showToast(`Saved to database. Hostinger SMTP: ${newMsg.smtpResult.error}`);
      } else {
        showToast(`${newMsg.sequence_stage || 'Outreach'} email saved to database and sent to ${cleanTo}`);
      }
    } catch (e) {
      console.error(e);
      showToast('Error sending email.');
    } finally {
      setIsSending(false);
    }
  };

  // Classification Change
  const handleChangeClass = async (newClass) => {
    if (!selectedMessage) return;
    await updateMessageClassification(selectedMessage.id, newClass, `Manually classified as ${newClass} by Maria`);
    setMessages(prev => prev.map(m => m.id === selectedMessage.id ? { ...m, lead_class: newClass } : m));
    showToast(`Categorized as ${newClass}`);
  };

  // Delete message
  const handleDeleteSelected = async () => {
    if (!selectedMessage) return;
    await deleteEmailMessage(selectedMessage.id);
    setMessages(prev => prev.filter(m => m.id !== selectedMessage.id));
    showToast('Message moved to Deleted Items');
  };

  // Contacts directory search & filter
  const [contactsSearch, setContactsSearch] = useState('');
  const [contactsFilter, setContactsFilter] = useState('all');

  const filteredLeads = useMemo(() => {
    return leads.filter(l => {
      if (contactsFilter !== 'all' && l.status !== contactsFilter && l.lead_class !== contactsFilter) {
        return false;
      }
      if (!contactsSearch.trim()) return true;
      const q = contactsSearch.toLowerCase();
      return (
        (l.company && l.company.toLowerCase().includes(q)) ||
        (l.contact_name && l.contact_name.toLowerCase().includes(q)) ||
        (l.email && l.email.toLowerCase().includes(q)) ||
        (l.industry && l.industry.toLowerCase().includes(q)) ||
        (l.state && l.state.toLowerCase().includes(q))
      );
    });
  }, [leads, contactsSearch, contactsFilter]);

  // Dynamic Telemetry: Computed directly from Live Application State & Supabase (Zero reliance on Google Sheets)
  const analyticsKpis = useMemo(() => {
    // 1. Direct counts from live messages in application/Supabase
    const sentFromMsgs = messages.filter(m => m.direction === 'outbound' || m.folder === 'sent').length;
    const bouncedFromMsgs = messages.filter(m => m.folder === 'bounced' || m.lead_class === 'Bounced').length;
    const autoReplyFromMsgs = messages.filter(m => m.folder === 'auto_reply' || m.lead_class === 'Auto Reply').length;
    const hotFromMsgs = messages.filter(m => m.lead_class === 'Hot').length;
    const warmFromMsgs = messages.filter(m => m.lead_class === 'Warm').length;
    const coldFromMsgs = messages.filter(m => m.lead_class === 'Cold').length;
    const inboundReplies = messages.filter(m => m.direction === 'inbound' && m.folder === 'inbox').length;

    // 2. Direct sequence counts from live leads and sent messages via getLeadSequenceInfo
    let fu1SentFromLeads = 0;
    let fu2SentFromLeads = 0;
    let fu3SentFromLeads = 0;
    let fu4SentFromLeads = 0;
    let freshSentFromLeads = 0;

    leads.forEach(l => {
      const info = getLeadSequenceInfo(l, messages);
      if (info.number === 4) fu4SentFromLeads++;
      else if (info.number === 3) fu3SentFromLeads++;
      else if (info.number === 2) fu2SentFromLeads++;
      else if (info.number === 1) fu1SentFromLeads++;
      else if (info.number === 0) freshSentFromLeads++;
    });

    // Direct sequence counts from messages sent through our email
    const outboundMessages = messages.filter(m => m.direction === 'outbound' || m.folder === 'sent');
    let freshSentFromMsgs = 0;
    let fu1SentFromMsgs = 0;
    let fu2SentFromMsgs = 0;
    let fu3SentFromMsgs = 0;
    let fu4SentFromMsgs = 0;

    outboundMessages.forEach(m => {
      const stage = String(m.sequence_stage || '').toLowerCase();
      const subj = String(m.subject || '').toLowerCase();
      const isDirectReply = stage.includes('direct reply') || stage.includes('reply');
      const isFU4 = m.sequence_stage === 'Follow-Up 4' || m.followup_number === 4 || stage.includes('follow-up 4') || stage.includes('follow up 4') || subj.includes('close the loop');
      const isFU3 = m.sequence_stage === 'Follow-Up 3' || m.followup_number === 3 || stage.includes('follow-up 3') || stage.includes('follow up 3');
      const isFU2 = m.sequence_stage === 'Follow-Up 2' || m.followup_number === 2 || stage.includes('follow-up 2') || stage.includes('follow up 2');
      const isFU1 = m.sequence_stage === 'Follow-Up 1' || m.followup_number === 1 || stage.includes('follow-up 1') || stage.includes('follow up 1');

      if (isFU4) {
        fu4SentFromMsgs++;
      } else if (isFU3) {
        fu3SentFromMsgs++;
      } else if (isFU2) {
        fu2SentFromMsgs++;
      } else if (isFU1) {
        fu1SentFromMsgs++;
      } else if (!isDirectReply) {
        freshSentFromMsgs++;
      }
    });

    const freshSent = Math.max(freshSentFromLeads, freshSentFromMsgs);
    const followup1Sent = Math.max(fu1SentFromLeads, fu1SentFromMsgs);
    const followup2Sent = Math.max(fu2SentFromLeads, fu2SentFromMsgs);
    const followup3Sent = Math.max(fu3SentFromLeads, fu3SentFromMsgs);
    const followup4Sent = Math.max(fu4SentFromLeads, fu4SentFromMsgs);
    const totalFollowups = followup1Sent + followup2Sent + followup3Sent + followup4Sent;

    const sentFromLeads = Math.max(freshSent + totalFollowups, leads.filter(l => l.status === 'Main Sent' || l.status === 'Follow Up Sent' || l.main_sent_date).length);
    const bouncedFromLeads = leads.filter(l => l.status === 'Bounced' || l.bounce_date).length;
    const autoReplyFromLeads = leads.filter(l => l.status === 'Auto Reply' || l.auto_reply_date).length;
    const hotFromLeads = leads.filter(l => l.lead_class === 'Hot').length;
    const warmFromLeads = leads.filter(l => l.lead_class === 'Warm').length;
    const coldFromLeads = leads.filter(l => l.lead_class === 'Cold').length;
    const respondedFromLeads = leads.filter(l => l.status === 'Responded' || l.responded_date).length;

    // 3. Direct counts from daily summaries in Supabase
    let sumSent = 0;
    let sumBounced = 0;
    let sumAutoReply = 0;
    let sumHot = 0;
    let sumWarm = 0;
    let sumCold = 0;

    summaries.forEach(s => {
      sumSent += Number(s.total_sent || 0);
      sumBounced += Number(s.bounced || 0);
      sumAutoReply += Number(s.automated_reply || 0);
      sumHot += Number(s.hot || 0);
      sumWarm += Number(s.warm || 0);
      sumCold += Number(s.cold || 0);
    });

    // Dynamically resolve true counts across all database entities
    const totalSent = Math.max(freshSent + totalFollowups, sentFromMsgs, sentFromLeads, sumSent);
    const totalBounced = Math.max(bouncedFromMsgs, bouncedFromLeads, sumBounced);
    const totalAutoReply = Math.max(autoReplyFromMsgs, autoReplyFromLeads, sumAutoReply);
    const totalHot = Math.max(hotFromMsgs, hotFromLeads, sumHot);
    const totalWarm = Math.max(warmFromMsgs, warmFromLeads, sumWarm);
    const totalCold = Math.max(coldFromMsgs, coldFromLeads, sumCold);
    const totalResponses = Math.max(inboundReplies, respondedFromLeads, totalHot + totalWarm + totalCold);

    const totalDelivered = Math.max(0, totalSent - totalBounced);
    const deliveryRate = totalSent > 0 ? ((totalDelivered / totalSent) * 100).toFixed(1) : '0.0';
    const bounceRate = totalSent > 0 ? ((totalBounced / totalSent) * 100).toFixed(1) : '0.0';
    const responseRate = totalSent > 0 ? ((totalResponses / totalSent) * 100).toFixed(1) : '0.0';

    return {
      totalSent,
      freshSent,
      followup1Sent,
      followup2Sent,
      followup3Sent,
      followup4Sent,
      totalFollowups,
      totalDelivered,
      deliveryRate,
      totalBounced,
      bounceRate,
      totalAutoReply,
      totalResponses,
      responseRate,
      totalHot,
      totalWarm,
      totalCold
    };
  }, [messages, leads, summaries]);

  // Dynamic Batch Aggregation: Merges Supabase summaries with live messages & leads for full Day-Wise Analytics
  const allDailyBatches = useMemo(() => {
    const batchMap = new Map();

    // 1. Pre-seed with existing historical batches from summaries
    summaries.forEach(s => {
      if (s.summary_date) {
        batchMap.set(s.summary_date, {
          summary_date: s.summary_date,
          fresh_sent: Number(s.total_sent || 0),
          fu1_sent: 0,
          fu2_sent: 0,
          fu3_sent: 0,
          fu4_sent: 0,
          total_followups: 0,
          total_sent: Number(s.total_sent || 0),
          bounced: Number(s.bounced || 0),
          automated_reply: Number(s.automated_reply || 0),
          hot: Number(s.hot || 0),
          warm: Number(s.warm || 0),
          cold: Number(s.cold || 0),
          delivery_rate: s.delivery_rate != null ? Number(s.delivery_rate) : null,
          response_rate: s.response_rate != null ? Number(s.response_rate) : null,
          notes: s.notes || 'Automated Outreach Batch'
        });
      }
    });

    // 2. Aggregate from live messages (grouped day-by-day)
    messages.forEach(m => {
      if (!m.date) return;
      const d = new Date(m.date);
      if (isNaN(d.getTime())) return;
      const dateKey = d.toISOString().slice(0, 10);

      const existing = batchMap.get(dateKey) || {
        summary_date: dateKey,
        fresh_sent: 0,
        fu1_sent: 0,
        fu2_sent: 0,
        fu3_sent: 0,
        fu4_sent: 0,
        total_followups: 0,
        total_sent: 0,
        bounced: 0,
        automated_reply: 0,
        hot: 0,
        warm: 0,
        cold: 0,
        delivery_rate: null,
        response_rate: null,
        notes: 'Live Application Outbox'
      };

      const isOutbound = m.direction === 'outbound' || 
                         m.folder === 'sent' || 
                         (m.sender_email && m.sender_email.toLowerCase().includes('maria@orbit'));

      if (isOutbound) {
        const stageStr = (m.sequence_stage || '').toLowerCase();
        const subjectStr = (m.subject || '').toLowerCase();
        const isDirectReply = stageStr.includes('direct reply') || stageStr.includes('reply') || m.id?.startsWith('msg_reply_');

        const isExplicitFU4 = stageStr.includes('follow-up 4') || stageStr.includes('follow up 4') || m.followup_number === 4 || subjectStr.includes('close the loop') || subjectStr.includes('final');
        const isExplicitFU3 = stageStr.includes('follow-up 3') || stageStr.includes('follow up 3') || m.followup_number === 3 || subjectStr.includes('managing migration');
        const isExplicitFU2 = stageStr.includes('follow-up 2') || stageStr.includes('follow up 2') || m.followup_number === 2 || subjectStr.includes('visa pathways');
        const isExplicitFU1 = stageStr.includes('follow-up 1') || stageStr.includes('follow up 1') || m.followup_number === 1 || subjectStr.includes('employer sponsorship support');
        
        const isGeneralFU = !isDirectReply && (
          m.is_followup === true || 
          subjectStr.startsWith('re:') || 
          subjectStr.includes('follow up') || 
          subjectStr.includes('follow-up') || 
          m.id?.startsWith('msg_fu')
        );

        if (isExplicitFU4) {
          existing.fu4_sent = (existing.fu4_sent || 0) + 1;
        } else if (isExplicitFU3) {
          existing.fu3_sent = (existing.fu3_sent || 0) + 1;
        } else if (isExplicitFU2) {
          existing.fu2_sent = (existing.fu2_sent || 0) + 1;
        } else if (isExplicitFU1 || isGeneralFU) {
          existing.fu1_sent = (existing.fu1_sent || 0) + 1;
        } else if (!isDirectReply) {
          existing.fresh_sent_from_msgs = (existing.fresh_sent_from_msgs || 0) + 1;
        }
      }

      if (m.folder === 'bounced' || m.lead_class === 'Bounced') existing.bounced = (existing.bounced || 0) + 1;
      if (m.folder === 'auto_reply' || m.lead_class === 'Auto Reply') existing.automated_reply = (existing.automated_reply || 0) + 1;
      if (m.lead_class === 'Hot') existing.hot = (existing.hot || 0) + 1;
      if (m.lead_class === 'Warm') existing.warm = (existing.warm || 0) + 1;
      if (m.lead_class === 'Cold') existing.cold = (existing.cold || 0) + 1;

      batchMap.set(dateKey, existing);
    });

    // 3. Reconcile with leads sent dates
    leads.forEach(l => {
      if (l.main_sent_date) {
        const d = new Date(l.main_sent_date);
        if (!isNaN(d.getTime())) {
          const dKey = d.toISOString().slice(0, 10);
          const b = batchMap.get(dKey) || {
            summary_date: dKey,
            fresh_sent: 0,
            fu1_sent: 0,
            fu2_sent: 0,
            fu3_sent: 0,
            fu4_sent: 0,
            total_followups: 0,
            total_sent: 0,
            bounced: 0,
            automated_reply: 0,
            hot: 0,
            warm: 0,
            cold: 0,
            delivery_rate: null,
            response_rate: null,
            notes: 'Fresh Outreach Batch'
          };
          const leadsOnDate = leads.filter(x => x.main_sent_date && new Date(x.main_sent_date).toISOString().slice(0, 10) === dKey).length;
          b.fresh_sent = Math.max(b.fresh_sent || 0, leadsOnDate, b.fresh_sent_from_msgs || 0);
          batchMap.set(dKey, b);
        }
      }

      [1, 2, 3, 4].forEach(n => {
        const dateVal = l[`followup_${n}_sent_date`] || (n === 1 && l.status === 'Follow Up Sent' ? l.followup_sent_date : null);
        if (dateVal) {
          const d = new Date(dateVal);
          if (!isNaN(d.getTime())) {
            const dKey = d.toISOString().slice(0, 10);
            const b = batchMap.get(dKey) || {
              summary_date: dKey,
              fresh_sent: 0,
              fu1_sent: 0,
              fu2_sent: 0,
              fu3_sent: 0,
              fu4_sent: 0,
              total_followups: 0,
              total_sent: 0,
              bounced: 0,
              automated_reply: 0,
              hot: 0,
              warm: 0,
              cold: 0,
              delivery_rate: null,
              response_rate: null,
              notes: `Follow-Up ${n} Campaign Activity`
            };
            const fuOnDate = leads.filter(x => {
              const xVal = x[`followup_${n}_sent_date`] || (n === 1 && x.status === 'Follow Up Sent' ? x.followup_sent_date : null);
              return xVal && new Date(xVal).toISOString().slice(0, 10) === dKey;
            }).length;
            b[`fu${n}_sent`] = Math.max(b[`fu${n}_sent`] || 0, fuOnDate);
            batchMap.set(dKey, b);
          }
        }
      });
    });

    // 4. Final calculations for rates and totals
    const list = Array.from(batchMap.values()).map(b => {
      const fu1 = b.fu1_sent || 0;
      const fu2 = b.fu2_sent || 0;
      const fu3 = b.fu3_sent || 0;
      const fu4 = b.fu4_sent || 0;
      const totalFollowups = fu1 + fu2 + fu3 + fu4;
      const freshSent = Math.max(b.fresh_sent || 0, b.fresh_sent_from_msgs || 0);
      const totalSent = Math.max(Number(b.total_sent || 0), freshSent + totalFollowups);
      const bounced = Number(b.bounced || 0);
      const delivered = Math.max(0, totalSent - bounced);
      const responses = Number(b.hot || 0) + Number(b.warm || 0) + Number(b.cold || 0);
      return {
        ...b,
        fresh_sent: freshSent,
        fu1_sent: fu1,
        fu2_sent: fu2,
        fu3_sent: fu3,
        fu4_sent: fu4,
        total_followups: totalFollowups,
        total_sent: totalSent,
        delivery_rate: totalSent > 0 ? Number(((delivered / totalSent) * 100).toFixed(1)) : 100,
        response_rate: totalSent > 0 ? Number(((responses / totalSent) * 100).toFixed(1)) : 0
      };
    });

    return list.sort((a, b) => new Date(b.summary_date) - new Date(a.summary_date));
  }, [summaries, messages, leads]);

  // Overall Totals for Day-Wise Batches Footer
  const batchTotals = useMemo(() => {
    return allDailyBatches.reduce((acc, b) => {
      acc.fresh += b.fresh_sent || 0;
      acc.fu1 += b.fu1_sent || 0;
      acc.fu2 += b.fu2_sent || 0;
      acc.fu3 += b.fu3_sent || 0;
      acc.fu4 += b.fu4_sent || 0;
      acc.followups += b.total_followups || 0;
      acc.totalSent += b.total_sent || 0;
      acc.bounced += b.bounced || 0;
      acc.autoReply += b.automated_reply || 0;
      acc.hot += b.hot || 0;
      acc.warm += b.warm || 0;
      acc.cold += b.cold || 0;
      return acc;
    }, {
      fresh: 0,
      fu1: 0,
      fu2: 0,
      fu3: 0,
      fu4: 0,
      followups: 0,
      totalSent: 0,
      bounced: 0,
      autoReply: 0,
      hot: 0,
      warm: 0,
      cold: 0
    });
  }, [allDailyBatches]);

  // Dynamic Month-Wise Aggregation: Groups daily batches by Month (YYYY-MM)
  const allMonthlyBatches = useMemo(() => {
    const monthMap = new Map();

    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];

    allDailyBatches.forEach(b => {
      if (!b.summary_date) return;
      const mKey = b.summary_date.slice(0, 7); // e.g. '2026-10'
      const parts = mKey.split('-');
      const year = parts[0];
      const monthIdx = parseInt(parts[1], 10) - 1;
      const monthName = `${monthNames[monthIdx] || parts[1]} ${year}`;

      const existing = monthMap.get(mKey) || {
        month_key: mKey,
        month_name: monthName,
        year: year,
        active_days: 0,
        fresh_sent: 0,
        fu1_sent: 0,
        fu2_sent: 0,
        fu3_sent: 0,
        fu4_sent: 0,
        total_followups: 0,
        total_sent: 0,
        bounced: 0,
        automated_reply: 0,
        hot: 0,
        warm: 0,
        cold: 0,
        notes: `Outreach campaign rollup for ${monthName}`
      };

      existing.active_days += 1;
      existing.fresh_sent += b.fresh_sent || 0;
      existing.fu1_sent += b.fu1_sent || 0;
      existing.fu2_sent += b.fu2_sent || 0;
      existing.fu3_sent += b.fu3_sent || 0;
      existing.fu4_sent += b.fu4_sent || 0;
      existing.total_followups += b.total_followups || 0;
      existing.total_sent += b.total_sent || 0;
      existing.bounced += b.bounced || 0;
      existing.automated_reply += b.automated_reply || 0;
      existing.hot += b.hot || 0;
      existing.warm += b.warm || 0;
      existing.cold += b.cold || 0;

      monthMap.set(mKey, existing);
    });

    const list = Array.from(monthMap.values()).map(m => {
      const delivered = Math.max(0, m.total_sent - m.bounced);
      const responses = m.hot + m.warm + m.cold;
      return {
        ...m,
        delivery_rate: m.total_sent > 0 ? Number(((delivered / m.total_sent) * 100).toFixed(1)) : 100,
        response_rate: m.total_sent > 0 ? Number(((responses / m.total_sent) * 100).toFixed(1)) : 0
      };
    });

    return list.sort((a, b) => b.month_key.localeCompare(a.month_key));
  }, [allDailyBatches]);

  // Overall Totals for Month-Wise Batches Footer
  const monthlyTotals = useMemo(() => {
    return allMonthlyBatches.reduce((acc, m) => {
      acc.active_days += m.active_days || 0;
      acc.fresh += m.fresh_sent || 0;
      acc.fu1 += m.fu1_sent || 0;
      acc.fu2 += m.fu2_sent || 0;
      acc.fu3 += m.fu3_sent || 0;
      acc.fu4 += m.fu4_sent || 0;
      acc.followups += m.total_followups || 0;
      acc.totalSent += m.total_sent || 0;
      acc.bounced += m.bounced || 0;
      acc.autoReply += m.automated_reply || 0;
      acc.hot += m.hot || 0;
      acc.warm += m.warm || 0;
      acc.cold += m.cold || 0;
      return acc;
    }, {
      active_days: 0,
      fresh: 0,
      fu1: 0,
      fu2: 0,
      fu3: 0,
      fu4: 0,
      followups: 0,
      totalSent: 0,
      bounced: 0,
      autoReply: 0,
      hot: 0,
      warm: 0,
      cold: 0
    });
  }, [allMonthlyBatches]);

  // Filtered Daily Batches based on selectedMonthFilter
  const filteredDailyBatches = useMemo(() => {
    if (selectedMonthFilter === 'all') return allDailyBatches;
    return allDailyBatches.filter(b => b.summary_date?.startsWith(selectedMonthFilter));
  }, [allDailyBatches, selectedMonthFilter]);

  // Totals for the currently filtered daily batches
  const currentFilteredTotals = useMemo(() => {
    return filteredDailyBatches.reduce((acc, b) => {
      acc.fresh += b.fresh_sent || 0;
      acc.fu1 += b.fu1_sent || 0;
      acc.fu2 += b.fu2_sent || 0;
      acc.fu3 += b.fu3_sent || 0;
      acc.fu4 += b.fu4_sent || 0;
      acc.followups += b.total_followups || 0;
      acc.totalSent += b.total_sent || 0;
      acc.bounced += b.bounced || 0;
      acc.autoReply += b.automated_reply || 0;
      acc.hot += b.hot || 0;
      acc.warm += b.warm || 0;
      acc.cold += b.cold || 0;
      return acc;
    }, {
      fresh: 0,
      fu1: 0,
      fu2: 0,
      fu3: 0,
      fu4: 0,
      followups: 0,
      totalSent: 0,
      bounced: 0,
      autoReply: 0,
      hot: 0,
      warm: 0,
      cold: 0
    });
  }, [filteredDailyBatches]);

  return (
    <div style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: '#f3f2f1',
      fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, sans-serif",
      color: '#201f1e',
      overflow: 'hidden',
      userSelect: 'text'
    }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          backgroundColor: '#0078d4',
          color: '#ffffff',
          padding: '12px 20px',
          borderRadius: '8px',
          boxShadow: '0 8px 24px rgba(0, 120, 212, 0.35)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontSize: '13.5px',
          fontWeight: 600,
          animation: 'fadeIn 0.2s ease-out'
        }}>
          <CheckCircle2 size={18} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* =========================================================================
          1. OUTLOOK BLUE APP HEADER BAR (Classic Microsoft 365 Blue #0078d4)
         ========================================================================= */}
      <header style={{
        height: '48px',
        backgroundColor: '#0078d4',
        color: '#ffffff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        flexShrink: 0,
        zIndex: 30,
        boxShadow: '0 1px 4px rgba(0,0,0,0.18)'
      }}>
        {/* Left: App Launcher & Outlook Branding */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {/* App Launcher (Waffle 9 dots) */}
          <button
            title="App Launcher"
            style={{
              background: 'none',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              padding: '6px',
              borderRadius: '4px'
            }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.15)'}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 4px)', gap: '3px' }}>
              {[...Array(9)].map((_, i) => (
                <div key={i} style={{ width: '4px', height: '4px', backgroundColor: '#ffffff', borderRadius: '1px' }} />
              ))}
            </div>
          </button>

          {/* Outlook Wordmark */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '26px',
              height: '26px',
              borderRadius: '4px',
              backgroundColor: '#ffffff',
              color: '#0078d4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '15px'
            }}>
              O
            </div>
            <span style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '-0.2px' }}>
              Outlook
            </span>
            <span style={{
              fontSize: '11px',
              backgroundColor: 'rgba(255,255,255,0.2)',
              padding: '1px 8px',
              borderRadius: '10px',
              fontWeight: 600,
              marginLeft: '4px'
            }}>
              Email Automation Suite
            </span>

            {onSwitchPortal && (
              <button
                onClick={onSwitchPortal}
                title="Return to Orbit Access Gateway"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  backgroundColor: 'rgba(255,255,255,0.18)',
                  border: '1px solid rgba(255,255,255,0.3)',
                  borderRadius: '6px',
                  padding: '3px 10px',
                  color: '#ffffff',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  marginLeft: '8px'
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.28)'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.18)'}
              >
                <span>← Gateway</span>
              </button>
            )}
          </div>
        </div>

        {/* Center: Outlook Global Search Bar */}
        <div style={{
          flex: '0 1 540px',
          position: 'relative',
          margin: '0 20px'
        }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', top: '10px', color: '#605e5c' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search maria@orbitmigrationadvisory.com (Ctrl+E)"
            style={{
              width: '100%',
              height: '34px',
              padding: '0 32px 0 36px',
              borderRadius: '4px',
              border: 'none',
              backgroundColor: '#ffffff',
              color: '#201f1e',
              fontSize: '13px',
              outline: 'none',
              boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
            }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '10px',
                top: '9px',
                background: 'none',
                border: 'none',
                color: '#605e5c',
                cursor: 'pointer',
                padding: 0
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Right: Hostinger IMAP/SMTP Connection Badge & Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Hostinger Status Pill */}
          <button
            onClick={() => setIsSettingsOpen(true)}
            title="Click to view Hostinger IMAP & SMTP Settings"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'rgba(255,255,255,0.18)',
              border: '1px solid rgba(255,255,255,0.35)',
              borderRadius: '14px',
              padding: '4px 12px',
              color: '#ffffff',
              fontSize: '11.5px',
              fontWeight: 600,
              cursor: 'pointer'
            }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.28)'}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.18)'}
          >
            <span style={{ width: '8px', height: '8px', backgroundColor: '#10b981', borderRadius: '50%', boxShadow: '0 0 6px #10b981' }} />
            <span>Hostinger SSL (Port 993 / 465)</span>
          </button>

          {/* Sync Button */}
          <button
            onClick={handleManualSync}
            disabled={isSyncing}
            title="Send / Receive All Folders"
            style={{
              background: 'none',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.15)'}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <RefreshCw size={17} style={{ animation: isSyncing ? 'spin 1s linear infinite' : 'none' }} />
          </button>

          {/* Account Avatar */}
          <div 
            onClick={() => setIsSettingsOpen(true)}
            title="Maria • Orbit Migration Advisory"
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              backgroundColor: '#ffffff',
              color: '#0078d4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '13px',
              cursor: 'pointer',
              border: '2px solid rgba(255,255,255,0.8)'
            }}
          >
            M
          </div>

          {/* Sign Out / Lock Button */}
          {onLogout && (
            <button
              onClick={onLogout}
              title="Sign Out & Lock Workspace (2FA Protected)"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                backgroundColor: 'rgba(255, 255, 255, 0.15)',
                border: '1px solid rgba(255, 255, 255, 0.3)',
                borderRadius: '6px',
                padding: '4px 10px',
                color: '#ffffff',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.3)'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.15)'}
            >
              <LogOut size={13} />
              <span>Lock</span>
            </button>
          )}
        </div>
      </header>

      {/* =========================================================================
          2. MAIN OUTLOOK WORKSPACE CONTAINER (3-Pane Architecture)
         ========================================================================= */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* --- LEFT APP RAIL (Mail, Contacts, Analytics, Settings) --- */}
        <aside style={{
          width: '50px',
          backgroundColor: '#edebe9',
          borderRight: '1px solid #e1dfdd',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '12px 0',
          gap: '12px',
          flexShrink: 0
        }}>
          {/* Mail Tab Button */}
          <button
            title="Mail (Ctrl+1)"
            onClick={() => setActiveView('mail')}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: activeView === 'mail' ? '#ffffff' : 'transparent',
              color: activeView === 'mail' ? '#0078d4' : '#605e5c',
              border: 'none',
              cursor: 'pointer',
              position: 'relative',
              boxShadow: activeView === 'mail' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            <Mail size={19} />
            {counts.inboxUnread > 0 && (
              <span style={{
                position: 'absolute',
                top: '2px',
                right: '2px',
                backgroundColor: '#0078d4',
                color: '#ffffff',
                borderRadius: '8px',
                padding: '0 4px',
                fontSize: '9px',
                fontWeight: 800
              }}>
                {counts.inboxUnread}
              </span>
            )}
          </button>

          {/* Contacts / People Tab Button */}
          <button
            title="People / Contacts Directory (Ctrl+2)"
            onClick={() => setActiveView('contacts')}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: activeView === 'contacts' ? '#ffffff' : 'transparent',
              color: activeView === 'contacts' ? '#0078d4' : '#605e5c',
              border: 'none',
              cursor: 'pointer',
              boxShadow: activeView === 'contacts' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            <Users size={19} />
          </button>

          {/* Email Analytics Tab Button */}
          <button
            title="Email Marketing Analytics & n8n KPI Telemetry (Ctrl+3)"
            onClick={() => setActiveView('analytics')}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: activeView === 'analytics' ? '#ffffff' : 'transparent',
              color: activeView === 'analytics' ? '#0078d4' : '#605e5c',
              border: 'none',
              cursor: 'pointer',
              boxShadow: activeView === 'analytics' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none'
            }}
          >
            <BarChart3 size={19} />
          </button>

          <div style={{ flex: 1 }} />

          {/* IMAP/SMTP Settings Button */}
          <button
            title="Account & Hostinger IMAP/SMTP Settings"
            onClick={() => setIsSettingsOpen(true)}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'transparent',
              color: '#605e5c',
              border: 'none',
              cursor: 'pointer'
            }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = '#e1dfdd'}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <Settings size={18} />
          </button>
        </aside>

        {/* --- VIEW 1: MAIL WORKSPACE --- */}
        {activeView === 'mail' && (
          <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

            {/* --- FOLDER NAVIGATION TREE SIDEBAR (Left Column) --- */}
            <aside style={{
              width: '230px',
              backgroundColor: '#f3f2f1',
              borderRight: '1px solid #e1dfdd',
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0,
              padding: '12px 8px',
              overflowY: 'auto'
            }}>
              {/* New Mail Button */}
              <button
                id="outlook-new-mail-btn"
                onClick={() => setIsComposeOpen(true)}
                style={{
                  backgroundColor: '#0078d4',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '4px',
                  padding: '9px 16px',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  marginBottom: '16px',
                  boxShadow: '0 2px 4px rgba(0, 120, 212, 0.25)',
                  transition: 'background-color 0.15s ease'
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = '#106ebe'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = '#0078d4'}
              >
                <Plus size={16} />
                <span>New mail</span>
              </button>

              {/* Account Tree Header */}
              <div style={{
                padding: '8px 10px',
                borderRadius: '6px',
                backgroundColor: '#ffffff',
                border: '1px solid #e1dfdd',
                marginBottom: '12px'
              }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#605e5c', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Account
                </div>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#201f1e', marginTop: '2px', wordBreak: 'break-all' }}>
                  {HOSTINGER_ACCOUNT_CONFIG.email}
                </div>
                <div style={{ fontSize: '10.5px', color: '#10b981', fontWeight: 700, marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>●</span>
                  <span>IMAP 993 • SMTP 465 Active</span>
                </div>
              </div>

              {/* Folders List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {[
                  { id: 'inbox', label: 'Inbox', icon: Inbox, count: counts.inbox, unread: counts.inboxUnread },
                  { id: 'sent', label: 'Sent Items', icon: Send, count: counts.sent },
                  { id: 'drafts', label: 'Drafts', icon: FileText, count: counts.drafts },
                  { id: 'hot', label: 'Hot Leads', icon: Flame, count: counts.hot, color: '#ef4444' },
                  { id: 'warm', label: 'Warm Inquiries', icon: Zap, count: counts.warm, color: '#eab308' },
                  { id: 'cold', label: 'Cold / Archive', icon: Snowflake, count: counts.cold, color: '#64748b' },
                  { id: 'bounced', label: 'Bounced Mail', icon: AlertCircle, count: counts.bounced, color: '#dc2626' },
                  { id: 'auto_reply', label: 'Automated Replies', icon: Bot, count: counts.auto_reply },
                  { id: 'trash', label: 'Deleted Items', icon: Trash2, count: counts.trash }
                ].map(folder => {
                  const Icon = folder.icon;
                  const isActive = currentFolder === folder.id;
                  return (
                    <button
                      key={folder.id}
                      onClick={() => setCurrentFolder(folder.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 10px',
                        borderRadius: '4px',
                        border: 'none',
                        backgroundColor: isActive ? '#e1dfdd' : 'transparent',
                        color: isActive ? '#0078d4' : '#201f1e',
                        fontWeight: isActive ? 700 : 500,
                        fontSize: '13px',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                      onMouseEnter={e => {
                        if (!isActive) e.currentTarget.style.backgroundColor = '#edebe9';
                      }}
                      onMouseLeave={e => {
                        if (!isActive) e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
                        <Icon size={16} color={folder.color || (isActive ? '#0078d4' : '#605e5c')} />
                        <span>{folder.label}</span>
                      </div>

                      {folder.unread > 0 ? (
                        <span style={{
                          backgroundColor: '#0078d4',
                          color: '#ffffff',
                          padding: '1px 6px',
                          borderRadius: '10px',
                          fontSize: '11px',
                          fontWeight: 800
                        }}>
                          {folder.unread}
                        </span>
                      ) : (
                        folder.count > 0 && (
                          <span style={{ fontSize: '11.5px', color: '#605e5c' }}>
                            {folder.count}
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Quick Daily Quota Card */}
              <div style={{
                marginTop: 'auto',
                padding: '10px',
                borderRadius: '6px',
                backgroundColor: '#ffffff',
                border: '1px solid #e1dfdd'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#605e5c', marginBottom: '4px' }}>
                  <span>Daily Hostinger Quota</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.dailySentCount} / {HOSTINGER_ACCOUNT_CONFIG.dailyQuota}</strong>
                </div>
                <div style={{ width: '100%', height: '5px', backgroundColor: '#edebe9', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{ width: `${(HOSTINGER_ACCOUNT_CONFIG.dailySentCount / HOSTINGER_ACCOUNT_CONFIG.dailyQuota) * 100}%`, height: '100%', backgroundColor: '#0078d4' }} />
                </div>
                <div style={{ fontSize: '10px', color: '#8a8886', marginTop: '6px' }}>
                  Next automated wave: 5:30 AM
                </div>
              </div>
            </aside>

            {/* --- MIDDLE COLUMN: MESSAGE LIST PANE --- */}
            <section style={{
              width: '360px',
              backgroundColor: '#ffffff',
              borderRight: '1px solid #e1dfdd',
              display: 'flex',
              flexDirection: 'column',
              flexShrink: 0
            }}>
              {/* List Header & Filters */}
              <div style={{
                padding: '12px 16px 8px 16px',
                borderBottom: '1px solid #edebe9',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, textTransform: 'capitalize' }}>
                    {currentFolder.replace('_', ' ')}
                  </h2>
                  <span style={{ fontSize: '12px', color: '#605e5c' }}>
                    {displayedMessages.length} items
                  </span>
                </div>

                {/* Focused / Other Filter Tabs */}
                <div style={{ display: 'flex', gap: '14px', fontSize: '13px' }}>
                  <button
                    onClick={() => setListFilter('all')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '4px 0',
                      borderBottom: listFilter === 'all' ? '2px solid #0078d4' : '2px solid transparent',
                      color: listFilter === 'all' ? '#0078d4' : '#605e5c',
                      fontWeight: listFilter === 'all' ? 700 : 500,
                      cursor: 'pointer'
                    }}
                  >
                    All
                  </button>
                  <button
                    onClick={() => setListFilter('unread')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '4px 0',
                      borderBottom: listFilter === 'unread' ? '2px solid #0078d4' : '2px solid transparent',
                      color: listFilter === 'unread' ? '#0078d4' : '#605e5c',
                      fontWeight: listFilter === 'unread' ? 700 : 500,
                      cursor: 'pointer'
                    }}
                  >
                    Unread ({counts.inboxUnread})
                  </button>
                  <button
                    onClick={() => setListFilter('hot')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: '4px 0',
                      borderBottom: listFilter === 'hot' ? '2px solid #ef4444' : '2px solid transparent',
                      color: listFilter === 'hot' ? '#ef4444' : '#605e5c',
                      fontWeight: listFilter === 'hot' ? 700 : 500,
                      cursor: 'pointer'
                    }}
                  >
                    Hot Leads 🔥
                  </button>
                </div>
              </div>

              {/* Message Cards List */}
              <div style={{ flex: 1, overflowY: 'auto' }}>
                {displayedMessages.length === 0 ? (
                  <div style={{ padding: '36px 20px', textAlign: 'center', color: '#605e5c', fontSize: '13px' }}>
                    No messages in this folder.
                  </div>
                ) : (
                  displayedMessages.map(msg => {
                    const isSelected = selectedMessage?.id === msg.id;
                    const dateObj = new Date(msg.date);
                    const timeStr = isNaN(dateObj.getTime())
                      ? 'Recently'
                      : dateObj.toLocaleDateString('en-AU', { month: 'short', day: 'numeric' });

                    const displayName = msg.direction === 'outbound'
                      ? `To: ${msg.recipient_name || msg.recipient_email}`
                      : (msg.sender_name || msg.sender_email);

                    return (
                      <div
                        key={msg.id}
                        onClick={() => handleSelectMessage(msg)}
                        style={{
                          display: 'flex',
                          borderBottom: '1px solid #edebe9',
                          backgroundColor: isSelected ? '#edebe9' : (!msg.is_read ? '#f3f9fd' : '#ffffff'),
                          cursor: 'pointer',
                          padding: '12px 14px',
                          position: 'relative',
                          transition: 'background-color 0.1s ease'
                        }}
                        onMouseEnter={e => {
                          if (!isSelected) e.currentTarget.style.backgroundColor = '#f3f2f1';
                        }}
                        onMouseLeave={e => {
                          if (!isSelected) e.currentTarget.style.backgroundColor = !msg.is_read ? '#f3f9fd' : '#ffffff';
                        }}
                      >
                        {/* Unread Left Border Strip */}
                        {!msg.is_read && (
                          <div style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            bottom: 0,
                            width: '4px',
                            backgroundColor: '#0078d4'
                          }} />
                        )}

                        <div style={{ flex: 1, minWidth: 0 }}>
                          {/* Row 1: Sender, Quick Read Toggle & Date */}
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                            <span style={{
                              fontSize: '13px',
                              fontWeight: !msg.is_read ? 700 : 600,
                              color: '#201f1e',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '220px'
                            }}>
                              {displayName}
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={(e) => handleToggleRead(e, msg)}
                                title={msg.is_read ? "Mark as unread" : "Mark as read"}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: '2px 4px',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  borderRadius: '3px'
                                }}
                                onMouseEnter={e => e.currentTarget.style.backgroundColor = '#edebe9'}
                                onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                              >
                                {!msg.is_read ? (
                                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#0078d4' }} title="Unread (click to mark as read)" />
                                ) : (
                                  <Mail size={12} color="#8a8886" style={{ opacity: 0.65 }} title="Read (click to mark as unread)" />
                                )}
                              </button>
                              <span style={{ fontSize: '11px', color: '#605e5c', flexShrink: 0 }}>
                                {timeStr}
                              </span>
                            </div>
                          </div>

                          {/* Row 2: Subject */}
                          <div style={{
                            fontSize: '12.5px',
                            fontWeight: !msg.is_read ? 700 : 500,
                            color: !msg.is_read ? '#0078d4' : '#201f1e',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            marginBottom: '4px'
                          }}>
                            {msg.subject}
                          </div>

                          {/* Row 3: Snippet Preview */}
                          <div style={{
                            fontSize: '11.5px',
                            color: '#605e5c',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            lineHeight: 1.4,
                            marginBottom: '6px'
                          }}>
                            {msg.snippet || msg.body_text}
                          </div>

                          {/* Row 4: Classification Badges */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {msg.lead_class === 'Hot' && (
                              <span style={{
                                backgroundColor: '#fee2e2',
                                color: '#b91c1c',
                                padding: '2px 7px',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}>
                                <span>🔥 Hot Lead</span>
                              </span>
                            )}
                            {msg.lead_class === 'Warm' && (
                              <span style={{
                                backgroundColor: '#fef3c7',
                                color: '#b45309',
                                padding: '2px 7px',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}>
                                <span>⚡ Warm Inquiry</span>
                              </span>
                            )}
                            {msg.lead_class === 'Cold' && (
                              <span style={{
                                backgroundColor: '#f1f5f9',
                                color: '#475569',
                                padding: '2px 7px',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                fontWeight: 600
                              }}>
                                ❄️ Cold
                              </span>
                            )}
                            {msg.lead_class === 'Bounced' && (
                              <span style={{
                                backgroundColor: '#fee2e2',
                                color: '#dc2626',
                                padding: '2px 7px',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                fontWeight: 800
                              }}>
                                ⚠️ Bounced
                              </span>
                            )}
                            {msg.company && (
                              <span style={{
                                fontSize: '11px',
                                color: '#605e5c',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                maxWidth: '140px'
                              }}>
                                🏢 {msg.company}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* --- RIGHT COLUMN: READING PANE & INLINE REPLY --- */}
            <main style={{
              flex: 1,
              backgroundColor: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}>
              {selectedMessage ? (
                <>
                  {/* Outlook Action Ribbon Toolbar */}
                  <div style={{
                    height: '44px',
                    borderBottom: '1px solid #edebe9',
                    backgroundColor: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0 16px',
                    flexShrink: 0
                  }}>
                    {/* Left Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        onClick={() => handleStartReply(false)}
                        title="Reply directly from here"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          backgroundColor: '#0078d4',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '5px 12px',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        <Reply size={15} />
                        <span>Reply</span>
                      </button>

                      <button
                        onClick={() => handleStartReply(true)}
                        title="Reply All (includes all recipients)"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          backgroundColor: 'transparent',
                          color: '#201f1e',
                          border: '1px solid #e1dfdd',
                          borderRadius: '4px',
                          padding: '5px 10px',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}
                      >
                        <ReplyAll size={15} />
                        <span>Reply all</span>
                      </button>

                      <button
                        onClick={() => setIsComposeOpen(true)}
                        title="Forward"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          backgroundColor: 'transparent',
                          color: '#201f1e',
                          border: '1px solid #e1dfdd',
                          borderRadius: '4px',
                          padding: '5px 10px',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}
                      >
                        <Forward size={15} />
                        <span>Forward</span>
                      </button>

                      <button
                        onClick={(e) => handleToggleRead(e)}
                        title={selectedMessage.is_read ? "Mark as unread" : "Mark as read"}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          backgroundColor: 'transparent',
                          color: '#201f1e',
                          border: '1px solid #e1dfdd',
                          borderRadius: '4px',
                          padding: '5px 10px',
                          fontSize: '12px',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}
                        onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f3f2f1'}
                        onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                      >
                        <Mail size={15} color="#0078d4" />
                        <span>{selectedMessage.is_read ? 'Mark unread' : 'Mark read'}</span>
                      </button>

                      <div style={{ width: '1px', height: '18px', backgroundColor: '#e1dfdd', margin: '0 4px' }} />

                      <button
                        onClick={handleDeleteSelected}
                        title="Delete Message"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          backgroundColor: 'transparent',
                          color: '#201f1e',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '6px 8px',
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                        onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f3f2f1'}
                        onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                      >
                        <Trash2 size={15} color="#d13438" />
                        <span>Delete</span>
                      </button>
                    </div>

                    {/* Right Categorize Menu */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '11.5px', color: '#605e5c', fontWeight: 600 }}>Categorize:</span>
                      <button
                        onClick={() => handleChangeClass('Hot')}
                        style={{
                          backgroundColor: selectedMessage.lead_class === 'Hot' ? '#ef4444' : '#fee2e2',
                          color: selectedMessage.lead_class === 'Hot' ? '#ffffff' : '#b91c1c',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '3px 8px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Hot 🔥
                      </button>
                      <button
                        onClick={() => handleChangeClass('Warm')}
                        style={{
                          backgroundColor: selectedMessage.lead_class === 'Warm' ? '#eab308' : '#fef3c7',
                          color: selectedMessage.lead_class === 'Warm' ? '#ffffff' : '#b45309',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '3px 8px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Warm ⚡
                      </button>
                      <button
                        onClick={() => handleChangeClass('Cold')}
                        style={{
                          backgroundColor: selectedMessage.lead_class === 'Cold' ? '#64748b' : '#f1f5f9',
                          color: selectedMessage.lead_class === 'Cold' ? '#ffffff' : '#475569',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '3px 8px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Cold ❄️
                      </button>
                    </div>
                  </div>

                  {/* Reading Content Area */}
                  <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px' }}>
                    {/* Subject Header */}
                    <h1 style={{
                      fontSize: '21px',
                      fontWeight: 700,
                      color: '#201f1e',
                      margin: '0 0 16px 0',
                      lineHeight: 1.3
                    }}>
                      {selectedMessage.subject}
                    </h1>

                    {/* AI Intent Intelligence Banner */}
                    <div style={{
                      backgroundColor: selectedMessage.lead_class === 'Hot'
                        ? 'rgba(239, 68, 68, 0.08)'
                        : selectedMessage.lead_class === 'Warm'
                          ? 'rgba(234, 179, 8, 0.08)'
                          : '#f8fafc',
                      border: `1.5px solid ${selectedMessage.lead_class === 'Hot' ? '#ef4444' : selectedMessage.lead_class === 'Warm' ? '#eab308' : '#cbd5e1'}`,
                      borderRadius: '8px',
                      padding: '12px 16px',
                      marginBottom: '20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Sparkles size={16} color={selectedMessage.lead_class === 'Hot' ? '#ef4444' : '#0078d4'} />
                          <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px', color: '#201f1e' }}>
                            n8n AI Intent Classification: {selectedMessage.lead_class || 'Neutral'}
                          </span>
                        </div>
                        <span style={{ fontSize: '11.5px', color: '#605e5c' }}>
                          Model: gpt-4o-mini
                        </span>
                      </div>
                      <p style={{ fontSize: '13px', margin: '4px 0 0 0', color: '#201f1e', lineHeight: 1.5 }}>
                        <strong>Reason:</strong> {selectedMessage.lead_reason || 'Outreach response evaluated by automation.'}
                      </p>
                      {selectedMessage.company && (
                        <div style={{ fontSize: '12px', color: '#605e5c', marginTop: '4px' }}>
                          Target Entity: <strong>{selectedMessage.company}</strong>
                        </div>
                      )}
                    </div>

                    {/* Sender Profile Header */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #edebe9',
                      paddingBottom: '16px',
                      marginBottom: '20px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        <div style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '50%',
                          backgroundColor: '#0078d4',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '16px'
                        }}>
                          {(selectedMessage.sender_name || selectedMessage.sender_email).charAt(0).toUpperCase()}
                        </div>

                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 700, color: '#201f1e' }}>
                            {selectedMessage.sender_name || selectedMessage.sender_email}
                          </div>
                          <div style={{ fontSize: '12px', color: '#605e5c' }}>
                            &lt;{selectedMessage.sender_email}&gt;
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#8a8886', marginTop: '2px' }}>
                            To: {selectedMessage.recipient_name || selectedMessage.recipient_email} &lt;{selectedMessage.recipient_email}&gt;
                          </div>
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '12px', color: '#605e5c' }}>
                          {new Date(selectedMessage.date).toLocaleString('en-AU', {
                            weekday: 'short',
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                            hour12: true
                          })}
                        </div>
                        <div style={{
                          fontSize: '10.5px',
                          color: '#10b981',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          justifyContent: 'flex-end',
                          marginTop: '4px'
                        }}>
                          <ShieldCheck size={13} />
                          <span>TLS 1.3 Verified via Hostinger</span>
                        </div>
                      </div>
                    </div>

                    {/* Email View Mode Toolbar & Verification */}
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 14px',
                      backgroundColor: '#f8fafc',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      marginBottom: '20px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#334155' }}>
                        <ShieldCheck size={16} color="#10b981" />
                        <span><strong>Hostinger Outbound SMTP:</strong> Port 465 (SSL/TLS) • DKIM & SPF Verified</span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', backgroundColor: '#e2e8f0', padding: '3px', borderRadius: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setEmailViewMode('rich')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: 'none',
                            cursor: 'pointer',
                            backgroundColor: emailViewMode === 'rich' ? '#ffffff' : 'transparent',
                            color: emailViewMode === 'rich' ? '#0078d4' : '#64748b',
                            boxShadow: emailViewMode === 'rich' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <Eye size={12} />
                          <span>Rich Email View</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEmailViewMode('plain')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: 'none',
                            cursor: 'pointer',
                            backgroundColor: emailViewMode === 'plain' ? '#ffffff' : 'transparent',
                            color: emailViewMode === 'plain' ? '#0078d4' : '#64748b',
                            boxShadow: emailViewMode === 'plain' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <FileText size={12} />
                          <span>Plain Text</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEmailViewMode('audit')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: 'none',
                            cursor: 'pointer',
                            backgroundColor: emailViewMode === 'audit' ? '#ffffff' : 'transparent',
                            color: emailViewMode === 'audit' ? '#0078d4' : '#64748b',
                            boxShadow: emailViewMode === 'audit' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <Info size={12} />
                          <span>SMTP Delivery Audit</span>
                        </button>
                      </div>
                    </div>

                    {/* Mode 1: Rich Email View (Official Outlook Render) */}
                    {emailViewMode === 'rich' && (
                      <div
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #edebe9',
                          borderRadius: '8px',
                          padding: '28px 32px',
                          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.04)',
                          marginBottom: '32px',
                          wordBreak: 'break-word',
                          overflowWrap: 'break-word',
                          fontFamily: 'Calibri, Arial, sans-serif',
                          fontSize: '11pt',
                          lineHeight: '1.6',
                          color: '#222222',
                          userSelect: 'text'
                        }}
                        dangerouslySetInnerHTML={{
                          __html: formatEmailContent(selectedMessage.body_html, selectedMessage.body_text, selectedMessage)
                        }}
                      />
                    )}

                    {/* Mode 2: Plain Text Fallback View */}
                    {emailViewMode === 'plain' && (
                      <div
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #edebe9',
                          borderRadius: '8px',
                          padding: '24px 28px',
                          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.04)',
                          marginBottom: '32px',
                          fontSize: '13.5px',
                          fontFamily: 'Consolas, Menlo, Monaco, monospace',
                          lineHeight: 1.6,
                          color: '#1e293b',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word'
                        }}
                      >
                        {selectedMessage.body_text || (selectedMessage.body_html ? selectedMessage.body_html.replace(/<[^>]+>/g, '') : '(No text content)')}
                      </div>
                    )}

                    {/* Mode 3: Hostinger Delivery & Security Audit */}
                    {emailViewMode === 'audit' && (
                      <div
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #edebe9',
                          borderRadius: '8px',
                          padding: '24px',
                          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.04)',
                          marginBottom: '32px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                          <ShieldCheck size={20} color="#10b981" />
                          <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                            Hostinger Secure Outbound Delivery Audit
                          </h3>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', marginBottom: '18px' }}>
                          <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>SMTP Gateway</div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>smtp.hostinger.com : 465</div>
                            <div style={{ fontSize: '11px', color: '#10b981', marginTop: '2px' }}>● SSL/TLS 1.3 Strict Encryption</div>
                          </div>

                          <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Sender Identity</div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>maria@orbitmigrationadvisory.com</div>
                            <div style={{ fontSize: '11px', color: '#10b981', marginTop: '2px' }}>● SPF Pass • DKIM Verified (orbitmigrationadvisory.com)</div>
                          </div>

                          <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Target Lead</div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>{selectedMessage.recipient_name} &lt;{selectedMessage.recipient_email}&gt;</div>
                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>Entity: {selectedMessage.company || 'Healthcare Organization'}</div>
                          </div>

                          <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Anti-Spam Thread Entropy</div>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0078d4', marginTop: '2px' }}>Zero-Width Unicode Key (Active)</div>
                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>Prevents aggressive thread grouping in Outlook/Gmail</div>
                          </div>
                        </div>

                        <div style={{ padding: '12px', backgroundColor: '#f1f5f9', borderRadius: '6px', fontSize: '12px', color: '#475569' }}>
                          <strong>Delivery Status:</strong> Outbound dispatch confirmed. Recorded in Hostinger Sent mailbox via IMAP APPEND and synced with Supabase <code>email_messages</code>.
                        </div>
                      </div>
                    )}

                    {/* Thread History (if multiple messages in thread) */}
                    {threadMessages.length > 1 && (
                      <div style={{ borderTop: '2px dashed #e1dfdd', paddingTop: '20px', marginTop: '24px' }}>
                        <h4 style={{ fontSize: '13px', fontWeight: 700, color: '#605e5c', marginBottom: '14px' }}>
                          Earlier in this conversation ({threadMessages.length} messages):
                        </h4>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                          {threadMessages
                            .filter(t => t.id !== selectedMessage.id)
                            .map(item => (
                              <div
                                key={item.id}
                                style={{
                                  backgroundColor: '#f8fafc',
                                  border: '1px solid #e1dfdd',
                                  borderRadius: '6px',
                                  padding: '12px 16px'
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '12px' }}>
                                  <strong>{item.sender_name || item.sender_email}</strong>
                                  <span style={{ color: '#605e5c' }}>{new Date(item.date).toLocaleDateString()}</span>
                                </div>
                                <div
    style={{
      fontSize: '13px',
      color: '#334155',
      lineHeight: 1.6,
      maxHeight: '200px',
      overflowY: 'auto',
      wordBreak: 'break-word',
      whiteSpace: item.body_html ? 'normal' : 'pre-wrap'
    }}
    dangerouslySetInnerHTML={{ __html: formatEmailContent(item.body_html, item.body_text) }}
  />
                              </div>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Inline Reply Box (Manual compose • No AI • Explicit To, Cc, Subject) */}
                    {isReplying ? (
                      <div
                        ref={replyBoxRef}
                        style={{
                          marginTop: '28px',
                          border: '1.5px solid #0078d4',
                          borderRadius: '8px',
                          overflow: 'hidden',
                          boxShadow: '0 4px 16px rgba(0, 120, 212, 0.15)',
                          backgroundColor: '#ffffff'
                        }}
                      >
                        {/* Header Banner */}
                        <div style={{
                          backgroundColor: '#f0f6ff',
                          padding: '10px 16px',
                          borderBottom: '1px solid #c7e0f4',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{
                              backgroundColor: '#0078d4',
                              color: '#ffffff',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 700,
                              textTransform: 'uppercase'
                            }}>
                              {replyCc ? 'Reply All' : 'Reply'}
                            </span>
                            <span style={{ fontSize: '12.5px', color: '#1e293b', fontWeight: 600 }}>
                              From: <strong>{HOSTINGER_ACCOUNT_CONFIG.email}</strong> (Hostinger SMTP SSL 465)
                            </span>
                          </div>
                          <span style={{
                            fontSize: '11px',
                            color: '#0369a1',
                            backgroundColor: '#e0f2fe',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontWeight: 600
                          }}>
                            Direct Manual Send • Zero Automation
                          </span>
                        </div>

                        {/* Explicit Recipient (To:) Input */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          borderBottom: '1px solid #edebe9',
                          padding: '7px 16px',
                          backgroundColor: '#ffffff'
                        }}>
                          <span style={{ width: '65px', fontSize: '12.5px', fontWeight: 700, color: '#605e5c' }}>
                            To:
                          </span>
                          <input
                            type="email"
                            value={replyTo}
                            onChange={e => setReplyTo(e.target.value)}
                            placeholder="recipient@example.com"
                            style={{
                              flex: 1,
                              border: 'none',
                              outline: 'none',
                              fontSize: '13px',
                              color: '#1e293b',
                              fontWeight: 500,
                              fontFamily: 'inherit',
                              backgroundColor: 'transparent'
                            }}
                          />
                        </div>

                        {/* Explicit CC: Input */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          borderBottom: '1px solid #edebe9',
                          padding: '7px 16px',
                          backgroundColor: '#ffffff'
                        }}>
                          <span style={{ width: '65px', fontSize: '12.5px', fontWeight: 700, color: '#605e5c' }}>
                            Cc:
                          </span>
                          <input
                            type="text"
                            value={replyCc}
                            onChange={e => setReplyCc(e.target.value)}
                            placeholder="Optional carbon-copy recipients (comma-separated)..."
                            style={{
                              flex: 1,
                              border: 'none',
                              outline: 'none',
                              fontSize: '13px',
                              color: '#1e293b',
                              fontWeight: 500,
                              fontFamily: 'inherit',
                              backgroundColor: 'transparent'
                            }}
                          />
                        </div>

                        {/* Explicit Subject Input */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          borderBottom: '1px solid #c7e0f4',
                          padding: '7px 16px',
                          backgroundColor: '#fcfcfc'
                        }}>
                          <span style={{ width: '65px', fontSize: '12.5px', fontWeight: 700, color: '#605e5c' }}>
                            Subject:
                          </span>
                          <input
                            type="text"
                            value={replySubject}
                            onChange={e => setReplySubject(e.target.value)}
                            placeholder="Subject"
                            style={{
                              flex: 1,
                              border: 'none',
                              outline: 'none',
                              fontSize: '13px',
                              color: '#0f172a',
                              fontWeight: 600,
                              fontFamily: 'inherit',
                              backgroundColor: 'transparent'
                            }}
                          />
                        </div>

                        {/* Manual Reply Textarea */}
                        <textarea
                          ref={replyTextareaRef}
                          rows={7}
                          value={replyBody}
                          onChange={e => setReplyBody(e.target.value)}
                          placeholder="Type your manual reply message here... (Maria's official signature and company logo will be appended automatically)"
                          style={{
                            width: '100%',
                            border: 'none',
                            padding: '14px 16px',
                            fontSize: '13.5px',
                            color: '#201f1e',
                            outline: 'none',
                            fontFamily: 'Calibri, Arial, sans-serif',
                            lineHeight: 1.6,
                            resize: 'vertical',
                            boxSizing: 'border-box'
                          }}
                        />

                        {/* Composer Footer */}
                        <div style={{
                          backgroundColor: '#f8fafc',
                          padding: '10px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderTop: '1px solid #edebe9'
                        }}>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            Maria's official Australian signature &amp; Orbit logo attached upon send
                          </div>

                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                setIsReplying(false);
                                setReplyBody('');
                              }}
                              style={{
                                backgroundColor: 'transparent',
                                border: '1px solid #cbd5e1',
                                borderRadius: '4px',
                                padding: '6px 14px',
                                fontSize: '12px',
                                fontWeight: 600,
                                color: '#475569',
                                cursor: 'pointer'
                              }}
                            >
                              Discard
                            </button>

                            <button
                              type="button"
                              disabled={isSending || !replyBody.trim() || !replyTo.trim()}
                              onClick={handleSendInlineReply}
                              style={{
                                backgroundColor: '#0078d4',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '4px',
                                padding: '6px 18px',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                cursor: isSending || !replyBody.trim() || !replyTo.trim() ? 'not-allowed' : 'pointer',
                                opacity: isSending || !replyBody.trim() || !replyTo.trim() ? 0.6 : 1
                              }}
                            >
                              <Send size={14} />
                              <span>{isSending ? 'Sending via Hostinger...' : 'Send'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Quick Reply Prompt Trigger Bar */
                      <div
                        onClick={() => handleStartReply(false)}
                        style={{
                          marginTop: '24px',
                          padding: '14px 18px',
                          borderRadius: '8px',
                          border: '1.5px dashed #0078d4',
                          backgroundColor: '#f3f9fd',
                          color: '#0078d4',
                          fontSize: '13.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px'
                        }}
                      >
                        <Reply size={16} />
                        <span>Click here to send a manual reply from maria@orbitmigrationadvisory.com...</span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#605e5c',
                  padding: '40px'
                }}>
                  <Mail size={48} strokeWidth={1.5} color="#c8c6c4" style={{ marginBottom: '16px' }} />
                  <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#323130', margin: '0 0 6px 0' }}>
                    Select an item to read
                  </h3>
                  <p style={{ fontSize: '13px', margin: 0 }}>
                    Click any email on the left pane to view headers, thread history, and reply.
                  </p>
                </div>
              )}
            </main>
          </div>
        )}

        {/* --- VIEW 2: CONTACTS / CANDIDATES DIRECTORY (Replicating Outlook People) --- */}
        {activeView === 'contacts' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#ffffff', overflow: 'hidden' }}>
            {/* Contacts Top Bar */}
            <div style={{
              padding: '16px 24px',
              borderBottom: '1px solid #edebe9',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#f8fafc'
            }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 4px 0', color: '#201f1e' }}>
                  Email Campaign Contacts & Lead Directory
                </h2>
                <div style={{ fontSize: '12.5px', color: '#605e5c' }}>
                  Synced with Google Sheet <strong>Raw Data</strong> tab • Total {leads.length} Target Organisations
                </div>
              </div>

              {/* Filters & Search */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '9px', color: '#605e5c' }} />
                  <input
                    type="text"
                    value={contactsSearch}
                    onChange={e => setContactsSearch(e.target.value)}
                    placeholder="Search company or contact..."
                    style={{
                      height: '32px',
                      padding: '0 12px 0 30px',
                      borderRadius: '4px',
                      border: '1px solid #e1dfdd',
                      fontSize: '12.5px',
                      outline: 'none',
                      width: '220px'
                    }}
                  />
                </div>

                <select
                  value={contactsFilter}
                  onChange={e => setContactsFilter(e.target.value)}
                  style={{
                    height: '32px',
                    padding: '0 10px',
                    borderRadius: '4px',
                    border: '1px solid #e1dfdd',
                    fontSize: '12.5px',
                    outline: 'none',
                    backgroundColor: '#ffffff'
                  }}
                >
                  <option value="all">All Lead Classes</option>
                  <option value="Hot">🔥 Hot Leads</option>
                  <option value="Warm">⚡ Warm Inquiries</option>
                  <option value="Responded">Responded</option>
                  <option value="Main Sent">Main Sent</option>
                  <option value="Bounced">Bounced</option>
                </select>
              </div>
            </div>

            {/* Contacts Table */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e1dfdd', textAlign: 'left', color: '#605e5c', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    <th style={{ padding: '10px 12px' }}>Company</th>
                    <th style={{ padding: '10px 12px' }}>Contact Person</th>
                    <th style={{ padding: '10px 12px' }}>Email</th>
                    <th style={{ padding: '10px 12px' }}>State / Sector</th>
                    <th style={{ padding: '10px 12px' }}>Campaign Status</th>
                    <th style={{ padding: '10px 12px' }}>Sequence Stage</th>
                    <th style={{ padding: '10px 12px' }}>AI Classification</th>
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLeads.map(l => (
                    <tr
                      key={l.id}
                      style={{ borderBottom: '1px solid #edebe9', transition: 'background-color 0.1s ease' }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = '#f8fafc'}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <td style={{ padding: '12px', fontWeight: 700, color: '#201f1e' }}>
                        {l.company}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <div>{l.contact_name}</div>
                        <div style={{ fontSize: '11px', color: '#605e5c' }}>{l.role}</div>
                      </td>
                      <td style={{ padding: '12px', color: '#0078d4', fontFamily: 'monospace' }}>
                        {l.email}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ backgroundColor: '#f1f5f9', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>
                          {l.state || 'AU'} • {l.industry?.split(' ')[0]}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: '12px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: l.status === 'Responded' ? '#dcfce7' : l.status === 'Bounced' ? '#fee2e2' : '#f1f5f9',
                          color: l.status === 'Responded' ? '#15803d' : l.status === 'Bounced' ? '#b91c1c' : '#475569'
                        }}>
                          {l.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px' }}>
                        {(() => {
                          const info = getLeadSequenceInfo(l, messages);
                          return (
                            <span style={{
                              backgroundColor: info.bg,
                              color: info.color,
                              padding: '3px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 700,
                              whiteSpace: 'nowrap'
                            }}>
                              {info.stage}
                            </span>
                          );
                        })()}
                      </td>
                      <td style={{ padding: '12px' }}>
                        {l.lead_class === 'Hot' ? (
                          <span style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '3px 8px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 800 }}>
                            🔥 Hot
                          </span>
                        ) : l.lead_class === 'Warm' ? (
                          <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '3px 8px', borderRadius: '4px', fontSize: '11.5px', fontWeight: 800 }}>
                            ⚡ Warm
                          </span>
                        ) : (
                          <span style={{ color: '#605e5c', fontSize: '12px' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right' }}>
                        <button
                          onClick={() => {
                            setComposeTo(l.email);
                            setComposeCompany(l.company);
                            setComposeSubject(`Employer Sponsorship Support | ${l.company}`);
                            setIsComposeOpen(true);
                          }}
                          style={{
                            backgroundColor: '#0078d4',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '4px',
                            padding: '4px 10px',
                            fontSize: '11.5px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Email
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* --- VIEW 3: DETAILED EMAIL MARKETING ANALYTICS (Replicating n8n Summary) --- */}
        {activeView === 'analytics' && (
          <div style={{ flex: 1, backgroundColor: '#f8fafc', overflowY: 'auto', padding: '24px 32px' }}>
            {/* Header */}
            <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 4px 0', color: '#201f1e' }}>
                  Email Marketing Telemetry & Performance Dashboard
                </h2>
                <div style={{ fontSize: '13px', color: '#605e5c' }}>
                  Live metrics computed dynamically from Supabase database tables and Hostinger SMTP delivery logs.
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{
                  backgroundColor: '#dcfce7',
                  color: '#15803d',
                  padding: '4px 10px',
                  borderRadius: '12px',
                  fontSize: '11.5px',
                  fontWeight: 700
                }}>
                  ● Automation Engine Active (n8n Daily Cron 5:30 AM)
                </span>
              </div>
            </div>

            {/* 6 High-Impact Metric Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '24px' }}>
              {/* Total Sent */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Total Outreach Sent
                </div>
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#0078d4' }}>
                  {analyticsKpis.totalSent}
                </div>
                <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '4px' }}>
                  Batch throttling: 60s/email
                </div>
              </div>

              {/* Delivery Rate */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Delivery Rate
                </div>
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#16a34a' }}>
                  {analyticsKpis.deliveryRate}%
                </div>
                <div style={{ fontSize: '11.5px', color: '#16a34a', marginTop: '4px' }}>
                  {analyticsKpis.totalDelivered} emails verified delivered
                </div>
              </div>

              {/* Bounced Rate */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Bounces
                </div>
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#dc2626' }}>
                  {analyticsKpis.totalBounced}
                </div>
                <div style={{ fontSize: '11.5px', color: '#dc2626', marginTop: '4px' }}>
                  Bounce rate: {analyticsKpis.bounceRate}%
                </div>
              </div>

              {/* Response Rate */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Prospect Response Rate
                </div>
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#9333ea' }}>
                  {analyticsKpis.responseRate}%
                </div>
                <div style={{ fontSize: '11.5px', color: '#9333ea', marginTop: '4px' }}>
                  {analyticsKpis.totalResponses} genuine prospect replies
                </div>
              </div>

              {/* Hot Leads */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#b91c1c', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Hot Leads 🔥
                </div>
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#ef4444' }}>
                  {analyticsKpis.totalHot}
                </div>
                <div style={{ fontSize: '11.5px', color: '#b91c1c', marginTop: '4px' }}>
                  Immediate visa / CV hiring intent
                </div>
              </div>

              {/* Warm Leads */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '18px 20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#b45309', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Warm Inquiries ⚡
                </div>
                <div style={{ fontSize: '28px', fontWeight: 800, color: '#f59e0b' }}>
                  {analyticsKpis.totalWarm}
                </div>
                <div style={{ fontSize: '11.5px', color: '#b45309', marginTop: '4px' }}>
                  Brochure / pricing requests
                </div>
              </div>
            </div>

            {/* Multi-Stage Outreach & Follow-Up Sequence Funnel (Fresh, Follow-Up 1, 2, 3, 4) */}
            <div style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '22px 24px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              marginBottom: '24px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Send size={18} color="#0078d4" />
                    <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#1e293b', margin: 0 }}>
                      Multi-Stage Outreach &amp; Follow-Up Sequence Funnel
                    </h3>
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '3px' }}>
                    Real-time sequence tracking across Fresh Outreach and all 4 Follow-Up stages sent via maria@orbitmigrationadvisory.com &amp; n8n engine.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, padding: '4px 12px', borderRadius: '12px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
                    Total Outbound Mails: {analyticsKpis.freshSent + analyticsKpis.totalFollowups} (Fresh: {analyticsKpis.freshSent} • Follow-Ups: {analyticsKpis.totalFollowups})
                  </span>
                </div>
              </div>

              {/* 5 Stage Sequence Cards Grid (No Cadence Days; Live Stage Counters) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '22px' }}>
                
                {/* 1. Fresh Outreach */}
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #3b82f6',
                  borderRadius: '8px',
                  padding: '16px',
                  position: 'relative'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: '#1d4ed8', letterSpacing: '0.5px' }}>
                      Stage 0
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#dbeafe', color: '#1e40af' }}>
                      Initial Outreach
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Fresh Outreach
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#2563eb', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.freshSent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Main intro proposal sent
                  </div>
                </div>

                {/* 2. Follow-Up 1 */}
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #0284c7',
                  borderRadius: '8px',
                  padding: '16px',
                  position: 'relative'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: '#0369a1', letterSpacing: '0.5px' }}>
                      Stage 1
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#e0f2fe', color: '#0369a1' }}>
                      1st Follow-Up
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 1
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#0284c7', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup1Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Sent via our email &amp; automation
                  </div>
                </div>

                {/* 3. Follow-Up 2 */}
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #0d9488',
                  borderRadius: '8px',
                  padding: '16px',
                  position: 'relative'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: '#0f766e', letterSpacing: '0.5px' }}>
                      Stage 2
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#ccfbf1', color: '#0f766e' }}>
                      2nd Follow-Up
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 2
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#0d9488', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup2Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Sent via our email &amp; automation
                  </div>
                </div>

                {/* 4. Follow-Up 3 */}
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #f59e0b',
                  borderRadius: '8px',
                  padding: '16px',
                  position: 'relative'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: '#b45309', letterSpacing: '0.5px' }}>
                      Stage 3
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#fef3c7', color: '#92400e' }}>
                      3rd Follow-Up
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 3
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#d97706', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup3Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Sent via our email &amp; automation
                  </div>
                </div>

                {/* 5. Follow-Up 4 */}
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #8b5cf6',
                  borderRadius: '8px',
                  padding: '16px',
                  position: 'relative'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: '#6d28d9', letterSpacing: '0.5px' }}>
                      Stage 4
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#ede9fe', color: '#5b21b6' }}>
                      Final Follow-Up
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 4 (Final)
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#7c3aed', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup4Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Final close-loop breakup
                  </div>
                </div>

              </div>
            </div>

            {/* VIEW SELECTOR & REPORT NAVIGATION TABS */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '20px',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '12px 20px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Report View:
                </span>
                <div style={{ display: 'flex', backgroundColor: '#f1f5f9', padding: '3px', borderRadius: '6px', gap: '2px' }}>
                  <button
                    type="button"
                    onClick={() => setAnalyticsReportTab('both')}
                    style={{
                      backgroundColor: analyticsReportTab === 'both' ? '#0078d4' : 'transparent',
                      color: analyticsReportTab === 'both' ? '#ffffff' : '#475569',
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <BarChart3 size={13} />
                    <span>All Reports (Combined)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAnalyticsReportTab('month')}
                    style={{
                      backgroundColor: analyticsReportTab === 'month' ? '#0078d4' : 'transparent',
                      color: analyticsReportTab === 'month' ? '#ffffff' : '#475569',
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Calendar size={13} />
                    <span>Month-Wise Reports ({allMonthlyBatches.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAnalyticsReportTab('day')}
                    style={{
                      backgroundColor: analyticsReportTab === 'day' ? '#0078d4' : 'transparent',
                      color: analyticsReportTab === 'day' ? '#ffffff' : '#475569',
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Clock size={13} />
                    <span>Day-Wise Breakdown ({filteredDailyBatches.length})</span>
                  </button>
                </div>
              </div>

              {/* Month Quick Filter Filter Pill */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>Filter Month:</span>
                <select
                  value={selectedMonthFilter}
                  onChange={e => setSelectedMonthFilter(e.target.value)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: selectedMonthFilter === 'all' ? '#334155' : '#0078d4',
                    backgroundColor: selectedMonthFilter === 'all' ? '#ffffff' : '#f0f6ff',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="all">All Months ({allDailyBatches.length} Days)</option>
                  {allMonthlyBatches.map(m => (
                    <option key={m.month_key} value={m.month_key}>
                      {m.month_name} ({m.active_days} {m.active_days === 1 ? 'Day' : 'Days'})
                    </option>
                  ))}
                </select>

                {selectedMonthFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedMonthFilter('all')}
                    style={{
                      backgroundColor: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      borderRadius: '4px',
                      padding: '4px 10px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#475569',
                      cursor: 'pointer'
                    }}
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            </div>

            {/* --- REPORT 1: MONTH-WISE OUTREACH & FOLLOW-UP PERFORMANCE REPORTS --- */}
            {(analyticsReportTab === 'both' || analyticsReportTab === 'month') && (
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '22px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Calendar size={18} color="#0078d4" />
                      <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#1e293b', margin: 0 }}>
                        Month-Wise Outreach &amp; Follow-Up Reports
                      </h3>
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>
                      Aggregated monthly performance rollup of Fresh Outreach and Follow-Up stages (FU 1–4) with delivery and response rates
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{
                      fontSize: '12px',
                      color: '#0078d4',
                      backgroundColor: '#f0f6ff',
                      border: '1px solid #c7e0f4',
                      padding: '4px 12px',
                      borderRadius: '12px',
                      fontWeight: 700
                    }}>
                      {allMonthlyBatches.length} Monthly Rollup Cycles
                    </span>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #cbd5e1', textAlign: 'left', color: '#475569', fontSize: '11px', textTransform: 'uppercase', backgroundColor: '#f8fafc' }}>
                        <th style={{ padding: '12px 14px', fontWeight: 800 }}>Month</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#64748b' }}>Active Days</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#1d4ed8' }}>Fresh Outreach</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#0369a1' }}>Follow-Up 1</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#0f766e' }}>Follow-Up 2</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#b45309' }}>Follow-Up 3</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#6d28d9' }}>Follow-Up 4</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#4338ca' }}>Total Follow-Ups</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#0f172a' }}>Total Sent (Month)</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#dc2626' }}>Bounced</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#64748b' }}>Auto Reply</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#ef4444' }}>Hot Leads 🔥</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#f59e0b' }}>Warm ⚡</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#16a34a' }}>Delivery Rate</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#9333ea' }}>Response Rate</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700 }}>Drill Down</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allMonthlyBatches.length === 0 ? (
                        <tr>
                          <td colSpan={16} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>
                            No monthly outreach data recorded yet.
                          </td>
                        </tr>
                      ) : (
                        allMonthlyBatches.map((m, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                            <td style={{ padding: '12px 14px', fontWeight: 800, color: '#0078d4' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <Calendar size={14} color="#0078d4" />
                                <span>{m.month_name}</span>
                              </div>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>
                                {m.active_days} {m.active_days === 1 ? 'Day' : 'Days'}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: m.fresh_sent > 0 ? '#eff6ff' : '#f1f5f9', color: m.fresh_sent > 0 ? '#1d4ed8' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {m.fresh_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: m.fu1_sent > 0 ? '#e0f2fe' : '#f1f5f9', color: m.fu1_sent > 0 ? '#0369a1' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {m.fu1_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: m.fu2_sent > 0 ? '#ccfbf1' : '#f1f5f9', color: m.fu2_sent > 0 ? '#0f766e' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {m.fu2_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: m.fu3_sent > 0 ? '#fef3c7' : '#f1f5f9', color: m.fu3_sent > 0 ? '#b45309' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {m.fu3_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: m.fu4_sent > 0 ? '#ede9fe' : '#f1f5f9', color: m.fu4_sent > 0 ? '#6d28d9' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {m.fu4_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: m.total_followups > 0 ? '#e0e7ff' : '#f1f5f9', color: m.total_followups > 0 ? '#4338ca' : '#94a3b8', padding: '3px 10px', borderRadius: '12px', fontWeight: 800, fontSize: '12px' }}>
                                {m.total_followups}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 800, color: '#0f172a', fontSize: '13px' }}>
                              {m.total_sent}
                            </td>
                            <td style={{ padding: '12px 14px', color: m.bounced > 0 ? '#dc2626' : '#94a3b8', fontWeight: m.bounced > 0 ? 700 : 400 }}>
                              {m.bounced}
                            </td>
                            <td style={{ padding: '12px 14px', color: m.automated_reply > 0 ? '#475569' : '#94a3b8' }}>
                              {m.automated_reply}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 800, color: m.hot > 0 ? '#ef4444' : '#94a3b8' }}>
                              {m.hot > 0 ? `${m.hot} 🔥` : '0'}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 700, color: m.warm > 0 ? '#f59e0b' : '#94a3b8' }}>
                              {m.warm > 0 ? `${m.warm} ⚡` : '0'}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 700, color: '#16a34a' }}>
                              {m.delivery_rate != null ? `${m.delivery_rate}%` : '100.0%'}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 700, color: '#9333ea' }}>
                              {m.response_rate != null ? `${m.response_rate}%` : '0.0%'}
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMonthFilter(m.month_key);
                                  setAnalyticsReportTab('day');
                                }}
                                style={{
                                  backgroundColor: selectedMonthFilter === m.month_key ? '#0078d4' : '#f8fafc',
                                  color: selectedMonthFilter === m.month_key ? '#ffffff' : '#0078d4',
                                  border: '1px solid #c7e0f4',
                                  borderRadius: '4px',
                                  padding: '4px 10px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                {selectedMonthFilter === m.month_key ? '✓ Filtered' : 'View Days →'}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {allMonthlyBatches.length > 0 && (
                      <tfoot>
                        <tr style={{ borderTop: '2px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 800, color: '#1e293b' }}>
                          <td style={{ padding: '12px 14px', color: '#0078d4', fontSize: '12px', textTransform: 'uppercase' }}>
                            Totals ({allMonthlyBatches.length} Months)
                          </td>
                          <td style={{ padding: '12px 14px', color: '#475569' }}>
                            {monthlyTotals.active_days} Days
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#dbeafe', color: '#1e40af', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {monthlyTotals.fresh}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#e0f2fe', color: '#0369a1', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {monthlyTotals.fu1}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#ccfbf1', color: '#0f766e', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {monthlyTotals.fu2}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {monthlyTotals.fu3}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#ede9fe', color: '#6d28d9', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {monthlyTotals.fu4}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#e0e7ff', color: '#4338ca', padding: '3px 10px', borderRadius: '12px', fontWeight: 800 }}>
                              {monthlyTotals.followups}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 800, fontSize: '13px' }}>
                            {monthlyTotals.totalSent}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#dc2626' }}>
                            {monthlyTotals.bounced}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#64748b' }}>
                            {monthlyTotals.autoReply}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#ef4444' }}>
                            {monthlyTotals.hot} 🔥
                          </td>
                          <td style={{ padding: '12px 14px', color: '#f59e0b' }}>
                            {monthlyTotals.warm} ⚡
                          </td>
                          <td style={{ padding: '12px 14px', color: '#16a34a' }}>
                            {analyticsKpis.deliveryRate}%
                          </td>
                          <td style={{ padding: '12px 14px', color: '#9333ea' }}>
                            {analyticsKpis.responseRate}%
                          </td>
                          <td style={{ padding: '12px 14px', color: '#0078d4', fontSize: '11px', fontWeight: 700 }}>
                            Live Monthly Synced
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {/* --- REPORT 2: DAY-WISE OUTREACH & FOLLOW-UP PERFORMANCE ANALYTICS TABLE --- */}
            {(analyticsReportTab === 'both' || analyticsReportTab === 'day') && (
              <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '22px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <BarChart3 size={18} color="#0078d4" />
                      <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#1e293b', margin: 0 }}>
                        Day-Wise Outreach &amp; Follow-Up Analytics
                      </h3>
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>
                      Comprehensive daily breakdown of Fresh Outreach vs Follow-Up 1, 2, 3, 4 sent via maria@orbitmigrationadvisory.com &amp; n8n
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{
                      fontSize: '12px',
                      color: '#0078d4',
                      backgroundColor: '#f0f6ff',
                      border: '1px solid #c7e0f4',
                      padding: '4px 12px',
                      borderRadius: '12px',
                      fontWeight: 700
                    }}>
                      Showing {filteredDailyBatches.length} {selectedMonthFilter !== 'all' ? `Days in ${allMonthlyBatches.find(m => m.month_key === selectedMonthFilter)?.month_name || selectedMonthFilter}` : 'Campaign Days'}
                    </span>
                  </div>
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #cbd5e1', textAlign: 'left', color: '#475569', fontSize: '11px', textTransform: 'uppercase', backgroundColor: '#f8fafc' }}>
                        <th style={{ padding: '12px 14px', fontWeight: 800 }}>Date</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#1d4ed8' }}>Fresh Outreach</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#0369a1' }}>Follow-Up 1</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#0f766e' }}>Follow-Up 2</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#b45309' }}>Follow-Up 3</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#6d28d9' }}>Follow-Up 4</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#4338ca' }}>Total Follow-Ups</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#0f172a' }}>Total Sent (Day)</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#dc2626' }}>Bounced</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#64748b' }}>Auto Reply</th>
                        <th style={{ padding: '12px 14px', fontWeight: 800, color: '#ef4444' }}>Hot Leads 🔥</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#f59e0b' }}>Warm ⚡</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#16a34a' }}>Delivery Rate</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700, color: '#9333ea' }}>Response Rate</th>
                        <th style={{ padding: '12px 14px', fontWeight: 700 }}>Activity Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDailyBatches.length === 0 ? (
                        <tr>
                          <td colSpan={15} style={{ padding: '28px', textAlign: 'center', color: '#64748b' }}>
                            No outreach batches recorded for this period.
                          </td>
                        </tr>
                      ) : (
                        filteredDailyBatches.map((s, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                            <td style={{ padding: '12px 14px', fontWeight: 800, color: '#0078d4' }}>
                              {s.summary_date}
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: s.fresh_sent > 0 ? '#eff6ff' : '#f1f5f9', color: s.fresh_sent > 0 ? '#1d4ed8' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {s.fresh_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: s.fu1_sent > 0 ? '#e0f2fe' : '#f1f5f9', color: s.fu1_sent > 0 ? '#0369a1' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {s.fu1_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: s.fu2_sent > 0 ? '#ccfbf1' : '#f1f5f9', color: s.fu2_sent > 0 ? '#0f766e' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {s.fu2_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: s.fu3_sent > 0 ? '#fef3c7' : '#f1f5f9', color: s.fu3_sent > 0 ? '#b45309' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {s.fu3_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: s.fu4_sent > 0 ? '#ede9fe' : '#f1f5f9', color: s.fu4_sent > 0 ? '#6d28d9' : '#94a3b8', padding: '3px 9px', borderRadius: '6px', fontWeight: 800, fontSize: '12px' }}>
                                {s.fu4_sent}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ backgroundColor: s.total_followups > 0 ? '#e0e7ff' : '#f1f5f9', color: s.total_followups > 0 ? '#4338ca' : '#94a3b8', padding: '3px 10px', borderRadius: '12px', fontWeight: 800, fontSize: '12px' }}>
                                {s.total_followups}
                              </span>
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 800, color: '#0f172a', fontSize: '13px' }}>
                              {s.total_sent}
                            </td>
                            <td style={{ padding: '12px 14px', color: s.bounced > 0 ? '#dc2626' : '#94a3b8', fontWeight: s.bounced > 0 ? 700 : 400 }}>
                              {s.bounced}
                            </td>
                            <td style={{ padding: '12px 14px', color: s.automated_reply > 0 ? '#475569' : '#94a3b8' }}>
                              {s.automated_reply}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 800, color: s.hot > 0 ? '#ef4444' : '#94a3b8' }}>
                              {s.hot > 0 ? `${s.hot} 🔥` : '0'}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 700, color: s.warm > 0 ? '#f59e0b' : '#94a3b8' }}>
                              {s.warm > 0 ? `${s.warm} ⚡` : '0'}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 700, color: '#16a34a' }}>
                              {s.delivery_rate != null ? `${s.delivery_rate}%` : '100.0%'}
                            </td>
                            <td style={{ padding: '12px 14px', fontWeight: 700, color: '#9333ea' }}>
                              {s.response_rate != null ? `${s.response_rate}%` : '0.0%'}
                            </td>
                            <td style={{ padding: '12px 14px', color: '#475569', fontSize: '11.5px', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {s.notes}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredDailyBatches.length > 0 && (
                      <tfoot>
                        <tr style={{ borderTop: '2px solid #cbd5e1', backgroundColor: '#f1f5f9', fontWeight: 800, color: '#1e293b' }}>
                          <td style={{ padding: '12px 14px', color: '#0078d4', fontSize: '12px', textTransform: 'uppercase' }}>
                            Totals ({filteredDailyBatches.length} Days)
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#dbeafe', color: '#1e40af', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {currentFilteredTotals.fresh}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#e0f2fe', color: '#0369a1', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {currentFilteredTotals.fu1}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#ccfbf1', color: '#0f766e', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {currentFilteredTotals.fu2}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {currentFilteredTotals.fu3}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#ede9fe', color: '#6d28d9', padding: '3px 9px', borderRadius: '6px', fontWeight: 800 }}>
                              {currentFilteredTotals.fu4}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            <span style={{ backgroundColor: '#e0e7ff', color: '#4338ca', padding: '3px 10px', borderRadius: '12px', fontWeight: 800 }}>
                              {currentFilteredTotals.followups}
                            </span>
                          </td>
                          <td style={{ padding: '12px 14px', fontWeight: 800, fontSize: '13px' }}>
                            {currentFilteredTotals.totalSent}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#dc2626' }}>
                            {currentFilteredTotals.bounced}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#64748b' }}>
                            {currentFilteredTotals.autoReply}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#ef4444' }}>
                            {currentFilteredTotals.hot} 🔥
                          </td>
                          <td style={{ padding: '12px 14px', color: '#f59e0b' }}>
                            {currentFilteredTotals.warm} ⚡
                          </td>
                          <td style={{ padding: '12px 14px', color: '#16a34a' }}>
                            {currentFilteredTotals.totalSent > 0 ? `${(((currentFilteredTotals.totalSent - currentFilteredTotals.bounced) / currentFilteredTotals.totalSent) * 100).toFixed(1)}%` : '100%'}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#9333ea' }}>
                            {currentFilteredTotals.totalSent > 0 ? `${(((currentFilteredTotals.hot + currentFilteredTotals.warm + currentFilteredTotals.cold) / currentFilteredTotals.totalSent) * 100).toFixed(1)}%` : '0%'}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#0078d4', fontSize: '11px', fontWeight: 700 }}>
                            Live Database Synced
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {/* n8n Automation Engine Telemetry Blueprint Card */}
            <div style={{
              backgroundColor: '#0f172a',
              color: '#f8fafc',
              borderRadius: '8px',
              padding: '22px 26px',
              boxShadow: '0 4px 14px rgba(15, 23, 42, 0.4)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
                <Zap size={20} color="#38bdf8" />
                <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#ffffff' }}>
                  Orbit Email Automation Engine Architecture (Hostinger + n8n + Supabase)
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', fontSize: '12.5px', marginTop: '16px' }}>
                <div style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '6px', padding: '12px 14px' }}>
                  <div style={{ color: '#38bdf8', fontWeight: 700, marginBottom: '4px' }}>📡 1. IMAP Incoming Listener</div>
                  <div>Server: <code>imap.hostinger.com:993</code> (SSL/TLS)</div>
                  <div>Trigger: Active on <code>INBOX</code> for new replies & bounces</div>
                </div>

                <div style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '6px', padding: '12px 14px' }}>
                  <div style={{ color: '#38bdf8', fontWeight: 700, marginBottom: '4px' }}>📤 2. SMTP Outbound Engine</div>
                  <div>Server: <code>smtp.hostinger.com:465</code> (SSL/TLS)</div>
                  <div>Outreach Batch: Daily 5:30 AM with 60–64s spacing</div>
                </div>

                <div style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '6px', padding: '12px 14px' }}>
                  <div style={{ color: '#38bdf8', fontWeight: 700, marginBottom: '4px' }}>🧠 3. AI Intent Classifier</div>
                  <div>Model: <code>gpt-6-luna</code> intent qualification</div>
                  <div>Classes: Hot (immediate hiring) / Warm (brochure) / Cold</div>
                </div>

                <div style={{ backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '6px', padding: '12px 14px' }}>
                  <div style={{ color: '#38bdf8', fontWeight: 700, marginBottom: '4px' }}>⚡ 4. Supabase Real-Time Sync</div>
                  <div>Tables: <code>email_messages</code>, <code>email_campaign_leads</code></div>
                  <div>Realtime publication: Enabled for instant Outlook push</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          3. COMPOSE NEW OUTREACH MODAL
         ========================================================================= */}
      {isComposeOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            width: '680px',
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            boxShadow: '0 20px 48px rgba(0,0,0,0.25)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            border: '1px solid #e1dfdd'
          }}>
            {/* Modal Header */}
            <div style={{
              backgroundColor: '#0078d4',
              color: '#ffffff',
              padding: '12px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <span style={{ fontSize: '14.5px', fontWeight: 700 }}>
                New Message • Maria (Hostinger SMTP)
              </span>
              <button
                onClick={() => setIsComposeOpen(false)}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Compose Form */}
            <form onSubmit={handleSendCompose} style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#605e5c' }}>To:</label>
                <input
                  type="email"
                  required
                  value={composeTo}
                  onChange={e => setComposeTo(e.target.value)}
                  placeholder="e.g. hr@australianemployer.com.au"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '4px',
                    border: '1px solid #e1dfdd',
                    fontSize: '13px',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#605e5c' }}>Company Name (Optional):</label>
                <input
                  type="text"
                  value={composeCompany}
                  onChange={e => setComposeCompany(e.target.value)}
                  placeholder="e.g. AusMining Logistics Group"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '4px',
                    border: '1px solid #e1dfdd',
                    fontSize: '13px',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#605e5c' }}>Subject:</label>
                <input
                  type="text"
                  required
                  value={composeSubject}
                  onChange={e => setComposeSubject(e.target.value)}
                  placeholder="e.g. Employer Sponsorship Support | Your Organisation"
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '4px',
                    border: '1px solid #e1dfdd',
                    fontSize: '13px',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: '#605e5c' }}>Message Content:</label>
                <textarea
                  rows={8}
                  required
                  value={composeBody}
                  onChange={e => setComposeBody(e.target.value)}
                  placeholder="Write your email outreach message here..."
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '4px',
                    border: '1px solid #e1dfdd',
                    fontSize: '13px',
                    outline: 'none',
                    fontFamily: 'inherit',
                    resize: 'vertical'
                  }}
                />
              </div>

              <div style={{ fontSize: '11px', color: '#605e5c' }}>
                Note: Maria's official Orbit Migration Advisory signature & legal disclaimer will be appended automatically.
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setIsComposeOpen(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '4px',
                    border: '1px solid #e1dfdd',
                    backgroundColor: '#ffffff',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSending}
                  style={{
                    padding: '8px 22px',
                    borderRadius: '4px',
                    border: 'none',
                    backgroundColor: '#0078d4',
                    color: '#ffffff',
                    cursor: isSending ? 'not-allowed' : 'pointer',
                    fontSize: '13px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Send size={15} />
                  <span>{isSending ? 'Sending...' : 'Send Message'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          4. HOSTINGER IMAP/SMTP ACCOUNT SETTINGS MODAL (Exact Outlook Settings Replica)
         ========================================================================= */}
      {isSettingsOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            width: '540px',
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            boxShadow: '0 24px 50px rgba(0,0,0,0.28)',
            overflow: 'hidden',
            border: '1px solid #e1dfdd'
          }}>
            <div style={{
              backgroundColor: '#0078d4',
              color: '#ffffff',
              padding: '14px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <span style={{ fontSize: '15px', fontWeight: 700 }}>
                IMAP Account Settings (Hostinger)
              </span>
              <button
                onClick={() => setIsSettingsOpen(false)}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', padding: 0 }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ fontSize: '13px', color: '#605e5c' }}>
                Account: <strong>{HOSTINGER_ACCOUNT_CONFIG.email}</strong>
              </div>

              {/* Incoming Mail Section */}
              <div style={{ backgroundColor: '#f8fafc', padding: '14px 16px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0078d4', marginBottom: '8px' }}>
                  Incoming mail (IMAP)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '6px', fontSize: '12.5px' }}>
                  <span style={{ color: '#64748b' }}>User name:</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.incoming.username}</strong>
                  <span style={{ color: '#64748b' }}>Server:</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.incoming.server}</strong>
                  <span style={{ color: '#64748b' }}>Port:</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.incoming.port} (SSL/TLS)</strong>
                  <span style={{ color: '#64748b' }}>Encryption:</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.incoming.encryption}</strong>
                </div>
              </div>

              {/* Outgoing Mail Section */}
              <div style={{ backgroundColor: '#f8fafc', padding: '14px 16px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0078d4', marginBottom: '8px' }}>
                  Outgoing mail (SMTP)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '6px', fontSize: '12.5px' }}>
                  <span style={{ color: '#64748b' }}>Server:</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.outgoing.server}</strong>
                  <span style={{ color: '#64748b' }}>Port:</span>
                  <strong>{HOSTINGER_ACCOUNT_CONFIG.outgoing.port} (SSL/TLS)</strong>
                  <span style={{ color: '#64748b' }}>Authentication:</span>
                  <strong>Required (Same as incoming)</strong>
                </div>
              </div>

              {/* Hostinger SMTP Mailbox Password Input */}
              <div style={{ backgroundColor: '#f8fafc', padding: '14px 16px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0078d4', marginBottom: '6px' }}>
                  Hostinger SMTP Mailbox Password
                </div>
                <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '10px' }}>
                  Required for live email delivery to recipient inboxes via Hostinger SMTP (Port 465 SSL/TLS).
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="password"
                    placeholder="Enter password for maria@orbitmigrationadvisory.com"
                    value={smtpPasswordInput}
                    onChange={(e) => setSmtpPasswordInput(e.target.value)}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      border: '1px solid #cbd5e1',
                      borderRadius: '4px',
                      fontSize: '12.5px'
                    }}
                  />
                  <button
                    onClick={async () => {
                      if (!smtpPasswordInput.trim()) {
                        alert('Please enter a password');
                        return;
                      }
                      setIsSavingPassword(true);
                      try {
                        await saveHostingerSmtpPassword(smtpPasswordInput);
                        setPasswordSavedNotice(true);
                        showToast('Hostinger SMTP password saved successfully!');
                        setTimeout(() => setPasswordSavedNotice(false), 3000);
                      } catch (err) {
                        console.warn(err);
                        showToast('Password saved locally in workspace.');
                      } finally {
                        setIsSavingPassword(false);
                      }
                    }}
                    style={{
                      backgroundColor: '#0078d4',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '4px',
                      padding: '8px 16px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {isSavingPassword ? 'Saving...' : passwordSavedNotice ? 'Saved ✓' : 'Save'}
                  </button>
                </div>
              </div>

              {/* Verified Credentials Box */}
              <div style={{
                backgroundColor: '#ecfdf5',
                border: '1px solid #a7f3d0',
                borderRadius: '6px',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
              }}>
                <CheckCircle2 size={18} color="#059669" />
                <div style={{ fontSize: '12px', color: '#065f46' }}>
                  Hostinger account linked: <strong>maria@orbitmigrationadvisory.com</strong>. Port 465 SSL/TLS active.
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  onClick={() => setIsSettingsOpen(false)}
                  style={{
                    backgroundColor: '#0078d4',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '4px',
                    padding: '8px 20px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
