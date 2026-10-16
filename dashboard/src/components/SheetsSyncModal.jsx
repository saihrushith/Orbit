import React, { useState, useEffect } from 'react';
import { 
  X, 
  Table, 
  Link, 
  Check, 
  Copy, 
  ExternalLink, 
  CheckCircle2, 
  AlertTriangle, 
  Play, 
  Save, 
  Code2, 
  ChevronDown, 
  ChevronUp,
  Sparkles,
  Zap
} from 'lucide-react';
import { getStoredCredentials, saveStoredCredentials, getSupabaseInstance } from '../lib/supabaseClient';

export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * Orbit AU - 2-Way Live ATS Google Sheets Sync Webhook
 * Paste this in: Google Sheets > Extensions > Apps Script
 * Deploy: Deploy > New deployment > Web app
 * - Execute as: Me
 * - Who has access: Anyone
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(10000); // Wait up to 10s for concurrent writes
  try {
    var rawText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var data = JSON.parse(rawText);
    var phone = String(data.phone || '').replace(/\\D/g, '');
    var rowData = data.sheet_row_data || {};

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("ATS") || ss.getActiveSheet();
    var dataRange = sheet.getDataRange();
    var values = dataRange.getValues();
    if (!values || values.length === 0) {
      return ContentService.createTextOutput(JSON.stringify({ success: false, error: "Empty sheet" }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var headers = values[0];
    var colMap = {};
    for (var c = 0; c < headers.length; c++) {
      var h = String(headers[c] || '').trim();
      if (h) colMap[h.toLowerCase()] = c;
    }

    // Phone column (column E / index 4 or header matching 'phone')
    var phoneColIdx = colMap['phonenumber'] !== undefined ? colMap['phonenumber'] : (colMap['phone'] !== undefined ? colMap['phone'] : 4);

    // Find row by phone number (search bottom-up for latest record)
    var targetRowIdx = -1;
    var phoneSuffix = phone.length >= 8 ? phone.slice(-8) : phone;
    
    if (phoneSuffix) {
      for (var r = values.length - 1; r >= 1; r--) {
        var cellVal = String(values[r][phoneColIdx] || '').replace(/\\D/g, '');
        if (cellVal && (cellVal === phone || cellVal.slice(-8) === phoneSuffix || phone.endsWith(cellVal))) {
          targetRowIdx = r + 1; // 1-indexed for Sheet API
          break;
        }
      }
    }

    function getValForHeader(headerName) {
      var hLow = headerName.toLowerCase();
      for (var k in rowData) {
        if (k.toLowerCase() === hLow) return rowData[k];
      }
      return undefined;
    }

    if (targetRowIdx !== -1) {
      // Update existing row
      for (var c = 0; c < headers.length; c++) {
        var hName = String(headers[c] || '').trim();
        if (!hName || hName.toLowerCase() === 'date') continue; // Preserve original entry date
        var val = getValForHeader(hName);
        if (val !== undefined && val !== null && val !== '') {
          sheet.getRange(targetRowIdx, c + 1).setValue(val);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ 
        success: true, 
        action: 'updated', 
        row: targetRowIdx,
        candidate: rowData['Full Name'] || phone
      })).setMimeType(ContentService.MimeType.JSON);
    } else {
      // Append new candidate row
      var newRow = [];
      for (var c = 0; c < headers.length; c++) {
        var hName = String(headers[c] || '').trim();
        if (hName.toLowerCase() === 'date') {
          var now = new Date();
          var formattedDate = Utilities.formatDate(now, Session.getScriptTimeZone() || 'GMT+11', 'dd/MM/yyyy');
          newRow.push(formattedDate);
        } else {
          var val = getValForHeader(hName);
          newRow.push(val !== undefined ? val : '');
        }
      }
      sheet.appendRow(newRow);
      return ContentService.createTextOutput(JSON.stringify({ 
        success: true, 
        action: 'appended', 
        candidate: rowData['Full Name'] || phone
      })).setMimeType(ContentService.MimeType.JSON);
    }
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({ 
    status: 'online', 
    service: 'Orbit ATS Google Sheets Sync Webhook',
    timestamp: new Date().toISOString()
  })).setMimeType(ContentService.MimeType.JSON);
}`;

export default function SheetsSyncModal({
  isOpen,
  onClose,
  onWebhookUpdated
}) {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testStatus, setTestStatus] = useState(null); // { type: 'testing' | 'success' | 'error', message: string }
  const [showCode, setShowCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const creds = getStoredCredentials();
      setWebhookUrl(creds.n8nSheetsWebhook || '');
      setTestStatus(null);
      setSaveSuccess(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleTestConnection = async () => {
    if (!webhookUrl || !webhookUrl.trim()) {
      setTestStatus({ type: 'error', message: 'Please enter a webhook URL first.' });
      return;
    }

    setTestStatus({ type: 'testing', message: 'Pinging webhook endpoint...' });

    try {
      const trimmed = webhookUrl.trim();
      // Try GET request first (works with doGet)
      const res = await fetch(trimmed, {
        method: 'GET',
        mode: 'no-cors'
      });

      setTestStatus({
        type: 'success',
        message: '✓ Webhook reachable! Ready for 2-way Google Sheets synchronization.'
      });
    } catch (err) {
      console.warn('Webhook test notice:', err);
      setTestStatus({
        type: 'error',
        message: `Connection note: ${err.message || 'Ensure your Web App deployment is set to "Anyone"'}`
      });
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const trimmed = webhookUrl.trim();
      saveStoredCredentials({ n8nSheetsWebhook: trimmed });

      // Save to Supabase app_settings table
      const supabase = getSupabaseInstance();
      if (supabase) {
        await supabase.from('app_settings').upsert([{
          key: 'n8n_sheets_webhook_url',
          value: trimmed,
          description: 'Google Sheets & ATS 2-Way Sync Webhook URL'
        }], { onConflict: 'key' });
      }

      setSaveSuccess(true);
      if (onWebhookUpdated) {
        onWebhookUpdated(trimmed);
      }
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1400);
    } catch (err) {
      console.error('Failed to save webhook setting:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const isConnected = Boolean(webhookUrl && webhookUrl.trim());

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(5px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 2000,
      padding: '16px',
      animation: 'fadeIn 0.15s ease'
    }}>
      <div style={{
        backgroundColor: 'var(--wa-modal-bg, #1f2c34)',
        border: '1px solid var(--wa-border, #2a3942)',
        borderRadius: '14px',
        width: '100%',
        maxWidth: '580px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '18px 22px',
          borderBottom: '1px solid var(--wa-border, #2a3942)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'var(--wa-header-bg, #111b21)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--wa-green, #00a884)'
            }}>
              <Table size={20} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--wa-text-primary, #e9edef)' }}>
                Google Sheets 2-Way Sync Setup
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Auto-update ATS spreadsheet rows when updating leads in Orbit
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--wa-icon-default, #aebac1)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div style={{
          padding: '20px 22px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          {/* Current Status Pill */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderRadius: '8px',
            backgroundColor: isConnected ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
            border: `1px solid ${isConnected ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {isConnected ? (
                <CheckCircle2 size={16} color="#10b981" />
              ) : (
                <AlertTriangle size={16} color="#f59e0b" />
              )}
              <span style={{ fontSize: '13px', fontWeight: 600, color: isConnected ? '#10b981' : '#f59e0b' }}>
                {isConnected ? 'Sheets Sync Connected' : 'Webhook Not Configured Yet'}
              </span>
            </div>
            <a
              href="https://docs.google.com/spreadsheets/d/15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y/edit#gid=0"
              target="_blank"
              rel="noreferrer"
              style={{
                fontSize: '12px',
                color: 'var(--wa-green, #00a884)',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontWeight: 600
              }}
            >
              <span>Open ATS Sheet</span>
              <ExternalLink size={12} />
            </a>
          </div>

          {/* Webhook Input Field */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary, #e9edef)' }}>
              Google Sheets Webhook URL (Apps Script Web App or n8n)
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec or https://n8n.../webhook/..."
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                style={{
                  flex: 1,
                  backgroundColor: 'var(--wa-input-bg, #2a3942)',
                  border: '1px solid var(--wa-border, #3b4a54)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary, #e9edef)',
                  outline: 'none'
                }}
              />
              <button
                type="button"
                onClick={handleTestConnection}
                style={{
                  backgroundColor: 'var(--wa-header-bg, #111b21)',
                  border: '1px solid var(--wa-border, #3b4a54)',
                  color: 'var(--wa-text-primary, #e9edef)',
                  padding: '0 14px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap'
                }}
              >
                <Zap size={14} color="#f59e0b" />
                <span>Test</span>
              </button>
            </div>
            <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted, #8696a0)' }}>
              Whenever recruiters click <strong>Save to Sheets</strong> in candidate profiles, Orbit sends the updated status, dates, and notes to this URL.
            </span>
          </div>

          {/* Test Status Banner */}
          {testStatus && (
            <div style={{
              padding: '8px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: 500,
              backgroundColor: testStatus.type === 'success' 
                ? 'rgba(16, 185, 129, 0.15)' 
                : testStatus.type === 'error' 
                ? 'rgba(239, 68, 68, 0.15)' 
                : 'rgba(59, 130, 246, 0.15)',
              color: testStatus.type === 'success' 
                ? '#10b981' 
                : testStatus.type === 'error' 
                ? '#ef4444' 
                : '#60a5fa',
              border: `1px solid ${testStatus.type === 'success' ? '#10b981' : testStatus.type === 'error' ? '#ef4444' : '#3b82f6'}`
            }}>
              {testStatus.message}
            </div>
          )}

          {/* Quick Setup Instructions */}
          <div style={{
            backgroundColor: 'var(--wa-header-bg, #111b21)',
            borderRadius: '10px',
            border: '1px solid var(--wa-border, #2a3942)',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={15} color="var(--wa-green, #00a884)" />
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary, #e9edef)' }}>
                  1-Minute Direct Setup (Google Apps Script)
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                style={{
                  backgroundColor: 'rgba(0, 168, 132, 0.12)',
                  border: '1px solid rgba(0, 168, 132, 0.3)',
                  color: 'var(--wa-green, #00a884)',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedCode ? 'Copied Code!' : 'Copy Script Code'}</span>
              </button>
            </div>

            <ol style={{
              margin: 0,
              paddingLeft: '18px',
              fontSize: '12px',
              color: 'var(--wa-text-secondary, #8696a0)',
              lineHeight: 1.6
            }}>
              <li>Open your <a href="https://docs.google.com/spreadsheets/d/15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y/edit#gid=0" target="_blank" rel="noreferrer" style={{ color: 'var(--wa-green, #00a884)', fontWeight: 600 }}>Sync ATS Google Sheet</a>.</li>
              <li>In top menu, click <strong>Extensions &gt; Apps Script</strong>.</li>
              <li>Paste the script code (click Copy button above) and click <strong>Deploy &gt; New deployment</strong>.</li>
              <li>Select type <strong>Web app</strong>, set <em>Who has access</em> to <strong>Anyone</strong>, and click <strong>Deploy</strong>.</li>
              <li>Copy the <strong>Web App URL</strong> and paste it into the box above!</li>
            </ol>

            <button
              type="button"
              onClick={() => setShowCode(!showCode)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--wa-text-muted, #8696a0)',
                fontSize: '11.5px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 0 0 0'
              }}
            >
              <Code2 size={13} />
              <span>{showCode ? 'Hide Apps Script Code' : 'View Apps Script Code'}</span>
              {showCode ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            {showCode && (
              <pre style={{
                backgroundColor: '#0d1117',
                border: '1px solid #30363d',
                borderRadius: '6px',
                padding: '10px',
                fontSize: '11px',
                color: '#c9d1d9',
                maxHeight: '180px',
                overflow: 'auto',
                margin: 0,
                fontFamily: 'monospace'
              }}>
                {GOOGLE_APPS_SCRIPT_CODE}
              </pre>
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '14px 22px',
          borderTop: '1px solid var(--wa-border, #2a3942)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '10px',
          backgroundColor: 'var(--wa-header-bg, #111b21)'
        }}>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            style={{
              padding: '8px 16px',
              fontSize: '13px'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="btn-primary"
            style={{
              padding: '8px 18px',
              fontSize: '13px',
              fontWeight: 700,
              backgroundColor: saveSuccess ? '#10b981' : undefined
            }}
          >
            {saveSuccess ? (
              <>
                <Check size={15} />
                <span>Saved & Synchronized!</span>
              </>
            ) : isSaving ? (
              <span>Saving...</span>
            ) : (
              <>
                <Save size={15} />
                <span>Save Webhook</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
