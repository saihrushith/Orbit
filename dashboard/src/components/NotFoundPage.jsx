import React from 'react';
import { AlertCircle, Home, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';

export default function NotFoundPage({ onReturnHome }) {
  return (
    <div style={{
      width: '100vw',
      height: '100vh',
      backgroundColor: 'var(--wa-app-bg)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 24px',
      textAlign: 'center',
      position: 'relative',
      fontFamily: "'Plus Jakarta Sans', sans-serif"
    }}>
      {/* Background glow */}
      <div style={{
        position: 'absolute',
        width: '500px',
        height: '500px',
        borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(239, 68, 68, 0.08) 0%, transparent 70%)',
        pointerEvents: 'none'
      }} />

      <div style={{
        maxWidth: '520px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '20px',
        zIndex: 2
      }}>
        {/* Error Code Pill */}
        <div style={{
          fontSize: '72px',
          fontWeight: 900,
          fontFamily: "'Outfit', sans-serif",
          color: '#ef4444',
          lineHeight: 1,
          textShadow: '0 8px 30px rgba(239, 68, 68, 0.35)'
        }}>
          404
        </div>

        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          backgroundColor: 'rgba(239, 68, 68, 0.12)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#ef4444',
          padding: '4px 12px',
          borderRadius: '20px',
          fontSize: '11.5px',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.6px'
        }}>
          <AlertCircle size={14} />
          <span>Operational Route Not Found</span>
        </div>

        <div>
          <h2 style={{
            fontSize: '24px',
            fontWeight: 800,
            color: 'var(--wa-text-primary)',
            margin: '0 0 8px 0'
          }}>
            Candidate Conversation or Portal Missing
          </h2>
          <p style={{
            fontSize: '14px',
            color: 'var(--wa-text-secondary)',
            lineHeight: '1.6',
            margin: 0
          }}>
            The requested candidate ID, branch workspace route, or telemetry session could not be located on the server. Please verify your portal link or return to the main Command Center.
          </p>
        </div>

        {/* Action Button */}
        <button
          onClick={onReturnHome}
          className="btn-primary"
          style={{
            padding: '12px 24px',
            fontSize: '14px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginTop: '8px',
            boxShadow: '0 4px 16px rgba(0, 168, 132, 0.35)'
          }}
        >
          <Home size={16} />
          <span>Return to Orbit AU Command Center</span>
          <ArrowRight size={16} />
        </button>

        {/* Diagnostic info */}
        <div style={{
          fontSize: '11.5px',
          color: 'var(--wa-text-muted)',
          marginTop: '16px'
        }}>
          System Ref: ERR_404_ORBIT_ROUTING • Server Time: {new Date().toLocaleTimeString()}
        </div>
      </div>
    </div>
  );
}
