import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Flame, 
  Sun, 
  Snowflake, 
  AlertTriangle, 
  CheckCircle, 
  Copy, 
  Check, 
  Briefcase, 
  FileCheck, 
  Languages, 
  MapPin, 
  Mail, 
  Phone, 
  Share2, 
  Save, 
  Trash2,
  Calendar,
  Clock,
  Layers,
  Sparkles,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Database,
  Table,
  RotateCw,
  Lock,
  Unlock,
  RotateCcw,
  Link
} from 'lucide-react';
import { fetchCandidateFromSheets } from '../lib/sheetsClient';
import { computeLeadIntelligenceScore } from '../lib/formatters';
import { getStoredCredentials } from '../lib/supabaseClient';
import CvParserModal from './CvParserModal';
import SheetsSyncModal from './SheetsSyncModal';

export default function LeadDetailsDrawer({
  conversation,
  isOpen,
  onClose,
  onUpdateStatus,
  onUpdateNotes,
  onToggleHandover,
  onDeleteLead,
  onUpdateLead,
  isMobile = false
}) {
  const [formData, setFormData] = useState({});
  const [initialData, setInitialData] = useState({});
  const [copiedField, setCopiedField] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isFetchingFromSheets, setIsFetchingFromSheets] = useState(false);
  const [sheetStatus, setSheetStatus] = useState(null);
  const [activeSection, setActiveSection] = useState('ats'); // 'ats' | 'qualification' | 'visa' | 'notes'
  const [showCvParserModal, setShowCvParserModal] = useState(false);
  const [showSheetsSyncModal, setShowSheetsSyncModal] = useState(false);
  const [configuredWebhook, setConfiguredWebhook] = useState(() => getStoredCredentials()?.n8nSheetsWebhook || '');
  const currentConvIdRef = useRef(null);

  const handleApplyExtractedData = (extractedData) => {
    setFormData(prev => ({
      ...prev,
      ...extractedData
    }));
    if (onUpdateLead) {
      onUpdateLead(conversation.id, conversation.phone, extractedData, extractedData);
    }
    setSheetStatus({
      message: '✓ Extracted CV credentials applied & saved to CRM!',
      type: 'success'
    });
    setTimeout(() => setSheetStatus(null), 4000);
  };

  const extractLeadFields = (conv) => ({
    name: conv.name || '',
    email: conv.email || '',
    alternate_email: conv.alternate_email || 'mkleads@gmail.com',
    phone: conv.phone || '',
    position: conv.position || conv.profession || '',
    profession: conv.profession || conv.position || '',
    region: conv.region || 'Australia',
    ats_references: conv.ats_references || 'Marketing Leads',
    ats_status: conv.ats_status || 'Sourced',
    screening_date: conv.screening_date || conv.meeting_time_melbourne || '',
    candidate_followup_date: conv.candidate_followup_date || '',
    latest_comments: conv.latest_comments || '',
    new_comments: conv.new_comments || '',
    recruiter_notes: conv.recruiter_notes || '',
    salesforce_id: conv.salesforce_id || '',
    current_country: conv.current_country || '',
    current_city: conv.current_city || '',
    qualification: conv.qualification || conv.course || '',
    experience_years: conv.experience_years || '',
    registration_status: conv.registration_status || 'Not started',
    skills_assessment: conv.skills_assessment || '',
    english_test_type: conv.english_test_type || '',
    english_scores: conv.english_scores || conv.points_score || '',
    current_visa: conv.current_visa || conv.visa_interested || '',
    visa_expiry: conv.visa_expiry || '',
    relocation_preference: conv.relocation_preference || '',
    lead_source: conv.lead_source || 'Organic/Direct',
    campaign: conv.campaign || '',
    ai_qualification: conv.ai_qualification || 'Under Review',
    outcome: conv.outcome || 'In progress',
    meeting_time_melbourne: conv.meeting_time_melbourne || '',
    // Detailed Visa Sheet Fields
    visit_purpose: conv.visit_purpose || conv.custom_fields?.visit_purpose || '',
    stay_duration: conv.stay_duration || conv.custom_fields?.stay_duration || '',
    funds_status: conv.funds_status || conv.custom_fields?.funds_status || '',
    employment_status: conv.employment_status || conv.custom_fields?.employment_status || '',
    travel_timeline: conv.travel_timeline || conv.custom_fields?.travel_timeline || '',
    previous_application: conv.previous_application || conv.custom_fields?.previous_application || '',
    australia_contacts: conv.australia_contacts || conv.custom_fields?.australia_contacts || '',
    passport_status: conv.passport_status || conv.custom_fields?.passport_status || '',
    assistance_timeline: conv.assistance_timeline || conv.custom_fields?.assistance_timeline || '',
    points_score: conv.points_score || conv.custom_fields?.points_score || '',
    eoi_status: conv.eoi_status || conv.custom_fields?.eoi_status || '',
    citizenship_country: conv.citizenship_country || conv.custom_fields?.citizenship_country || '',
    age: conv.age || conv.custom_fields?.age || '',
    valid_passport: conv.valid_passport || conv.custom_fields?.valid_passport || '',
    previous_working_holiday_visa: conv.previous_working_holiday_visa || conv.custom_fields?.previous_working_holiday_visa || '',
    sufficient_funds: conv.sufficient_funds || conv.custom_fields?.sufficient_funds || '',
    job_interest: conv.job_interest || conv.custom_fields?.job_interest || '',
    wants_guidance: conv.wants_guidance || conv.custom_fields?.wants_guidance || '',
    study_status: conv.study_status || conv.custom_fields?.study_status || '',
    course: conv.course || conv.custom_fields?.course || '',
    qualification_level: conv.qualification_level || conv.custom_fields?.qualification_level || '',
    institution: conv.institution || conv.custom_fields?.institution || '',
    completion_date: conv.completion_date || conv.custom_fields?.completion_date || '',
    previous_485_476: conv.previous_485_476 || conv.custom_fields?.previous_485_476 || ''
  });

  const handleFetchFromSheets = async (silent = false, targetConv = null) => {
    const conv = targetConv || conversation;
    if (!conv || (!conv.phone && !conv.name)) return;

    setIsFetchingFromSheets(true);
    if (!silent) setSheetStatus({ message: 'Searching Google Sheets...', type: 'info' });

    try {
      const match = await fetchCandidateFromSheets(conv.phone, conv.name, conv, !silent);
      if (match && match.matched && match.fields) {
        const fields = match.fields;
        const finalPos = (fields.position && fields.position !== 'Awaiting Sector Selection')
          ? fields.position
          : (fields.occupation || fields.course || (conv.position && conv.position !== 'Awaiting Sector Selection' ? conv.position : (fields.position || conv.position || '')));
        const finalProf = (fields.profession && fields.profession !== 'Awaiting Sector Selection')
          ? fields.profession
          : (fields.occupation || finalPos || (conv.profession && conv.profession !== 'Awaiting Sector Selection' ? conv.profession : (fields.profession || conv.profession || '')));

        const updated = {
          name: fields.name && fields.name !== 'Candidate' ? fields.name : (conv.name || fields.name || ''),
          phone: conv.phone || fields.phone || '',
          email: fields.email ? fields.email : (conv.email || ''),
          alternate_email: fields.alternate_email || conv.alternate_email || 'mkleads@gmail.com',
          position: finalPos,
          profession: finalProf,
          occupation: fields.occupation || finalPos,
          region: (fields.region && fields.region !== 'Australia') ? fields.region : (conv.region || fields.region || 'Australia'),
          ats_references: fields.ats_references || conv.ats_references || 'Marketing Leads',
          ats_status: fields.ats_status || conv.ats_status || 'Sourced',
          screening_date: fields.screening_date ? fields.screening_date : (conv.screening_date || ''),
          candidate_followup_date: fields.candidate_followup_date ? fields.candidate_followup_date : (conv.candidate_followup_date || ''),
          new_comments: fields.new_comments ? fields.new_comments : (conv.new_comments || ''),
          latest_comments: fields.latest_comments ? fields.latest_comments : (conv.latest_comments || ''),
          recruiter_notes: fields.recruiter_notes ? fields.recruiter_notes : (conv.recruiter_notes || ''),
          salesforce_id: fields.salesforce_id !== undefined ? fields.salesforce_id : (conv.salesforce_id || ''),
          current_country: fields.current_country || conv.current_country || '',
          current_city: fields.current_city || conv.current_city || '',
          qualification: fields.qualification !== undefined ? fields.qualification : (conv.qualification || ''),
          experience_years: fields.experience_years !== undefined ? fields.experience_years : (conv.experience_years || ''),
          registration_status: fields.registration_status !== undefined ? fields.registration_status : (conv.registration_status || 'Not started'),
          current_visa: fields.current_visa !== undefined ? fields.current_visa : (conv.current_visa || ''),
          campaign: fields.campaign !== undefined ? fields.campaign : (conv.campaign || ''),
          lead_source: fields.lead_source !== undefined ? fields.lead_source : (conv.lead_source || 'Organic/Direct'),
          ai_qualification: fields.ai_qualification !== undefined ? fields.ai_qualification : (conv.ai_qualification || 'Under Review'),
          outcome: fields.outcome !== undefined ? fields.outcome : (conv.outcome || 'In progress'),
          // Visa fields
          visit_purpose: fields.visit_purpose || conv.visit_purpose || '',
          stay_duration: fields.stay_duration || conv.stay_duration || '',
          funds_status: fields.funds_status || conv.funds_status || '',
          employment_status: fields.employment_status || conv.employment_status || '',
          travel_timeline: fields.travel_timeline || conv.travel_timeline || '',
          previous_application: fields.previous_application || conv.previous_application || '',
          australia_contacts: fields.australia_contacts || conv.australia_contacts || '',
          passport_status: fields.passport_status || conv.passport_status || '',
          assistance_timeline: fields.assistance_timeline || conv.assistance_timeline || '',
          points_score: fields.points_score || conv.points_score || '',
          eoi_status: fields.eoi_status || conv.eoi_status || '',
          citizenship_country: fields.citizenship_country || conv.citizenship_country || '',
          age: fields.age || conv.age || '',
          valid_passport: fields.valid_passport || conv.valid_passport || '',
          previous_working_holiday_visa: fields.previous_working_holiday_visa || conv.previous_working_holiday_visa || '',
          sufficient_funds: fields.sufficient_funds || conv.sufficient_funds || '',
          job_interest: fields.job_interest || conv.job_interest || '',
          wants_guidance: fields.wants_guidance || conv.wants_guidance || '',
          study_status: fields.study_status || conv.study_status || '',
          course: fields.course || conv.course || '',
          qualification_level: fields.qualification_level || conv.qualification_level || '',
          institution: fields.institution || conv.institution || '',
          completion_date: fields.completion_date || conv.completion_date || '',
          previous_485_476: fields.previous_485_476 || conv.previous_485_476 || ''
        };

        setFormData(prev => ({ ...prev, ...updated }));
        setInitialData(prev => ({ ...prev, ...updated }));

        // Persist fetched fields into Supabase (skip outbound webhook loop)
        if (onUpdateLead) {
          onUpdateLead(conv.id, conv.phone, updated, updated, true);
        }

        setSheetStatus({
          message: `✓ Synced verified live data from ${match.source}!`,
          type: 'success'
        });
      } else {
        if (!silent) {
          setSheetStatus({
            message: 'No matching row found in Google Sheets yet',
            type: 'info'
          });
        }
      }
    } catch (err) {
      console.warn('Error fetching candidate from sheets:', err);
      if (!silent) {
        setSheetStatus({
          message: 'Error connecting to Google Sheets',
          type: 'error'
        });
      }
    } finally {
      setIsFetchingFromSheets(false);
      setTimeout(() => setSheetStatus(null), 4000);
    }
  };

  useEffect(() => {
    if (!conversation) return;

    // Only reset form if user switched to a DIFFERENT conversation
    if (conversation.id !== currentConvIdRef.current) {
      currentConvIdRef.current = conversation.id;
      const initial = extractLeadFields(conversation);
      setFormData(initial);
      setInitialData(initial);

      // Auto-fetch from Google Sheets to verify details against live sheet
      handleFetchFromSheets(true, conversation);
    }
  }, [conversation?.id]);

  if (!isOpen || !conversation) return null;

  const handleFieldChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleCopySheetRowTsv = () => {
    const row = [
      new Date().toLocaleDateString('en-GB'),
      formData.name || '',
      formData.email || '',
      formData.alternate_email || 'mkleads@gmail.com',
      formData.phone || '',
      formData.region || 'Australia',
      formData.position || '',
      formData.ats_references || 'Marketing Leads',
      formData.ats_status || 'Sourced',
      (formData.new_comments || formData.recruiter_notes || '').replace(/\r?\n/g, ' '),
      (formData.latest_comments || '').replace(/\r?\n/g, ' '),
      formData.screening_date || '',
      formData.candidate_followup_date || ''
    ].join('\t');

    navigator.clipboard.writeText(row);
    setCopiedField('sheet_row_tsv');
    setTimeout(() => setCopiedField(null), 2500);
  };

  const copyToClipboard = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 1800);
  };

  // Compute changed fields delta
  const changedFields = {};
  Object.keys(formData).forEach(k => {
    if (formData[k] !== initialData[k]) {
      changedFields[k] = formData[k];
    }
  });
  const changedCount = Object.keys(changedFields).length;

  const handleSaveAndSync = async () => {
    setIsSaving(true);
    setSaveSuccess(false);

    try {
      let result = null;
      if (onUpdateLead) {
        result = await onUpdateLead(conversation.id, conversation.phone, formData, changedFields, false);
      } else if (onUpdateNotes) {
        await onUpdateNotes(conversation.id, formData.recruiter_notes || formData.new_comments);
      }
      setInitialData({ ...formData });
      setSaveSuccess(true);

      if (result && result.sheetsSynced) {
        setSheetStatus({
          message: '✓ Saved to Database & Google Sheets updated successfully!',
          type: 'success'
        });
      } else if (result && result.webhookMissing) {
        setSheetStatus({
          message: '✓ Saved to DB! (Google Sheets Webhook not configured — click "Connect Webhook" to enable live sheet updates)',
          type: 'info'
        });
      } else if (result && result.webhookError) {
        setSheetStatus({
          message: `Saved to DB (Sheets Webhook note: ${result.webhookError})`,
          type: 'info'
        });
      } else {
        setSheetStatus({
          message: '✓ Candidate details saved successfully!',
          type: 'success'
        });
      }

      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('Error saving lead details:', err);
      setSheetStatus({
        message: 'Error saving lead details',
        type: 'error'
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div id="lead-details-drawer" style={{
      width: isMobile ? '100vw' : '400px',
      height: '100%',
      backgroundColor: 'var(--wa-sidebar-bg)',
      borderLeft: isMobile ? 'none' : '1px solid var(--wa-border)',
      position: isMobile ? 'fixed' : 'relative',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      display: 'flex',
      flexDirection: 'column',
      flexShrink: 0,
      zIndex: isMobile ? 1000 : 15,
      boxShadow: isMobile ? 'none' : '-4px 0 20px rgba(0,0,0,0.06)',
      animation: 'fadeIn 0.15s ease'
    }}>
      {/* Drawer Header */}
      <div style={{
        height: '60px',
        padding: '0 18px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'var(--wa-header-bg)',
        borderBottom: '1px solid var(--wa-border)',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '28px',
            height: '28px',
            borderRadius: '6px',
            backgroundColor: 'var(--wa-green-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--wa-green)'
          }}>
            <Table size={16} />
          </div>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0, lineHeight: 1.2 }}>
              ATS & Google Sheets CRM
            </h2>
            <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
              Live Salesforce & Sheets Sync
            </span>
          </div>
        </div>

        <button
          onClick={onClose}
          title="Close drawer"
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--wa-icon-default)',
            transition: 'background-color 0.15s ease'
          }}
          onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--wa-active-bg)'}
          onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
        >
          <X size={20} />
        </button>
      </div>

      {/* Drawer Body */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px'
      }}>
        {/* Top Action Bar: Save & Sync Notice + Fetch from Sheets */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              id="drawer-save-sync-btn"
              onClick={handleSaveAndSync}
              disabled={isSaving}
              className="btn-primary hover-scale"
              style={{
                flex: 1,
                padding: '9px 14px',
                fontSize: '12.5px',
                fontWeight: 700,
                backgroundColor: saveSuccess ? '#10b981' : undefined
              }}
            >
              {saveSuccess ? (
                <>
                  <Check size={16} />
                  <span>{configuredWebhook ? 'Synced to Sheets & DB!' : 'Saved to Database!'}</span>
                </>
              ) : isSaving ? (
                <span>Saving {changedCount > 0 ? `${changedCount} fields` : ''}...</span>
              ) : (
                <>
                  <Save size={15} />
                  <span>
                    {changedCount > 0 
                      ? `Save & Sync (${changedCount} modified)` 
                      : 'Save & Sync'}
                  </span>
                </>
              )}
            </button>

            <button
              id="drawer-fetch-sheets-btn"
              onClick={() => handleFetchFromSheets(false)}
              disabled={isFetchingFromSheets}
              title="Fetch live row data from Google Sheets / ATS"
              className="btn-secondary hover-scale"
              style={{
                padding: '8px 12px',
                fontSize: '12px',
                fontWeight: 600,
                whiteSpace: 'nowrap'
              }}
            >
              <RotateCw size={14} className={isFetchingFromSheets ? "animate-spin" : ""} color="var(--wa-green)" />
              <span>{isFetchingFromSheets ? "Fetching..." : "Fetch Sheets"}</span>
            </button>

            <button
              id="drawer-cv-parser-btn"
              onClick={() => setShowCvParserModal(true)}
              title="Parse resume/CV document and auto-populate candidate credentials"
              className="btn-secondary hover-scale"
              style={{
                padding: '8px 12px',
                fontSize: '12px',
                fontWeight: 600,
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                color: '#8b5cf6',
                borderColor: 'rgba(139, 92, 246, 0.4)'
              }}
            >
              <Sparkles size={14} color="#8b5cf6" />
              <span>AI Parse CV</span>
            </button>
          </div>

          {sheetStatus && (
            <div style={{
              padding: '7px 10px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: sheetStatus.type === 'success' 
                ? 'rgba(16, 185, 129, 0.12)' 
                : sheetStatus.type === 'error' 
                ? 'rgba(239, 68, 68, 0.12)' 
                : 'var(--wa-active-bg)',
              color: sheetStatus.type === 'success' 
                ? '#059669' 
                : sheetStatus.type === 'error' 
                ? '#dc2626' 
                : 'var(--wa-text-primary)',
              border: `1px solid ${sheetStatus.type === 'success' ? '#10b981' : sheetStatus.type === 'error' ? '#ef4444' : 'var(--wa-border)'}`
            }}>
              {sheetStatus.type === 'success' ? <CheckCircle size={14} /> : <AlertTriangle size={14} />}
              <span>{sheetStatus.message}</span>
            </div>
          )}

          {/* Quick Sheet Links & TSV Copy */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '7px 11px',
            backgroundColor: 'var(--wa-header-bg)',
            borderRadius: '8px',
            fontSize: '11px',
            border: '1px solid var(--wa-border)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ color: 'var(--wa-text-muted)', fontWeight: 600 }}>Source:</span>
              <span style={{
                color: 'var(--wa-green)',
                fontWeight: 700,
                backgroundColor: 'rgba(0, 168, 132, 0.1)',
                padding: '2px 6px',
                borderRadius: '4px'
              }}>
                {conversation.sheet_source || 'Google Sheets'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                onClick={() => setShowSheetsSyncModal(true)}
                title="Configure 2-way Google Sheets Sync Webhook (Apps Script or n8n)"
                style={{
                  background: 'none',
                  border: 'none',
                  color: configuredWebhook ? 'var(--wa-green)' : '#f59e0b',
                  fontWeight: 600,
                  fontSize: '11px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: 0
                }}
              >
                <Link size={12} />
                <span>{configuredWebhook ? 'Sheets Sync: Active ✓' : 'Connect Sheets Webhook'}</span>
              </button>

              <button
                onClick={handleCopySheetRowTsv}
                title="Copy entire candidate row formatted for Google Sheets paste"
                style={{
                  background: 'none',
                  border: 'none',
                  color: copiedField === 'sheet_row_tsv' ? '#10b981' : 'var(--wa-green)',
                  fontWeight: 600,
                  fontSize: '11px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: 0
                }}
              >
                {copiedField === 'sheet_row_tsv' ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedField === 'sheet_row_tsv' ? 'Row Copied!' : 'Copy TSV Row'}</span>
              </button>

              <a
                href="https://docs.google.com/spreadsheets/d/15a5uLvNwdDG1LNGyXWhZeL1Wn_UjQuy3K1kVfCBWQ9Y/edit#gid=0"
                target="_blank"
                rel="noreferrer"
                title="Open ATS Central Google Sheet in new tab"
                style={{
                  color: 'var(--wa-text-secondary)',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px'
                }}
              >
                <ExternalLink size={11} />
                <span>ATS</span>
              </a>
            </div>
          </div>
        </div>

        {/* Lead Temperature Selector */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          borderRadius: '10px',
          padding: '12px 14px',
          border: '1px solid var(--wa-border)'
        }}>
          {/* Header of Lead Temperature Section */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--wa-text-muted)', fontWeight: 700, letterSpacing: '0.5px' }}>
                Lead Temperature
              </span>
              {conversation.is_manual_status || conversation.lead_status_source === 'recruiter' ? (
                <span 
                  title="Recruiter manually locked this lead temperature. It will NOT be overwritten by auto-grading."
                  style={{
                    fontSize: '9.5px',
                    fontWeight: 700,
                    backgroundColor: 'rgba(59, 130, 246, 0.15)',
                    color: '#2563eb',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                >
                  <Lock size={10} />
                  <span>Recruiter Locked</span>
                </span>
              ) : (
                <span 
                  title="Evaluated automatically via Candidate Intelligence Score"
                  style={{
                    fontSize: '9.5px',
                    fontWeight: 700,
                    backgroundColor: 'rgba(0, 168, 132, 0.15)',
                    color: 'var(--wa-green)',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px'
                  }}
                >
                  <span>⚡ AI Graded</span>
                </span>
              )}
            </div>

            <span style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary)', fontWeight: 600 }}>
              {conversation.candidate_msg_count ? `${conversation.candidate_msg_count} candidate msgs` : '1 candidate msg'}
            </span>
          </div>

          {/* AI Composite Lead Score & Breakdown Card */}
          {(() => {
            const intel = computeLeadIntelligenceScore(conversation, conversation.candidate_msg_count);
            const isManualLocked = Boolean(conversation.is_manual_status || conversation.lead_status_source === 'recruiter' || conversation.lead_status_override);

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                <div style={{
                  backgroundColor: 'var(--wa-header-bg)',
                  borderRadius: '8px',
                  padding: '8px 10px',
                  border: '1px solid var(--wa-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <span style={{ fontSize: '13px' }}>⚡</span>
                      <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                        AI Lead Score: {intel.score}/100
                      </span>
                      <span style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
                        ({intel.tier})
                      </span>
                    </div>

                    {isManualLocked && (
                      <button
                        onClick={() => onUpdateStatus(conversation.id, intel.status, false)}
                        title="Unlock manual assignment and let AI calculate dynamic temperature"
                        style={{
                          fontSize: '10.5px',
                          color: 'var(--wa-green)',
                          fontWeight: 700,
                          backgroundColor: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                          padding: 0
                        }}
                      >
                        <RotateCcw size={11} />
                        <span>Reset to AI</span>
                      </button>
                    )}
                  </div>

                  {/* Progress bar */}
                  <div style={{ height: '4px', backgroundColor: 'rgba(134, 150, 160, 0.2)', borderRadius: '2px', overflow: 'hidden' }}>
                    <div style={{
                      width: `${intel.score}%`,
                      height: '100%',
                      backgroundColor: intel.score >= 70 ? '#ef4444' : intel.score >= 40 ? '#f59e0b' : '#3b82f6',
                      borderRadius: '2px'
                    }} />
                  </div>

                  {/* Score Factors */}
                  {intel.breakdown.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '2px' }}>
                      {intel.breakdown.slice(0, 3).map((factor, idx) => (
                        <span key={idx} style={{
                          fontSize: '9.5px',
                          backgroundColor: 'var(--wa-active-bg)',
                          color: 'var(--wa-text-secondary)',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          fontWeight: 500
                        }}>
                          {factor.label} ({factor.points})
                        </span>
                      ))}
                    </div>
                  )}

                  {intel.analysis?.interestReason && (
                    <div style={{
                      fontSize: '10.5px',
                      color: 'var(--wa-text-secondary)',
                      fontStyle: 'italic',
                      backgroundColor: 'rgba(255,255,255,0.03)',
                      padding: '3px 6px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      <span>💡</span>
                      <span>{intel.analysis.interestReason}</span>
                    </div>
                  )}
                </div>

                {/* Status Assignment Buttons (Explicit Recruiter Lock) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {/* HOT */}
                  <button
                    id="drawer-set-hot-btn"
                    onClick={() => onUpdateStatus(conversation.id, 'hot', true)}
                    title="Lock lead as HOT (High Priority Placement - 5+ answers or Melbourne meeting)"
                    className="hover-scale"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '9px 6px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 800,
                      backgroundColor: conversation.lead_status === 'hot' ? 'var(--lead-hot-bg)' : 'var(--wa-header-bg)',
                      color: conversation.lead_status === 'hot' ? 'var(--lead-hot-text)' : 'var(--wa-text-secondary)',
                      border: conversation.lead_status === 'hot' ? '2px solid #ef4444' : '1px solid var(--wa-border)',
                      boxShadow: conversation.lead_status === 'hot' ? '0 2px 8px rgba(239, 68, 68, 0.25)' : 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <Flame size={15} color={conversation.lead_status === 'hot' ? '#ef4444' : 'var(--wa-text-muted)'} />
                    <span>HOT</span>
                  </button>

                  {/* WARM */}
                  <button
                    id="drawer-set-warm-btn"
                    onClick={() => onUpdateStatus(conversation.id, 'warm', true)}
                    title="Lock lead as WARM (In Progress Qualification - 2 to 4 answers)"
                    className="hover-scale"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '9px 6px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 800,
                      backgroundColor: conversation.lead_status === 'warm' ? 'var(--lead-warm-bg)' : 'var(--wa-header-bg)',
                      color: conversation.lead_status === 'warm' ? 'var(--lead-warm-text)' : 'var(--wa-text-secondary)',
                      border: conversation.lead_status === 'warm' ? '2px solid #f59e0b' : '1px solid var(--wa-border)',
                      boxShadow: conversation.lead_status === 'warm' ? '0 2px 8px rgba(245, 158, 11, 0.25)' : 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <Sun size={15} color={conversation.lead_status === 'warm' ? '#f59e0b' : 'var(--wa-text-muted)'} />
                    <span>WARM</span>
                  </button>

                  {/* COLD */}
                  <button
                    id="drawer-set-cold-btn"
                    onClick={() => onUpdateStatus(conversation.id, 'cold', true)}
                    title="Lock lead as COLD (Nurture - 1 answer / greeting only)"
                    className="hover-scale"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px',
                      padding: '9px 6px',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 800,
                      backgroundColor: conversation.lead_status === 'cold' ? 'var(--lead-cold-bg)' : 'var(--wa-header-bg)',
                      color: conversation.lead_status === 'cold' ? 'var(--lead-cold-text)' : 'var(--wa-text-secondary)',
                      border: conversation.lead_status === 'cold' ? '2px solid #3b82f6' : '1px solid var(--wa-border)',
                      boxShadow: conversation.lead_status === 'cold' ? '0 2px 8px rgba(59, 130, 246, 0.25)' : 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <Snowflake size={15} color={conversation.lead_status === 'cold' ? '#3b82f6' : 'var(--wa-text-muted)'} />
                    <span>COLD</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Human Handover Alert Card */}
        <div style={{
          backgroundColor: conversation.human_handover_required ? 'rgba(239, 68, 68, 0.08)' : 'var(--card-bg)',
          borderRadius: '10px',
          padding: '12px 14px',
          border: conversation.human_handover_required ? '1.5px solid #ef4444' : '1px solid var(--wa-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertTriangle size={18} color={conversation.human_handover_required ? '#ef4444' : 'var(--wa-icon-default)'} />
            <div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                Human Handover
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary)' }}>
                {conversation.human_handover_required ? 'Recruiter intervention requested' : 'Shelly AI Autonomous'}
              </div>
            </div>
          </div>

          <button
            onClick={() => onToggleHandover(conversation.id, !conversation.human_handover_required)}
            className="hover-scale"
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              fontSize: '11.5px',
              fontWeight: 700,
              backgroundColor: conversation.human_handover_required ? '#ef4444' : 'var(--wa-header-bg)',
              color: conversation.human_handover_required ? '#ffffff' : 'var(--wa-text-primary)',
              border: '1px solid var(--wa-border)',
              cursor: 'pointer'
            }}
          >
            {conversation.human_handover_required ? 'Clear' : 'Request'}
          </button>
        </div>

        {/* Section Tabs */}
        <div style={{
          display: 'flex',
          gap: '4px',
          backgroundColor: 'var(--wa-header-bg)',
          padding: '4px',
          borderRadius: '10px',
          border: '1px solid var(--wa-border)'
        }}>
          {[
            { id: 'ats', label: 'ATS & Salesforce' },
            { id: 'qualification', label: 'Candidate Data' },
            { id: 'notes', label: 'Comments / Notes' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveSection(tab.id)}
              className="hover-scale"
              style={{
                flex: 1,
                padding: '7px 8px',
                borderRadius: '7px',
                fontSize: '11.5px',
                fontWeight: activeSection === tab.id ? 700 : 500,
                backgroundColor: activeSection === tab.id ? 'var(--card-bg)' : 'transparent',
                color: activeSection === tab.id ? 'var(--wa-green)' : 'var(--wa-text-secondary)',
                boxShadow: activeSection === tab.id ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                border: activeSection === tab.id ? '1px solid var(--wa-border)' : '1px solid transparent',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* SECTION 1: ATS & Salesforce Live Integration Fields */}
        {activeSection === 'ats' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Position / Profession */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Position (ATS: Position__c)
              </label>
              <input
                type="text"
                value={formData.position || ''}
                onChange={(e) => handleFieldChange('position', e.target.value)}
                placeholder="e.g. Scania Heavy Vehicle Technician or Occupational Therapist"
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              />
            </div>

            {/* ATS Status */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                ATS Pipeline Status (ATS: Status)
              </label>
              <select
                value={formData.ats_status || 'Sourced'}
                onChange={(e) => handleFieldChange('ats_status', e.target.value)}
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              >
                <option value="Sourced">Sourced</option>
                <option value="Application in Progress">Application in Progress</option>
                <option value="Screening">Screening (Melbourne Call)</option>
                <option value="Technical Interview">Technical Interview</option>
                <option value="Hospital Sponsorship">Hospital Sponsorship</option>
                <option value="Submitted to Employer">Submitted to Employer</option>
                <option value="Skills Assessment Completed">Skills Assessment Completed</option>
                <option value="Visa Lodged">Visa Lodged</option>
                <option value="Placed">Placed / Hired</option>
                <option value="Not Eligible">Not Eligible</option>
              </select>
            </div>

            {/* Screening Date (Melbourne time) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Screening Date (ATS: Screening Date / SF: Screening_Date__c)
              </label>
              <input
                type="text"
                value={formData.screening_date || ''}
                onChange={(e) => handleFieldChange('screening_date', e.target.value)}
                placeholder="e.g. 15/10/2026, 02:30 pm"
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              />
              <span style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>
                Format: dd/mm/yyyy, HH:mm am/pm (Melbourne time)
              </span>
            </div>

            {/* Follow-up Date */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Follow-up Date (SF: PTE_Follow_up_Date__c)
              </label>
              <input
                type="date"
                value={formData.candidate_followup_date || ''}
                onChange={(e) => handleFieldChange('candidate_followup_date', e.target.value)}
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              />
            </div>

            {/* Full Name & Phone */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Full Name
                </label>
                <input
                  type="text"
                  value={formData.name || ''}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Phone Number
                </label>
                <input
                  type="text"
                  readOnly
                  value={formData.phone ? `+${formData.phone}` : ''}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-muted)',
                    cursor: 'default'
                  }}
                />
              </div>
            </div>

            {/* Email & Alternate Email */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Candidate Email
              </label>
              <input
                type="email"
                value={formData.email || ''}
                onChange={(e) => handleFieldChange('email', e.target.value)}
                placeholder="candidate@example.com"
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Alternate Email (ATS: AlternateEmail)
              </label>
              <input
                type="email"
                value={formData.alternate_email || 'mkleads@gmail.com'}
                onChange={(e) => handleFieldChange('alternate_email', e.target.value)}
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              />
            </div>

            {/* Region & References */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Region
                </label>
                <input
                  type="text"
                  value={formData.region || 'Australia'}
                  onChange={(e) => handleFieldChange('region', e.target.value)}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  References (Campaign)
                </label>
                <select
                  value={formData.ats_references || 'Marketing Leads'}
                  onChange={(e) => handleFieldChange('ats_references', e.target.value)}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                >
                  <option value="Marketing Leads">Marketing Leads</option>
                  <option value="Migration Leads">Migration Leads</option>
                  <option value="Organic/Direct">Organic / Direct</option>
                  <option value="Scania Drive">Scania Drive</option>
                  <option value="Healthcare Outreach">Healthcare Outreach</option>
                </select>
              </div>
            </div>

            {/* Salesforce ID (if existing) */}
            {formData.salesforce_id && (
              <div style={{
                backgroundColor: 'var(--card-bg)',
                border: '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>Salesforce Record ID</div>
                  <div style={{ fontSize: '13px', fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                    {formData.salesforce_id}
                  </div>
                </div>
                <a
                  href={`https://orbitstaffing.my.salesforce.com/${formData.salesforce_id}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in Salesforce CRM"
                  style={{
                    color: 'var(--wa-green)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '12px',
                    fontWeight: 600,
                    textDecoration: 'none'
                  }}
                >
                  <span>Open CRM</span>
                  <ExternalLink size={13} />
                </a>
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: Qualification & Verification Data (Google Sheets Tabs) */}
        {activeSection === 'qualification' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* DYNAMIC VISA SPECIFIC CARD IF CANDIDATE HAS VISA ATTRIBUTES OR IS ON A VISA PATHWAY */}
            {(() => {
              const visaStr = `${formData.position || ''} ${formData.current_visa || ''} ${formData.visa_interested || ''}`.toLowerCase();
              const hasVisitor = Boolean(formData.visit_purpose || formData.stay_duration || formData.funds_status || visaStr.includes('visitor'));
              const has189 = Boolean(formData.points_score || formData.eoi_status || formData.skills_assessment || visaStr.includes('189') || visaStr.includes('190') || visaStr.includes('491'));
              const hasHoliday = Boolean(formData.citizenship_country || formData.previous_working_holiday_visa || visaStr.includes('holiday') || visaStr.includes('417') || visaStr.includes('462'));
              const has485 = Boolean(formData.course || formData.study_status || formData.institution || visaStr.includes('485') || visaStr.includes('graduate'));

              if (!hasVisitor && !has189 && !hasHoliday && !has485) return null;

              return (
                <div style={{
                  backgroundColor: 'rgba(59, 130, 246, 0.05)',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  borderRadius: '8px',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(59, 130, 246, 0.15)', paddingBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <span>🦘</span>
                      <span>Visa Assessment & Details</span>
                    </span>
                    <span style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
                      Live Sheet Sync
                    </span>
                  </div>

                  {/* VISITOR VISA SPECIFIC FIELDS */}
                  {hasVisitor && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Visit Purpose</label>
                          <input
                            type="text"
                            value={formData.visit_purpose || ''}
                            onChange={(e) => handleFieldChange('visit_purpose', e.target.value)}
                            placeholder="e.g. Tourism / Holiday"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Stay Duration</label>
                          <input
                            type="text"
                            value={formData.stay_duration || ''}
                            onChange={(e) => handleFieldChange('stay_duration', e.target.value)}
                            placeholder="e.g. Less than 1 month"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Available Funds / Financial Status</label>
                        <input
                          type="text"
                          value={formData.funds_status || ''}
                          onChange={(e) => handleFieldChange('funds_status', e.target.value)}
                          placeholder="e.g. Bank statements available"
                          style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Travel Timeline</label>
                          <input
                            type="text"
                            value={formData.travel_timeline || ''}
                            onChange={(e) => handleFieldChange('travel_timeline', e.target.value)}
                            placeholder="e.g. Within 1 month"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Previous Applications</label>
                          <input
                            type="text"
                            value={formData.previous_application || ''}
                            onChange={(e) => handleFieldChange('previous_application', e.target.value)}
                            placeholder="e.g. First time applicant"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      </div>

                      {formData.australia_contacts && (
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Australia Contacts / Family</label>
                          <input
                            type="text"
                            value={formData.australia_contacts || ''}
                            onChange={(e) => handleFieldChange('australia_contacts', e.target.value)}
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* 189 / 190 SKILLED VISA SPECIFIC FIELDS */}
                  {has189 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Points Score</label>
                          <input
                            type="text"
                            value={formData.points_score || ''}
                            onChange={(e) => handleFieldChange('points_score', e.target.value)}
                            placeholder="e.g. 65-74 points"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>EOI Status</label>
                          <input
                            type="text"
                            value={formData.eoi_status || ''}
                            onChange={(e) => handleFieldChange('eoi_status', e.target.value)}
                            placeholder="e.g. Submitted / Not submitted"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Skills Assessment Outcome</label>
                        <input
                          type="text"
                          value={formData.skills_assessment || ''}
                          onChange={(e) => handleFieldChange('skills_assessment', e.target.value)}
                          placeholder="e.g. Completed / In progress / Not started"
                          style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                        />
                      </div>
                    </div>
                  )}

                  {/* WORKING HOLIDAY VISA SPECIFIC FIELDS */}
                  {hasHoliday && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Citizenship Country</label>
                          <input
                            type="text"
                            value={formData.citizenship_country || formData.region || ''}
                            onChange={(e) => handleFieldChange('citizenship_country', e.target.value)}
                            placeholder="e.g. UK, Pakistan, France"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Age</label>
                          <input
                            type="text"
                            value={formData.age || ''}
                            onChange={(e) => handleFieldChange('age', e.target.value)}
                            placeholder="e.g. 26"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Valid Passport</label>
                          <input
                            type="text"
                            value={formData.valid_passport || ''}
                            onChange={(e) => handleFieldChange('valid_passport', e.target.value)}
                            placeholder="Yes / No"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Sufficient Relocation Funds</label>
                          <input
                            type="text"
                            value={formData.sufficient_funds || ''}
                            onChange={(e) => handleFieldChange('sufficient_funds', e.target.value)}
                            placeholder="Yes ($5k AUD) / No"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 485 GRADUATE VISA SPECIFIC FIELDS */}
                  {has485 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Course / Major</label>
                          <input
                            type="text"
                            value={formData.course || formData.qualification || ''}
                            onChange={(e) => handleFieldChange('course', e.target.value)}
                            placeholder="e.g. Speech Pathology"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Study Status</label>
                          <input
                            type="text"
                            value={formData.study_status || ''}
                            onChange={(e) => handleFieldChange('study_status', e.target.value)}
                            placeholder="e.g. Completed / Enrolled"
                            style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>Australian University / Institution</label>
                        <input
                          type="text"
                          value={formData.institution || ''}
                          onChange={(e) => handleFieldChange('institution', e.target.value)}
                          placeholder="e.g. Sri Ramachandra / Melbourne Uni"
                          style={{ width: '100%', fontSize: '12px', padding: '6px 8px', borderRadius: '5px', border: '1px solid var(--wa-border)', backgroundColor: 'var(--input-bg)', color: 'var(--wa-text-primary)' }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Registration Status */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Registration Status / Assessment
              </label>
              <select
                value={formData.registration_status || 'Not started'}
                onChange={(e) => handleFieldChange('registration_status', e.target.value)}
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)'
                }}
              >
                <option value="Already registered">Already registered (AHPRA / Trade)</option>
                <option value="Application in progress">Application in progress</option>
                <option value="Completed">Completed</option>
                <option value="VETASSESS trade assessment approved">VETASSESS Approved</option>
                <option value="OTC completed">OTC completed</option>
                <option value="SPA completed">SPA completed</option>
                <option value="Not started">Not started</option>
                <option value="Not sure">Not sure</option>
              </select>
            </div>

            {/* Qualification Level & Experience */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Qualification
                </label>
                <input
                  type="text"
                  value={formData.qualification || ''}
                  onChange={(e) => handleFieldChange('qualification', e.target.value)}
                  placeholder="e.g. Bachelor / Trade Cert"
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Experience (Years)
                </label>
                <input
                  type="text"
                  value={formData.experience_years || ''}
                  onChange={(e) => handleFieldChange('experience_years', e.target.value)}
                  placeholder="e.g. 5+ years"
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>
            </div>

            {/* English Test */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  English Test Type
                </label>
                <select
                  value={formData.english_test_type || ''}
                  onChange={(e) => handleFieldChange('english_test_type', e.target.value)}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                >
                  <option value="">Select test...</option>
                  <option value="IELTS">IELTS</option>
                  <option value="OET">OET</option>
                  <option value="PTE">PTE</option>
                  <option value="Native UK/US/AU (Exempt)">Native Speaker (Exempt)</option>
                  <option value="Not yet taken">Not yet taken</option>
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Current Country
                </label>
                <input
                  type="text"
                  value={formData.current_country || ''}
                  onChange={(e) => handleFieldChange('current_country', e.target.value)}
                  placeholder="e.g. UK, India, UAE"
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>
            </div>

            {/* Current Visa & Expiry */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Current Visa
                </label>
                <input
                  type="text"
                  value={formData.current_visa || ''}
                  onChange={(e) => handleFieldChange('current_visa', e.target.value)}
                  placeholder="e.g. 485, Tourist, Offshore"
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Preferred Location
                </label>
                <input
                  type="text"
                  value={formData.relocation_preference || ''}
                  onChange={(e) => handleFieldChange('relocation_preference', e.target.value)}
                  placeholder="e.g. Perth, Melbourne, Sydney"
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>
            </div>

            {/* Lead Source & AI Qualification */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  Lead Source
                </label>
                <input
                  type="text"
                  value={formData.lead_source || ''}
                  onChange={(e) => handleFieldChange('lead_source', e.target.value)}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  AI Qualification
                </label>
                <input
                  type="text"
                  value={formData.ai_qualification || ''}
                  onChange={(e) => handleFieldChange('ai_qualification', e.target.value)}
                  style={{
                    backgroundColor: 'var(--input-bg)',
                    border: '1px solid var(--wa-border)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    fontSize: '13px',
                    color: 'var(--wa-text-primary)'
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* SECTION 3: Comments & Recruiter Notes (Synced to ATS & Salesforce) */}
        {activeSection === 'notes' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* New Comments (ATS: New Comments / SF: New_Comments__c) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                  New Comments (ATS: New Comments / Salesforce: New_Comments__c)
                </label>
                <span style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>
                  Line-by-line merged to CRM
                </span>
              </div>
              <textarea
                rows={4}
                value={formData.new_comments || ''}
                onChange={(e) => handleFieldChange('new_comments', e.target.value)}
                placeholder="Enter ATS recruiter qualification notes, interview results, or employer feedback..."
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '10px 12px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)',
                  lineHeight: '1.45',
                  resize: 'vertical'
                }}
              />
            </div>

            {/* Latest Comments (ATS: Latest Comments / SF: Latest_comments__c) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Latest Comments (ATS: Latest Comments / Salesforce: Latest_comments__c)
              </label>
              <textarea
                rows={3}
                value={formData.latest_comments || ''}
                onChange={(e) => handleFieldChange('latest_comments', e.target.value)}
                placeholder="Latest candidate update..."
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '10px 12px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)',
                  lineHeight: '1.45',
                  resize: 'vertical'
                }}
              />
            </div>

            {/* Recruiter Internal Notes */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>
                Recruiter Notes (Internal Notes)
              </label>
              <textarea
                rows={2}
                value={formData.recruiter_notes || ''}
                onChange={(e) => handleFieldChange('recruiter_notes', e.target.value)}
                placeholder="Internal recruiter notes..."
                style={{
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '13px',
                  color: 'var(--wa-text-primary)',
                  lineHeight: '1.45',
                  resize: 'vertical'
                }}
              />
            </div>
          </div>
        )}

        {/* Delete Contact Button */}
        <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid var(--wa-border)' }}>
          <button
            onClick={() => {
              if (confirm(`Are you sure you want to delete lead ${formData.name || formData.phone} from Supabase?`)) {
                onDeleteLead(conversation.id);
                onClose();
              }
            }}
            style={{
              width: '100%',
              padding: '9px',
              borderRadius: '8px',
              backgroundColor: '#fee2e2',
              color: '#dc2626',
              fontSize: '12.5px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              border: '1px solid #fca5a5'
            }}
          >
            <Trash2 size={14} />
            <span>Delete Lead from Supabase</span>
          </button>
        </div>
      </div>

      {/* 4. AI CV Parser Simulator Modal */}
      {showCvParserModal && (
        <CvParserModal
          isOpen={showCvParserModal}
          onClose={() => setShowCvParserModal(false)}
          conversation={conversation}
          onApplyExtractedData={handleApplyExtractedData}
        />
      )}

      {/* 5. Google Sheets 2-Way Sync Webhook Modal */}
      {showSheetsSyncModal && (
        <SheetsSyncModal
          isOpen={showSheetsSyncModal}
          onClose={() => setShowSheetsSyncModal(false)}
          onWebhookUpdated={(url) => setConfiguredWebhook(url)}
        />
      )}
    </div>
  );
}
