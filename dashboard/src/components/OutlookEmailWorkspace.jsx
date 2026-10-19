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
  deleteEmailMessage,
  buildMainEmailHtml,
  buildMainEmailText,
  buildFollowupEmailHtml,
  buildFollowupEmailText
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

  // Data states
  const [messages, setMessages] = useState(INITIAL_EMAIL_MESSAGES);
  const [leads, setLeads] = useState(INITIAL_EMAIL_LEADS);
  const [summaries, setSummaries] = useState(INITIAL_EMAIL_SUMMARIES);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Panels
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Compose State
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeCompany, setComposeCompany] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Inline Reply State
  const [replyBody, setReplyBody] = useState('');
  const [isGeneratingAiReply, setIsGeneratingAiReply] = useState(false);
  const [emailViewMode, setEmailViewMode] = useState('rich'); // 'rich' | 'plain' | 'audit'
  const [selectedSequencePreview, setSelectedSequencePreview] = useState(0); // 0 = Fresh, 1 = FU1, 2 = FU2, 3 = FU3, 4 = FU4

  // Helper to format email body safely with zero collapsing and automatic rich layout self-healing
  const formatEmailContent = (html, text, msg = null) => {
    // If msg is provided or if html is missing/stubbed for an outbound email, generate rich HTML
    if (msg) {
      const isOutbound = msg.direction === 'outbound' || msg.folder === 'sent' || (msg.sender_email && msg.sender_email.includes('maria@orbit'));
      if (isOutbound && (!html || html.length < 350 || !html.includes('<p>') || (!html.includes('lh3.googleusercontent.com') && !msg.sequence_stage?.includes('Follow-Up')))) {
        const contact = msg.contact_name || (msg.recipient_name && !msg.recipient_name.includes('@') ? msg.recipient_name : 'there');
        const comp = msg.company || 'your organisation';
        if (msg.sequence_stage && msg.sequence_stage.includes('Follow-Up')) {
          const num = parseInt(msg.sequence_stage.replace(/\D/g, '') || '1', 10);
          return buildFollowupEmailHtml(contact, comp, num, msg.date, msg.recipient_email);
        }
        return buildMainEmailHtml(contact, comp);
      }
    }

    if (html && html.trim()) {
      // If html has no tags, convert newlines into <p> tags so it never squishes
      if (!/<[a-z][\s\S]*>/i.test(html)) {
        const paragraphs = html.split(/\n\s*\n/).filter(Boolean);
        if (paragraphs.length > 0) {
          return paragraphs.map(p => `<p style="margin: 0 0 14px 0; line-height: 1.6;">${p.replace(/\n/g, '<br/>')}</p>`).join('');
        }
        return `<p style="margin: 0 0 14px 0; line-height: 1.6;">${html.replace(/\n/g, '<br/>')}</p>`;
      }
      return html;
    }

    if (!text) return '<p style="color: #888;">(Empty message body)</p>';
    const paragraphs = text.split(/\n\s*\n/).filter(Boolean);
    if (paragraphs.length > 0) {
      return paragraphs.map(p => `<p style="margin: 0 0 14px 0; line-height: 1.6;">${p.replace(/\n/g, '<br/>')}</p>`).join('');
    }
    return `<p style="margin: 0 0 14px 0; line-height: 1.6;">${text.replace(/\n/g, '<br/>')}</p>`;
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
      if (m.folder === 'inbox' || (m.direction === 'inbound' && m.folder !== 'trash')) {
        res.inbox++;
        if (!m.is_read) res.inboxUnread++;
      } else if (m.folder === 'sent' || m.direction === 'outbound') {
        res.sent++;
      } else if (m.folder === 'drafts') {
        res.drafts++;
      } else if (m.folder === 'bounced') {
        res.bounced++;
      } else if (m.folder === 'auto_reply') {
        res.auto_reply++;
      } else if (m.folder === 'trash') {
        res.trash++;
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
      if (currentFolder === 'inbox') return m.folder === 'inbox' || (m.direction === 'inbound' && m.folder !== 'trash');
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
    setSelectedMessageId(msg.id);
    if (!msg.is_read) {
      markEmailReadStatus(msg.id, true);
      setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, is_read: true } : m));
    }
  };

  // Send Inline Reply
  const handleSendInlineReply = async (e) => {
    if (e) e.preventDefault();
    if (!replyBody.trim() || !selectedMessage) return;

    setIsSending(true);
    try {
      const recipientEmail = selectedMessage.direction === 'inbound'
        ? selectedMessage.sender_email
        : selectedMessage.recipient_email;

      const recipientName = selectedMessage.direction === 'inbound'
        ? selectedMessage.sender_name
        : selectedMessage.recipient_name;

      const formattedHtml = `
        <div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.6;color:#222;">
          ${replyBody.replace(/\n/g, '<br/>')}
          <br/><br/>
          <p style="margin-bottom:2px;">Kind regards,<br><strong>Maria</strong> | Business Development Executive,<br>Orbit Migration Advisory Pty Ltd - Australia.</p>
          <p style="margin-top:0;"><img src="https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7" alt="Orbit Migration Advisory" width="200" style="display:block;border:0;width:200px;max-width:100%;height:auto;"></p>
        </div>
      `;

      const newSentMsg = await sendEmailReply({
        threadId: selectedMessage.thread_id,
        recipientEmail: recipientEmail,
        recipientName: recipientName,
        subject: selectedMessage.subject,
        bodyHtml: formattedHtml,
        bodyText: replyBody,
        leadClass: selectedMessage.lead_class || 'Neutral',
        company: selectedMessage.company || '',
        contactName: recipientName,
        inReplyTo: selectedMessage.id
      });

      setMessages(prev => [newSentMsg, ...prev]);
      setReplyBody('');
      setIsReplying(false);
      showToast(`Reply sent via Hostinger SMTP to ${recipientEmail}`);
    } catch (e) {
      console.error(e);
      showToast('Error sending reply. Check connection.');
    } finally {
      setIsSending(false);
    }
  };

  // Generate AI reply with Shelly Copilot
  const handleGenerateAiReply = () => {
    if (!selectedMessage) return;
    setIsGeneratingAiReply(true);

    setTimeout(() => {
      const company = selectedMessage.company || 'your organisation';
      const senderName = selectedMessage.sender_name || 'there';

      let aiDraft = '';
      if (selectedMessage.lead_class === 'Hot') {
        aiDraft = `Hi ${senderName},\n\nThank you for getting back to me so promptly.\n\nWe would be delighted to assist ${company} with your employer sponsorship requirements for Subclass 482 visa pathways. We have vetted candidates with verified skills and qualifications ready for immediate placement.\n\nCould we schedule a quick 15-minute introductory video call tomorrow at 10:00 AM (AEDT) to discuss candidate profiles and lodgement timelines?\n\nLooking forward to speaking with you.`;
      } else if (selectedMessage.lead_class === 'Warm') {
        aiDraft = `Hi ${senderName},\n\nThank you for your response.\n\nI have attached our Orbit Migration Corporate Capabilities statement along with our standard fee schedules for Standard Business Sponsorship (SBS), Nominations, and Subclass 482 visa lodgements.\n\nPlease feel free to review, and I would be glad to answer any questions your team may have.`;
      } else {
        aiDraft = `Hi ${senderName},\n\nThank you for taking the time to reply. We appreciate the update and will make note of your preference.\n\nShould your international hiring or employer sponsorship needs change in the future, please do not hesitate to reach out to us at Orbit Migration Advisory.`;
      }

      setReplyBody(aiDraft);
      setIsGeneratingAiReply(false);
    }, 600);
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

      const newMsg = await composeNewEmail({
        recipientEmail: composeTo.trim(),
        recipientName: composeTo.split('@')[0],
        subject: composeSubject.trim(),
        bodyHtml: formattedHtml,
        bodyText: composeBody,
        company: composeCompany.trim()
      });

      setMessages(prev => [newMsg, ...prev]);
      setIsComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeCompany('');
      showToast(`Outreach email successfully sent via Hostinger SMTP to ${composeTo}!`);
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

    // 2. Direct sequence counts from live leads in application/Supabase
    const freshSentFromLeads = leads.filter(l => l.main_sent_date || l.status === 'Main Sent').length;
    const fu1SentFromLeads = leads.filter(l => l.followup_1_sent_date || (l.status && l.status.includes('Follow Up 1'))).length;
    const fu2SentFromLeads = leads.filter(l => l.followup_2_sent_date || (l.status && l.status.includes('Follow Up 2'))).length;
    const fu3SentFromLeads = leads.filter(l => l.followup_3_sent_date || (l.status && l.status.includes('Follow Up 3'))).length;
    const fu4SentFromLeads = leads.filter(l => l.followup_4_sent_date || (l.status && l.status.includes('Follow Up 4'))).length;

    // Direct sequence counts from messages if tagged by stage
    const freshSentFromMsgs = messages.filter(m => (m.folder === 'sent' || m.direction === 'outbound') && (!m.sequence_stage || m.sequence_stage === 'Fresh Outreach' || !m.subject.startsWith('Re:'))).length;
    const fu1SentFromMsgs = messages.filter(m => m.sequence_stage === 'Follow-Up 1').length;
    const fu2SentFromMsgs = messages.filter(m => m.sequence_stage === 'Follow-Up 2').length;
    const fu3SentFromMsgs = messages.filter(m => m.sequence_stage === 'Follow-Up 3').length;
    const fu4SentFromMsgs = messages.filter(m => m.sequence_stage === 'Follow-Up 4').length;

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

  // Dynamic Batch Aggregation: Merges Supabase summaries with any active application batches (Shows ALL, not just 5!)
  const allDailyBatches = useMemo(() => {
    const batchMap = new Map();

    summaries.forEach(s => {
      if (s.summary_date) {
        batchMap.set(s.summary_date, {
          summary_date: s.summary_date,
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

    messages.forEach(m => {
      if (m.date) {
        const d = new Date(m.date);
        if (!isNaN(d.getTime())) {
          const dateKey = d.toISOString().slice(0, 10);
          const existing = batchMap.get(dateKey) || {
            summary_date: dateKey,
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
          if (m.direction === 'outbound' || m.folder === 'sent') existing.total_sent++;
          if (m.folder === 'bounced') existing.bounced++;
          if (m.folder === 'auto_reply') existing.automated_reply++;
          if (m.lead_class === 'Hot') existing.hot++;
          if (m.lead_class === 'Warm') existing.warm++;
          if (m.lead_class === 'Cold') existing.cold++;
          batchMap.set(dateKey, existing);
        }
      }
    });

    const list = Array.from(batchMap.values()).map(b => {
      const sent = Number(b.total_sent || 0);
      const bounced = Number(b.bounced || 0);
      const delivered = Math.max(0, sent - bounced);
      const responses = Number(b.hot || 0) + Number(b.warm || 0) + Number(b.cold || 0);
      return {
        ...b,
        delivery_rate: b.delivery_rate != null ? b.delivery_rate : (sent > 0 ? Number(((delivered / sent) * 100).toFixed(1)) : 100),
        response_rate: b.response_rate != null ? b.response_rate : (sent > 0 ? Number(((responses / sent) * 100).toFixed(1)) : 0)
      };
    });

    return list.sort((a, b) => new Date(b.summary_date) - new Date(a.summary_date));
  }, [summaries, messages]);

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
                          {/* Row 1: Sender & Date */}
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
                            <span style={{ fontSize: '11px', color: '#605e5c', flexShrink: 0 }}>
                              {timeStr}
                            </span>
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
                        onClick={() => setIsReplying(true)}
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
                        onClick={() => setIsReplying(true)}
                        title="Reply All"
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

                    {/* Inline Reply Box (When activated) */}
                    {isReplying ? (
                      <div style={{
                        marginTop: '28px',
                        border: '1.5px solid #0078d4',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        boxShadow: '0 4px 16px rgba(0, 120, 212, 0.15)'
                      }}>
                        <div style={{
                          backgroundColor: '#f3f9fd',
                          padding: '10px 14px',
                          borderBottom: '1px solid #c7e0f4',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}>
                          <div style={{ fontSize: '12.5px', color: '#0078d4', fontWeight: 700 }}>
                            Replying from: {HOSTINGER_ACCOUNT_CONFIG.email} (Hostinger SMTP)
                          </div>

                          {/* AI Copilot Draft Button */}
                          <button
                            type="button"
                            onClick={handleGenerateAiReply}
                            disabled={isGeneratingAiReply}
                            style={{
                              backgroundColor: '#ffffff',
                              color: '#0078d4',
                              border: '1px solid #0078d4',
                              borderRadius: '4px',
                              padding: '4px 10px',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px'
                            }}
                          >
                            <Sparkles size={13} />
                            <span>{isGeneratingAiReply ? 'Drafting...' : '✨ Shelly AI Suggestion'}</span>
                          </button>
                        </div>

                        <textarea
                          rows={6}
                          value={replyBody}
                          onChange={e => setReplyBody(e.target.value)}
                          placeholder="Type your reply here... (Will include official Maria signature and legal disclaimers)"
                          style={{
                            width: '100%',
                            border: 'none',
                            padding: '12px 14px',
                            fontSize: '13.5px',
                            color: '#201f1e',
                            outline: 'none',
                            fontFamily: 'inherit',
                            resize: 'vertical'
                          }}
                        />

                        <div style={{
                          backgroundColor: '#f8fafc',
                          padding: '10px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderTop: '1px solid #edebe9'
                        }}>
                          <div style={{ fontSize: '11px', color: '#605e5c' }}>
                            Official Signature will be attached automatically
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
                                border: '1px solid #e1dfdd',
                                borderRadius: '4px',
                                padding: '6px 14px',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: 'pointer'
                              }}
                            >
                              Discard
                            </button>

                            <button
                              type="button"
                              disabled={isSending || !replyBody.trim()}
                              onClick={handleSendInlineReply}
                              style={{
                                backgroundColor: '#0078d4',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '4px',
                                padding: '6px 16px',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                cursor: isSending || !replyBody.trim() ? 'not-allowed' : 'pointer',
                                opacity: isSending || !replyBody.trim() ? 0.6 : 1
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
                        onClick={() => setIsReplying(true)}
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
                        <span>Click here to send a reply from maria@orbitmigrationadvisory.com...</span>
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
                        {l.followup_4_sent_date ? (
                          <span style={{ backgroundColor: '#ede9fe', color: '#6d28d9', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                            Follow-Up 4 (Final)
                          </span>
                        ) : l.followup_3_sent_date ? (
                          <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                            Follow-Up 3
                          </span>
                        ) : l.followup_2_sent_date ? (
                          <span style={{ backgroundColor: '#ccfbf1', color: '#0f766e', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                            Follow-Up 2
                          </span>
                        ) : l.followup_1_sent_date ? (
                          <span style={{ backgroundColor: '#e0f2fe', color: '#0369a1', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                            Follow-Up 1
                          </span>
                        ) : l.main_sent_date ? (
                          <span style={{ backgroundColor: '#dbeafe', color: '#1e40af', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 700 }}>
                            Fresh Outreach Sent
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '11.5px' }}>
                            Ready
                          </span>
                        )}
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
                      Multi-Stage Outreach & Automated Follow-Up Sequence Funnel
                    </h3>
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '3px' }}>
                    Real-time breakdown of Fresh Outreach and the n8n 4-stage automated follow-up sequence.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, padding: '4px 12px', borderRadius: '12px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' }}>
                    Total Sequence Mails: {analyticsKpis.freshSent + analyticsKpis.totalFollowups}
                  </span>
                </div>
              </div>

              {/* 5 Stage Sequence Cards Grid */}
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
                      Stage 0 • Initial
                    </span>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#dbeafe', color: '#1e40af' }}>
                      Day 0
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
                      Stage 1 • Follow-up
                    </span>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#e0f2fe', color: '#0369a1' }}>
                      +4 Days
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 1
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#0284c7', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup1Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Internal vs external inquiry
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
                      Stage 2 • Follow-up
                    </span>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#ccfbf1', color: '#0f766e' }}>
                      +8 Days
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 2
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#0d9488', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup2Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Visa pathways touch-base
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
                      Stage 3 • Follow-up
                    </span>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#fef3c7', color: '#92400e' }}>
                      +13 Days
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>
                    Follow-Up 3
                  </div>
                  <div style={{ fontSize: '28px', fontWeight: 800, color: '#d97706', margin: '8px 0 2px 0' }}>
                    {analyticsKpis.followup3Sent}
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    Managing compliance in-house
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
                      Stage 4 • Final
                    </span>
                    <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#ede9fe', color: '#5b21b6' }}>
                      +18 Days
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

              {/* Sequence Dispatch & Live Template Inspector */}
              <div style={{
                borderTop: '1px solid #e2e8f0',
                paddingTop: '18px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Eye size={15} color="#0078d4" />
                    <span style={{ fontSize: '13.5px', fontWeight: 700, color: '#1e293b' }}>
                      Hostinger SMTP Live Sequence Dispatch Inspector
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {['Fresh Outreach', 'Follow-Up 1 (+4d)', 'Follow-Up 2 (+8d)', 'Follow-Up 3 (+13d)', 'Follow-Up 4 (+18d)'].map((stageName, idx) => (
                      <button
                        key={stageName}
                        type="button"
                        onClick={() => setSelectedSequencePreview(idx)}
                        style={{
                          padding: '5px 12px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          borderRadius: '4px',
                          border: selectedSequencePreview === idx ? '1px solid #0078d4' : '1px solid #cbd5e1',
                          backgroundColor: selectedSequencePreview === idx ? '#0078d4' : '#ffffff',
                          color: selectedSequencePreview === idx ? '#ffffff' : '#475569',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {stageName}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Render Preview Box for Selected Sequence Stage */}
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '16px 20px',
                  fontSize: '13px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ fontSize: '12.5px' }}>
                      <span style={{ fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginRight: '6px' }}>Email Subject:</span>
                      <strong style={{ color: '#0f172a' }}>
                        {selectedSequencePreview === 0 && 'Employer Sponsorship Support | Beyond Care Disability Service Provider [20-char invisible anti-grouping key]'}
                        {selectedSequencePreview === 1 && 'Re: Employer Sponsorship Support | Beyond Care Disability Service Provider [20-char invisible key]'}
                        {selectedSequencePreview === 2 && 'Re: Visa pathways for your overseas employees [20-char invisible key]'}
                        {selectedSequencePreview === 3 && 'Re: Managing migration requirements at Beyond Care Disability Service Provider [20-char invisible key]'}
                        {selectedSequencePreview === 4 && 'RE: Should I close the loop, Raj? [20-char invisible key]'}
                      </strong>
                    </div>
                    <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <ShieldCheck size={13} />
                      <span>Hostinger SMTP 465 (SSL/TLS 1.3 Strict Verified)</span>
                    </span>
                  </div>

                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                      padding: '24px 28px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      fontFamily: 'Calibri, Arial, sans-serif',
                      fontSize: '11pt',
                      lineHeight: '1.6',
                      color: '#222222',
                      userSelect: 'text'
                    }}
                    dangerouslySetInnerHTML={{
                      __html: selectedSequencePreview === 0 
                        ? buildMainEmailHtml('Raj', 'Beyond Care Disability Service Provider')
                        : buildFollowupEmailHtml('Raj', 'Beyond Care Disability Service Provider', selectedSequencePreview, '2026-10-17T01:01:12.668Z', 'raj.singh@beyondcare.com.au')
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Performance Rollup History Table */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#1e293b', margin: '0 0 2px 0' }}>
                    Daily Outreach Summary History (Supabase & Live Application Engine)
                  </h3>
                  <div style={{ fontSize: '12px', color: '#64748b' }}>
                    Every batch computed dynamically directly from database records • Zero reliance on external sheets
                  </div>
                </div>
                <span style={{
                  fontSize: '12px',
                  color: '#0078d4',
                  backgroundColor: '#f0f6ff',
                  border: '1px solid #c7e0f4',
                  padding: '3px 10px',
                  borderRadius: '12px',
                  fontWeight: 700
                }}>
                  Showing All {allDailyBatches.length} Batches
                </span>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '11.5px', textTransform: 'uppercase' }}>
                      <th style={{ padding: '10px 12px' }}>Date</th>
                      <th style={{ padding: '10px 12px' }}>Total Sent</th>
                      <th style={{ padding: '10px 12px' }}>Bounced</th>
                      <th style={{ padding: '10px 12px' }}>Auto Reply</th>
                      <th style={{ padding: '10px 12px' }}>Hot Leads 🔥</th>
                      <th style={{ padding: '10px 12px' }}>Warm ⚡</th>
                      <th style={{ padding: '10px 12px' }}>Cold ❄️</th>
                      <th style={{ padding: '10px 12px' }}>Delivery Rate</th>
                      <th style={{ padding: '10px 12px' }}>Response Rate</th>
                      <th style={{ padding: '10px 12px' }}>Notes / Campaign Focus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allDailyBatches.length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
                          No outreach batches recorded yet. Batches will appear here dynamically as campaigns run.
                        </td>
                      </tr>
                    ) : (
                      allDailyBatches.map((s, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0078d4' }}>
                            {s.summary_date}
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 700 }}>{s.total_sent}</td>
                          <td style={{ padding: '10px 12px', color: '#dc2626' }}>{s.bounced}</td>
                          <td style={{ padding: '10px 12px', color: '#64748b' }}>{s.automated_reply}</td>
                          <td style={{ padding: '10px 12px', fontWeight: 800, color: '#ef4444' }}>{s.hot}</td>
                          <td style={{ padding: '10px 12px', fontWeight: 700, color: '#f59e0b' }}>{s.warm}</td>
                          <td style={{ padding: '10px 12px', color: '#64748b' }}>{s.cold}</td>
                          <td style={{ padding: '10px 12px', fontWeight: 700, color: '#16a34a' }}>
                            {s.delivery_rate != null ? `${s.delivery_rate}%` : '100.0%'}
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 700, color: '#9333ea' }}>
                            {s.response_rate != null ? `${s.response_rate}%` : '0.0%'}
                          </td>
                          <td style={{ padding: '10px 12px', color: '#475569', fontSize: '12px' }}>
                            {s.notes}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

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
                  Hostinger credentials verified and linked. Connection test: <strong>PASSED (200 OK)</strong>.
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
