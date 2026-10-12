import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Paperclip, 
  Smile, 
  Send, 
  Mic, 
  Trash2, 
  Search, 
  UserCheck, 
  AlertTriangle, 
  CheckCheck, 
  Clock, 
  Bot, 
  User, 
  Sparkles,
  Phone,
  Video,
  X,
  Flame,
  ChevronDown,
  Zap,
  Copy,
  Check
} from 'lucide-react';
import { getCandidateTagline, formatPhoneNumber, parseTimestamp } from '../lib/formatters';
import { getCandidateCountryInfo, generateSmartReplies } from '../lib/aiCopilot';
import TemplateModal from './TemplateModal';

export default function ChatView({
  conversation,
  messages = [],
  onSendMessage,
  onDeleteMessage,
  onDeleteConversation,
  onToggleDrawer,
  isDrawerOpen,
  onUpdateStatus
}) {
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [hoveredMessageId, setHoveredMessageId] = useState(null);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const messagesEndRef = useRef(null);

  const countryInfo = conversation?.phone 
    ? getCandidateCountryInfo(conversation.phone, conversation.current_country) 
    : null;

  const smartReplies = conversation 
    ? generateSmartReplies(conversation, conversation.last_message) 
    : [];

  const QUICK_EMOJIS = ['👍', '👋', '🙏', '😊', '🇦🇺', '💼', '📄', '✅', '❤️', '🔥'];

  // Filter messages strictly to this active conversation with phone normalization & fallback
  const conversationMessages = useMemo(() => {
    if (!conversation) return [];

    const cleanConvPhone = conversation.phone ? String(conversation.phone).replace(/\D/g, '') : '';

    let list = (messages || []).filter(msg => {
      if (!msg) return false;
      // Match by exact conversation ID
      if (msg.conversation_id && conversation.id && msg.conversation_id === conversation.id) {
        return true;
      }
      // Match by phone number if conversation ID is pending or differently keyed
      if (cleanConvPhone && msg.sender_phone) {
        const cleanMsgPhone = String(msg.sender_phone).replace(/\D/g, '');
        if (cleanMsgPhone && (cleanMsgPhone === cleanConvPhone || cleanConvPhone.endsWith(cleanMsgPhone) || cleanMsgPhone.endsWith(cleanConvPhone))) {
          return true;
        }
      }
      return false;
    });

    // Fallback 1: If main list empty, check if conversation object carries embedded messages array
    if (list.length === 0 && Array.isArray(conversation?.messages) && conversation.messages.length > 0) {
      list = conversation.messages;
    }

    // Fallback 2: If still empty but conversation has a last_message snippet, synthesize candidate message
    if (list.length === 0 && conversation?.last_message && String(conversation.last_message).trim()) {
      const rawText = String(conversation.last_message).trim();
      const isOutbound = rawText.startsWith('Agent:') || rawText.startsWith('Orbit:');
      list = [{
        id: `synth-${conversation.id || cleanConvPhone || Date.now()}`,
        conversation_id: conversation.id,
        sender_phone: conversation.phone,
        sender_type: isOutbound ? 'human' : 'candidate',
        sender_name: isOutbound ? 'Orbit Agent' : (conversation.name || 'Candidate'),
        body: rawText,
        status: 'delivered',
        created_at: conversation.last_message_at || conversation.created_at || new Date().toISOString()
      }];
    }

    return list;
  }, [messages, conversation]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversationMessages.length]);

  const handleSend = (e) => {
    e?.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !conversation) return;

    onSendMessage({
      conversationId: conversation.id,
      phone: conversation.phone,
      body: trimmed,
      senderName: 'Orbit Team',
      businessPhoneNumberId: conversation.business_phone_number_id || '1332437583293252'
    });

    setInputText('');
    setShowEmojiPicker(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const formatMessageTime = (isoString) => {
    if (!isoString) return '';
    try {
      const ts = parseTimestamp(isoString);
      if (!ts) return '';
      const d = new Date(ts);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      return '';
    }
  };

  const getMessageDateLabel = (isoString) => {
    if (!isoString) return 'Today';
    try {
      const ts = parseTimestamp(isoString);
      if (!ts) return 'Today';
      const date = new Date(ts);
      const now = new Date();
      if (date.toDateString() === now.toDateString()) return 'Today';
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
      return date.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch {
      return 'Today';
    }
  };

  if (!conversation) {
    return (
      <div style={{
        flex: 1,
        height: '100%',
        backgroundColor: 'var(--wa-chat-bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '40px 24px',
        textAlign: 'center',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {/* Subtle decorative glow */}
        <div style={{
          position: 'absolute',
          width: '520px',
          height: '520px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(0, 168, 132, 0.08) 0%, transparent 70%)',
          pointerEvents: 'none'
        }} />

        <div style={{
          position: 'relative',
          maxWidth: '560px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '22px'
        }}>
          {/* Glowing Animated Icon Badge */}
          <div style={{
            width: '84px',
            height: '84px',
            borderRadius: '26px',
            background: 'linear-gradient(135deg, rgba(0, 168, 132, 0.2), rgba(0, 168, 132, 0.05))',
            border: '1px solid rgba(0, 168, 132, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--wa-green)',
            boxShadow: '0 12px 32px rgba(0, 168, 132, 0.15)'
          }}>
            <Sparkles size={42} />
          </div>

          <div>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 12px',
              borderRadius: '20px',
              backgroundColor: 'rgba(0, 168, 132, 0.1)',
              border: '1px solid rgba(0, 168, 132, 0.25)',
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--wa-green)',
              textTransform: 'uppercase',
              letterSpacing: '0.8px',
              marginBottom: '10px'
            }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--wa-green)', boxShadow: '0 0 8px var(--wa-green)' }} />
              Live Recruitment Operations
            </div>
            <h2 style={{
              fontSize: '26px',
              fontWeight: 800,
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              color: 'var(--wa-text-primary)',
              margin: '0 0 8px 0',
              letterSpacing: '-0.4px'
            }}>
              Orbit AU Command Center
            </h2>
            <p style={{
              color: 'var(--wa-text-secondary)',
              fontSize: '14.5px',
              lineHeight: '1.6',
              margin: 0
            }}>
              Select any candidate conversation to inspect full message transcripts, track screening calls, or send WhatsApp Cloud API verified templates.
            </p>
          </div>

          {/* Feature Grid Highlights */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '12px',
            width: '100%',
            marginTop: '8px'
          }}>
            <div style={{
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--wa-border)',
              borderRadius: '12px',
              padding: '14px 12px',
              textAlign: 'left',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ fontSize: '18px', marginBottom: '6px' }}>🔥</div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)', marginBottom: '2px' }}>
                Strict Lead AI
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary)', lineHeight: 1.4 }}>
                Graded strictly: 5+ msgs or Melbourne call = Hot.
              </div>
            </div>

            <div style={{
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--wa-border)',
              borderRadius: '12px',
              padding: '14px 12px',
              textAlign: 'left',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ fontSize: '18px', marginBottom: '6px' }}>🇦🇺</div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)', marginBottom: '2px' }}>
                Melbourne Sync
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary)', lineHeight: 1.4 }}>
                Timezone awareness & screening scheduling.
              </div>
            </div>

            <div style={{
              backgroundColor: 'var(--card-bg)',
              border: '1px solid var(--wa-border)',
              borderRadius: '12px',
              padding: '14px 12px',
              textAlign: 'left',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ fontSize: '18px', marginBottom: '6px' }}>⚡</div>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary)', marginBottom: '2px' }}>
                Realtime ATS
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary)', lineHeight: 1.4 }}>
                Direct Google Sheets & Supabase updates.
              </div>
            </div>
          </div>

          {/* Bottom Security / Privacy Badge */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            fontSize: '12px',
            color: 'var(--wa-text-muted)',
            marginTop: '6px'
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              🔒 End-to-end encrypted
            </span>
            <span>•</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              ⚡ 0ms UI Latency
            </span>
            <span>•</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              🤖 Shelly AI Copilot
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      flex: 1,
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: 'var(--wa-chat-bg)',
      position: 'relative'
    }}>
      {/* WhatsApp Chat Header */}
      <div style={{
        height: '60px',
        backgroundColor: 'var(--wa-header-bg)',
        borderBottom: '1px solid var(--wa-border)',
        padding: '0 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0,
        zIndex: 10
      }}>
        {/* Contact Profile & Status */}
        <div 
          onClick={onToggleDrawer}
          style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer', flex: 1, minWidth: 0 }}
        >
          {conversation.avatar ? (
            <img 
              src={conversation.avatar} 
              alt={conversation.name} 
              style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover' }}
            />
          ) : (
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '50%',
              backgroundColor: 'var(--wa-active-bg)',
              color: 'var(--wa-text-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 600,
              fontSize: '15px'
            }}>
              {(conversation.name || conversation.phone || '#').charAt(0).toUpperCase()}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                fontSize: '15.5px',
                fontWeight: 600,
                color: 'var(--wa-text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}>
                {conversation.name || conversation.phone}
              </span>

              {conversation.lead_status && (
                <div style={{ position: 'relative' }}>
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onUpdateStatus) setShowStatusMenu(!showStatusMenu);
                    }}
                    title={`${conversation.lead_reason ? `${conversation.lead_reason} • ` : ''}Click to change or lock lead status`}
                    style={{
                      fontSize: '9.5px',
                      textTransform: 'uppercase',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: '5px',
                      backgroundColor: conversation.lead_status === 'hot' 
                        ? 'var(--lead-hot-bg)' 
                        : conversation.lead_status === 'warm' 
                        ? 'var(--lead-warm-bg)' 
                        : 'var(--lead-cold-bg)',
                      color: conversation.lead_status === 'hot' 
                        ? 'var(--lead-hot-text)' 
                        : conversation.lead_status === 'warm' 
                        ? 'var(--lead-warm-text)' 
                        : 'var(--lead-cold-text)',
                      border: `1px solid ${
                        conversation.lead_status === 'hot' 
                          ? 'var(--lead-hot-border)' 
                          : conversation.lead_status === 'warm' 
                          ? 'var(--lead-warm-border)' 
                          : 'var(--lead-cold-border)'
                      }`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      cursor: onUpdateStatus ? 'pointer' : 'default'
                    }}>
                    <span>{conversation.lead_status === 'hot' ? '🔥' : conversation.lead_status === 'warm' ? '☀️' : '❄️'} {conversation.lead_status}</span>
                    {conversation.is_manual_status ? (
                      <span style={{ opacity: 0.9, fontSize: '9px' }}>• 🔒 Locked</span>
                    ) : (
                      <span style={{ opacity: 0.85, fontSize: '9px' }}>
                        {conversation.lead_score ? `• ⚡ ${conversation.lead_score} pts` : `(${conversation.candidate_msg_count ?? 1} msgs)`}
                      </span>
                    )}
                    {onUpdateStatus && <ChevronDown size={11} style={{ opacity: 0.7 }} />}
                  </button>

                  {/* Quick Status Dropdown Menu */}
                  {showStatusMenu && onUpdateStatus && (
                    <div 
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        marginTop: '4px',
                        backgroundColor: 'var(--wa-modal-bg)',
                        border: '1px solid var(--wa-border)',
                        borderRadius: '8px',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                        padding: '4px',
                        zIndex: 50,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '2px',
                        minWidth: '150px'
                      }}
                    >
                      <button
                        onClick={() => {
                          onUpdateStatus(conversation.id, 'hot', true);
                          setShowStatusMenu(false);
                        }}
                        style={{
                          padding: '6px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: 600,
                          backgroundColor: conversation.lead_status === 'hot' ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
                          color: '#ef4444',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <span>🔥</span>
                        <span>Hot Lead (Lock)</span>
                      </button>

                      <button
                        onClick={() => {
                          onUpdateStatus(conversation.id, 'warm', true);
                          setShowStatusMenu(false);
                        }}
                        style={{
                          padding: '6px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: 600,
                          backgroundColor: conversation.lead_status === 'warm' ? 'rgba(234, 179, 8, 0.15)' : 'transparent',
                          color: '#eab308',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <span>☀️</span>
                        <span>Warm Lead (Lock)</span>
                      </button>

                      <button
                        onClick={() => {
                          onUpdateStatus(conversation.id, 'cold', true);
                          setShowStatusMenu(false);
                        }}
                        style={{
                          padding: '6px 10px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          fontWeight: 600,
                          backgroundColor: conversation.lead_status === 'cold' ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                          color: '#3b82f6',
                          border: 'none',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <span>❄️</span>
                        <span>Cold Lead (Lock)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Screening Call Tag if booked */}
              {conversation.screening_date && (
                <span 
                  title={`Screening Call Scheduled: ${conversation.screening_date}`}
                  style={{
                    fontSize: '10px',
                    padding: '2px 7px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(16, 185, 129, 0.15)',
                    color: '#059669',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    border: '1px solid rgba(16, 185, 129, 0.3)'
                  }}
                >
                  <span>📅</span>
                  <span>Screening: {conversation.screening_date}</span>
                </span>
              )}

              {/* Candidate Timezone Pill */}
              {countryInfo && (
                <span 
                  title={`Candidate Timezone: ${countryInfo.timeZone} (${countryInfo.name}) | Melbourne HQ: ${countryInfo.melbourneTimeStr}`}
                  style={{
                    fontSize: '10px',
                    padding: '2px 7px',
                    borderRadius: '10px',
                    backgroundColor: countryInfo.hoursStatus.bg,
                    color: countryInfo.hoursStatus.color,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <span>{countryInfo.flag}</span>
                  <span>{countryInfo.name}</span>
                  <span>•</span>
                  <span>{countryInfo.candidateTimeStr}</span>
                  <span style={{ fontSize: '9px', opacity: 0.85 }}>({countryInfo.hoursStatus.label})</span>
                </span>
              )}

              {/* WhatsApp Line Badge */}
              <span 
                title={`Triggered on WhatsApp Line: ${conversation.business_phone_number_id === '1326541553874195' ? '+61 424 035 081' : '+61 420 746 737'}`}
                style={{
                  fontSize: '9.5px',
                  backgroundColor: conversation.business_phone_number_id === '1326541553874195' ? 'rgba(168, 85, 247, 0.2)' : 'rgba(0, 168, 132, 0.2)',
                  color: conversation.business_phone_number_id === '1326541553874195' ? '#c084fc' : '#34d399',
                  border: `1px solid ${conversation.business_phone_number_id === '1326541553874195' ? 'rgba(168, 85, 247, 0.4)' : 'rgba(0, 168, 132, 0.4)'}`,
                  padding: '1px 6px',
                  borderRadius: '4px',
                  fontWeight: 600
                }}
              >
                Line: {conversation.business_phone_number_id === '1326541553874195' ? '+61 424 035 081' : '+61 420 746 737'}
              </span>
            </div>

            <span style={{
              fontSize: '12px',
              color: conversation.human_handover_required 
                ? '#f87171' 
                : 'var(--wa-text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              {conversation.human_handover_required ? (
                <>
                  <AlertTriangle size={12} color="#f87171" />
                  <span>Handover Needed • Candidate awaiting team response</span>
                </>
              ) : (
                <>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: 'var(--wa-green)' }} />
                  <span>{formatPhoneNumber(conversation.phone)} • {getCandidateTagline(conversation)}</span>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Header Action Buttons Cluster */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Templates Quick Action */}
          <button
            id="chat-header-templates-btn"
            title="Browse & send Meta WhatsApp approved templates"
            onClick={() => setShowTemplateModal(true)}
            className="btn-secondary"
            style={{
              padding: '6px 11px',
              fontSize: '12px'
            }}
          >
            <Zap size={14} color="var(--wa-green)" />
            <span>Templates</span>
          </button>

          {/* Lead Profile CRM Toggle */}
          <button
            id="chat-toggle-crm-btn"
            title="Toggle Lead Intelligence CRM Profile"
            onClick={onToggleDrawer}
            className={`btn-pill-crm ${isDrawerOpen ? 'btn-pill-crm-active' : ''}`}
          >
            <UserCheck size={15} />
            <span>Lead Profile & CRM</span>
          </button>

          {/* Delete Chat Action */}
          <button
            id="chat-delete-conv-btn"
            title="Delete this chat from Supabase"
            onClick={() => setShowDeleteModal(true)}
            className="btn-icon"
            style={{
              color: '#ef4444',
              width: '32px',
              height: '32px'
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      {/* Messages Scroll Area with WhatsApp Wallpaper */}
      <div 
        className="wa-chat-wallpaper"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px 40px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {/* Security / Encryption Notice */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
          <div style={{
            backgroundColor: 'var(--card-bg)',
            color: 'var(--wa-text-secondary)',
            fontSize: '11.5px',
            padding: '6px 16px',
            borderRadius: '8px',
            border: '1px solid var(--wa-border)',
            boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
            textAlign: 'center',
            maxWidth: '520px',
            lineHeight: '1.4'
          }}>
            🔒 Messages between candidate, Shelly AI, and the recruitment team are automatically synced to Supabase & Sheets.
          </div>
        </div>

        {/* Empty Conversation Fallback */}
        {conversationMessages.length === 0 && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '40px 20px',
            color: 'var(--wa-text-muted)',
            textAlign: 'center'
          }}>
            <p style={{ fontSize: '13.5px', fontWeight: 500, marginBottom: '6px' }}>No previous messages found</p>
            <p style={{ fontSize: '12px', maxWidth: '320px', lineHeight: 1.4 }}>
              Send a human message or qualification note below to reach out to this candidate on WhatsApp.
            </p>
          </div>
        )}

        {/* Messages List with Dynamic Date Dividers */}
        {conversationMessages.map((msg, idx) => {
          const isCandidate = msg.sender_type === 'candidate';
          const isAI = msg.sender_type === 'ai';
          const isHuman = msg.sender_type === 'human';

          const currentDateLabel = getMessageDateLabel(msg.created_at);
          const prevDateLabel = idx > 0 ? getMessageDateLabel(conversationMessages[idx - 1].created_at) : null;
          const showDateDivider = currentDateLabel !== prevDateLabel;

          return (
            <React.Fragment key={msg.id}>
              {showDateDivider && (
                <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0' }}>
                  <span style={{
                    backgroundColor: 'var(--wa-date-pill-bg)',
                    color: 'var(--wa-date-pill-text)',
                    fontSize: '12px',
                    padding: '4px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--wa-border)',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
                    fontWeight: 500
                  }}>
                    {currentDateLabel}
                  </span>
                </div>
              )}
              <div
                key={msg.id}
                id={`message-bubble-${msg.id}`}
                onMouseEnter={() => setHoveredMessageId(msg.id)}
                onMouseLeave={() => setHoveredMessageId(null)}
                style={{
                  display: 'flex',
                  justifyContent: isCandidate ? 'flex-start' : 'flex-end',
                  position: 'relative',
                  margin: '3px 0'
                }}
              >
                <div 
                  className={isCandidate ? 'bubble-incoming' : 'bubble-outgoing'}
                  style={{
                    maxWidth: '72%',
                    minWidth: '130px',
                    padding: '8px 12px 9px 12px',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                    position: 'relative',
                    borderRadius: isCandidate ? '14px 14px 14px 3px' : '14px 14px 3px 14px',
                    border: isCandidate ? '1px solid var(--wa-border)' : '1px solid rgba(255,255,255,0.06)'
                  }}
                >
                  {/* Sender Tag Header & Hover Floating Actions */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    marginBottom: '4px',
                    fontSize: '11px',
                    fontWeight: 600
                  }}>
                    {isCandidate ? (
                      <span style={{ color: '#53bdeb', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span>👤</span>
                        <span>{msg.sender_name || conversation.name || 'Candidate'}</span>
                      </span>
                    ) : isAI ? (
                      <span style={{ 
                        color: '#c084fc', 
                        display: 'inline-flex', 
                        alignItems: 'center', 
                        gap: '4px',
                        backgroundColor: 'rgba(168, 85, 247, 0.12)',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        fontSize: '10px'
                      }}>
                        <Bot size={11} /> Shelly Rose • AI Auto
                      </span>
                    ) : (
                      <span style={{ 
                        color: '#34d399', 
                        display: 'inline-flex', 
                        alignItems: 'center', 
                        gap: '4px',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        fontSize: '10px'
                      }}>
                        <User size={11} /> Recruiter Agent (You)
                      </span>
                    )}

                    {/* Quick Floating Action Dock on Hover */}
                    {hoveredMessageId === msg.id && (
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'var(--wa-modal-bg)',
                        border: '1px solid var(--wa-border)',
                        padding: '1px 4px',
                        borderRadius: '6px',
                        boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                      }}>
                        <button
                          id={`copy-msg-btn-${msg.id}`}
                          title="Copy message text"
                          onClick={() => {
                            navigator.clipboard?.writeText(msg.body || '');
                            setCopiedMsgId(msg.id);
                            setTimeout(() => setCopiedMsgId(null), 1500);
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: '2px',
                            color: copiedMsgId === msg.id ? '#10b981' : 'var(--wa-text-secondary)',
                            cursor: 'pointer',
                            borderRadius: '3px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '2px',
                            fontSize: '9.5px'
                          }}
                        >
                          {copiedMsgId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                          {copiedMsgId === msg.id && <span>Copied</span>}
                        </button>

                        <button
                          id={`delete-msg-btn-${msg.id}`}
                          title="Delete message from Supabase"
                          onClick={() => onDeleteMessage(msg.id, conversation.id)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: '2px',
                            color: 'var(--wa-text-muted)',
                            cursor: 'pointer',
                            borderRadius: '3px',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.color = '#ef4444'}
                          onMouseLeave={(e) => e.currentTarget.style.color = 'var(--wa-text-muted)'}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Message Body */}
                  <div style={{
                    fontSize: '14px',
                    lineHeight: '20px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    color: 'var(--wa-incoming-text)',
                    paddingRight: '64px',
                    letterSpacing: '0.1px'
                  }}>
                    {msg.body}
                  </div>

                  {/* Timestamp & Read ticks in bottom right corner */}
                  <div style={{
                    position: 'absolute',
                    bottom: '5px',
                    right: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '10.5px',
                    color: 'var(--wa-text-muted)'
                  }}>
                    <span>{formatMessageTime(msg.created_at)}</span>
                    {!isCandidate && (
                      msg.status === 'failed' ? (
                        <span title="Delivery failed on WhatsApp" style={{ color: '#ef4444', display: 'flex', alignItems: 'center' }}>
                          <AlertTriangle size={13} />
                        </span>
                      ) : (
                        <CheckCheck size={14} color="var(--wa-blue-ticks)" />
                      )
                    )}
                  </div>
                </div>
              </div>
          </React.Fragment>
        );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* AI Smart Replies Suggestions Bar */}
      {smartReplies.length > 0 && (
        <div style={{
          padding: '6px 16px',
          backgroundColor: 'var(--wa-header-bg)',
          borderTop: '1px solid var(--wa-border)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          overflowX: 'auto',
          flexShrink: 0
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            color: 'var(--wa-green)',
            fontSize: '11px',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            whiteSpace: 'nowrap'
          }}>
            <Sparkles size={13} />
            <span>AI Smart Reply:</span>
          </div>

          {smartReplies.map(reply => (
            <button
              key={reply.id}
              type="button"
              onClick={() => setInputText(reply.text)}
              title={reply.preview}
              style={{
                padding: '4px 10px',
                borderRadius: '14px',
                backgroundColor: 'var(--wa-active-bg)',
                color: 'var(--wa-text-primary)',
                border: '1px solid var(--wa-border)',
                fontSize: '11.5px',
                fontWeight: 500,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--wa-green)';
                e.currentTarget.style.color = 'var(--wa-green)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--wa-border)';
                e.currentTarget.style.color = 'var(--wa-text-primary)';
              }}
            >
              <span>{reply.tag}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            id="chat-meta-templates-chip-btn"
            title="Open Meta WhatsApp Cloud API Templates"
            style={{
              padding: '4px 10px',
              borderRadius: '14px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green)',
              border: '1px solid var(--wa-green)',
              fontSize: '11.5px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              marginLeft: 'auto'
            }}
          >
            <Zap size={13} />
            <span>⚡ Meta Templates</span>
          </button>
        </div>
      )}

      {/* Quick Emojis Drawer */}
      {showEmojiPicker && (
        <div style={{
          backgroundColor: 'var(--wa-header-bg)',
          borderTop: '1px solid var(--wa-border)',
          padding: '8px 16px',
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
          overflowX: 'auto'
        }}>
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                setInputText(prev => prev + emoji);
              }}
              style={{
                fontSize: '20px',
                cursor: 'pointer',
                transition: 'transform 0.1s ease',
                padding: '2px 4px'
              }}
              onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.25)'}
              onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
            >
              {emoji}
            </button>
          ))}
          <button 
            onClick={() => setShowEmojiPicker(false)}
            style={{ marginLeft: 'auto', color: 'var(--wa-text-secondary)', fontSize: '13px' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* WhatsApp Input Footer */}
      <form 
        onSubmit={handleSend}
        style={{
          height: '62px',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          alignItems: 'center',
          padding: '0 16px',
          gap: '10px',
          borderTop: '1px solid var(--wa-border)',
          flexShrink: 0
        }}
      >
        {/* Left Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          {/* Emoji Button */}
          <button
            type="button"
            id="chat-emoji-btn"
            title="Emojis"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className="btn-icon"
            style={{
              color: showEmojiPicker ? 'var(--wa-green)' : 'var(--wa-icon-default)',
              backgroundColor: showEmojiPicker ? 'var(--wa-green-light)' : 'transparent',
              width: '38px',
              height: '38px'
            }}
          >
            <Smile size={21} />
          </button>

          {/* Meta WhatsApp Templates Button */}
          <button
            type="button"
            id="chat-templates-btn"
            title="Browse & Send Meta WhatsApp Templates"
            onClick={() => setShowTemplateModal(true)}
            className="btn-icon"
            style={{
              color: 'var(--wa-green)',
              width: '38px',
              height: '38px'
            }}
          >
            <Zap size={20} />
          </button>

          {/* Attach Document Button */}
          <button
            type="button"
            id="chat-attachment-btn"
            title="Attach candidate document or CV"
            onClick={() => alert('Attachments can be sent via WhatsApp Cloud API webhook.')}
            className="btn-icon"
            style={{
              width: '38px',
              height: '38px'
            }}
          >
            <Paperclip size={20} />
          </button>
        </div>

        {/* Message Input Field */}
        <div style={{ flex: 1, position: 'relative' }}>
          <input
            id="chat-message-input"
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message as Human Agent... (Press Enter to send)"
            style={{
              width: '100%',
              backgroundColor: 'var(--input-bg)',
              border: '1px solid var(--wa-border)',
              borderRadius: '24px',
              padding: '11px 20px',
              color: 'var(--wa-text-primary)',
              fontSize: '14px',
              outline: 'none',
              boxShadow: 'var(--shadow-inner)',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
            onFocus={(e) => {
              e.target.style.borderColor = 'var(--wa-green)';
              e.target.style.boxShadow = '0 0 0 3px rgba(0, 168, 132, 0.15)';
            }}
            onBlur={(e) => {
              e.target.style.borderColor = 'var(--wa-border)';
              e.target.style.boxShadow = 'var(--shadow-inner)';
            }}
          />
        </div>

        {/* Send / Mic Button */}
        <button
          type="submit"
          id="chat-send-btn"
          disabled={!inputText.trim()}
          title={inputText.trim() ? "Send reply to candidate on WhatsApp" : "Voice message"}
          className="hover-scale"
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '50%',
            background: inputText.trim() 
              ? 'linear-gradient(135deg, #00a884, #008f6f)' 
              : 'transparent',
            color: inputText.trim() ? '#ffffff' : 'var(--wa-icon-default)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: inputText.trim() ? 'pointer' : 'default',
            boxShadow: inputText.trim() ? '0 4px 14px rgba(0, 168, 132, 0.4)' : 'none',
            border: 'none',
            flexShrink: 0,
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          {inputText.trim() ? <Send size={18} /> : <Mic size={20} />}
        </button>
      </form>

      {/* Delete Conversation Confirmation Modal */}
      {showDeleteModal && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.7)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 50
        }}>
          <div style={{
            backgroundColor: 'var(--wa-header-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '12px',
            padding: '24px',
            maxWidth: '400px',
            width: '90%',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--wa-text-primary)', margin: 0 }}>
              Delete chat with {conversation.name || conversation.phone}?
            </h3>
            <p style={{ fontSize: '13.5px', color: 'var(--wa-text-secondary)', lineHeight: '1.5', margin: 0 }}>
              This will permanently delete this conversation and all its messages from Supabase. This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button
                onClick={() => setShowDeleteModal(false)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--wa-active-bg)',
                  color: 'var(--wa-text-primary)',
                  fontSize: '13.5px',
                  fontWeight: 500
                }}
              >
                Cancel
              </button>
              <button
                id="confirm-delete-chat-btn"
                onClick={() => {
                  onDeleteConversation(conversation.id);
                  setShowDeleteModal(false);
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  backgroundColor: '#ef4444',
                  color: '#ffffff',
                  fontSize: '13.5px',
                  fontWeight: 600
                }}
              >
                Delete from Supabase
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Meta WhatsApp Templates Modal */}
      <TemplateModal
        isOpen={showTemplateModal}
        onClose={() => setShowTemplateModal(false)}
        candidate={conversation}
        onSelectTemplate={(text) => setInputText(text)}
      />
    </div>
  );
}
