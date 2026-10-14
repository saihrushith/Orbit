import React, { useState, useMemo } from 'react';
import { 
  X, 
  Calendar, 
  Clock, 
  Video, 
  Phone, 
  Globe, 
  Check, 
  Send, 
  Sparkles, 
  Link as LinkIcon,
  ShieldCheck,
  Building2
} from 'lucide-react';
import { generateDualTimezoneSlots, getCandidateCountryInfo } from '../lib/aiCopilot';

export default function ScreeningBookingModal({
  isOpen,
  onClose,
  conversation,
  onConfirmBooking,
  recruiterName = 'Orbit Recruitment Team'
}) {
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(0);
  const [platform, setPlatform] = useState('google_meet'); // 'google_meet' | 'whatsapp_video' | 'phone'
  const [customLink, setCustomLink] = useState('https://meet.google.com/orb-rec-aus');
  const [recruiter, setRecruiter] = useState(recruiterName);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);

  const countryInfo = useMemo(() => {
    return conversation 
      ? getCandidateCountryInfo(conversation.phone, conversation.current_country)
      : null;
  }, [conversation]);

  const dualSlots = useMemo(() => {
    return conversation ? generateDualTimezoneSlots(conversation) : { slots: [] };
  }, [conversation]);

  if (!isOpen || !conversation) return null;

  const currentSlot = dualSlots.slots[selectedSlotIndex] || dualSlots.slots[0];
  const candidateName = conversation.name ? conversation.name.split(' ')[0] : 'there';
  const role = conversation.position || conversation.profession || 'candidate';

  const platformDetails = {
    google_meet: { name: 'Google Meet', link: customLink || 'https://meet.google.com/orb-rec-aus', icon: '💻' },
    whatsapp_video: { name: 'WhatsApp Video Call', link: `WhatsApp: ${conversation.phone}`, icon: '📱' },
    phone: { name: 'Direct Australian Phone Call', link: '+61 3 9000 0000', icon: '📞' }
  };

  const activePlatform = platformDetails[platform];

  // Auto-formatted WhatsApp confirmation message
  const generatedMessage = `📅 *Australian Career Screening Scheduled!* 🇦🇺

Hi ${candidateName},
Your 15-minute preliminary screening call for the ${role} position has been scheduled with ${recruiter}:

⏰ *Melbourne HQ Time:* ${currentSlot?.melbFull || 'Scheduled Time'}
🌍 *Your Local Time:* ${currentSlot?.candFull || 'Scheduled Time'}
💻 *Platform:* ${activePlatform.name}
🔗 *Access:* ${activePlatform.link}

Please reply with "CONFIRMED" so we can register your slot on our recruitment roster. We look forward to speaking with you! ✈️`;

  const handleBooking = async () => {
    setIsSubmitting(true);
    try {
      if (onConfirmBooking) {
        await onConfirmBooking({
          screeningDate: currentSlot?.melbFull || 'Scheduled',
          melbourneTime: currentSlot?.melbTime,
          candidateTime: currentSlot?.candTime,
          platform: activePlatform.name,
          meetingLink: activePlatform.link,
          confirmationMessage: generatedMessage,
          recruiter
        });
      }
      setBookingSuccess(true);
      setTimeout(() => {
        setBookingSuccess(false);
        onClose();
      }, 1400);
    } catch (err) {
      console.error('Screening booking error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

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
        maxWidth: '720px',
        maxHeight: '92vh',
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
          background: 'linear-gradient(180deg, rgba(0, 168, 132, 0.08) 0%, transparent 100%)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green, #00a884)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px'
            }}>
              📅
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                  1-Click Dual-Timezone Interview Booking
                </h3>
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(0, 168, 132, 0.2)',
                  color: 'var(--wa-green, #00a884)',
                  padding: '2px 8px',
                  borderRadius: '10px'
                }}>
                  Melbourne HQ vs {countryInfo?.name || 'Local'}
                </span>
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Calculate candidate local time instantly and dispatch WhatsApp interview confirmations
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

        {/* Live Dual Time Clocks Banner */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          borderBottom: '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
          backgroundColor: 'rgba(255, 255, 255, 0.02)'
        }}>
          {/* Melbourne HQ Clock */}
          <div style={{
            padding: '12px 20px',
            borderRight: '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
            display: 'flex',
            alignItems: 'center',
            gap: '12px'
          }}>
            <span style={{ fontSize: '24px' }}>🇦🇺</span>
            <div>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 700 }}>
                Melbourne HQ Time (AEST)
              </div>
              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                {countryInfo?.melbourneTimeStr || 'Current Time'}
              </div>
            </div>
          </div>

          {/* Candidate Local Clock */}
          <div style={{
            padding: '12px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px'
          }}>
            <span style={{ fontSize: '24px' }}>{countryInfo?.flag || '🌍'}</span>
            <div>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 700 }}>
                {countryInfo?.name || 'Candidate'} Local Time
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                  {countryInfo?.candidateTimeStr || 'Current Time'}
                </span>
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: '6px',
                  backgroundColor: countryInfo?.hoursStatus?.bg || 'transparent',
                  color: countryInfo?.hoursStatus?.color || 'inherit'
                }}>
                  {countryInfo?.hoursStatus?.label || 'Active'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{
          padding: '20px 24px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '18px'
        }}>
          {/* Slot Selection */}
          <div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '10px'
            }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                Recommended Interview Windows (Auto-Calculated)
              </span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Select an optimal time for both timezones
              </span>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '10px'
            }}>
              {dualSlots.slots.map((slot, idx) => {
                const isSelected = selectedSlotIndex === idx;
                return (
                  <button
                    key={slot.id}
                    onClick={() => setSelectedSlotIndex(idx)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid var(--wa-green, #00a884)' : '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
                      backgroundColor: isSelected ? 'rgba(0, 168, 132, 0.08)' : 'rgba(255, 255, 255, 0.02)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: isSelected ? 'var(--wa-green, #00a884)' : 'var(--wa-text-primary, #ffffff)' }}>
                        {slot.period}
                      </span>
                      <span style={{
                        fontSize: '9.5px',
                        fontWeight: 700,
                        padding: '1px 5px',
                        borderRadius: '4px',
                        backgroundColor: slot.isWakingHours ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        color: slot.isWakingHours ? '#10b981' : '#ef4444'
                      }}>
                        {slot.safetyBadge}
                      </span>
                    </div>

                    <div style={{ fontSize: '11.5px', color: 'var(--wa-text-primary, #ffffff)', marginBottom: '3px' }}>
                      🇦🇺 <strong>{slot.melbDate}</strong> • {slot.melbTime} (Melb)
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                      {slot.candidateFlag} <strong>{slot.candDate}</strong> • {slot.candTime} ({slot.candidateCountryName})
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Meeting Platform & Host Details */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1.2fr 1fr',
            gap: '14px'
          }}>
            {/* Platform Selector */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-secondary, #8696a0)', marginBottom: '6px' }}>
                Meeting Platform
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setPlatform('google_meet')}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: '8px',
                    border: platform === 'google_meet' ? '2px solid var(--wa-green, #00a884)' : '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
                    backgroundColor: platform === 'google_meet' ? 'rgba(0, 168, 132, 0.1)' : 'transparent',
                    color: 'var(--wa-text-primary, #ffffff)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  💻 Google Meet
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform('whatsapp_video')}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: '8px',
                    border: platform === 'whatsapp_video' ? '2px solid var(--wa-green, #00a884)' : '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
                    backgroundColor: platform === 'whatsapp_video' ? 'rgba(0, 168, 132, 0.1)' : 'transparent',
                    color: 'var(--wa-text-primary, #ffffff)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  📱 WA Video
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform('phone')}
                  style={{
                    flex: 1,
                    padding: '8px',
                    borderRadius: '8px',
                    border: platform === 'phone' ? '2px solid var(--wa-green, #00a884)' : '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
                    backgroundColor: platform === 'phone' ? 'rgba(0, 168, 132, 0.1)' : 'transparent',
                    color: 'var(--wa-text-primary, #ffffff)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  📞 Phone Call
                </button>
              </div>
            </div>

            {/* Host Recruiter Name */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-secondary, #8696a0)', marginBottom: '6px' }}>
                Recruiter / Host
              </label>
              <input
                type="text"
                value={recruiter}
                onChange={(e) => setRecruiter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.15))',
                  backgroundColor: 'var(--input-bg, rgba(255, 255, 255, 0.05))',
                  color: 'var(--wa-text-primary, #ffffff)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              />
            </div>
          </div>

          {/* WhatsApp Confirmation Preview */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-secondary, #8696a0)', marginBottom: '6px' }}>
              WhatsApp Confirmation Message (Auto-Dispatched to Candidate)
            </label>
            <div style={{
              backgroundColor: 'var(--wa-chat-bg, #0b141a)',
              border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
              borderRadius: '8px',
              padding: '12px 14px',
              fontSize: '12.5px',
              lineHeight: 1.5,
              color: 'var(--wa-text-primary, #e9edef)',
              whiteSpace: 'pre-wrap',
              maxHeight: '140px',
              overflowY: 'auto'
            }}>
              {generatedMessage}
            </div>
          </div>
        </div>

        {/* Footer */}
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

          <button
            onClick={handleBooking}
            disabled={isSubmitting || bookingSuccess}
            style={{
              padding: '9px 22px',
              borderRadius: '8px',
              border: 'none',
              background: bookingSuccess 
                ? '#10b981' 
                : 'linear-gradient(135deg, #00a884, #008f6f)',
              color: '#ffffff',
              fontSize: '13.5px',
              fontWeight: 700,
              cursor: (isSubmitting || bookingSuccess) ? 'default' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 4px 14px rgba(0, 168, 132, 0.3)'
            }}
          >
            {bookingSuccess ? <Check size={16} /> : <Calendar size={16} />}
            <span>
              {bookingSuccess 
                ? 'Screening Confirmed & Sent!' 
                : isSubmitting 
                ? 'Confirming Slot...' 
                : 'Confirm & Send WhatsApp Invite'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
