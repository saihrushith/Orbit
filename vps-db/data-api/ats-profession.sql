-- ATS Position must match the lead's real profession.
-- Scania / Toyota technician leads carry form answers in New Comments. When any writer
-- (mapper, sheet sync, bot) saves such a row with a healthcare Position, Position is set
-- back to the technician profession. Old values from the 2026-10-29 clean-up are kept in
-- ats_profession_fix_backup.
CREATE OR REPLACE FUNCTION public.orbit_ats_profession() RETURNS trigger AS $$
BEGIN
  IF NEW."Position" ~* 'radiograph|occupational|podiatr|sonograph|speech|^ot$' THEN
    IF NEW."New Comments" ~* 'Scania Experience|Scania Dealership|Scania Certification' THEN
      NEW."Position" := 'Scania Heavy Vehicle / Diesel Technician';
    ELSIF NEW."New Comments" ~* 'Toyota Overseas|Toyota Associated|Toyota Certification|Filipino Citizen' THEN
      NEW."Position" := 'Toyota Technician';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS orbit_ats_profession ON public.ats;
CREATE TRIGGER orbit_ats_profession BEFORE INSERT OR UPDATE ON public.ats
  FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_profession();
