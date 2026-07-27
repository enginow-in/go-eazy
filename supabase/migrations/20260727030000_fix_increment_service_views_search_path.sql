-- ============================================================================
-- 20260727030000_fix_increment_service_views_search_path.sql
--
-- `increment_service_views` is SECURITY DEFINER with no `SET search_path`:
--
--   CREATE OR REPLACE FUNCTION increment_service_views(p_service_id uuid)
--   RETURNS void
--   LANGUAGE plpgsql
--   SECURITY DEFINER
--   AS $$ ... $$;
--   -- supabase/migrations/20260413000000_services.sql:188
--
-- The body runs with the privileges of the function owner but resolves
-- unqualified names against the *caller's* search_path. A caller who can
-- create objects in a schema that precedes `public` on their path can shadow
-- what the body resolves to and have it executed as the owner.
--
-- This exact defect was already recognised and fixed for the properties
-- equivalent:
--
--   -- 20260408003000_fix_security_warnings.sql
--   -- "Fix Function Search Path Mutable warning for increment_views"
--   CREATE OR REPLACE FUNCTION increment_views(property_id uuid)
--   ... SECURITY DEFINER SET search_path = public ...
--
-- `increment_service_views` was added five days later and reintroduced it. It
-- is the only remaining SECURITY DEFINER function in the schema without a
-- pinned search_path, and it is what Supabase's linter reports as
-- `function_search_path_mutable`.
--
-- The function body is otherwise unchanged. `public.service_providers` was
-- already schema-qualified, which limits the practical blast radius, but the
-- pin is what actually makes that guarantee hold — qualification inside the
-- body does not constrain how operators, casts or types are resolved.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_service_views(p_service_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.service_providers
  SET views = views + 1
  WHERE id = p_service_id;
END;
$$;
