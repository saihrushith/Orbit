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
  FileCheck, 
  MapPin, 
  Phone, 
  Save, 
  Trash2,
  Clock,
  Sparkles,
  ExternalLink,
  ChevronUp,
  Table,
  RotateCw,
  Lock,
  RotateCcw,
  Link
} from 'lucide-react';
import { fetchCandidateFromSheets } from '../lib/sheetsClient';
import { computeLeadIntelligenceScore } from '../lib/formatters';
import CvParserModal from './CvParserModal';
import { LEAD_STATUSES } from '../lib/leadStage';
import { leadStatusRequest } from '../lib/leadStatusClient';
import SalesAssignmentField from './SalesAssignmentField';

function LeadStatusField({ conversationId, canAssign }) {
  const [status, setStatus] = useState('');
  const [salesOwner, setSalesOwner] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    leadStatusRequest('get', { conversationId }, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setStatus(result.status);
          setSalesOwner(result.salesOwner || '');
        }
      })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [conversationId]);

  const save = async next => {
    setFeedback('');
    setError('');
    setBusy(true);
    try {
      const result = await leadStatusRequest('set', { conversationId, status: next, previous: status });
      setStatus(result.status);
      if (result.salesOwner !== undefined) setSalesOwner(result.salesOwner);
      setFeedback('Saved to ATS.');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <><div style={{ display: 'grid', gap: 4 }}>
    <label htmlFor="crm-lead-status" style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-secondary)' }}>Lead Status</label>
    <select id="crm-lead-status" value={status} disabled={busy || assigning} onChange={e => save(e.target.value)}
      style={{ backgroundColor: 'var(--input-bg)', border: '1px solid var(--wa-border)', borderRadius: 6, padding: '8px 10px', fontSize: 13, color: 'var(--wa-text-primary)' }}>
      <option value="" disabled>{busy && !status ? 'Loading status…' : 'Select a lead status'}</option>
      {LEAD_STATUSES.map(option => <option key={option}>{option}</option>)}
    </select>
    {busy && status && <small role="status">Saving…</small>}
    {feedback && <small role="status">{feedback}</small>}
    {error && <small role="alert">{error}</small>}
  </div>
    {canAssign && <SalesAssignmentField conversationId={conversationId} owner={salesOwner} disabled={busy}
      onAssigned={task => setSalesOwner(task.owner)} onBusyChange={setAssigning} />}
  </>;
}

export default function LeadDetailsDrawer({
  conversation,
  isOpen,
  onClose,
  onUpdateStatus,
  onUpdateNotes,
  onToggleHandover,
  onDeleteLead,
  onUpdateLead,
  canAssign = false,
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

        // Persist fetched fields into Orbit DB (skip outbound webhook loop)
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

      // Auto-fetch from Google Sheets to verify details against live sheet, after the chat list has had the network to itself
      const timer = setTimeout(() => handleFetchFromSheets(true, conversation), 4000);
      return () => clearTimeout(timer);
    }
  }, [conversation?.id]);

  // Edits save by themselves 1.5 s after the last keystroke (same path as the Save button)
  const saveRef = useRef(null);
  useEffect(() => {
    if (!conversation || conversation.id !== currentConvIdRef.current) return undefined;
    const dirty = Object.keys(formData).some(k => formData[k] !== initialData[k]);
    if (!dirty) return undefined;
    const timer = setTimeout(() => { if (saveRef.current) saveRef.current(); }, 1500);
    return () => clearTimeout(timer);
  }, [formData]);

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

      if (result && result.atsSynced) {
        setSheetStatus({
          message: '✓ Saved to the database and the ATS updated!',
          type: 'success'
        });
      } else if (result && result.atsError) {
        setSheetStatus({
          message: `Saved to the database (ATS note: ${result.atsError})`,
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

  saveRef.current = handleSaveAndSync;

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
              Salesforce details
            </h2>
            <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
              Fields sent to Salesforce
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
        {sheetStatus && (
          <div style={{
            fontSize: '11.5px', fontWeight: 600, padding: '8px 10px', borderRadius: '8px',
            backgroundColor: sheetStatus.type === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'var(--wa-active-bg)',
            color: sheetStatus.type === 'error' ? '#dc2626' : 'var(--wa-text-primary)'
          }}>{sheetStatus.message}</div>
        )}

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

        {/* SECTION 1: ATS & Salesforce Live Integration Fields */}
        {(
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <LeadStatusField key={conversation.id} conversationId={conversation.id} canAssign={canAssign} />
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

            {/* Screening Date (IST) */}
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
                Format: dd/mm/yyyy, HH:mm am/pm (IST)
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

          </div>
        )}

        {/* SECTION 3: Comments & Recruiter Notes (Synced to ATS & Salesforce) */}
        {(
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

          </div>
        )}

        {/* Delete Contact Button */}
        <div style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid var(--wa-border)' }}>
          <button
            onClick={() => {
              if (confirm(`Are you sure you want to delete lead ${formData.name || formData.phone} from the dashboard?`)) {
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
            <span>Delete lead</span>
          </button>
        </div>
      </div>

      {/* Save bar: edits also save by themselves a moment after you stop typing */}
      <div style={{ flexShrink: 0, padding: '10px 16px', borderTop: '1px solid var(--wa-border)', backgroundColor: 'var(--wa-sidebar-bg)', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ flex: 1, fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
          {isSaving ? 'Saving…' : changedCount > 0 ? 'Saving automatically…' : saveSuccess ? 'Saved ✓' : 'All changes saved'}
        </span>
        <button
          id="drawer-save-sync-btn"
          onClick={handleSaveAndSync}
          disabled={isSaving || changedCount === 0}
          style={{
            padding: '9px 18px', borderRadius: '8px', fontSize: '13px', fontWeight: 700, border: 'none',
            backgroundColor: changedCount === 0 ? 'var(--wa-border)' : 'var(--wa-green)', color: '#fff',
            cursor: isSaving || changedCount === 0 ? 'default' : 'pointer'
          }}
        >
          Save
        </button>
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
    </div>
  );
}
