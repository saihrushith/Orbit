import React, { useState } from 'react';
import { 
  Lock, 
  Mail, 
  ArrowRight, 
  ChevronLeft, 
  Eye, 
  EyeOff, 
  AlertCircle
} from 'lucide-react';
import { setActiveSession } from '../lib/teamAuth';

export default function EmailAuthModal({
  onLoginSuccess,
  onBackToGateway
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = (e) => {
    if (e) e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();

    if (!cleanEmail || !cleanPass) {
      setError('Please enter both your email address and password.');
      return;
    }

    if (cleanEmail !== 'maria@orbitmigrationadvisory.com') {
      setError('Access restricted to authorized email outreach accounts only.');
      return;
    }

    if (cleanPass !== '~@IY5/Fn2zA#') {
      setError('Invalid email address or password.');
      return;
    }

    setIsLoading(true);
    setTimeout(() => {
      const sessionData = {
        user: {
          id: 'user_sales_maria',
          name: 'Maria (Email Outreach Lead)',
          email: 'maria@orbitmigrationadvisory.com',
          role: 'email_lead',
          branch: 'email_marketing',
          status: 'approved',
          verifiedAt: new Date().toISOString()
        },
        portal: 'email',
        token: `email_auth_${Date.now()}`
      };
      setActiveSession('email', sessionData);
      try {
        localStorage.setItem('orbit_cookie_consent', JSON.stringify({ accepted: true, timestamp: new Date().toISOString() }));
      } catch (e) {}
      onLoginSuccess(sessionData.user);
    }, 400);
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '20px',
      fontFamily: "'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif"
    }}>
      <div style={{
        backgroundColor: '#ffffff',
        borderRadius: '16px',
        width: '100%',
        maxWidth: '440px',
        boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.35)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* Top Header */}
        <div style={{
          backgroundColor: '#0078d4',
          padding: '22px 26px',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div>
            <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase', opacity: 0.9 }}>
              Dedicated Operations Portal
            </span>
            <h1 style={{ fontSize: '19px', fontWeight: 800, margin: '2px 0 0 0', letterSpacing: '-0.3px' }}>
              Outlook Email Workspace
            </h1>
          </div>

          <button
            type="button"
            onClick={onBackToGateway}
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.15)',
              border: 'none',
              borderRadius: '8px',
              padding: '6px 12px',
              color: '#ffffff',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <ChevronLeft size={14} />
            <span>Gateway</span>
          </button>
        </div>

        {/* Modal Form */}
        <div style={{ padding: '28px 26px' }}>
          <form onSubmit={handleLogin}>
            <div style={{ textAlign: 'center', marginBottom: '22px' }}>
              <div style={{
                width: '52px',
                height: '52px',
                borderRadius: '14px',
                backgroundColor: '#f0f6ff',
                color: '#0078d4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 12px auto',
                border: '1px solid #c7e0f4'
              }}>
                <Mail size={26} />
              </div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#201f1e', margin: '0 0 4px 0' }}>
                Sign In to Email Client
              </h2>
              <p style={{ fontSize: '12.5px', color: '#605e5c', margin: 0 }}>
                Enter your authorized credentials to access your mailbox.
              </p>
            </div>

            {error && (
              <div style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '8px',
                padding: '10px 14px',
                color: '#b91c1c',
                fontSize: '12.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '16px'
              }}>
                <AlertCircle size={16} flexShrink={0} />
                <span>{error}</span>
              </div>
            )}

            {/* Email Input */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#323130', marginBottom: '6px' }}>
                Email Address
              </label>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                border: '1.5px solid #d1d5db',
                borderRadius: '8px',
                padding: '10px 14px',
                backgroundColor: '#ffffff'
              }}>
                <Mail size={16} color="#6b7280" style={{ marginRight: '10px', flexShrink: 0 }} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@orbitmigrationadvisory.com"
                  autoComplete="email"
                  required
                  style={{
                    width: '100%',
                    border: 'none',
                    outline: 'none',
                    fontSize: '13.5px',
                    color: '#201f1e'
                  }}
                />
              </div>
            </div>

            {/* Password Input (Masked) */}
            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#323130', marginBottom: '6px' }}>
                Password
              </label>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                border: '1.5px solid #d1d5db',
                borderRadius: '8px',
                padding: '10px 14px',
                backgroundColor: '#ffffff'
              }}>
                <Lock size={16} color="#6b7280" style={{ marginRight: '10px', flexShrink: 0 }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  required
                  style={{
                    width: '100%',
                    border: 'none',
                    outline: 'none',
                    fontSize: '13.5px',
                    color: '#201f1e'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: '#6b7280' }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              style={{
                width: '100%',
                backgroundColor: '#0078d4',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '12px 18px',
                fontSize: '14px',
                fontWeight: 700,
                cursor: isLoading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                boxShadow: '0 4px 12px rgba(0, 120, 212, 0.3)'
              }}
            >
              <span>{isLoading ? 'Verifying...' : 'Sign In to Outlook'}</span>
              <ArrowRight size={16} />
            </button>
          </form>
        </div>

        {/* Footer */}
        <div style={{
          backgroundColor: '#faf9f8',
          borderTop: '1px solid #edebe9',
          padding: '12px 24px',
          textAlign: 'center',
          fontSize: '11px',
          color: '#605e5c'
        }}>
          Encrypted TLS Connection • Orbit Migration Advisory Pty Ltd
        </div>
      </div>
    </div>
  );
}
