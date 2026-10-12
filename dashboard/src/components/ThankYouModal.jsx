import React from 'react';
import { CheckCircle, Sparkles, ArrowRight, X } from 'lucide-react';

export default function ThankYouModal({ 
  isOpen, 
  onClose,
  title = "Action Completed Successfully!",
  message = "Your update has been processed and synced live across Supabase and Google Sheets.",
  actionLabel = "Return to Dashboard"
}) {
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
      zIndex: 230,
      padding: '20px',
      fontFamily: "'Plus Jakarta Sans', sans-serif"
    }}>
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1.5px solid var(--wa-border)',
        borderRadius: '20px',
        padding: '36px 32px',
        width: '440px',
        maxWidth: '100%',
        boxShadow: 'var(--shadow-xl)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        position: 'relative'
      }}>
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '16px',
            right: '16px',
            background: 'none',
            border: 'none',
            color: 'var(--wa-text-muted)',
            cursor: 'pointer',
            fontSize: '18px'
          }}
        >
          ✕
        </button>

        {/* Celebratory Icon */}
        <div style={{
          width: '68px',
          height: '68px',
          borderRadius: '22px',
          backgroundColor: 'rgba(0, 168, 132, 0.15)',
          color: 'var(--wa-green)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '20px',
          border: '1px solid rgba(0, 168, 132, 0.3)',
          boxShadow: '0 8px 24px rgba(0, 168, 132, 0.25)'
        }}>
          <Sparkles size={34} />
        </div>

        <h3 style={{
          fontSize: '20px',
          fontWeight: 800,
          color: 'var(--wa-text-primary)',
          margin: '0 0 8px 0'
        }}>
          {title}
        </h3>

        <p style={{
          fontSize: '13.5px',
          color: 'var(--wa-text-secondary)',
          lineHeight: '1.5',
          margin: '0 0 24px 0'
        }}>
          {message}
        </p>

        <button
          onClick={onClose}
          className="btn-primary"
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '14px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px'
          }}
        >
          <span>{actionLabel}</span>
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
