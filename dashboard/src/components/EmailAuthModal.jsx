import React, { useState, useRef, useEffect } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  Mail, 
  KeyRound, 
  ArrowRight, 
  ChevronLeft, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  RefreshCw,
  Server
} from 'lucide-react';
import { 
  loginTeamMember, 
  verifyEmailTwoFactorCode, 
  generateEmailTwoFactorCode, 
  getEmailTwoFactorCode,
  setActiveSession 
} from '../lib/teamAuth';
import { HOSTINGER_ACCOUNT_CONFIG } from '../lib/emailMockData';

export default function EmailAuthModal({
  onLoginSuccess,
  onBackToGateway
}) {
  // Phase 1: 'credentials', Phase 2: 'two_factor'
  const [phase, setPhase] = useState('credentials');
  
  // Phase 1 credentials
  const [email, setEmail] = useState('maria@orbitmigrationadvisory.com');
  const [password, setPassword] = useState('~@IY5/Fn2zA#');
  const [showPassword, setShowPassword] = useState(false);
  
  // Phase 2: 6-digit 2FA OTP boxes
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [activeCode, setActiveCode] = useState(() => getEmailTwoFactorCode());
  const [resendTimer, setResendTimer] = useState(45);
  const [canResend, setCanResend] = useState(false);

  // States
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [successNotice, setSuccessNotice] = useState(false);

  const otpInputsRef = useRef([]);

  // Countdown timer for 2FA resend
  useEffect(() => {
    let timer;
    if (phase === 'two_factor' && resendTimer > 0) {
      timer = setInterval(() => {
        setResendTimer(prev => {
          if (prev <= 1) {
            setCanResend(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [phase, resendTimer]);

  // Phase 1: Submit Credentials
  const handleVerifyCredentials = (e) => {
    if (e) e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = password.trim();

    if (!cleanEmail || !cleanPass) {
      setError('Please provide Maria’s email address and password.');
      return;
    }

    if (cleanEmail !== 'maria@orbitmigrationadvisory.com') {
      setError('Only authorized email outreach accounts (maria@orbitmigrationadvisory.com) can access this branch.');
      return;
    }

    if (cleanPass !== '~@IY5/Fn2zA#') {
      setError('Invalid password for Maria’s Hostinger Account.');
      return;
    }

    // Credentials passed -> Proceed to 2FA security phase
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      setPhase('two_factor');
      setActiveCode(getEmailTwoFactorCode());
      // Focus first OTP box
      setTimeout(() => {
        otpInputsRef.current[0]?.focus();
      }, 100);
    }, 400);
  };

  // Phase 2: Handle OTP Input Change
  const handleOtpChange = (index, value) => {
    // Only accept numeric characters
    const val = value.replace(/[^0-9]/g, '');
    if (!val) {
      const nextOtp = [...otp];
      nextOtp[index] = '';
      setOtp(nextOtp);
      return;
    }

    const nextOtp = [...otp];
    nextOtp[index] = val.slice(-1); // Take single digit
    setOtp(nextOtp);

    // Auto-advance to next box
    if (index < 5 && val) {
      otpInputsRef.current[index + 1]?.focus();
    }

    // Auto submit when all 6 filled
    if (index === 5 || nextOtp.every(d => d !== '')) {
      const fullCode = nextOtp.join('');
      if (fullCode.length === 6) {
        verifyCode(fullCode);
      }
    }
  };

  // Handle Backspace navigation
  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  // Handle Paste
  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/[^0-9]/g, '').slice(0, 6);
    if (!pasted) return;

    const nextOtp = [...otp];
    for (let i = 0; i < 6; i++) {
      nextOtp[i] = pasted[i] || '';
    }
    setOtp(nextOtp);

    if (pasted.length === 6) {
      verifyCode(pasted);
    } else {
      otpInputsRef.current[Math.min(pasted.length, 5)]?.focus();
    }
  };

  // Verify 2FA Code
  const verifyCode = (codeToVerify) => {
    const fullCode = codeToVerify || otp.join('');
    setError('');

    if (fullCode.length !== 6) {
      setError('Please enter the complete 6-digit verification code.');
      return;
    }

    setIsLoading(true);
    setTimeout(() => {
      const isValid = verifyEmailTwoFactorCode(fullCode);
      if (isValid) {
        setSuccessNotice(true);
        const sessionData = {
          user: {
            id: 'user_sales_maria',
            name: 'Maria (Email Outreach Lead)',
            email: 'maria@orbitmigrationadvisory.com',
            role: 'email_lead',
            branch: 'email_marketing',
            status: 'approved',
            verified2FA: true,
            verifiedAt: new Date().toISOString()
          },
          portal: 'email',
          token: `email_2fa_${Date.now()}`
        };
        setActiveSession('email', sessionData);

        setTimeout(() => {
          onLoginSuccess(sessionData.user);
        }, 700);
      } else {
        setIsLoading(false);
        setError('Invalid verification code. Please check the security PIN and try again.');
      }
    }, 500);
  };

  // Quick Auto-Fill active code (User Convenience)
  const handleQuickFillCode = () => {
    const code = activeCode.split('');
    setOtp(code);
    verifyCode(activeCode);
  };

  // Resend 2FA Code
  const handleResendCode = () => {
    if (!canResend) return;
    const newCode = generateEmailTwoFactorCode();
    setActiveCode(newCode);
    setResendTimer(45);
    setCanResend(false);
    setError('');
    setOtp(['', '', '', '', '', '']);
    otpInputsRef.current[0]?.focus();
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      backdropFilter: 'blur(10px)',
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
        maxWidth: '480px',
        boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(0, 120, 212, 0.15)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative'
      }}>
        {/* Top Outlook Header Strip */}
        <div style={{
          backgroundColor: '#0078d4',
          padding: '24px 28px',
          color: '#ffffff',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <div style={{
                backgroundColor: 'rgba(255, 255, 255, 0.2)',
                borderRadius: '6px',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <ShieldCheck size={18} color="#ffffff" />
              </div>
              <span style={{ fontSize: '12px', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase' }}>
                High-Security Verification Gate
              </span>
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, margin: 0, letterSpacing: '-0.3px' }}>
              Orbit AU • Outlook Email Client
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

        {/* Modal Body */}
        <div style={{ padding: '32px 28px' }}>
          {/* PHASE 1: CREDENTIALS */}
          {phase === 'credentials' && (
            <form onSubmit={handleVerifyCredentials}>
              <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                <div style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '16px',
                  backgroundColor: '#f0f6ff',
                  color: '#0078d4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px auto',
                  border: '1px solid #c7e0f4'
                }}>
                  <Mail size={28} />
                </div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#201f1e', margin: '0 0 6px 0' }}>
                  Maria’s Hostinger Mailbox Login
                </h2>
                <p style={{ fontSize: '13px', color: '#605e5c', margin: 0, lineHeight: '1.5' }}>
                  Enter credentials for <strong>maria@orbitmigrationadvisory.com</strong>. High-security 2FA verification code follows.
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
                  marginBottom: '18px'
                }}>
                  <AlertCircle size={16} flexShrink={0} />
                  <span>{error}</span>
                </div>
              )}

              {/* Email Input */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#323130', marginBottom: '6px' }}>
                  Authorized Email Address
                </label>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  border: '1.5px solid #d1d5db',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  backgroundColor: '#f9fafb'
                }}>
                  <Mail size={16} color="#6b7280" style={{ marginRight: '10px', flexShrink: 0 }} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="maria@orbitmigrationadvisory.com"
                    style={{
                      width: '100%',
                      border: 'none',
                      outline: 'none',
                      fontSize: '13.5px',
                      color: '#201f1e',
                      backgroundColor: 'transparent',
                      fontWeight: 600
                    }}
                  />
                </div>
              </div>

              {/* Password Input */}
              <div style={{ marginBottom: '22px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: '#323130' }}>
                    Account Password
                  </label>
                  <span style={{ fontSize: '11px', color: '#0078d4', fontWeight: 600 }}>
                    Hostinger IMAP/SMTP
                  </span>
                </div>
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
                    placeholder="Enter password..."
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

              {/* Server Spec Mini Pill */}
              <div style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '8px 12px',
                marginBottom: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '11.5px',
                color: '#64748b'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Server size={14} color="#0078d4" />
                  <span>Hostinger SSL/TLS: <strong>IMAP 993 / SMTP 465</strong></span>
                </div>
                <span style={{ color: '#16a34a', fontWeight: 700 }}>● Online</span>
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
                  boxShadow: '0 4px 12px rgba(0, 120, 212, 0.3)',
                  transition: 'background-color 0.15s ease'
                }}
              >
                <span>{isLoading ? 'Authenticating...' : 'Verify Credentials & Proceed to 2FA'}</span>
                <ArrowRight size={16} />
              </button>
            </form>
          )}

          {/* PHASE 2: HIGH-SECURITY 2FA VERIFICATION CODE */}
          {phase === 'two_factor' && (
            <div>
              <div style={{ textAlign: 'center', marginBottom: '22px' }}>
                <div style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '16px',
                  backgroundColor: successNotice ? '#f0fdf4' : '#eff6ff',
                  color: successNotice ? '#16a34a' : '#0078d4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px auto',
                  border: `1.5px solid ${successNotice ? '#bbf7d0' : '#bfdbfe'}`,
                  transition: 'all 0.3s ease'
                }}>
                  {successNotice ? <CheckCircle2 size={32} /> : <KeyRound size={28} />}
                </div>

                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '3px 10px',
                  borderRadius: '12px',
                  backgroundColor: 'rgba(0, 120, 212, 0.1)',
                  color: '#0078d4',
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  marginBottom: '8px'
                }}>
                  <Lock size={12} />
                  <span>High Security Identity Verification</span>
                </div>

                <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#201f1e', margin: '0 0 6px 0' }}>
                  Enter 6-Digit Verification Code
                </h2>
                <p style={{ fontSize: '13px', color: '#605e5c', margin: 0, lineHeight: '1.5' }}>
                  Enter the verification PIN for Maria’s mailbox session.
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
                  marginBottom: '18px'
                }}>
                  <AlertCircle size={16} flexShrink={0} />
                  <span>{error}</span>
                </div>
              )}

              {successNotice && (
                <div style={{
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  color: '#166534',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '18px',
                  fontWeight: 600
                }}>
                  <CheckCircle2 size={16} flexShrink={0} />
                  <span>Verification code confirmed! Decrypting session...</span>
                </div>
              )}

              {/* 6-DIGIT OTP BOXES */}
              <div 
                onPaste={handlePaste}
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '10px',
                  marginBottom: '20px'
                }}
              >
                {otp.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={el => otpInputsRef.current[idx] = el}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    disabled={isLoading || successNotice}
                    style={{
                      width: '48px',
                      height: '56px',
                      borderRadius: '10px',
                      border: digit ? '2px solid #0078d4' : '1.5px solid #d1d5db',
                      backgroundColor: digit ? '#f8fafc' : '#ffffff',
                      color: '#0f172a',
                      fontSize: '22px',
                      fontWeight: 800,
                      textAlign: 'center',
                      outline: 'none',
                      transition: 'all 0.15s ease',
                      boxShadow: digit ? '0 2px 8px rgba(0, 120, 212, 0.15)' : 'none'
                    }}
                  />
                ))}
              </div>

              {/* Secure 2FA Token Card with 1-Click Auto-Fill */}
              <div style={{
                backgroundColor: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '10px',
                padding: '10px 14px',
                marginBottom: '22px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: '#166534', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Active 2FA Security Code
                  </div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#15803d', letterSpacing: '2px', fontFamily: 'monospace' }}>
                    {activeCode}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleQuickFillCode}
                  style={{
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <Sparkles size={13} />
                  <span>Auto Fill</span>
                </button>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <button
                  type="button"
                  disabled={isLoading || successNotice}
                  onClick={() => verifyCode()}
                  style={{
                    width: '100%',
                    backgroundColor: successNotice ? '#16a34a' : '#0078d4',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '12px 18px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: isLoading || successNotice ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(0, 120, 212, 0.3)'
                  }}
                >
                  <Lock size={16} />
                  <span>{isLoading ? 'Verifying Code...' : successNotice ? 'Verified!' : 'Verify Code & Access Outlook'}</span>
                </button>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setPhase('credentials');
                      setError('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#605e5c',
                      fontSize: '12px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: 0
                    }}
                  >
                    <ChevronLeft size={14} />
                    <span>Change Credentials</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={!canResend}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: canResend ? '#0078d4' : '#9ca3af',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: canResend ? 'pointer' : 'not-allowed',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: 0
                    }}
                  >
                    <RefreshCw size={13} />
                    <span>{canResend ? 'Generate New Code' : `Resend in ${resendTimer}s`}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Security Footer Note */}
        <div style={{
          backgroundColor: '#faf9f8',
          borderTop: '1px solid #edebe9',
          padding: '12px 24px',
          textAlign: 'center',
          fontSize: '11px',
          color: '#605e5c'
        }}>
          Encrypted 256-bit TLS Connection • Orbit Migration Advisory Pty Ltd (Australia)
        </div>
      </div>
    </div>
  );
}
