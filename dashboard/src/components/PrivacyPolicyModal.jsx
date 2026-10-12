import React from 'react';
import { ShieldCheck, X, Building2, Mail, Phone, Lock, FileText, Check } from 'lucide-react';

export default function PrivacyPolicyModal({ isOpen, onClose }) {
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
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <ShieldCheck size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                Privacy Policy & Compliance Framework
              </h2>
              <span style={{ fontSize: '11.5px', color: 'var(--wa-text-secondary)' }}>
                Australian Privacy Principles (Privacy Act 1988) & GDPR Compliance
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

        {/* Policy Body */}
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '24px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          fontSize: '13px',
          color: 'var(--wa-text-primary)',
          lineHeight: '1.6'
        }}>
          {/* Section 1: Entity & Contact */}
          <div style={{
            backgroundColor: 'var(--card-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '12px',
            padding: '16px 20px'
          }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 8px 0', color: 'var(--wa-green)' }}>
              1. Data Controller & Registered Entity
            </h3>
            <p style={{ margin: '0 0 10px 0' }}>
              This platform is operated by <strong>Orbit AU Recruitment Pty Ltd</strong> (ABN 48 623 891 405), an Australian private corporation licensed for international talent acquisition and clinical migration advisory.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
              <div>🏢 Level 18, 120 Collins Street, Melbourne VIC 3000</div>
              <div>📞 Phone: +61 3 9005 8820 / +61 424 035 081</div>
              <div>📧 Privacy Officer: privacy@orbit.com.au</div>
              <div>🛡️ Registration: Victoria Labour Hire Authority #VIC-84920</div>
            </div>
          </div>

          {/* Section 2: Data Collected */}
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 8px 0' }}>
              2. Candidate & Telemetry Data Collected
            </h3>
            <p style={{ margin: 0 }}>
              Under APP 3 (Collection of Solicited Personal Information), Orbit AU collects candidate full names, WhatsApp phone numbers, professional qualifications, skills assessments, English examination scores, and visa status solely for assessing eligibility for employer sponsorship in Australia.
            </p>
          </div>

          {/* Section 3: WhatsApp Cloud API & Encryption */}
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 8px 0' }}>
              3. WhatsApp Business Cloud API & Encryption Standards
            </h3>
            <p style={{ margin: 0 }}>
              All incoming and outbound communications utilize Meta's verified WhatsApp Cloud API endpoints with TLS 1.3 transit encryption. Database snapshots on Supabase are protected with AES-256 encryption-at-rest and Row-Level Security (RLS) policies isolating Branch 1 (Melbourne HQ) and Branch 2 (Sydney) data.
            </p>
          </div>

          {/* Section 4: Dual-Branch Round Robin & Sales Rep Logging */}
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 8px 0' }}>
              4. Sales Team Telemetry & Audit Logs
            </h3>
            <p style={{ margin: 0 }}>
              Sales team members operate under strict supervisory audit logging. Candidate interactions, notes modifications, lead temperature assignments, and response latency are logged to ensure recruitment quality assurance and compliance with the Fair Work Act 2009.
            </p>
          </div>

          {/* Section 5: Rights to Access & Correction */}
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: 800, margin: '0 0 8px 0' }}>
              5. Candidate Rights (APP 12 & APP 13)
            </h3>
            <p style={{ margin: 0 }}>
              Candidates may request access to their interview transcripts, skills evaluation, or request complete record deletion by emailing <span style={{ color: 'var(--wa-green)' }}>compliance@orbit.com.au</span>. Requests are processed within 14 business days.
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
            Effective: October 2026 • Version 2.4.0
          </span>
          <button
            onClick={onClose}
            className="btn-primary"
            style={{ padding: '8px 20px', fontSize: '12.5px', fontWeight: 700 }}
          >
            I Understand &amp; Agree
          </button>
        </div>
      </div>
    </div>
  );
}
