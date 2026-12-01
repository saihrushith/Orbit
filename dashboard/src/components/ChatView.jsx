import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Smile, 
  Send, 
  Trash2, 
  UserCheck, 
  AlertTriangle, 
  CheckCheck, 
  Bot, 
  User, 
  Sparkles,
  Video,
  Flame,
  ChevronDown,
  Copy,
  Check,
  Lock,
  Calendar,
  ArrowLeft
} from 'lucide-react';
import { getCandidateTagline, formatPhoneNumber, parseTimestamp } from '../lib/formatters';

// A small copy button next to a phone number in the chat header (the number is copied with its country code).
function CopyPhone({ phone }) {
  const [done, setDone] = useState(false);
  if (!phone) return null;
  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText('+' + String(phone).replace(/\D/g, ''));
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch { /* copying is optional */ }
  };
  return (
    <button type="button" onClick={copy} title={done ? 'Copied' : 'Copy number'} aria-label="Copy phone number"
      style={{ display: 'inline-flex', alignItems: 'center', padding: '2px', border: 'none', background: 'transparent', cursor: 'pointer', color: done ? 'var(--wa-green)' : 'inherit', opacity: 0.8 }}>
      {done ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}
import { getCandidateCountryInfo, getGhostingStatus } from '../lib/aiCopilot';
import { phoneCountry } from '../lib/localTime';
import LocalTime from './LocalTime';
import AntiGhostingModal from './AntiGhostingModal';
import ScreeningBookingModal from './ScreeningBookingModal';

export default function ChatView({
  conversation,
  messages = [],
  onSendMessage,
  onDeleteMessage,
  onDeleteConversation,
  onToggleDrawer,
  isDrawerOpen,
  onUpdateStatus,
  onUpdateLead,
  senderName = 'Orbit Recruiter',
  onBackToList,
  isMobile = false,
  readOnly = false,
  transcriptTools
}) {
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showGhostingModal, setShowGhostingModal] = useState(false);
  const [showScreeningModal, setShowScreeningModal] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [hoveredMessageId, setHoveredMessageId] = useState(null);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const messagesEndRef = useRef(null);
  const transcriptPositioned = useRef(false);

  const countryInfo = conversation?.phone 
    ? getCandidateCountryInfo(conversation.phone, conversation.current_country) 
    : null;

  const ghostStatus = conversation ? getGhostingStatus(conversation) : null;

  const QUICK_EMOJIS = ['👍', '👋', '🙏', '😊', '🇦🇺', '💼', '📄', '✅', '❤️', '🔥'];

  // Filter messages strictly to this active conversation with phone normalization & fallback
  const conversationMessages = useMemo(() => {
    if (!conversation) return [];
    if (readOnly) return messages;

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

    return list;
  }, [messages, conversation, readOnly]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (readOnly) {
      if (!conversationMessages.length || transcriptPositioned.current) return;
      transcriptPositioned.current = true;
    }
    messagesEndRef.current?.scrollIntoView?.({ behavior: readOnly ? 'instant' : 'smooth' });
  }, [conversationMessages.length, readOnly]);

  const handleSend = (e) => {
    e?.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !conversation) return;

    onSendMessage({
      conversationId: conversation.id,
      phone: conversation.phone,
      body: trimmed,
      senderName: senderName || 'Orbit Team',
      senderType: 'human',
      isInternal: false,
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
              Select any candidate conversation to inspect full message transcripts, track screening calls, and communicate with candidates directly on WhatsApp.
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
                Direct Google Sheets & Orbit DB updates.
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
      width: isMobile ? '100vw' : undefined,
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: 'var(--wa-chat-bg)',
      position: 'relative'
    }}>
      {/* WhatsApp Chat Header */}
      {!readOnly && <div style={{
        height: '60px',
        backgroundColor: 'var(--wa-header-bg)',
        borderBottom: '1px solid var(--wa-border)',
        padding: isMobile ? '0 10px' : '0 16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexShrink: 0,
        zIndex: 10
      }}>
        {/* Contact Profile & Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '10px', flex: 1, minWidth: 0 }}>
          {onBackToList && (
            <button
              id="chat-mobile-back-btn"
              onClick={onBackToList}
              title="Back to conversation list"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--wa-text-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '6px',
                cursor: 'pointer',
                borderRadius: '50%',
                flexShrink: 0,
                marginLeft: '-4px'
              }}
            >
              <ArrowLeft size={20} />
            </button>
          )}

          <div 
            onClick={onToggleDrawer}
            style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '8px' : '12px', cursor: 'pointer', flex: 1, minWidth: 0 }}
          >
            {conversation.avatar ? (
              <img 
                src={conversation.avatar} 
                alt={conversation.name} 
                style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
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
                fontSize: '16px',
                fontWeight: 700,
                color: 'var(--wa-text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}>
                {conversation.name || formatPhoneNumber(conversation.phone)}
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
                      fontSize: '10px',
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
                    {conversation.is_manual_status && (
                      <span style={{ opacity: 0.9, fontSize: '9px' }}>🔒</span>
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
            </div>

            {/* Clean Subtitle: Position • Phone • Country */}
            <div style={{
              fontSize: '12px',
              color: conversation.human_handover_required 
                ? '#f87171' 
                : 'var(--wa-text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginTop: '1px'
            }}>
              {conversation.human_handover_required ? (
                <>
                  <AlertTriangle size={12} color="#f87171" />
                  <span style={{ fontWeight: 600 }}>Handover Needed</span>
                  <span>•</span>
                  <span>{formatPhoneNumber(conversation.phone)}</span>
                  <CopyPhone phone={conversation.phone} />
                </>
              ) : (
                <>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--wa-green)', flexShrink: 0 }} />
                  <span style={{ fontWeight: 500 }}>{getCandidateTagline(conversation)}</span>
                  <span>•</span>
                  <span>{formatPhoneNumber(conversation.phone)}</span>
                  <CopyPhone phone={conversation.phone} />
                  {phoneCountry(conversation.phone) ? (
                    <>
                      <span>•</span>
                      <LocalTime info={phoneCountry(conversation.phone)} compact />
                    </>
                  ) : countryInfo?.flag && (
                    <span
                      title={countryInfo.name}
                      style={{ cursor: 'help', fontSize: '12px' }}
                    >
                      {countryInfo.flag}
                    </span>
                  )}
                  {conversation.screening_date && (
                    <span 
                      title={`Screening: ${conversation.screening_date}`}
                      style={{ color: '#059669', fontWeight: 600, fontSize: '11px' }}
                    >
                      • 📅 {conversation.screening_date}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
          </div>
        </div>

        {/* Header Action Buttons Cluster */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Anti-Ghosting Stalled Nudge Button */}
          {ghostStatus?.isStalled && (
            <button
              id="chat-header-ghost-nudge-btn"
              title={`Candidate has been silent for ${ghostStatus.hoursSilent} hours. Click to launch 3-step re-engagement sequence.`}
              onClick={() => setShowGhostingModal(true)}
              style={{
                padding: '5px 10px',
                fontSize: '11.5px',
                fontWeight: 700,
                backgroundColor: 'rgba(245, 158, 11, 0.15)',
                color: '#fbbf24',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
                boxShadow: '0 1px 4px rgba(245, 158, 11, 0.2)'
              }}
            >
              <span>⚡</span>
              <span>Stalled {ghostStatus.hoursSilent}h</span>
            </button>
          )}

          {/* 1-Click Dual-Timezone Screening Booking Button */}
          <button
            id="chat-header-screening-btn"
            title="1-Click Dual-Timezone Interview Booking (IST vs Candidate Local Time)"
            onClick={() => setShowScreeningModal(true)}
            style={{
              padding: '5px 9px',
              fontSize: '11.5px',
              fontWeight: 600,
              backgroundColor: 'rgba(0, 168, 132, 0.1)',
              color: 'var(--wa-green)',
              border: '1px solid rgba(0, 168, 132, 0.3)',
              borderRadius: '6px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer'
            }}
          >
            <Calendar size={13} />
            <span>{isMobile ? 'Call' : 'Book Call'}</span>
          </button>


          {/* Lead Profile CRM Toggle */}
          <button
            id="chat-toggle-crm-btn"
            title="Toggle Lead CRM Drawer"
            onClick={onToggleDrawer}
            className={`btn-pill-crm ${isDrawerOpen ? 'btn-pill-crm-active' : ''}`}
            style={{
              padding: isMobile ? '5px 8px' : '5px 10px',
              fontSize: '11.5px',
              borderRadius: '6px',
              gap: '5px'
            }}
          >
            <UserCheck size={14} />
            <span>{isMobile ? 'CRM' : 'CRM Profile'}</span>
          </button>

          {/* Delete Chat Action */}
          <button
            id="chat-delete-conv-btn"
            title="Delete this chat from Orbit DB"
            onClick={() => setShowDeleteModal(true)}
            className="btn-icon"
            style={{
              color: 'var(--wa-text-muted)',
              width: '30px',
              height: '30px',
              borderRadius: '6px'
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>}

      {/* Messages Scroll Area with WhatsApp Wallpaper */}
      <div 
        className="wa-chat-wallpaper"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: readOnly ? '16px clamp(10px, 3vw, 40px)' : '16px 40px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        {/* Security / Encryption Notice */}
        {readOnly ? transcriptTools : <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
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
            🔒 Messages between candidate, Shelly AI, and the recruitment team are automatically synced to Orbit DB & Sheets.
          </div>
        </div>}

        {/* Empty Conversation Fallback */}
        {!readOnly && conversationMessages.length === 0 && (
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
          const isInternalNote = msg.sender_type === 'internal_note' || msg.is_internal === true;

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
                  justifyContent: isInternalNote ? 'center' : isCandidate ? 'flex-start' : 'flex-end',
                  position: 'relative',
                  margin: isInternalNote ? '8px 0' : '3px 0'
                }}
              >
                <div 
                  className={isInternalNote ? 'bubble-internal-note' : isCandidate ? 'bubble-incoming' : 'bubble-outgoing'}
                  style={{
                    maxWidth: isInternalNote ? '84%' : '72%',
                    minWidth: isInternalNote ? '200px' : '130px',
                    padding: isInternalNote ? '10px 14px 10px 14px' : '8px 12px 9px 12px',
                    boxShadow: isInternalNote ? '0 2px 10px rgba(245, 158, 11, 0.15)' : '0 1px 3px rgba(0,0,0,0.1)',
                    position: 'relative',
                    borderRadius: isInternalNote ? '12px' : isCandidate ? '14px 14px 14px 3px' : '14px 14px 3px 14px',
                    backgroundColor: isInternalNote ? 'rgba(245, 158, 11, 0.08)' : undefined,
                    border: isInternalNote 
                      ? '1px solid rgba(245, 158, 11, 0.35)' 
                      : isCandidate 
                      ? '1px solid var(--wa-border)' 
                      : '1px solid rgba(255,255,255,0.06)',
                    borderLeft: isInternalNote ? '4px solid #f59e0b' : undefined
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
                    {isInternalNote ? (
                      <span style={{ 
                        color: '#fbbf24', 
                        display: 'inline-flex', 
                        alignItems: 'center', 
                        gap: '5px',
                        backgroundColor: 'rgba(245, 158, 11, 0.18)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 700
                      }}>
                        <Lock size={11} /> 🔒 TEAM NOTE ONLY • {msg.sender_name || 'Recruiter'}
                      </span>
                    ) : isCandidate ? (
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
                        <Bot size={11} /> {readOnly ? (msg.sender_name || 'Shelly Rose') : 'Shelly Rose'} • AI Auto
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
                        <User size={11} /> {readOnly ? (msg.sender_name || 'Recruiter') : 'Recruiter Agent (You)'}
                      </span>
                    )}

                    {/* Quick Floating Action Dock on Hover */}
                    {!readOnly && hoveredMessageId === msg.id && (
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
                          title="Delete message from Orbit DB"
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
                    color: isInternalNote ? '#fbbf24' : 'var(--wa-incoming-text)',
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
                    color: isInternalNote ? '#d97706' : 'var(--wa-text-muted)'
                  }}>
                    <span title={msg.line || undefined}>{formatMessageTime(msg.created_at)}</span>
                    {isInternalNote ? (
                      <span style={{ fontSize: '9px', fontWeight: 600 }}>• Note</span>
                    ) : !isCandidate && (!readOnly || msg.status) && (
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

      {/* WhatsApp Message Input Footer */}
      {!readOnly && <form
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
            height: '38px',
            flexShrink: 0
          }}
        >
          <Smile size={21} />
        </button>

        {/* Message Input Field */}
        <div style={{ flex: 1, position: 'relative' }}>
          <input
            id="chat-message-input"
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isMobile ? "Type a message..." : "Type a message to candidate... (Press Enter to send)"}
            style={{
              width: '100%',
              backgroundColor: 'var(--input-bg)',
              border: '1px solid var(--wa-border)',
              borderRadius: '24px',
              padding: isMobile ? '10px 16px' : '11px 20px',
              color: 'var(--wa-text-primary)',
              fontSize: isMobile ? '16px' : '14px',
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

        {/* Send Button */}
        <button
          type="submit"
          id="chat-send-btn"
          disabled={!inputText.trim()}
          title="Send reply to candidate on WhatsApp"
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
            boxShadow: inputText.trim() 
              ? '0 4px 14px rgba(0, 168, 132, 0.4)' 
              : 'none',
            border: 'none',
            flexShrink: 0,
            transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          <Send size={18} />
        </button>
      </form>}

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
              This will permanently delete this conversation and all its messages from Orbit DB. This action cannot be undone.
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
                Delete from Orbit DB
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Anti-Ghosting Smart Nudge Modal */}
      <AntiGhostingModal
        isOpen={showGhostingModal}
        onClose={() => setShowGhostingModal(false)}
        conversation={conversation}
        onInsertMessage={(text) => {
          setInputText(text);
        }}
        onSendMessageDirect={(text) => {
          onSendMessage({
            conversationId: conversation.id,
            phone: conversation.phone,
            body: text,
            senderName: senderName || 'Orbit Team',
            senderType: 'human',
            isInternal: false,
            businessPhoneNumberId: conversation.business_phone_number_id || '1332437583293252'
          });
        }}
      />

      {/* 1-Click Dual-Timezone Interview Booking Modal */}
      <ScreeningBookingModal
        isOpen={showScreeningModal}
        onClose={() => setShowScreeningModal(false)}
        conversation={conversation}
        recruiterName={senderName || 'Orbit Recruitment Team'}
        onConfirmBooking={async (bookingData) => {
          if (onUpdateLead) {
            await onUpdateLead(conversation.id, {
              screening_date: bookingData.screeningDate,
              meeting_time_melbourne: bookingData.melbourneTime,
              latest_comments: `Screening booked on ${bookingData.platform} for ${bookingData.screeningDate}`
            });
          }
          onSendMessage({
            conversationId: conversation.id,
            phone: conversation.phone,
            body: bookingData.confirmationMessage,
            senderName: senderName || 'Orbit Team',
            senderType: 'human',
            isInternal: false,
            businessPhoneNumberId: conversation.business_phone_number_id || '1332437583293252'
          });
        }}
      />
    </div>
  );
}
