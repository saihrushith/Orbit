import React, { useState, useEffect } from 'react';
import { 
  X, 
  Database, 
  CheckCircle, 
  AlertCircle, 
  Save
} from 'lucide-react';
import { 
  getStoredCredentials, 
  saveStoredCredentials, 
  testDbConnection 
} from '../lib/dbClient';

export default function SettingsModal({ isOpen, onClose, onRefreshData }) {
  const [waPhoneId1, setWaPhoneId1] = useState('1332437583293252');
  const [waPhoneId2, setWaPhoneId2] = useState('1326541553874195');
  const [waToken, setWaToken] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [isTesting, setIsTesting] = useState(false);
    const [activeTab, setActiveTab] = useState('database');

  useEffect(() => {
    if (isOpen) {
      const creds = getStoredCredentials();
      setWaPhoneId1(creds.waPhoneId1 || '1332437583293252');
      setWaPhoneId2(creds.waPhoneId2 || '1326541553874195');
      setTestResult(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveCreds = () => {
    saveStoredCredentials({
      waPhoneId1,
      waPhoneId2,
      waToken
    });
    setWaToken('');
    if (onRefreshData) onRefreshData();
    alert('Settings and Webhook configuration saved successfully!');
    onClose();
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    saveStoredCredentials({ 
      waPhoneId1, 
      waPhoneId2
    });
    const res = await testDbConnection();
    setIsTesting(false);
    setTestResult(res);
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.6)',
      backdropFilter: 'blur(5px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100
    }}>
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1px solid var(--wa-border)',
        borderRadius: '14px',
        width: '720px',
        maxWidth: '92%',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 16px 40px rgba(0,0,0,0.25)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          height: '60px',
          padding: '0 20px',
          backgroundColor: 'var(--wa-header-bg)',
          borderBottom: '1px solid var(--wa-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Database size={20} color="var(--wa-green)" />
            <h2 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--wa-text-primary)', margin: 0 }}>
              System & Integration Settings
            </h2>
          </div>
          <button
            onClick={onClose}
            style={{ color: 'var(--wa-icon-default)', padding: '4px', background: 'none', border: 'none', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div style={{
          display: 'flex',
          borderBottom: '1px solid var(--wa-border)',
          backgroundColor: 'var(--wa-sidebar-bg)',
          padding: '0 12px',
          overflowX: 'auto'
        }}>
          {[
            { id: 'database', label: '1. Database' },
            { id: 'sheets', label: '2. ATS & Sheets backup' },
            { id: 'whatsapp', label: '3. WhatsApp API' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '12px 14px',
                fontSize: '12.5px',
                fontWeight: 600,
                color: activeTab === tab.id ? 'var(--wa-green)' : 'var(--wa-text-secondary)',
                borderBottom: activeTab === tab.id ? '2px solid var(--wa-green)' : '2px solid transparent',
                background: 'none',
                borderTop: 'none',
                borderLeft: 'none',
                borderRight: 'none',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '22px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          
          {/* TAB 1: DATABASE */}
          {activeTab === 'database' && (
            <>
              <div style={{
                backgroundColor: 'rgba(0, 168, 132, 0.08)',
                border: '1px solid rgba(0, 168, 132, 0.3)',
                borderRadius: '8px',
                padding: '12px 16px',
                fontSize: '13px',
                color: 'var(--wa-text-primary)',
                lineHeight: '1.5'
              }}>
                <strong>How it works:</strong> The dashboard reads and writes the Orbit database through its own secure API. When the WhatsApp bot saves a message, the dashboard picks it up within a few seconds without a page refresh.
              </div>

              {/* Test Connection Button & Result */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={isTesting}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--wa-active-bg)',
                    color: 'var(--wa-green)',
                    border: '1px solid var(--wa-green)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {isTesting ? 'Testing...' : 'Test Database Connection'}
                </button>

              </div>

              {testResult && (
                <div style={{
                  padding: '12px',
                  borderRadius: '8px',
                  backgroundColor: testResult.success ? 'rgba(52, 211, 153, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                  border: `1px solid ${testResult.success ? '#10b981' : '#ef4444'}`,
                  color: testResult.success ? '#059669' : '#dc2626',
                  fontSize: '13px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  {testResult.success ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
                  <span>
                    {testResult.success 
                      ? 'Connected to the Orbit database. Conversations are loading live.' 
                      : `Connection error: ${testResult.error}`}
                  </span>
                </div>
              )}
            </>
          )}

          {/* TAB 2: ATS AND GOOGLE SHEETS */}
          {activeTab === 'sheets' && (
            <div style={{
              backgroundColor: 'rgba(0, 168, 132, 0.08)',
              border: '1px solid rgba(0, 168, 132, 0.3)',
              borderRadius: '8px',
              padding: '12px 16px',
              fontSize: '13px',
              color: 'var(--wa-text-primary)',
              lineHeight: '1.5'
            }}>
              <strong>How leads are saved:</strong> changes made in the Lead Intelligence drawer are saved to the Orbit database and to the ATS table. The Google Sheets are the backup: a sync copies every change between the database and the sheets within a minute or two, in both directions. Nothing needs to be set up here.
            </div>
          )}

          {/* TAB 4: WHATSAPP META API */}
          {activeTab === 'whatsapp' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ fontSize: '13px', color: 'var(--wa-text-secondary)', margin: 0, lineHeight: '1.5' }}>
                Both of your WhatsApp business numbers are supported. When a candidate messages on either line, replies are automatically dispatched from the <strong>exact same number</strong> that triggered the chat.
              </p>

              {/* Line 1 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  Line 1 (Main: +61 420 746 737) Phone Number ID
                </label>
                <input
                  type="text"
                  placeholder="1332437583293252"
                  value={waPhoneId1}
                  onChange={(e) => setWaPhoneId1(e.target.value)}
                  style={{
                    backgroundColor: 'var(--wa-header-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '8px',
                    padding: '9px 12px',
                    fontSize: '13.5px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                  Default ID: <code>1332437583293252</code> (used for Claire / Shelly Main branch).
                </span>
              </div>

              {/* Line 2 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  Line 2 (Second: +61 424 035 081) Phone Number ID
                </label>
                <input
                  type="text"
                  placeholder="1326541553874195"
                  value={waPhoneId2}
                  onChange={(e) => setWaPhoneId2(e.target.value)}
                  style={{
                    backgroundColor: 'var(--wa-header-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '8px',
                    padding: '9px 12px',
                    fontSize: '13.5px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                  Default ID: <code>1326541553874195</code> (used for Shelly B2 / 189 / Visitor branch).
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  Meta System User Access Token
                </label>
                <input
                  type="password"
                  placeholder="Leave blank to keep the current token"
                  value={waToken}
                  onChange={(e) => setWaToken(e.target.value)}
                  autoComplete="off"
                  style={{
                    backgroundColor: 'var(--wa-header-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '8px',
                    padding: '9px 12px',
                    fontSize: '13.5px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                  Saved to the shared team settings (admins only) and used by the server to send messages.
                </span>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div style={{
          height: '64px',
          padding: '0 20px',
          backgroundColor: 'var(--wa-header-bg)',
          borderTop: '1px solid var(--wa-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '12px'
        }}>
          <button
            onClick={onClose}
            className="btn-secondary hover-scale"
            style={{
              padding: '9px 18px',
              fontSize: '13px'
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSaveCreds}
            className="btn-primary hover-scale"
            style={{
              padding: '9px 20px',
              fontSize: '13px',
              fontWeight: 700
            }}
          >
            <Save size={15} />
            <span>Save Configuration</span>
          </button>
        </div>
      </div>
    </div>
  );
}
