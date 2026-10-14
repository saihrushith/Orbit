import React, { useState } from 'react';
import { 
  X, 
  Zap, 
  Clock, 
  Send, 
  Edit3, 
  Check, 
  AlertCircle, 
  Flame, 
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { getGhostingStatus } from '../lib/aiCopilot';

export default function AntiGhostingModal({
  isOpen,
  onClose,
  conversation,
  onInsertMessage,
  onSendMessageDirect
}) {
  const [selectedCadenceIndex, setSelectedCadenceIndex] = useState(0);
  const [sentSuccess, setSentSuccess] = useState(false);

  if (!isOpen || !conversation) return null;

  const ghostStatus = getGhostingStatus(conversation);
  const cadences = ghostStatus.cadences;

  const handleSelectAndInsert = (cadence) => {
    if (onInsertMessage) {
      onInsertMessage(cadence.text);
    }
    onClose();
  };

  const handleDirectSend = (cadence) => {
    if (onSendMessageDirect) {
      onSendMessageDirect(cadence.text);
      setSentSuccess(true);
      setTimeout(() => {
        setSentSuccess(false);
        onClose();
      }, 1200);
    }
  };

  const currentCadence = cadences[selectedCadenceIndex] || cadences[0];

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      padding: '20px'
    }}>
      <div style={{
        backgroundColor: 'var(--wa-modal-bg, #111b21)',
        border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.12))',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '680px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.6)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '18px 24px',
          borderBottom: '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, transparent 100%)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'rgba(245, 158, 11, 0.15)',
              color: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px'
            }}>
              ⚡
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                  Anti-Ghosting Smart Nudge
                </h3>
                <span style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(245, 158, 11, 0.2)',
                  color: '#fbbf24',
                  padding: '2px 8px',
                  borderRadius: '10px',
                  border: '1px solid rgba(245, 158, 11, 0.3)'
                }}>
                  Cadence Engine
                </span>
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Re-engage stalled candidate with psychologically proven 3-step sequences
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="btn-icon"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--wa-text-secondary, #8696a0)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Candidate Silence Telemetry Bar */}
        <div style={{
          padding: '12px 24px',
          backgroundColor: 'rgba(245, 158, 11, 0.06)',
          borderBottom: '1px solid var(--wa-border, rgba(255, 255, 255, 0.08))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary, #ffffff)' }}>
              👤 {conversation.name || conversation.phone}
            </span>
            <span style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary, #8696a0)' }}>
              • {conversation.position || conversation.profession || 'Applicant'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              fontWeight: 700,
              color: ghostStatus.hoursSilent >= 48 ? '#ef4444' : '#f59e0b',
              backgroundColor: ghostStatus.hoursSilent >= 48 ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)',
              padding: '3px 10px',
              borderRadius: '12px'
            }}>
              <Clock size={12} />
              <span>Silent for {ghostStatus.hoursSilent > 0 ? `${ghostStatus.hoursSilent} hours` : '12+ hours'}</span>
            </span>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{
          padding: '20px 24px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          {/* Step Selector Tabs */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px'
          }}>
            {cadences.map((c, idx) => {
              const isSelected = selectedCadenceIndex === idx;
              return (
                <button
                  key={c.step}
                  onClick={() => setSelectedCadenceIndex(idx)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: isSelected ? `2px solid ${c.badgeColor}` : '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
                    backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.05)' : 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'all 0.15s ease',
                    position: 'relative'
                  }}
                >
                  {c.recommended && (
                    <span style={{
                      position: 'absolute',
                      top: '-7px',
                      right: '8px',
                      fontSize: '9px',
                      fontWeight: 800,
                      backgroundColor: c.badgeColor,
                      color: '#ffffff',
                      padding: '1px 6px',
                      borderRadius: '8px',
                      textTransform: 'uppercase'
                    }}>
                      Recommended
                    </span>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '15px' }}>{c.icon}</span>
                    <span style={{
                      fontSize: '12.5px',
                      fontWeight: 700,
                      color: isSelected ? c.badgeColor : 'var(--wa-text-primary, #ffffff)'
                    }}>
                      Step {c.step}
                    </span>
                  </div>
                  <div style={{
                    fontSize: '11px',
                    color: 'var(--wa-text-secondary, #8696a0)',
                    lineHeight: 1.3
                  }}>
                    {c.urgency}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Cadence Full Card */}
          <div style={{
            backgroundColor: 'var(--card-bg, rgba(255, 255, 255, 0.03))',
            border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.12))',
            borderRadius: '12px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px' }}>{currentCadence.icon}</span>
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                  {currentCadence.title}
                </span>
              </div>
              <span style={{
                fontSize: '10.5px',
                fontWeight: 600,
                color: currentCadence.badgeColor,
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                padding: '2px 8px',
                borderRadius: '6px'
              }}>
                {currentCadence.urgency}
              </span>
            </div>

            {/* Message Box */}
            <div style={{
              backgroundColor: 'var(--wa-chat-bg, #0b141a)',
              border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
              borderRadius: '8px',
              padding: '14px',
              fontSize: '13.5px',
              lineHeight: 1.6,
              color: 'var(--wa-text-primary, #e9edef)',
              whiteSpace: 'pre-wrap',
              fontFamily: 'inherit'
            }}>
              {currentCadence.text}
            </div>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11.5px',
              color: 'var(--wa-text-secondary, #8696a0)'
            }}>
              <Sparkles size={13} color="#f59e0b" />
              <span>Personalized with candidate name, branch profile, and relocation details.</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div style={{
          padding: '16px 24px',
          borderTop: '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'var(--wa-header-bg, #202c33)'
        }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.15))',
              backgroundColor: 'transparent',
              color: 'var(--wa-text-secondary, #8696a0)',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={() => handleSelectAndInsert(currentCadence)}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.2))',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: 'var(--wa-text-primary, #ffffff)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Edit3 size={15} />
              <span>Preview in Chat Input</span>
            </button>

            <button
              onClick={() => handleDirectSend(currentCadence)}
              disabled={sentSuccess}
              style={{
                padding: '8px 20px',
                borderRadius: '8px',
                border: 'none',
                background: sentSuccess 
                  ? '#10b981' 
                  : 'linear-gradient(135deg, #00a884, #008f6f)',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 700,
                cursor: sentSuccess ? 'default' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 4px 12px rgba(0, 168, 132, 0.3)'
              }}
            >
              {sentSuccess ? <Check size={16} /> : <Send size={15} />}
              <span>{sentSuccess ? 'Sent on WhatsApp!' : '⚡ Send Now on WhatsApp'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
