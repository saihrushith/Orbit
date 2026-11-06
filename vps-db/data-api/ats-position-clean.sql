-- One spelling per position (applied 2026-11-06, safe to run again). Positions that differ only in capital letters, "_", "-", extra spaces
-- or a trailing "s" are one position ("Occupational Therapist" = "occupational_therapist" = "Occupational Therapists"). The spelling used is
-- the commonest one. Positions that are different words are NOT merged: that is the team's decision (position mapping sheet).
-- position_canon remembers the spelling per group so a new row typed another way is stored with the same one.

CREATE OR REPLACE FUNCTION public.orbit_position_key(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(regexp_replace(lower(btrim(p)), '[_\s\-]+', ' ', 'g'), 's$', '')
$$;

CREATE TABLE IF NOT EXISTS public.position_canon (key text PRIMARY KEY, name text NOT NULL);

-- One-time backup of the column before the first rewrite.
CREATE TABLE IF NOT EXISTS public.ats_position_backup_20261106 AS SELECT id, "Position" FROM public.ats;

INSERT INTO public.position_canon (key, name)
SELECT DISTINCT ON (k) k, pos FROM (
  SELECT public.orbit_position_key(btrim(regexp_replace("Position", '\s+', ' ', 'g'))) AS k, btrim(regexp_replace("Position", '\s+', ' ', 'g')) AS pos, count(*) AS n
  FROM public.ats WHERE btrim(coalesce("Position", '')) <> '' GROUP BY 1, 2
) s ORDER BY k, n DESC, pos
ON CONFLICT (key) DO NOTHING;

-- New or edited positions: use the group's spelling; a spelling never seen before starts its own group.
CREATE OR REPLACE FUNCTION public.orbit_ats_position_clean() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tidy text; k text; canon text;
BEGIN
  BEGIN
    IF btrim(coalesce(NEW."Position", '')) <> '' THEN
      tidy := btrim(regexp_replace(NEW."Position", '\s+', ' ', 'g'));
      k := public.orbit_position_key(tidy);
      SELECT name INTO canon FROM public.position_canon WHERE key = k;
      IF canon IS NULL THEN
        INSERT INTO public.position_canon (key, name) VALUES (k, tidy) ON CONFLICT (key) DO NOTHING;
        canon := tidy;
      END IF;
      NEW."Position" := canon;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'orbit_ats_position_clean: %', SQLERRM;
  END;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS orbit_ats_position_clean_t ON public.ats;
CREATE TRIGGER orbit_ats_position_clean_t BEFORE INSERT OR UPDATE OF "Position" ON public.ats FOR EACH ROW EXECUTE FUNCTION public.orbit_ats_position_clean();

-- Existing rows (the trigger does the work).
UPDATE public.ats a SET "Position" = c.name
FROM public.position_canon c
WHERE c.key = public.orbit_position_key(btrim(regexp_replace(a."Position", '\s+', ' ', 'g'))) AND a."Position" IS DISTINCT FROM c.name;
