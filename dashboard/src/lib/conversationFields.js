// The columns of the Supabase `conversations` table. A PATCH that names any other column is rejected as a whole
// (PGRST204), so lead details the table has no column for are stored inside its `custom_fields` JSON instead,
// which is where the lead drawer already reads them back from.
export const CONVERSATION_COLUMNS = new Set([
  'id', 'phone', 'business_phone_number_id', 'business_phone_label', 'name', 'email', 'profession', 'registration_status',
  'registration_eta', 'english_test_type', 'english_scores', 'english_eta', 'relocation_preference', 'lead_status', 'lead_source',
  'campaign', 'ai_qualification', 'human_handover_required', 'recruiter_notes', 'outcome', 'alternate_email', 'region', 'position',
  'ats_references', 'ats_status', 'screening_date', 'candidate_followup_date', 'latest_comments', 'new_comments', 'salesforce_id',
  'current_country', 'current_city', 'qualification', 'experience_years', 'skills_assessment', 'current_visa', 'visa_expiry',
  'meeting_time_melbourne', 'custom_fields', 'last_message', 'last_message_at', 'unread_count', 'created_at', 'updated_at',
  'last_inbound_at', 'auto_followup_count', 'last_auto_followup_at'
]);

// Splits an update into { columns, custom }: real columns go as they are, everything else is collected for custom_fields.
export function splitConversationUpdate(payload) {
  const columns = {};
  const custom = {};
  for (const [key, value] of Object.entries(payload || {})) {
    if (CONVERSATION_COLUMNS.has(key)) columns[key] = value;
    else custom[key] = value;
  }
  return { columns, custom };
}
