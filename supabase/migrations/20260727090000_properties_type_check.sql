-- ============================================================================
-- 20260727090000_properties_type_check.sql
--
-- `properties.type` is an unconstrained text column:
--
--   CREATE TABLE IF NOT EXISTS public.properties (
--     ...
--     type text NOT NULL,
--     ...
--   );
--   -- supabase/migrations/20260407054158_remote_schema.sql
--
-- but every consumer treats it as a closed set of four values:
--
--   export const PROPERTY_TYPES = ['Room', 'Flat', 'Hostel', 'PG']
--   -- src/utils/constants.js
--
--   ['Room', 'Flat', 'Hostel', 'PG'].includes(typeParam)   -- Search.jsx URL guard
--   t(`property.types.${p.type}`)                          -- i18n lookup, en + hi
--
-- `service_providers.category` got this right in the same codebase:
--
--   category text NOT NULL CHECK (category IN ('tiffin', 'laundry', 'cleaning'))
--   -- supabase/migrations/20260413000000_services.sql
--
-- The properties table simply never got the equivalent. A row with any other
-- type is accepted by the database and then behaves badly everywhere: the type
-- filter can never match it, so it is invisible to a filtered search, and
-- `t('property.types.Whatever')` has no key in either translation bundle, so
-- the raw string is rendered to the user.
-- ============================================================================

-- Added NOT VALID on purpose.
--
-- A plain ADD CONSTRAINT rewrites and re-checks the whole table, and would fail
-- outright if any existing row is out of set — which would take the migration
-- down on a production database rather than surfacing the bad rows. NOT VALID
-- applies the constraint to all new and updated rows immediately, which is the
-- part that matters, while leaving existing rows alone.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.properties'::regclass
      AND conname = 'properties_type_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_type_check
      CHECK (type IN ('Room', 'Flat', 'Hostel', 'PG'))
      NOT VALID;
  END IF;
END $$;

-- To finish the job once the existing data has been inspected:
--
--   -- 1. find anything out of set
--   SELECT id, type, title FROM public.properties
--   WHERE type NOT IN ('Room', 'Flat', 'Hostel', 'PG');
--
--   -- 2. correct those rows, then promote the constraint
--   ALTER TABLE public.properties VALIDATE CONSTRAINT properties_type_check;
--
-- VALIDATE takes only a SHARE UPDATE EXCLUSIVE lock, so it does not block reads
-- or writes. It is left as a follow-up rather than run here because it is the
-- one step that can fail on real data, and it should be a deliberate action
-- taken with the query above in hand.
