import React from 'react';
import { FileText, X, ShieldAlert, Check } from 'lucide-react';

export default function TermsOfServiceModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(8, 14, 17, 0.85)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 220,
      padding: '20px',
      fontFamily: "'Plus Jakarta Sans', sans-serif"
    }}>
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1.5px solid var(--wa-border)',
        borderRadius: '20px',
        width: '780px',
        maxWidth: '100%',
        maxHeight: '88vh',
        boxShadow: 'var(--shadow-xl)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 28px',
          borderBottom: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(59, 130, 246, 0.15)',
              color: '#3b82f6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <FileText size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                Enterprise Terms of Service & Acceptable Use
              </h2>
              <span style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)' }}>
                Recruitment Automation, Meta WhatsApp API & User Obligations
              </span>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--wa-text-muted)',
              cursor: 'pointer',
              fontSize: '20px',
              padding: '4px'
            }}
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          fontSize: '13px',
          color: 'var(--wa-text-primary)',
          lineHeight: '1.6'
        }}>
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 6px 0', color: '#3b82f6' }}>
              1. Platform Purpose & License
            </h3>
            <p style={{ margin: 0 }}>
              The Orbit AU Command Center is licensed exclusively to authorized personnel of Orbit AU Recruitment Pty Ltd and accredited placement affiliates. Access is granted for candidate screening, skills evaluation, and employer matching in Australian shortage industries.
            </p>
          </div>

          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 6px 0' }}>
              2. Sales Team Account Registration & Admin Approval
            </h3>
            <p style={{ margin: 0 }}>
              All sales representatives must register with verified company credentials. Creating an account does not convey right of access until an Administrator grants explicit approval in the Command Center. Sharing accounts or bypassing role isolation is strictly prohibited.
            </p>
          </div>

          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 6px 0' }}>
              3. Meta WhatsApp Cloud API Guidelines
            </h3>
            <p style={{ margin: 0 }}>
              Users must adhere to Meta's Business Messaging Terms. Unsolicited bulk messaging, harassing candidates, or misrepresenting Australian visa qualification criteria constitutes an immediate breach resulting in account termination.
            </p>
          </div>

          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 6px 0' }}>
              4. Shelly AI Copilot Disclaimers
            </h3>
            <p style={{ margin: 0 }}>
              AI suggested replies and autonomous qualifying prompts are provided to assist recruitment advisors. Final employment recommendations and migration advice remain the sole legal responsibility of certified Australian Migration Agents (MARA).
            </p>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '16px 28px',
          borderTop: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexShrink: 0
        }}>
          <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
            Governed by the laws of Victoria, Australia
          </span>
          <button
            onClick={onClose}
            className="btn-primary"
            style={{ padding: '8px 20px', fontSize: '12.5px', fontWeight: 700 }}
          >
            Accept Terms
          </button>
        </div>
      </div>
    </div>
  );
}
