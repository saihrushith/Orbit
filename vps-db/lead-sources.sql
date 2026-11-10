-- Which source sheet each lead is in (the sheets the ATS gets its leads from, not the ATS sheet itself).
-- lead_sources: one row per lead row in a source table. ats_lead_sources: the ATS rows with the sheet(s) they came from.
-- Matching is on the last 9 digits of the phone number, the same rule Leads -> ATS uses.
-- Add a line here when a new lead tab is added to sheet-sources.js.
CREATE OR REPLACE VIEW public.lead_sources AS
SELECT right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9) AS phone_key, phone, source_table, sheet_name, spreadsheet_id
FROM (
  SELECT "Phone" AS phone, 'visa_189' AS source_table, '189 visa' AS sheet_name, '1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic' AS spreadsheet_id FROM public.visa_189
  UNION ALL SELECT "Phone", 'visa_485', '485 visa', '1QlnBYhbh3aKjXpcf21pSA3teTipWIAwSU54uk1hTjzY' FROM public.visa_485
  UNION ALL SELECT "Phone", 'visitor_visa', 'Visitor Visa', '1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic' FROM public.visitor_visa
  UNION ALL SELECT "Phone", 'working_holiday_visa', 'Working Holiday Visa', '1XJXiWDR2Q7Dc-SXYDR4DJCVqfJSk8WbOoTYjaF_Y0Ic' FROM public.working_holiday_visa
  UNION ALL SELECT "Phone", 'leads', 'Leads', '1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8' FROM public.leads
  UNION ALL SELECT "Phone", 'radiographer', 'Radiographer', '1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8' FROM public.radiographer
  UNION ALL SELECT "Phone", 'scania_technician', 'Scania Technician', '1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8' FROM public.scania_technician
  UNION ALL SELECT "Phone", 'toyota_technician', 'Toyota Technician', '1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8' FROM public.toyota_technician
  UNION ALL SELECT "Phone", 'raw_data', 'Raw data', '1zjqQPS4QtEyU3A7Z702Sv60aMK-hwUbRvKdSgPBosv8' FROM public.raw_data
  UNION ALL SELECT phone_number, 'meta_leads', 'Sheet1', '1TgxpLed08mxseLZ5alQQl5l8ow5mnNQP_Nlv1eyRJww' FROM public.meta_leads
  UNION ALL SELECT phone_number, 'working_holiday_417', 'Australia Visa 417', '1NzM3BgfaAW3qrDIZ-FCzQHatEpvje0QExriFTUx77FY' FROM public.working_holiday_417
  UNION ALL SELECT "Phone No", 'annie_leads', 'Leads', '1a79V2t2I4JeUMnm-0RC_Ra-AVytXZmnbeIBoTxoorv4' FROM public.annie_leads
  UNION ALL SELECT "Mobile Number ", 'durgaprasad_leads', 'Sheet1', '1NPZad0ULmikSy-9y7qQ7ATMHgc57vNdYh2Eeram3Dzs' FROM public.durgaprasad_leads
  UNION ALL SELECT "Contact Number", 'marketing_organic_leads', 'Orbit AU Organic Leads', '14zakTRpZM6nNdxMYBbS222a3y1d-pBXhbLelN9xfxBg' FROM public.marketing_organic_leads
) s
WHERE length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) >= 7;

CREATE OR REPLACE VIEW public.ats_lead_sources AS
SELECT a.id, a."PhoneNumber", a."Full Name", a."Position", a."References",
  string_agg(DISTINCT s.sheet_name, ', ') AS source_sheet_names,
  string_agg(DISTINCT s.spreadsheet_id, ', ') AS source_spreadsheet_ids,
  string_agg(DISTINCT s.source_table, ', ') AS source_tables
FROM public.ats a
LEFT JOIN public.lead_sources s ON s.phone_key = right(regexp_replace(coalesce(a."PhoneNumber", ''), '\D', '', 'g'), 9)
GROUP BY a.id, a."PhoneNumber", a."Full Name", a."Position", a."References";
