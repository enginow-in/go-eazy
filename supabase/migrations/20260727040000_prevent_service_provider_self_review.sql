-- ============================================================================
-- 20260727040000_prevent_service_provider_self_review.sql
--
-- Nothing stops a service provider rating their own listing. The insert policy
-- checks only that the reviewer is who they say they are:
--
--   CREATE POLICY "Authenticated users can submit reviews"
--     ON public.service_reviews FOR INSERT
--     WITH CHECK (auth.uid() = reviewer_id);
--   -- supabase/migrations/20260413000000_services.sql
--
-- `service_reviews` has UNIQUE (service_provider_id, reviewer_id), so a
-- provider gets exactly one self-review — but on a listing with two or three
-- genuine reviews, one self-awarded five star rating moves the average
-- materially. Since `verification_status = 'verified'` is the only other public
-- signal, ratings carry most of the trust weight on the services marketplace.
--
-- The client currently gates the review form on
-- `profile?.role === 'user' || !profile?.role` (ServiceDetail.jsx), which is
-- both too strict and too loose: it stops a provider reviewing *anyone*, while
-- still letting a user whose role is null review anything — and it is client
-- side, so it is not a control at all.
--
-- Note: the equivalent for properties is already tracked in #199 / #203 / #251
-- against `property_reviews`. This is a different table with its own policies;
-- a fix there does not touch this one.
-- ============================================================================

-- INSERT: the reviewer must be themselves, and must not own the listing.
DROP POLICY IF EXISTS "Authenticated users can submit reviews" ON public.service_reviews;
CREATE POLICY "Authenticated users can submit reviews"
  ON public.service_reviews FOR INSERT
  WITH CHECK (
    auth.uid() = reviewer_id
    AND NOT EXISTS (
      SELECT 1 FROM public.service_providers sp
      WHERE sp.id = service_reviews.service_provider_id
        AND sp.provider_id = auth.uid()
    )
  );

-- UPDATE: the same constraint, restated.
--
-- The client submits reviews with `.upsert(..., { onConflict: ... })`, which
-- PostgREST resolves to INSERT ... ON CONFLICT DO UPDATE. That path is checked
-- against the UPDATE policy, not the INSERT one, so leaving UPDATE as it was
-- would let the upsert reach straight past the rule above. It also closes the
-- case of a provider who reviewed a listing before acquiring it.
DROP POLICY IF EXISTS "Users can update own review" ON public.service_reviews;
CREATE POLICY "Users can update own review"
  ON public.service_reviews FOR UPDATE
  USING (auth.uid() = reviewer_id)
  WITH CHECK (
    auth.uid() = reviewer_id
    AND NOT EXISTS (
      SELECT 1 FROM public.service_providers sp
      WHERE sp.id = service_reviews.service_provider_id
        AND sp.provider_id = auth.uid()
    )
  );

-- Existing self-reviews are left in place deliberately. Deleting rows in a
-- migration is not reversible, and the count should be inspected first:
--
--   SELECT r.* FROM public.service_reviews r
--   JOIN public.service_providers sp ON sp.id = r.service_provider_id
--   WHERE sp.provider_id = r.reviewer_id;
