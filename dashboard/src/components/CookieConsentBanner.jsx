import React, { useState, useEffect } from 'react';
import { Cookie, ShieldCheck, Check, X, ExternalLink } from 'lucide-react';

export default function CookieConsentBanner({ onOpenPrivacyPolicy }) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    try {
      const consent = localStorage.getItem('orbit_cookie_consent');
      if (!consent) {
        // Show after a brief delay for smooth appearance
        const timer = setTimeout(() => setIsVisible(true), 800);
        return () => clearTimeout(timer);
      }
    } catch (e) {}
  }, []);

  const handleAcceptAll = () => {
    try {
      localStorage.setItem('orbit_cookie_consent', JSON.stringify({
        accepted: true,
        analytics: true,
        preferences: true,
        timestamp: new Date().toISOString()
      }));
    } catch (e) {}
    setIsVisible(false);
  };

  const handleEssentialOnly = () => {
    try {
      localStorage.setItem('orbit_cookie_consent', JSON.stringify({
        accepted: true,
        analytics: false,
        preferences: true,
        timestamp: new Date().toISOString()
      }));
    } catch (e) {}
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div style={{
      position: 'fixed',
      bottom: '20px',
      left: '20px',
      right: '20px',
      maxWidth: '680px',
      margin: '0 auto',
      backgroundColor: 'var(--wa-sidebar-bg)',
      border: '1.5px solid var(--wa-border)',
      borderRadius: '16px',
      padding: '16px 20px',
      boxShadow: 'var(--shadow-xl)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '16px',
      zIndex: 190,
      animation: 'fadeIn 0.25s ease',
      fontFamily: "'Plus Jakarta Sans', sans-serif"
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        <div style={{
          width: '38px',
          height: '38px',
          borderRadius: '10px',
          backgroundColor: 'rgba(0, 168, 132, 0.15)',
          color: 'var(--wa-green)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          marginTop: '2px'
        }}>
          <Cookie size={20} />
        </div>

        <div>
          <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
            Privacy & Cookie Storage Compliance
          </div>
          <p style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', margin: '4px 0 0 0', lineHeight: 1.45 }}>
            Orbit AU uses local browser tokens for role session isolation, round-robin team assignment, and operational telemetry in compliance with the Australian Privacy Act 1988 (APPs).
          </p>
          {onOpenPrivacyPolicy && (
            <button
              onClick={onOpenPrivacyPolicy}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--wa-green)',
                fontSize: '11.5px',
                fontWeight: 600,
                padding: 0,
                marginTop: '4px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px'
              }}
            >
              <span>Read Australian Privacy Policy</span>
              <ExternalLink size={11} />
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
        <button
          onClick={handleEssentialOnly}
          style={{
            padding: '7px 12px',
            borderRadius: '8px',
            backgroundColor: 'transparent',
            border: '1px solid var(--wa-border)',
            color: 'var(--wa-text-secondary)',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Essential Only
        </button>

        <button
          onClick={handleAcceptAll}
          style={{
            padding: '7px 16px',
            borderRadius: '8px',
            backgroundColor: 'var(--wa-green)',
            border: 'none',
            color: '#ffffff',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 2px 8px rgba(0, 168, 132, 0.3)'
          }}
        >
          Accept All
        </button>
      </div>
    </div>
  );
}
