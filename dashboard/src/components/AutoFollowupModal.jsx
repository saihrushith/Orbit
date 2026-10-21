import React, { useState, useEffect } from 'react';
import { 
  X, 
  Zap, 
  ShieldCheck, 
  AlertTriangle, 
  Play, 
  Pause, 
  RotateCw, 
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { 
  getAutoFollowupMetrics, 
  isAutoFollowupEnabled, 
  setAutoFollowupEnabled, 
  loadAutoFollowupEnabled,
  evaluateConversationFollowup,
  runAutoFollowupNow
} from '../lib/autoFollowupEngine';
import { determineLeadBranch, BRANCHES } from '../lib/teamAuth';

export default function AutoFollowupModal({ 
  isOpen, 
  onClose, 
  conversations = []
}) {
  const [isEnabled, setIsEnabled] = useState(isAutoFollowupEnabled());
  const [isRunningScan, setIsRunningScan] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [tick, setTick] = useState(0);

  // Read the shared on/off switch from the database each time the modal opens
  useEffect(() => {
    if (!isOpen) return;
    loadAutoFollowupEnabled().then(setIsEnabled).catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    const handleToggle = () => setIsEnabled(isAutoFollowupEnabled());
    const handleDispatched = () => setTick(t => t + 1);

    window.addEventListener('orbit:auto_followup_toggle', handleToggle);
    window.addEventListener('orbit:auto_followup_dispatched', handleDispatched);

    return () => {
      window.removeEventListener('orbit:auto_followup_toggle', handleToggle);
      window.removeEventListener('orbit:auto_followup_dispatched', handleDispatched);
    };
  }, []);

  if (!isOpen) return null;

  const metrics = getAutoFollowupMetrics(conversations);

  // Evaluate all stalled conversations
  const evaluatedLeads = conversations.map(c => ({
    conversation: c,
    eval: evaluateConversationFollowup(c),
    branch: determineLeadBranch(c)
  })).filter(x => x.eval.isStalled);

  const eligibleLeads = evaluatedLeads.filter(x => x.eval.eligible);
  const waitingLeads = evaluatedLeads.filter(x => !x.eval.eligible && !x.eval.windowExpired);
  const expiredLeads = evaluatedLeads.filter(x => x.eval.windowExpired);

  const handleToggle = async () => {
    const next = !isEnabled;
    const res = await setAutoFollowupEnabled(next);
    if (res.success) {
      setIsEnabled(next);
    } else {
      window.alert('Could not change the auto follow-up switch (admins only): ' + res.error);
    }
  };

  const handleManualScanNow = async () => {
    setIsRunningScan(true);
    setScanResult(null);
    try {
      const res = await runAutoFollowupNow();
      setScanResult({ sentCount: res.sent, failedCount: res.failed, status: res.status });
      setTick(t => t + 1);
    } catch (err) {
      setScanResult({ error: err.message });
    } finally {
      setIsRunningScan(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      padding: '20px'
    }}>
      <div style={{
        backgroundColor: 'var(--wa-modal-bg, #111b21)',
        border: '1px solid var(--wa-border, rgba(134, 150, 160, 0.2))',
        borderRadius: '16px',
        width: '820px',
        maxWidth: '100%',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.8)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid var(--wa-border, rgba(134, 150, 160, 0.2))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'var(--wa-header-bg, #202c33)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#00a884',
              border: '1px solid rgba(0, 168, 132, 0.3)'
            }}>
              <Zap size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--wa-text-primary, #e9edef)', margin: 0 }}>
                  Automated Follow-Up Engine
                </h2>
                <span style={{
                  padding: '2px 8px',
                  borderRadius: '10px',
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: isEnabled ? 'rgba(0, 168, 132, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                  color: isEnabled ? '#00a884' : '#ef4444',
                  border: `1px solid ${isEnabled ? '#00a884' : '#ef4444'}`
                }}>
                  {isEnabled ? '● ENGINE ACTIVE (RUNNING)' : '○ PAUSED'}
                </span>
              </div>
              <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary, #8696a0)' }}>
                Sends as many follow-ups as can fit with at least 3h gap • If inactive for 24h, leaves them alone (Zero Meta Fees)
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              onClick={handleToggle}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                backgroundColor: isEnabled ? 'rgba(239, 68, 68, 0.15)' : 'rgba(0, 168, 132, 0.15)',
                color: isEnabled ? '#ef4444' : '#00a884',
                border: `1px solid ${isEnabled ? '#ef4444' : '#00a884'}`,
                cursor: 'pointer'
              }}
            >
              {isEnabled ? <><Pause size={14} /> Pause Engine</> : <><Play size={14} /> Resume Engine</>}
            </button>

            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--wa-text-muted, #8696a0)',
                cursor: 'pointer',
                padding: '4px'
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Body Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Key Metrics Banner */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
            <div style={{
              backgroundColor: 'var(--wa-sidebar-bg, #111b21)',
              border: '1px solid var(--wa-border, rgba(134, 150, 160, 0.2))',
              borderRadius: '12px',
              padding: '14px',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#00a884' }}>
                {eligibleLeads.length}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
                DUE NOW (3h–24h)
              </div>
            </div>

            <div style={{
              backgroundColor: 'var(--wa-sidebar-bg, #111b21)',
              border: '1px solid var(--wa-border, rgba(134, 150, 160, 0.2))',
              borderRadius: '12px',
              padding: '14px',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#3b82f6' }}>
                {metrics.totalSent}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
                TOTAL AUTO-SENT
              </div>
            </div>

            <div style={{
              backgroundColor: 'var(--wa-sidebar-bg, #111b21)',
              border: '1px solid var(--wa-border, rgba(134, 150, 160, 0.2))',
              borderRadius: '12px',
              padding: '14px',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#eab308' }}>
                {waitingLeads.length}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
                WAITING 3H TIMER
              </div>
            </div>

            <div style={{
              backgroundColor: 'var(--wa-sidebar-bg, #111b21)',
              border: '1px solid var(--wa-border, rgba(134, 150, 160, 0.2))',
              borderRadius: '12px',
              padding: '14px',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#10b981' }}>
                $0.00
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
                META CHARGES (FREE)
              </div>
            </div>
          </div>

          {/* Trigger Scan Bar */}
          <div style={{
            backgroundColor: 'rgba(0, 168, 132, 0.08)',
            border: '1px solid rgba(0, 168, 132, 0.3)',
            borderRadius: '12px',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div>
              <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                Server Scanner: runs on a schedule, even when no dashboard is open
              </div>
              <div style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
                Scans candidates, verifies 3h inactivity, and delivers the natural reminder without names.
              </div>
            </div>

            <button
              onClick={handleManualScanNow}
              disabled={isRunningScan}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 18px',
                borderRadius: '8px',
                backgroundColor: '#00a884',
                color: '#fff',
                fontSize: '13px',
                fontWeight: 700,
                border: 'none',
                cursor: isRunningScan ? 'not-allowed' : 'pointer',
                opacity: isRunningScan ? 0.7 : 1
              }}
            >
              <RotateCw size={15} className={isRunningScan ? 'animate-spin' : ''} />
              {isRunningScan ? 'Scanning & Sending...' : '⚡ Scan & Send Now'}
            </button>
          </div>

          {scanResult && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '12.5px',
              backgroundColor: scanResult.error ? 'rgba(239, 68, 68, 0.15)' : 'rgba(0, 168, 132, 0.15)',
              color: scanResult.error ? '#ef4444' : '#00a884',
              border: `1px solid ${scanResult.error ? '#ef4444' : '#00a884'}`
            }}>
              {scanResult.error
                ? `Error: ${scanResult.error}`
                : scanResult.status === 'disabled'
                  ? 'Auto follow-up is switched off. Turn it on to send reminders.'
                  : `✓ Scan complete: Dispatched ${scanResult.sentCount} automated follow-up messages${scanResult.failedCount ? ` (${scanResult.failedCount} failed)` : ''}!`}
            </div>
          )}

          {/* Natural Message Template Preview */}
          <div style={{
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '12px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={15} color="#00a884" />
              <span>Multi-Stage Natural Follow-Ups (At least 3h gap • Left alone after 24h • No names)</span>
            </div>
            
            <div style={{
              backgroundColor: 'rgba(0, 168, 132, 0.06)',
              padding: '10px 14px',
              borderRadius: '8px',
              borderLeft: '3px solid #00a884',
              fontSize: '12px',
              color: 'var(--wa-text-primary)',
              lineHeight: 1.4
            }}>
              <strong>Stage 1 (after 3h inactivity):</strong><br />
              "Hi! 👋 Just checking in—it looks like you haven't answered the last question. Could you please let us know so we can guide you on the next steps? 🇦🇺"
            </div>

            <div style={{
              backgroundColor: 'rgba(59, 130, 246, 0.06)',
              padding: '10px 14px',
              borderRadius: '8px',
              borderLeft: '3px solid #3b82f6',
              fontSize: '12px',
              color: 'var(--wa-text-primary)',
              lineHeight: 1.4
            }}>
              <strong>Stage 2 (after 6h inactivity):</strong><br />
              "Hi! Following up on our previous note—you haven't answered the last question yet. Whenever you have a moment, please reply so our team can review your profile! 🙂"
            </div>

            <div style={{
              backgroundColor: 'rgba(168, 85, 247, 0.06)',
              padding: '10px 14px',
              borderRadius: '8px',
              borderLeft: '3px solid #a855f7',
              fontSize: '12px',
              color: 'var(--wa-text-primary)',
              lineHeight: 1.4
            }}>
              <strong>Stage 3+ (every 3h up to 24h):</strong><br />
              "Hi! Just a quick check-in—you haven't answered the last question. Whenever you have a second, please send your answer so we can keep things moving! 📄"
            </div>

            <div style={{
              backgroundColor: 'rgba(239, 68, 68, 0.06)',
              padding: '8px 12px',
              borderRadius: '6px',
              fontSize: '11.5px',
              color: 'var(--wa-text-secondary)',
              border: '1px dashed rgba(239, 68, 68, 0.3)'
            }}>
              🛑 <strong>24h Hard Cutoff:</strong> If candidate reaches 24 hours of total inactivity, the engine leaves them alone completely. Zero template charges.
            </div>
          </div>

          {/* Stalled Candidates Queue */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0 }}>
              Candidates in Follow-Up Window ({evaluatedLeads.length})
            </h3>

            {evaluatedLeads.length === 0 ? (
              <div style={{
                padding: '24px',
                borderRadius: '10px',
                textAlign: 'center',
                backgroundColor: 'var(--wa-sidebar-bg)',
                border: '1px dashed var(--wa-border)',
                color: 'var(--wa-text-secondary)',
                fontSize: '13px'
              }}>
                ✓ All candidates are up to date! No stalled leads needing follow-up right now.
              </div>
            ) : (
              <div style={{
                maxHeight: '260px',
                overflowY: 'auto',
                border: '1px solid var(--wa-border)',
                borderRadius: '10px',
                backgroundColor: 'var(--wa-sidebar-bg)'
              }}>
                {evaluatedLeads.map(({ conversation: c, eval: ev, branch }) => (
                  <div
                    key={c.id || c.phone}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid var(--wa-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '12.5px'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                        {c.name || 'Candidate'} • <span style={{ color: 'var(--wa-text-secondary)', fontWeight: 500 }}>{c.phone}</span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', marginTop: '2px' }}>
                        Branch: <strong>{BRANCHES[branch]?.shortName || branch}</strong> • Inactive for: <strong style={{ color: ev.eligible ? '#00a884' : '#eab308' }}>{ev.inactivityHours || 0}h</strong>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <span style={{
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '10.5px',
                        fontWeight: 700,
                        backgroundColor: ev.eligible ? 'rgba(0, 168, 132, 0.15)' : 'rgba(234, 179, 8, 0.15)',
                        color: ev.eligible ? '#00a884' : '#eab308'
                      }}>
                        {ev.eligible ? '⚡ DUE FOR AUTO-SEND' : ev.reason}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
