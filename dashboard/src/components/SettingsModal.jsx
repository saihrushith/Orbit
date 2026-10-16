import React, { useState, useEffect } from 'react';
import { 
  X, 
  Database, 
  Key, 
  CheckCircle, 
  AlertCircle, 
  Copy, 
  Check, 
  Lock, 
  Save, 
  ExternalLink,
  Code2,
  Send,
  Table,
  Zap,
  RefreshCw
} from 'lucide-react';
import { 
  getStoredCredentials, 
  saveStoredCredentials, 
  testSupabaseConnection 
} from '../lib/supabaseClient';
import { GOOGLE_APPS_SCRIPT_CODE } from './SheetsSyncModal';

export default function SettingsModal({ isOpen, onClose, onRefreshData }) {
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseKey, setSupabaseKey] = useState('');
  const [waPhoneId1, setWaPhoneId1] = useState('1332437583293252');
  const [waPhoneId2, setWaPhoneId2] = useState('1326541553874195');
  const [waToken, setWaToken] = useState('');
  const [n8nSheetsWebhook, setN8nSheetsWebhook] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [isTesting, setIsTesting] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [activeTab, setActiveTab] = useState('supabase');

  useEffect(() => {
    if (isOpen) {
      const creds = getStoredCredentials();
      setSupabaseUrl(creds.supabaseUrl);
      setSupabaseKey(creds.supabaseKey);
      setWaPhoneId1(creds.waPhoneId1 || '1332437583293252');
      setWaPhoneId2(creds.waPhoneId2 || '1326541553874195');
      setWaToken(creds.waToken);
      setN8nSheetsWebhook(creds.n8nSheetsWebhook || '');
      setTestResult(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveCreds = () => {
    saveStoredCredentials({ 
      supabaseUrl, 
      supabaseKey, 
      waPhoneId1, 
      waPhoneId2, 
      waToken,
      n8nSheetsWebhook
    });
    if (newPassword.trim()) {
      localStorage.setItem('orbit_custom_passcode', newPassword.trim());
    }
    if (onRefreshData) onRefreshData();
    alert('Settings and Webhook configuration saved successfully!');
    onClose();
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    saveStoredCredentials({ 
      supabaseUrl, 
      supabaseKey, 
      waPhoneId1, 
      waPhoneId2, 
      waToken,
      n8nSheetsWebhook
    });
    const res = await testSupabaseConnection();
    setIsTesting(false);
    setTestResult(res);
  };

  const copySqlSchema = () => {
    const sqlText = `-- Orbit AU Supabase Setup & Migration
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone VARCHAR(30) UNIQUE NOT NULL,
    name VARCHAR(120),
    email VARCHAR(160),
    profession VARCHAR(100),
    registration_status VARCHAR(100),
    registration_eta VARCHAR(100),
    english_test_type VARCHAR(50),
    english_scores JSONB DEFAULT '{}'::jsonb,
    english_eta VARCHAR(100),
    relocation_preference VARCHAR(100),
    lead_status VARCHAR(20) DEFAULT 'warm' CHECK (lead_status IN ('hot', 'warm', 'cold')),
    lead_source VARCHAR(100) DEFAULT 'Organic/Direct',
    campaign VARCHAR(150),
    ai_qualification VARCHAR(80) DEFAULT 'Under Review',
    human_handover_required BOOLEAN DEFAULT false,
    recruiter_notes TEXT DEFAULT '',
    outcome VARCHAR(100) DEFAULT 'In progress',
    last_message TEXT DEFAULT '',
    last_message_at TIMESTAMPTZ DEFAULT NOW(),
    unread_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ATS & Salesforce Migration Columns
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS alternate_email VARCHAR(160) DEFAULT 'mkleads@gmail.com';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS region VARCHAR(80) DEFAULT 'Australia';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS position VARCHAR(120);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS ats_references VARCHAR(120) DEFAULT 'Marketing Leads';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS ats_status VARCHAR(80) DEFAULT 'Sourced';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS screening_date VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS candidate_followup_date VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS latest_comments TEXT DEFAULT '';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS new_comments TEXT DEFAULT '';
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS salesforce_id VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS current_country VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS current_city VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS qualification VARCHAR(120);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS experience_years VARCHAR(50);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS skills_assessment VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS current_visa VARCHAR(80);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS visa_expiry VARCHAR(50);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS meeting_time_melbourne VARCHAR(100);
ALTER TABLE public.conversations ADD COLUMN IF NOT EXISTS custom_fields JSONB DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender_phone VARCHAR(30) NOT NULL,
    sender_type VARCHAR(20) NOT NULL CHECK (sender_type IN ('candidate', 'ai', 'human')),
    sender_name VARCHAR(120),
    body TEXT NOT NULL,
    message_id VARCHAR(120),
    status VARCHAR(20) DEFAULT 'delivered' CHECK (status IN ('sent', 'delivered', 'read')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon all on conversations" ON public.conversations FOR ALL USING (true);
CREATE POLICY "Allow anon all on messages" ON public.messages FOR ALL USING (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
`;
    navigator.clipboard.writeText(sqlText);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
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
            { id: 'supabase', label: '1. Supabase' },
            { id: 'sheets', label: '2. Google Sheets & ATS' },
            { id: 'n8n', label: '3. n8n Push Node' },
            { id: 'whatsapp', label: '4. WhatsApp API' },
            { id: 'auth', label: '5. Passcode' }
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
          
          {/* TAB 1: SUPABASE */}
          {activeTab === 'supabase' && (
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
                <strong>How it works:</strong> The dashboard communicates directly with your Supabase PostgreSQL database using Supabase JS client with Realtime WebSockets. When n8n pushes messages, the dashboard updates instantaneously without page refresh.
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  Supabase Project URL
                </label>
                <input
                  type="text"
                  placeholder="https://xyzabcdefghijklm.supabase.co"
                  value={supabaseUrl}
                  onChange={(e) => setSupabaseUrl(e.target.value)}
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
                  Found in your Supabase Dashboard → Settings → API → Project URL.
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  Supabase Public Anon API Key
                </label>
                <input
                  type="password"
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  value={supabaseKey}
                  onChange={(e) => setSupabaseKey(e.target.value)}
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
                  Found in your Supabase Dashboard → Settings → API → Project API Keys (anon public).
                </span>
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
                  {isTesting ? 'Testing...' : 'Test Supabase Connection'}
                </button>

                <button
                  type="button"
                  onClick={copySqlSchema}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--wa-header-bg)',
                    color: 'var(--wa-text-primary)',
                    border: '1px solid var(--wa-border)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  {copiedSql ? <Check size={15} color="var(--wa-green)" /> : <Copy size={15} />}
                  <span>{copiedSql ? 'SQL Schema Copied!' : 'Copy SQL Schema'}</span>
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
                      ? 'Connected successfully to Supabase! Conversations and Realtime are active.' 
                      : `Connection error: ${testResult.error}`}
                  </span>
                </div>
              )}
            </>
          )}

          {/* TAB 2: GOOGLE SHEETS & ATS SYNC */}
          {activeTab === 'sheets' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '13px', color: 'var(--wa-text-primary)' }}>
              <div style={{
                backgroundColor: 'rgba(0, 168, 132, 0.08)',
                border: '1px solid rgba(0, 168, 132, 0.3)',
                borderRadius: '8px',
                padding: '12px 16px',
                lineHeight: '1.5'
              }}>
                <strong>Selective Changed-Field Synchronization:</strong>
                <p style={{ margin: '4px 0 0 0', color: 'var(--wa-text-secondary)', fontSize: '12.5px' }}>
                  Whenever you modify any field in the right-side Lead Intelligence CRM drawer (e.g. ATS Pipeline Status, Screening Date, Position, or Recruiter Comments), the dashboard sends only the changed field. Your n8n workflow updates the Google Sheet row, which automatically syncs to ATS and patches Salesforce!
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                    Google Sheets / n8n Webhook URL (Live 2-Way Sync)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
                      setCopiedScript(true);
                      setTimeout(() => setCopiedScript(false), 2000);
                    }}
                    style={{
                      backgroundColor: 'rgba(0, 168, 132, 0.12)',
                      border: '1px solid rgba(0, 168, 132, 0.3)',
                      color: 'var(--wa-green)',
                      padding: '3px 8px',
                      borderRadius: '5px',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    {copiedScript ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedScript ? 'Copied Script!' : 'Copy Apps Script Code'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="https://script.google.com/macros/s/.../exec or https://your-n8n.../webhook/..."
                  value={n8nSheetsWebhook}
                  onChange={(e) => setN8nSheetsWebhook(e.target.value)}
                  style={{
                    backgroundColor: 'var(--wa-header-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '8px',
                    padding: '9px 12px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
                  Paste either a <strong>Google Apps Script Web App URL</strong> (click "Copy Apps Script Code" above) or an <strong>n8n Webhook URL</strong>. When saved, updates in candidate profiles automatically sync live to Google Sheets!
                </span>
              </div>

              <div style={{ backgroundColor: 'var(--wa-header-bg)', padding: '14px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <strong style={{ color: 'var(--wa-green)' }}>Payload dispatched on cell update:</strong>
                <pre style={{
                  backgroundColor: '#1f2937',
                  padding: '10px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#e5e7eb',
                  overflowX: 'auto',
                  marginTop: '8px',
                  fontFamily: 'monospace'
                }}>
{`{
  "phone": "6282240451705",
  "timestamp": "2026-10-09T06:50:00.000Z",
  "changed_fields": {
    "ats_status": "Ready for Submission",
    "screening_date": "2026-10-12 14:00 AEDT",
    "position": "Scania Heavy Vehicle Technician"
  },
  "sheet_row_data": {
    "Phone": "+62 822 4045 1705",
    "Position": "Scania Heavy Vehicle Technician",
    "Status": "Ready for Submission",
    "Screening Date": "2026-10-12 14:00 AEDT"
  }
}`}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 3: N8N INTEGRATION */}
          {activeTab === 'n8n' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '13px', color: 'var(--wa-text-primary)' }}>
              <p style={{ margin: 0, lineHeight: '1.6', color: 'var(--wa-text-secondary)' }}>
                You don't need to change any of your core workflow logic in n8n. Simply add 2 standard <strong>HTTP Request</strong> or <strong>Supabase</strong> nodes:
              </p>

              <div style={{ backgroundColor: 'var(--wa-header-bg)', padding: '14px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <strong style={{ color: 'var(--wa-green)' }}>1. Inbound Push (After "Parse Messages" in n8n):</strong>
                <p style={{ color: 'var(--wa-text-muted)', margin: '4px 0 8px 0', fontSize: '12px' }}>
                  Whenever a WhatsApp message arrives, send an HTTP POST or Supabase insert:
                </p>
                <pre style={{
                  backgroundColor: '#1f2937',
                  padding: '10px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#e5e7eb',
                  overflowX: 'auto',
                  fontFamily: 'monospace'
                }}>
{`// POST to Supabase REST: https://<project>.supabase.co/rest/v1/messages
// Headers: apikey: <anon_key>, Authorization: Bearer <anon_key>
{
  "sender_phone": "{{ $json.senderPhone }}",
  "sender_type": "candidate",
  "sender_name": "{{ $json.senderName }}",
  "body": "{{ $json.userMessage }}",
  "message_id": "{{ $json.messageId }}"
}`}
                </pre>
              </div>

              <div style={{ backgroundColor: 'var(--wa-header-bg)', padding: '14px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <strong style={{ color: '#8b5cf6' }}>2. AI Reply Push (After "Apply AI Result" in n8n):</strong>
                <p style={{ color: 'var(--wa-text-muted)', margin: '4px 0 8px 0', fontSize: '12px' }}>
                  Whenever Shelly AI generates a response, push it right to Supabase:
                </p>
                <pre style={{
                  backgroundColor: '#1f2937',
                  padding: '10px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#e5e7eb',
                  overflowX: 'auto',
                  fontFamily: 'monospace'
                }}>
{`// POST to Supabase REST: https://<project>.supabase.co/rest/v1/messages
{
  "sender_phone": "{{ $json.senderPhone }}",
  "sender_type": "ai",
  "sender_name": "Shelly AI (Orbit)",
  "body": "{{ $json.replyMessage }}"
}`}
                </pre>
              </div>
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
                  placeholder="EAABw..."
                  value={waToken}
                  onChange={(e) => setWaToken(e.target.value)}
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
                  Permanent token with <code>whatsapp_business_messaging</code> permissions.
                </span>
              </div>
            </div>
          )}

          {/* TAB 5: MASTER AUTH */}
          {activeTab === 'auth' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <p style={{ fontSize: '13px', color: 'var(--wa-text-secondary)', margin: 0, lineHeight: '1.5' }}>
                Manage the team master passcode. Any team member can use this credential to log in from their own browser simultaneously.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  Update Master Team Passcode
                </label>
                <input
                  type="password"
                  placeholder="Enter new master passcode"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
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
                  Set a secure team master passcode for authorized personnel.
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
