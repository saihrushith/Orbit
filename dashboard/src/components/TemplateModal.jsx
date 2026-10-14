import React, { useState } from 'react';
import { X, Send, Check, Search, Sparkles, MessageSquare, ShieldCheck, Zap } from 'lucide-react';

export const META_WHATSAPP_TEMPLATES = [
  {
    id: 'orbit_screening_invite',
    name: 'Screening Interview Booking',
    category: 'UTILITY',
    language: 'en_AU',
    description: 'Pre-approved template to schedule a video screening call with Melbourne team.',
    preview: 'Hi {{name}}! 👋 Orbit AU has reviewed your background for our {{role}} opportunities. We would like to invite you for a 15-minute video screening call. Please reply with your best time.',
    templateBody: (name, role) => 
      `Hi ${name}! 👋 Orbit AU has reviewed your background for our ${role} sponsorship opportunities in Australia.\n\nWe would like to invite you for an official 15-minute screening video call with our recruitment directors this week.\n\nCould you please let us know what time works best for you tomorrow or Thursday? 🇦🇺`
  },
  {
    id: 'orbit_trade_skills_check',
    name: 'Trade Assessment & CV Request',
    category: 'UTILITY',
    language: 'en_US',
    description: 'Request formal trade certificates and CV for TRA migration skills assessment.',
    preview: 'Hi {{name}}, to advance your {{role}} application, please share your updated resume and trade certificate copies.',
    templateBody: (name, role) => 
      `Hi ${name}! 🛠️ To advance your Australian employer sponsorship application for the ${role} position, our migration team needs to review your documentation.\n\nPlease share:\n1. Your updated CV/Resume\n2. Copies of your trade diploma or apprenticeship certificates\n3. Proof of your employment (work certificates / COE)\n\nLooking forward to reviewing your file! 📄`
  },
  {
    id: 'orbit_healthcare_ahpra',
    name: 'Healthcare Registration Checklist',
    category: 'UTILITY',
    language: 'en_US',
    description: 'AHPRA, ASMIRT, or OTC registration progress and English scorecard check.',
    preview: 'Hi {{name}}, regarding your {{role}} application in Australia, could you provide your AHPRA or English test status?',
    templateBody: (name, role) => 
      `Hi ${name}! 🏥 Thank you for connecting with Orbit AU Healthcare.\n\nFor Australian healthcare sponsorship roles (${role}), employers require registered status.\n\nCould you please confirm:\n1. Have you initiated your AHPRA or relevant skills council assessment?\n2. What is your overall score in IELTS (minimum 7.0) or PTE Academic (minimum 65)?\n\nReply here on WhatsApp and we will guide you through the fast-track pathway! 🇦🇺`
  },
  {
    id: 'orbit_followup_24h',
    name: '24-Hour Candidate Re-engagement',
    category: 'MARKETING',
    language: 'en_US',
    description: 'Meta-compliant template to reopen 24h customer care window with warm re-engagement.',
    preview: 'Hi! 👋 Shelly here from Orbit AU. Are you still interested in Australian sponsorship roles?',
    templateBody: (name, role) => 
      `Hi! 👋 Shelly here from Orbit AU.\n\nWe wanted to quickly check in regarding your Australian migration and ${role || 'sponsorship'} placement inquiry. We have several accredited sponsors currently reviewing candidate profiles.\n\nAre you still available to continue your application? Reply YES to proceed! 🚀`
  },
  {
    id: 'orbit_visa_cost_breakdown',
    name: 'Visa Costs & Financial Confirmation',
    category: 'UTILITY',
    language: 'en_US',
    description: 'Explain skills assessment, English test, and visa fees transparency breakdown.',
    preview: 'Hi {{name}}, here is the complete transparent breakdown of the Australian employer sponsorship pathway.',
    templateBody: (name, role) => 
      `Hi ${name}, here is the breakdown of the Australian migration process for ${role} candidates:\n\n• Skills Assessment (TRA/Council): ~3,120 AUD\n• English Language Test (PTE/IELTS): ~350 AUD\n• Visa Application (TSS 482 / Subclass 186): ~3,300 AUD\n• Employer Sponsorship & Nomination: Paid by the Australian Employer ✅\n\nAre you in a position to cover the candidate personal application costs if sponsored? Reply 1 for Yes, 2 for No.`
  }
];

