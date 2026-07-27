-- ============================================================================
-- 20260727020000_add_missing_indexes.sql
--
-- The schema currently contains exactly one index that isn't a primary key or
-- unique constraint:
--
--   CREATE INDEX IF NOT EXISTS idx_payment_attempts_user_time
--     ON payment_attempts (user_id, created_at DESC);
--   -- supabase/migrations/20260408000000_add_payment_attempts.sql
--
-- Nothing on properties, service_providers, favorites, recently_viewed,
-- unlocked_properties, property_reviews, service_reviews, site_visits or
-- notifications. Every filter, every sort, every foreign key check and every
-- RLS subquery on those tables is a sequential scan.
--
-- Two consequences worth naming, because they get worse in different ways:
--
--   * Search fans out. `fetchProperties` filters on availability, type, price,
--     amenities, city and area, then sorts, then asks for `count: 'exact'` —
--     which is a second full pass. That runs on every filter change.
--   * RLS subqueries scan. Policies like "Landlords can view unlocks for their
--     properties" run an EXISTS against unlocked_properties per candidate row,
--     with no index on the column they join.
--
-- Indexes are created without CONCURRENTLY because Supabase runs migrations
-- inside a transaction. On a table of any real size these should be rebuilt
-- concurrently out of band instead.
-- ============================================================================

-- Trigram support, needed for the ILIKE searches below. Btree indexes cannot
-- serve a leading-wildcard `%term%` pattern at all.
CREATE EXTENSION IF NOT EXISTS pg_trgm;


-- ----------------------------------------------------------------------------
-- PROPERTIES
-- ----------------------------------------------------------------------------
-- The main search: `.eq('availability', true)` is on every listing query, so it
-- leads. `created_at DESC` is the default sort, so it trails and lets the sort
-- be satisfied by the index rather than by a separate sort node.
CREATE INDEX IF NOT EXISTS idx_properties_available_created
  ON public.properties (availability, created_at DESC);

-- The other two sort orders offered in the UI (SORT_OPTIONS).
CREATE INDEX IF NOT EXISTS idx_properties_available_views
  ON public.properties (availability, views DESC);

CREATE INDEX IF NOT EXISTS idx_properties_available_price
  ON public.properties (availability, price);

-- `?type=` from the URL, combined with the default sort.
CREATE INDEX IF NOT EXISTS idx_properties_type_created
  ON public.properties (type, created_at DESC);

-- `.contains('amenities', [...])` compiles to the array containment operator,
-- which only a GIN index can serve.
CREATE INDEX IF NOT EXISTS idx_properties_amenities
  ON public.properties USING gin (amenities);

-- `.ilike('city', '%dehradun%')` — leading wildcard, so trigram.
CREATE INDEX IF NOT EXISTS idx_properties_city_trgm
  ON public.properties USING gin (city gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_properties_area_trgm
  ON public.properties USING gin (area gin_trgm_ops);

-- getLandlordProperties, and the FK target for the profiles cascade.
CREATE INDEX IF NOT EXISTS idx_properties_landlord_created
  ON public.properties (landlord_id, created_at DESC);


-- ----------------------------------------------------------------------------
-- SERVICE PROVIDERS
-- ----------------------------------------------------------------------------
-- `verification_status = 'verified'` is the public gate on every services
-- query, so it leads every composite here.
CREATE INDEX IF NOT EXISTS idx_service_providers_verified_created
  ON public.service_providers (verification_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_providers_verified_views
  ON public.service_providers (verification_status, views DESC);

CREATE INDEX IF NOT EXISTS idx_service_providers_category
  ON public.service_providers (verification_status, category);

-- The free-text search runs ILIKE across these four columns.
CREATE INDEX IF NOT EXISTS idx_service_providers_name_trgm
  ON public.service_providers USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_service_providers_city_trgm
  ON public.service_providers USING gin (city gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_service_providers_area_trgm
  ON public.service_providers USING gin (area gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_service_providers_description_trgm
  ON public.service_providers USING gin (description gin_trgm_ops);

-- getMyServices, and the FK target for the profiles cascade.
CREATE INDEX IF NOT EXISTS idx_service_providers_provider
  ON public.service_providers (provider_id, created_at DESC);


-- ----------------------------------------------------------------------------
-- UNINDEXED FOREIGN KEYS
-- ----------------------------------------------------------------------------
-- PostgreSQL does not index the referencing side of a foreign key. Without
-- these, every parent DELETE scans the whole child table to enforce the
-- cascade — and these tables all cascade from profiles/properties.
CREATE INDEX IF NOT EXISTS idx_service_listings_provider
  ON public.service_listings (service_provider_id);

CREATE INDEX IF NOT EXISTS idx_service_plans_provider
  ON public.service_plans (service_provider_id);

CREATE INDEX IF NOT EXISTS idx_favorites_property
  ON public.favorites (property_id);

CREATE INDEX IF NOT EXISTS idx_recently_viewed_property
  ON public.recently_viewed (property_id);

-- Also the column the "Landlords can view unlocks for their properties" policy
-- joins on, which currently seq scans per candidate row.
CREATE INDEX IF NOT EXISTS idx_unlocked_properties_property
  ON public.unlocked_properties (property_id);


-- ----------------------------------------------------------------------------
-- REVIEWS
-- ----------------------------------------------------------------------------
-- Both tables have UNIQUE (parent_id, reviewer_id), whose leading column serves
-- the equality lookup — but not the `ORDER BY created_at DESC` that follows it.
CREATE INDEX IF NOT EXISTS idx_property_reviews_property_created
  ON public.property_reviews (property_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_property_reviews_reviewer
  ON public.property_reviews (reviewer_id);

CREATE INDEX IF NOT EXISTS idx_service_reviews_provider_created
  ON public.service_reviews (service_provider_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_reviews_reviewer
  ON public.service_reviews (reviewer_id);


-- ----------------------------------------------------------------------------
-- RECENTLY VIEWED
-- ----------------------------------------------------------------------------
-- Read path filters `user_id` then `viewed_at >= now() - 72h` and sorts by it.
CREATE INDEX IF NOT EXISTS idx_recently_viewed_user_time
  ON public.recently_viewed (user_id, viewed_at DESC);

-- Write path: the hourly pg_cron job in 20260409224200 deletes on viewed_at
-- alone, across all users.
CREATE INDEX IF NOT EXISTS idx_recently_viewed_viewed_at
  ON public.recently_viewed (viewed_at);


-- ----------------------------------------------------------------------------
-- SITE VISITS AND NOTIFICATIONS
-- ----------------------------------------------------------------------------
-- The landlord dashboard filters landlord_id + status = 'pending'; the tenant
-- dashboard filters user_id. Both sort newest first.
CREATE INDEX IF NOT EXISTS idx_site_visits_landlord_status
  ON public.site_visits (landlord_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_site_visits_user_created
  ON public.site_visits (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_site_visits_property
  ON public.site_visits (property_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

-- The unread badge counts, and "mark all read" updates, on this predicate.
-- Partial, because read notifications are the overwhelming majority over time
-- and none of them ever match.
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id)
  WHERE is_read = false;
