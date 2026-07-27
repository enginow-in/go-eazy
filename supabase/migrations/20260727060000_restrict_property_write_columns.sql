-- ============================================================================
-- 20260727060000_restrict_property_write_columns.sql
--
-- `updateProperty` forwards whatever the caller hands it straight to the table:
--
--   const { data, error } = await supabase.from('properties')
--     .update({ ...updates, images: imageUrls })
--     .eq('id', id).eq('landlord_id', user.id)
--   -- src/hooks/useProperties.js
--
-- and the RLS policy only constrains *which row* may be written, never which
-- columns:
--
--   CREATE POLICY "Landlords can update own property" ON public.properties
--     FOR UPDATE USING (auth.uid() = landlord_id);
--   -- supabase/migrations/20260408010000_fix_all_rls_policies.sql
--
-- So a landlord can set any column on their own listing, including `views`:
--
--   await supabase.from('properties')
--     .update({ views: 999999 }).eq('id', myPropertyId)
--
-- `views` is what the homepage ranks on — `fetchFeatured` orders by
-- `views DESC` — so this buys the top of the front page for free. `created_at`
-- is the same story for the "Newest" sort.
--
-- PR #85 added an ALLOWED_PROPERTY_FIELDS allowlist inside the
-- verify-listing-payment Edge Function, but that only covers the paid creation
-- path. The direct client update in useProperties.js bypasses the function
-- entirely, so the guard never applied to it.
--
-- Fixing this in the client would not fix it at all — the table is reachable
-- through PostgREST with the anon key. It has to be a privilege.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- COLUMN LEVEL INSERT / UPDATE
-- ----------------------------------------------------------------------------
-- Allowlist rather than deny-list, deliberately: a column added later should be
-- non-writable until someone decides otherwise. `is_featured`, `payment_status`
-- or `verification_status` arriving on this table later must not be
-- client-writable by default.
--
-- The list is applied dynamically, filtered against information_schema, because
-- the deployed table carries columns that no migration in this repo defines
-- (`latitude`, `longitude`, `map_address` — written by PropertyForm via
-- LocationPicker). Naming them in a plain GRANT would make this migration fail
-- on any database where that drift is absent.
--
-- Deliberately absent from both lists, and therefore not writable:
--   id          — generated
--   views       — ranking signal, may only move through increment_views()
--   created_at  — ordering signal for the "Newest" sort
--
-- `landlord_id` is INSERT-only: it has to be settable at creation (the RLS
-- WITH CHECK compares against it) but must never be reassignable afterwards.

DO $$
DECLARE
  editable_columns constant text[] := ARRAY[
    'title', 'description', 'price', 'city', 'area', 'pincode', 'type',
    'amenities', 'images', 'availability', 'nearby_landmarks',
    'contact_phone', 'contact_email', 'exact_location',
    'latitude', 'longitude', 'map_address'
  ];
  present_editable text;
  present_insertable text;
BEGIN
  SELECT string_agg(quote_ident(c.column_name), ', ')
    INTO present_editable
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'properties'
    AND c.column_name = ANY (editable_columns);

  IF present_editable IS NULL THEN
    RAISE EXCEPTION 'public.properties has none of the expected editable columns';
  END IF;

  -- landlord_id is settable only on INSERT, never on UPDATE.
  present_insertable := present_editable || ', landlord_id';

  REVOKE INSERT, UPDATE ON public.properties FROM anon, authenticated;

  EXECUTE format(
    'GRANT INSERT (%s) ON public.properties TO authenticated',
    present_insertable
  );

  EXECUTE format(
    'GRANT UPDATE (%s) ON public.properties TO authenticated',
    present_editable
  );

  -- `anon` gets nothing back. It never had a legitimate write path: both RLS
  -- write policies require auth.uid(), which is null for anonymous callers.
END $$;


-- ----------------------------------------------------------------------------
-- NOTES
-- ----------------------------------------------------------------------------
-- SELECT and DELETE are untouched. Row level access is unchanged — the existing
-- "Landlords can insert own property" / "Landlords can update own property"
-- policies still decide *which* rows, and this decides *which columns*. Both
-- have to pass.
--
-- The service role is unaffected, so verify-listing-payment continues to insert
-- listings with the full column set after a successful payment. That is the
-- intended shape: privileged writes go through the Edge Function, and the
-- client keeps only the columns a landlord genuinely edits.
--
-- increment_views() is SECURITY DEFINER and therefore still able to move
-- `views`, which is the only path that should be able to.
