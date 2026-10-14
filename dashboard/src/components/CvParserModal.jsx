import React, { useState } from 'react';
import { 
  X, 
  FileText, 
  Sparkles, 
  Check, 
  Upload, 
  CheckCircle2, 
  Briefcase, 
  Languages, 
  Award, 
  ShieldCheck, 
  ArrowRight,
  RefreshCw,
  Layers
} from 'lucide-react';
import { CV_SAMPLE_TEMPLATES, simulateCvExtraction } from '../lib/aiCopilot';

export default function CvParserModal({
  isOpen,
  onClose,
  conversation,
  onApplyExtractedData
}) {
  const [selectedTemplateId, setSelectedTemplateId] = useState('diesel_tech_scania');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [extractionResult, setExtractionResult] = useState(() => simulateCvExtraction('diesel_tech_scania'));
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  if (!isOpen || !conversation) return null;

  const handleRunExtraction = (templateId) => {
    setSelectedTemplateId(templateId);
    setIsExtracting(true);
    setExtractProgress(15);

    setTimeout(() => setExtractProgress(45), 300);
    setTimeout(() => setExtractProgress(80), 650);
    setTimeout(() => {
      setExtractProgress(100);
      setExtractionResult(simulateCvExtraction(templateId));
      setIsExtracting(false);
    }, 950);
  };

  const handleApply = () => {
    if (!extractionResult?.data) return;
    if (onApplyExtractedData) {
      onApplyExtractedData(extractionResult.data);
    }
    setAppliedSuccess(true);
    setTimeout(() => {
      setAppliedSuccess(false);
      onClose();
    }, 1200);
  };

  const extracted = extractionResult?.data || {};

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
      zIndex: 1050,
      padding: '20px'
    }}>
      <div style={{
        backgroundColor: 'var(--wa-modal-bg, #111b21)',
        border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.12))',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '780px',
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
          background: 'linear-gradient(180deg, rgba(168, 85, 247, 0.08) 0%, transparent 100%)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'rgba(168, 85, 247, 0.15)',
              color: '#c084fc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px'
            }}>
              📄
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                  Shelly Document AI • CV & Credential Parser
                </h3>
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(168, 85, 247, 0.2)',
                  color: '#c084fc',
                  padding: '2px 8px',
                  borderRadius: '10px'
                }}>
                  OCR + TRA/AHPRA Evaluator
                </span>
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '12.5px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Extract trade qualifications, verified experience, IELTS/PTE scores, and visa pathways directly into CRM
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

        {/* Modal Body */}
        <div style={{
          padding: '20px 24px',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: '18px'
        }}>
          {/* Preset CV Selection */}
          <div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '10px'
            }}>
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                Select Candidate Resume to Parse or Simulate:
              </span>
              <span style={{ fontSize: '11px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Target candidate: {conversation.name || conversation.phone}
              </span>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '10px'
            }}>
              {CV_SAMPLE_TEMPLATES.map((tmpl) => {
                const isSelected = selectedTemplateId === tmpl.id;
                return (
                  <button
                    key={tmpl.id}
                    onClick={() => handleRunExtraction(tmpl.id)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: isSelected ? '2px solid #a855f7' : '1px solid var(--wa-border, rgba(255, 255, 255, 0.1))',
                      backgroundColor: isSelected ? 'rgba(168, 85, 247, 0.1)' : 'rgba(255, 255, 255, 0.02)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '16px' }}>{tmpl.icon}</span>
                        <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                          {tmpl.title}
                        </span>
                      </div>
                      <span style={{
                        fontSize: '9.5px',
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: '4px',
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                        color: 'var(--wa-text-secondary, #8696a0)'
                      }}>
                        {tmpl.badge}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary, #8696a0)', lineHeight: 1.3 }}>
                      {tmpl.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Extraction Progress Bar (if running) */}
          {isExtracting && (
            <div style={{
              padding: '14px',
              backgroundColor: 'rgba(168, 85, 247, 0.08)',
              borderRadius: '10px',
              border: '1px solid rgba(168, 85, 247, 0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 600, color: '#c084fc' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <RefreshCw size={13} className="spin" />
                  <span>Scanning Document OCR, Trade Diplomas & English Certs...</span>
                </span>
                <span>{extractProgress}%</span>
              </div>
              <div style={{ width: '100%', height: '6px', backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ width: `${extractProgress}%`, height: '100%', backgroundColor: '#a855f7', transition: 'width 0.2s ease' }} />
              </div>
            </div>
          )}

          {/* Extracted Fields Summary Table */}
          {!isExtracting && (
            <div style={{
              backgroundColor: 'var(--card-bg, rgba(255, 255, 255, 0.03))',
              border: '1px solid var(--wa-border, rgba(255, 255, 255, 0.12))',
              borderRadius: '12px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={16} color="#a855f7" />
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)' }}>
                    Extracted Candidate Intelligence
                  </span>
                </div>
                <span style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(16, 185, 129, 0.15)',
                  color: '#10b981',
                  padding: '2px 8px',
                  borderRadius: '6px'
                }}>
                  ✅ Confidence: {extractionResult.confidence}
                </span>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '12px'
              }}>
                <div style={{ backgroundColor: 'rgba(0,0,0,0.2)', padding: '10px 12px', borderRadius: '8px' }}>
                  <div style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 600, textTransform: 'uppercase' }}>
                    Position / Trade
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)', marginTop: '2px' }}>
                    {extracted.position}
                  </div>
                </div>

                <div style={{ backgroundColor: 'rgba(0,0,0,0.2)', padding: '10px 12px', borderRadius: '8px' }}>
                  <div style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 600, textTransform: 'uppercase' }}>
                    Verified Experience
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary, #ffffff)', marginTop: '2px' }}>
                    {extracted.experience_years}
                  </div>
                </div>

                <div style={{ backgroundColor: 'rgba(0,0,0,0.2)', padding: '10px 12px', borderRadius: '8px', gridColumn: 'span 2' }}>
                  <div style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 600, textTransform: 'uppercase' }}>
                    Trade Qualification / Degree
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--wa-text-primary, #ffffff)', marginTop: '2px' }}>
                    {extracted.qualification}
                  </div>
                </div>

                <div style={{ backgroundColor: 'rgba(0,0,0,0.2)', padding: '10px 12px', borderRadius: '8px' }}>
                  <div style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 600, textTransform: 'uppercase' }}>
                    English Proficiency
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: '#38bdf8', marginTop: '2px' }}>
                    {extracted.english_test_type} • Overall: {extracted.english_scores?.overall || 'N/A'}
                  </div>
                </div>

                <div style={{ backgroundColor: 'rgba(0,0,0,0.2)', padding: '10px 12px', borderRadius: '8px' }}>
                  <div style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 600, textTransform: 'uppercase' }}>
                    Skills Assessment Status
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#34d399', marginTop: '2px' }}>
                    {extracted.registration_status}
                  </div>
                </div>

                <div style={{ backgroundColor: 'rgba(0,0,0,0.2)', padding: '10px 12px', borderRadius: '8px', gridColumn: 'span 2' }}>
                  <div style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary, #8696a0)', fontWeight: 600, textTransform: 'uppercase' }}>
                    Australian Visa Target
                  </div>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#f59e0b', marginTop: '2px' }}>
                    {extracted.current_visa} • Preferred Relocation: {extracted.relocation_preference}
                  </div>
                </div>
              </div>
            </div>
          )}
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
            onClick={handleApply}
            disabled={appliedSuccess || isExtracting}
            style={{
              padding: '9px 22px',
              borderRadius: '8px',
              border: 'none',
              background: appliedSuccess 
                ? '#10b981' 
                : 'linear-gradient(135deg, #a855f7, #9333ea)',
              color: '#ffffff',
              fontSize: '13.5px',
              fontWeight: 700,
              cursor: (appliedSuccess || isExtracting) ? 'default' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 4px 14px rgba(168, 85, 247, 0.35)'
            }}
          >
            {appliedSuccess ? <Check size={16} /> : <CheckCircle2 size={16} />}
            <span>
              {appliedSuccess 
                ? 'Applied to CRM & Synced!' 
                : 'Apply Extracted Data to Lead Profile'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
