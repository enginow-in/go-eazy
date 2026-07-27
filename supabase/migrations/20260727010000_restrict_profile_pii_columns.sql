-- ============================================================================
-- 20260727010000_restrict_profile_pii_columns.sql
--
-- `public.profiles` is readable by everyone:
--
--   CREATE POLICY "Public profiles are viewable by everyone."
--     ON public.profiles FOR SELECT USING (true);
--   -- supabase/migrations/20260407054158_remote_schema.sql
--
-- RLS is row level only. An open row policy exposes every column of every row,
-- and no column level grants exist anywhere under supabase/. The table holds
-- `email`, `phone`, `address` and `onboarding_data`, so the anon key that ships
-- in the client bundle is enough to dump the platform's entire user directory:
--
--   curl "$VITE_SUPABASE_URL/rest/v1/profiles?select=email,phone,address" \
--     -H "apikey: $VITE_SUPABASE_ANON_KEY"
--
-- This migration keeps the row policy (the app genuinely needs to show a
-- landlord's name and avatar on a listing) and adds the missing column layer.
--
-- Note this is a different table from the one in #86. That issue covers
-- `properties.contact_phone` / `contact_email` / `exact_location` behind the ₹9
-- paywall. This is the `profiles` table, which is not paywalled at all — the
-- data is simply readable by anyone, logged in or not.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. COLUMN LEVEL SELECT
-- ----------------------------------------------------------------------------
-- PostgreSQL has no "all columns except" grant, and a table level SELECT grant
-- implies every column including ones added later. So the table level grant has
-- to be revoked and replaced with an explicit allowlist.
--
-- Public (needed by the listing/service/review joins the app already does):
--   id, full_name, avatar_url, bio, role, created_at
-- Private (never rendered for anyone other than the owner):
--   email, phone, address, onboarding_data

REVOKE SELECT ON public.profiles FROM anon, authenticated;

GRANT SELECT (id, full_name, avatar_url, bio, role, created_at)
  ON public.profiles TO anon, authenticated;

-- INSERT and UPDATE are unchanged and still governed by the existing row
-- policies (`auth.uid() = id`). Revoking SELECT does not affect them, and `id`
-- stays readable so the policies' USING/WITH CHECK clauses and the client's
-- `.eq('id', ...)` filters keep working.


-- ----------------------------------------------------------------------------
-- 2. OWNER ACCESS TO THEIR OWN PRIVATE COLUMNS
-- ----------------------------------------------------------------------------
-- Column grants are not row aware, so the allowlist above would also stop users
-- reading their own email and phone — which Settings and the onboarding quiz
-- need. A SECURITY DEFINER function restores exactly that, and no more: it is
-- hard filtered to auth.uid(), so it cannot be pointed at anyone else.

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS public.profiles
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT * FROM public.profiles WHERE id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

COMMENT ON FUNCTION public.get_my_profile() IS
  'Returns the calling user''s own full profile row, including the columns that '
  'are revoked from anon/authenticated at the column level. Hard filtered to '
  'auth.uid() — it takes no arguments precisely so it cannot be aimed at '
  'another user.';
