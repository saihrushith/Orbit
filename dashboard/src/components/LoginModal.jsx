import React, { useState } from 'react';
import { Lock, Sparkles, ArrowRight, ShieldCheck, Check } from 'lucide-react';
import { loginWithPassword } from '../lib/supabaseClient';

export default function LoginModal({ onLoginSuccess }) {
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');

  const handleLogin = async (e) => {
    e?.preventDefault();
    if (!passcode.trim()) {
      setError('Please enter the team access passcode.');
      return;
    }

    const res = await loginWithPassword(passcode.trim());
    if (res && res.success) {
      setError('');
      onLoginSuccess();
    } else {
      setError(res?.error || 'Invalid passcode. Default is "orbit2026".');
    }
  };

  const handleDemoAccess = async () => {
    const res = await loginWithPassword('orbit2026');
    if (res && res.success) {
      setError('');
      onLoginSuccess();
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: '#0c1317',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 200,
      padding: '20px'
    }}>
      <div style={{
        backgroundColor: '#111b21',
        border: '1px solid rgba(134, 150, 160, 0.2)',
        borderRadius: '16px',
        padding: '36px',
        width: '440px',
        maxWidth: '100%',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.8)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center'
      }}>
        {/* WhatsApp + Orbit Logo Badge */}
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          backgroundColor: 'rgba(0, 168, 132, 0.12)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#00a884',
          marginBottom: '20px',
          border: '1px solid rgba(0, 168, 132, 0.3)'
        }}>
          <Sparkles size={32} />
        </div>

        <h1 style={{
          fontSize: '22px',
          fontWeight: 700,
          color: '#e9edef',
          margin: '0 0 8px 0',
          letterSpacing: '-0.3px'
        }}>
          Orbit AU • WhatsApp Command Center
        </h1>
        <p style={{
          fontSize: '13px',
          color: '#8696a0',
          margin: '0 0 24px 0',
          lineHeight: '1.5'
        }}>
          Single master credential for multi-device team login. Real-time candidate telemetry and Shelly AI orchestration.
        </p>

        {/* Login Form */}
        <form onSubmit={handleLogin} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ position: 'relative' }}>
            <input
              id="login-passcode-input"
              type="password"
              placeholder="Enter Master Team Passcode"
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                setError('');
              }}
              autoFocus
              style={{
                width: '100%',
                backgroundColor: '#202c33',
                border: error ? '1.5px solid #ef4444' : '1px solid rgba(134, 150, 160, 0.25)',
                borderRadius: '10px',
                padding: '12px 16px',
                fontSize: '14.5px',
                color: '#e9edef',
                textAlign: 'center',
                letterSpacing: '1px'
              }}
            />
          </div>

          {error && (
            <div style={{ fontSize: '12px', color: '#f87171', textAlign: 'center' }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            id="login-submit-btn"
            style={{
              width: '100%',
              backgroundColor: '#00a884',
              color: '#111b21',
              padding: '12px',
              borderRadius: '10px',
              fontSize: '14.5px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: 'pointer',
              transition: 'background-color 0.15s ease',
              marginTop: '4px'
            }}
          >
            <span>Log In to Dashboard</span>
            <ArrowRight size={17} />
          </button>
        </form>

        {/* Demo Fast Access */}
        <div style={{
          marginTop: '22px',
          paddingTop: '18px',
          borderTop: '1px solid rgba(134, 150, 160, 0.15)',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          alignItems: 'center'
        }}>
          <button
            onClick={handleDemoAccess}
            style={{
              fontSize: '12.5px',
              color: '#34d399',
              background: 'rgba(52, 211, 153, 0.1)',
              border: '1px solid rgba(52, 211, 153, 0.3)',
              padding: '6px 14px',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 600
            }}
          >
            Instant Team Login (Passcode: orbit2026)
          </button>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11.5px',
            color: '#667781'
          }}>
            <ShieldCheck size={14} color="#00a884" />
            <span>Multiple users can log in simultaneously across browsers</span>
          </div>
        </div>
      </div>
    </div>
  );
}
