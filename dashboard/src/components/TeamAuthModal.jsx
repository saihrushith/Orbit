import React, { useState } from 'react';
import { 
  Mail, 
  ShieldCheck, 
  Users, 
  ArrowRight, 
  CheckCircle, 
  AlertTriangle, 
  ChevronLeft,
  Sparkles,
  Clock
} from 'lucide-react';
import { 
  loginTeamMember, 
  registerSalesRep,
  setPasswordWithCode 
} from '../lib/teamAuth';

export default function TeamAuthModal({ 
  portal = 'sales', // 'admin' | 'sales' | 'ats' | 'ats-marketing'
  grant, // the dashboard being opened when it is not `portal` (the admin sign-in box also opens Analytics and Content studio)
  onLoginSuccess, 
  onBackToGateway 
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'setup'
  const [setupEmail, setSetupEmail] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  
  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  // Registration fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regBranch, setRegBranch] = useState(portal === 'ats' || portal === 'ats-marketing' ? 'ats' : 'recruitment');
  
  // Feedback
  const [error, setError] = useState('');
  const [pendingNotice, setPendingNotice] = useState(false);
  const [regSuccessMessage, setRegSuccessMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const isGateway = portal === 'gateway';
  const isAdmin = portal === 'admin';
  const isSalesforce = portal === 'salesforce';
  const isAts = portal === 'ats' || portal === 'ats-marketing';
  const atsName = portal === 'ats-marketing' ? 'ATS Sheet • Marketing' : 'ATS Sheet';

  // Handle Login
  const handleLogin = async (e) => {
    e?.preventDefault();
    setError('');
    setPendingNotice(false);

    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await loginTeamMember({
        email: email.trim(),
        password,
        portal: grant || portal
      });

      if (res.success) {
        onLoginSuccess(res.user);
      } else {
        if (res.isPending) {
          setPendingNotice(true);
        }
        setError(res.error || 'Authentication failed.');
      }
    } catch (err) {
      setError(err?.message || 'Login error');
    } finally {
      setIsLoading(false);
    }
  };

  // First-time password with a setup code
  const handleSetup = async (e) => {
    e?.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const res = await setPasswordWithCode({ email: setupEmail, code: setupCode, password: setupPassword });
      if (res.success) {
        setEmail(setupEmail.trim());
        setSetupCode('');
        setSetupPassword('');
        setMode('login');
        setRegSuccessMessage('');
        setError('');
        setPendingNotice(false);
        window.alert('Your password is set. Sign in with it now.');
      } else {
        setError(res.error);
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Sales Rep Registration
  const handleRegister = async (e) => {
    e?.preventDefault();
    setError('');
    setRegSuccessMessage('');

    if (!regName.trim() || !regEmail.trim() || !regPassword.trim()) {
      setError('Please fill in your Full Name, Email ID, and Password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await registerSalesRep({
        name: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        branch: regBranch
      });

      if (res.success) {
        setRegSuccessMessage(res.message);
        // Reset fields
        setRegName('');
        setRegEmail('');
        setRegPassword('');
      } else {
        setError(res.error || 'Registration failed.');
      }
    } catch (err) {
      setError(err?.message || 'Registration error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: isGateway ? 'var(--wa-app-bg)' : 'rgba(8, 14, 17, 0.85)',
      backdropFilter: isGateway ? undefined : 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 200,
      padding: '20px',
      overflowY: 'auto',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1.5px solid var(--wa-border)',
        borderRadius: '20px',
        width: '460px',
        maxWidth: '100%',
        maxHeight: '100%',
        overflowY: 'auto',
        boxShadow: 'var(--shadow-xl)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        {/* Top Header */}
        <div style={{
          padding: '24px 28px 18px',
          borderBottom: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-header-bg)',
          position: 'relative'
        }}>
          {onBackToGateway && (
            <button
              onClick={onBackToGateway}
              title="Return to Portal Gateway"
              style={{
                position: 'absolute',
                top: '20px',
                left: '20px',
                background: 'none',
                border: 'none',
                color: 'var(--wa-text-secondary)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '12.5px',
                fontWeight: 600
              }}
            >
              <ChevronLeft size={16} />
              <span>Back</span>
            </button>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginTop: onBackToGateway ? '14px' : '0' }}>
            <div style={{
              width: '52px',
              height: '52px',
              borderRadius: '16px',
              backgroundColor: isAdmin ? 'rgba(0, 168, 132, 0.15)' : 'rgba(59, 130, 246, 0.15)',
              color: isAdmin ? 'var(--wa-green)' : '#3b82f6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '12px',
              border: `1px solid ${isAdmin ? 'rgba(0, 168, 132, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`
            }}>
              {isAdmin || isGateway ? <ShieldCheck size={28} /> : <Users size={28} />}
            </div>

            <h2 style={{
              fontSize: '20px',
              fontWeight: 800,
              color: 'var(--wa-text-primary)',
              margin: '0 0 6px 0'
            }}>
              {isGateway ? 'Sign in to Orbit AU' : isAdmin ? 'Admin Command Center' : isSalesforce ? 'Salesforce Data' : isAts ? atsName : 'Sales Team Workspace'}
            </h2>

            <p style={{
              fontSize: '13px',
              color: 'var(--wa-text-secondary)',
              margin: 0,
              lineHeight: 1.4
            }}>
              {isGateway ? 'Use your Orbit account to continue.' : isAdmin
                ? 'Sign in with your executive credentials to access all branches and user approvals.'
                : isSalesforce ? 'Sign in to manage Salesforce enquiries.'
                : isAts
                  ? 'Sign in with your team account, or register for ATS Sheet access.'
                  : 'Sign in to your assigned branch or register a new sales rep account.'}
            </p>
          </div>

          {/* Mode Switcher Tabs for Sales and ATS Sheet (Sign In vs Register) */}
          {!isAdmin && !isSalesforce && (
            <div style={{
              display: 'flex',
              backgroundColor: 'var(--wa-active-bg)',
              borderRadius: '10px',
              padding: '3px',
              gap: '4px',
              marginTop: '18px'
            }}>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setRegSuccessMessage('');
                }}
                style={{
                  flex: 1,
                  padding: '7px 12px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: 'none',
                  backgroundColor: mode === 'login' ? 'var(--card-bg)' : 'transparent',
                  color: mode === 'login' ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)',
                  boxShadow: mode === 'login' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                Sign In
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setRegSuccessMessage('');
                }}
                style={{
                  flex: 1,
                  padding: '7px 12px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: 'none',
                  backgroundColor: mode === 'register' ? 'var(--card-bg)' : 'transparent',
                  color: mode === 'register' ? 'var(--wa-text-primary)' : 'var(--wa-text-secondary)',
                  boxShadow: mode === 'register' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                Create Account (Sign Up)
              </button>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Error Message */}
          {error && (
            <div style={{
              backgroundColor: pendingNotice ? 'rgba(245, 158, 11, 0.12)' : 'rgba(239, 68, 68, 0.12)',
              border: `1px solid ${pendingNotice ? '#f59e0b' : '#ef4444'}`,
              borderRadius: '10px',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              color: pendingNotice ? '#f59e0b' : '#ef4444',
              fontSize: '12.5px',
              lineHeight: 1.45
            }}>
              {pendingNotice ? <Clock size={18} style={{ flexShrink: 0, marginTop: '2px' }} /> : <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />}
              <div>
                <strong>{pendingNotice ? 'Awaiting Admin Approval' : 'Access Denied'}</strong>
                <div style={{ marginTop: '3px' }}>{error}</div>
              </div>
            </div>
          )}

          {/* Registration Success Banner */}
          {regSuccessMessage && (
            <div style={{
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              border: '1.5px solid #10b981',
              borderRadius: '12px',
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              color: '#10b981'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '14px' }}>
                <CheckCircle size={18} />
                <span>Account Created Successfully!</span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--wa-text-primary)', margin: 0, lineHeight: 1.5 }}>
                {regSuccessMessage}
              </p>
              <button
                type="button"
                onClick={() => setMode('login')}
                style={{
                  marginTop: '4px',
                  alignSelf: 'flex-start',
                  backgroundColor: '#10b981',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Go to Sign In
              </button>
            </div>
          )}

          {/* FORM: LOGIN */}
          {mode === 'login' && !regSuccessMessage && (
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Email ID */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  Work Email ID
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="team-auth-email-input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isAdmin ? 'admin@yourcompany.com' : 'e.g. rep@orbit.com.au'}
                    style={{
                      width: '100%',
                      backgroundColor: 'var(--input-bg)',
                      border: '1px solid var(--wa-border)',
                      borderRadius: '10px',
                      padding: '10px 14px',
                      fontSize: '13.5px',
                      color: 'var(--wa-text-primary)',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              {/* Password */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  Password
                </label>
                <input
                  id="team-auth-password-input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your account password"
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '13.5px',
                    color: 'var(--wa-text-primary)',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                id="team-auth-login-btn"
                disabled={isLoading}
                style={{
                  width: '100%',
                  marginTop: '6px',
                  backgroundColor: isAdmin ? 'var(--wa-green)' : '#3b82f6',
                  color: '#ffffff',
                  padding: '12px',
                  borderRadius: '10px',
                  fontSize: '14px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: isLoading ? 'default' : 'pointer',
                  border: 'none',
                  boxShadow: `0 4px 14px ${isAdmin ? 'rgba(0, 168, 132, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`
                }}
              >
                <span>{isLoading ? 'Verifying...' : isGateway ? 'Sign in' : `Sign In to ${isAdmin ? 'Admin Dashboard' : isSalesforce ? 'Salesforce Data' : isAts ? atsName : 'Sales Workspace'}`}</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => { setError(''); setMode('setup'); }}
                style={{ background: 'none', border: 'none', color: 'var(--wa-text-secondary)', fontSize: '12.5px', cursor: 'pointer', textDecoration: 'underline' }}
              >
                I have a setup code from my administrator
              </button>
            </form>
          )}

          {/* FORM: FIRST-TIME PASSWORD */}
          {mode === 'setup' && (
            <form onSubmit={handleSetup} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {[['Work Email ID', 'email', setupEmail, setSetupEmail, 'team-setup-email'], ['Setup code', 'text', setupCode, setSetupCode, 'team-setup-code'], ['New password (at least 8 characters)', 'password', setupPassword, setSetupPassword, 'team-setup-password']].map(([label, type, value, set, id]) => (
                <div key={id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>{label}</label>
                  <input
                    id={id}
                    type={type}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    autoComplete={type === 'password' ? 'new-password' : 'off'}
                    style={{ width: '100%', backgroundColor: 'var(--input-bg)', border: '1px solid var(--wa-border)', borderRadius: '10px', padding: '10px 14px', fontSize: '13.5px', color: 'var(--wa-text-primary)', outline: 'none' }}
                  />
                </div>
              ))}
              <button
                type="submit"
                id="team-setup-btn"
                disabled={isLoading}
                style={{ width: '100%', marginTop: '6px', backgroundColor: '#3b82f6', color: '#ffffff', padding: '12px', borderRadius: '10px', fontSize: '14px', fontWeight: 700, cursor: isLoading ? 'default' : 'pointer', border: 'none' }}
              >
                {isLoading ? 'Saving...' : 'Set my password'}
              </button>
              <button
                type="button"
                onClick={() => { setError(''); setMode('login'); }}
                style={{ background: 'none', border: 'none', color: 'var(--wa-text-secondary)', fontSize: '12.5px', cursor: 'pointer', textDecoration: 'underline' }}
              >
                Back to sign in
              </button>
            </form>
          )}

          {/* FORM: REGISTRATION (SALES REPS) */}
          {mode === 'register' && !regSuccessMessage && (
            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Full Name */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  Full Name
                </label>
                <input
                  id="team-reg-name-input"
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Alex Montgomery"
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '10px',
                    padding: '9px 12px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              {/* Email ID */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  Email ID (For Work Login)
                </label>
                <input
                  id="team-reg-email-input"
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="e.g. alex.sales@orbit.com.au"
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '10px',
                    padding: '9px 12px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              {/* Password */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  Create Password (min 8 chars)
                </label>
                <input
                  id="team-reg-password-input"
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '10px',
                    padding: '9px 12px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              {/* Branch Selection */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
                  Assign to Branch
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setRegBranch('recruitment')}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: `1.5px solid ${regBranch === 'recruitment' ? 'var(--wa-green)' : 'var(--wa-border)'}`,
                      backgroundColor: regBranch === 'recruitment' ? 'rgba(0, 168, 132, 0.12)' : 'var(--input-bg)',
                      color: regBranch === 'recruitment' ? 'var(--wa-green)' : 'var(--wa-text-secondary)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span>💼 Recruitment</span>
                    <span style={{ fontSize: '9.5px', opacity: 0.8 }}>Toyota & Healthcare</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRegBranch('migration')}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: `1.5px solid ${regBranch === 'migration' ? '#3b82f6' : 'var(--wa-border)'}`,
                      backgroundColor: regBranch === 'migration' ? 'rgba(59, 130, 246, 0.12)' : 'var(--input-bg)',
                      color: regBranch === 'migration' ? '#3b82f6' : 'var(--wa-text-secondary)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span>🦘 Migration</span>
                    <span style={{ fontSize: '9.5px', opacity: 0.8 }}>Visas (189, 190, 485)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRegBranch('email_marketing')}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: `1.5px solid ${regBranch === 'email_marketing' ? '#0078d4' : 'var(--wa-border)'}`,
                      backgroundColor: regBranch === 'email_marketing' ? 'rgba(0, 120, 212, 0.12)' : 'var(--input-bg)',
                      color: regBranch === 'email_marketing' ? '#0078d4' : 'var(--wa-text-secondary)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span>📧 Email Outreach</span>
                    <span style={{ fontSize: '9.5px', opacity: 0.8 }}>Maria • Hostinger IMAP</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRegBranch('ats')}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: `1.5px solid ${regBranch === 'ats' ? '#188038' : 'var(--wa-border)'}`,
                      backgroundColor: regBranch === 'ats' ? 'rgba(24, 128, 56, 0.12)' : 'var(--input-bg)',
                      color: regBranch === 'ats' ? '#188038' : 'var(--wa-text-secondary)',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <span>📊 ATS Sheet only</span>
                    <span style={{ fontSize: '9.5px', opacity: 0.8 }}>Sheet access, no leads</span>
                  </button>
                </div>
              </div>

              {/* Submit Registration */}
              <button
                type="submit"
                id="team-auth-register-btn"
                disabled={isLoading}
                style={{
                  width: '100%',
                  marginTop: '8px',
                  backgroundColor: '#3b82f6',
                  color: '#ffffff',
                  padding: '12px',
                  borderRadius: '10px',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: isLoading ? 'default' : 'pointer',
                  border: 'none',
                  boxShadow: '0 4px 14px rgba(59, 130, 246, 0.3)'
                }}
              >
                <span>{isLoading ? 'Submitting...' : regBranch === 'ats' ? 'Register for ATS Sheet (Needs Admin Approval)' : 'Register Sales Account (Needs Admin Approval)'}</span>
                <ArrowRight size={16} />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