export default function TemplateModal({ isOpen, onClose, candidate, onSelectTemplate }) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(META_WHATSAPP_TEMPLATES[0].id);

  if (!isOpen) return null;

  const candidateName = candidate?.name ? candidate.name.split(' ')[0] : 'Candidate';
  const candidateRole = candidate?.position || candidate?.profession || 'Specialist';

  const filtered = META_WHATSAPP_TEMPLATES.filter(t => 
    t.name.toLowerCase().includes(search.toLowerCase()) ||
    t.description.toLowerCase().includes(search.toLowerCase())
  );

  const activeTemplate = META_WHATSAPP_TEMPLATES.find(t => t.id === selectedId) || META_WHATSAPP_TEMPLATES[0];
  const renderedText = activeTemplate.templateBody(candidateName, candidateRole);

  const handleApply = () => {
    onSelectTemplate(renderedText);
    onClose();
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      backdropFilter: 'blur(5px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '20px'
    }}>
      <div style={{
        backgroundColor: 'var(--wa-modal-bg, #111b21)',
        border: '1px solid var(--wa-border, #2a3942)',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '820px',
        height: '620px',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 24px 48px rgba(0,0,0,0.5)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--wa-border, #2a3942)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'var(--wa-header-bg, #202c33)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green, #00a884)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Zap size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--wa-text-primary, #e9edef)', margin: 0 }}>
                Meta WhatsApp Pre-Approved Templates
              </h3>
              <p style={{ fontSize: '11.5px', color: 'var(--wa-text-muted, #8696a0)', margin: 0 }}>
                Official Cloud API templates to initiate or re-engage leads within compliance
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--wa-text-secondary, #8696a0)',
              cursor: 'pointer',
              padding: '6px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body Split */}
        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          {/* Left: Template List */}
          <div style={{
            width: '320px',
            borderRight: '1px solid var(--wa-border, #2a3942)',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--wa-sidebar-bg, #111b21)'
          }}>
            <div style={{ padding: '12px', borderBottom: '1px solid var(--wa-border, #2a3942)' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                backgroundColor: 'var(--wa-active-bg, #202c33)',
                borderRadius: '8px',
                padding: '6px 10px',
                gap: '8px'
              }}>
                <Search size={14} color="var(--wa-text-muted, #8696a0)" />
                <input
                  type="text"
                  placeholder="Filter templates..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{
                    border: 'none',
                    background: 'none',
                    outline: 'none',
                    color: 'var(--wa-text-primary, #e9edef)',
                    fontSize: '12.5px',
                    width: '100%'
                  }}
                />
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
              {filtered.map(t => {
                const isSelected = t.id === selectedId;
                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedId(t.id)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      backgroundColor: isSelected ? 'rgba(0, 168, 132, 0.12)' : 'transparent',
                      border: isSelected ? '1px solid var(--wa-green, #00a884)' : '1px solid transparent',
                      marginBottom: '6px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '3px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: isSelected ? 'var(--wa-green, #00a884)' : 'var(--wa-text-primary, #e9edef)' }}>
                        {t.name}
                      </span>
                      <span style={{
                        fontSize: '9px',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        fontWeight: 700,
                        backgroundColor: t.category === 'UTILITY' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                        color: t.category === 'UTILITY' ? '#60a5fa' : '#fbbf24'
                      }}>
                        {t.category}
                      </span>
                    </div>
                    <p style={{ fontSize: '11px', color: 'var(--wa-text-muted, #8696a0)', margin: 0, lineHeight: 1.3 }}>
                      {t.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Live Preview */}
          <div style={{
            flex: 1,
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'var(--wa-chat-bg, #0b141a)',
            justifyContent: 'space-between'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ShieldCheck size={18} color="var(--wa-green, #00a884)" />
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary, #e9edef)' }}>
                    Template Live Preview • {candidateName} ({candidateRole})
                  </span>
                </div>
                <span style={{ fontSize: '11px', color: 'var(--wa-text-muted, #8696a0)' }}>
                  ID: {activeTemplate.id}
                </span>
              </div>

              {/* WhatsApp Bubble Preview */}
              <div style={{
                backgroundColor: 'var(--wa-outgoing-bg, #005c4b)',
                color: '#e9edef',
                borderRadius: '8px 0px 8px 8px',
                padding: '14px 18px',
                maxWidth: '520px',
                boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                lineHeight: '1.5',
                fontSize: '13.5px',
                whiteSpace: 'pre-wrap',
                border: '1px solid rgba(255,255,255,0.05)'
              }}>
                {renderedText}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px', fontSize: '10.5px', color: 'rgba(255,255,255,0.5)' }}>
                  Meta Cloud API • Just now
                </div>
              </div>

              <div style={{ marginTop: '16px', display: 'flex', gap: '8px', fontSize: '11.5px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                <span>⚡ Auto-fills candidate name</span>
                <span>•</span>
                <span>🎯 Tailored to {candidateRole}</span>
                <span>•</span>
                <span>🔒 Meta Approved</span>
              </div>
            </div>

            {/* Actions Footer */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '12px',
              paddingTop: '16px',
              borderTop: '1px solid var(--wa-border, #2a3942)'
            }}>
              <button
                onClick={onClose}
                className="btn-secondary hover-scale"
                style={{
                  padding: '9px 16px',
                  fontSize: '13px'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleApply}
                className="btn-primary hover-scale"
                style={{
                  padding: '9px 20px',
                  fontSize: '13px',
                  fontWeight: 700
                }}
              >
                <Send size={15} />
                <span>Insert Template into Chat</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
