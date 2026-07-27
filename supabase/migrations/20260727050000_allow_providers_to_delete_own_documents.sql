-- ============================================================================
-- 20260727050000_allow_providers_to_delete_own_documents.sql
--
-- The `service-documents` bucket has exactly two policies:
--
--   CREATE POLICY "Providers can upload their own documents"
--     ON storage.objects FOR INSERT
--     WITH CHECK (bucket_id = 'service-documents' AND auth.role() = 'authenticated');
--
--   CREATE POLICY "Providers can view their own documents"
--     ON storage.objects FOR SELECT
--     USING (bucket_id = 'service-documents' AND auth.uid()::text = (storage.foldername(name))[1]);
--
--   -- supabase/migrations/20260413000000_services.sql
--
-- There is no DELETE policy, and storage.objects denies by default. So nothing
-- uploaded to this bucket can ever be removed through the client API — by its
-- owner or by anyone else.
--
-- The bucket holds the identity and business documents providers submit for
-- verification. The practical result is that those documents are retained
-- indefinitely: a provider who deletes their listing, or who is rejected during
-- review, leaves their ID proof sitting in storage permanently with no way to
-- withdraw it. There is no expiry job and no admin deletion path either.
--
-- `service-images` already has the equivalent DELETE policy, so this brings the
-- documents bucket in line with it.
-- ============================================================================

DROP POLICY IF EXISTS "Providers can delete their own documents" ON storage.objects;
CREATE POLICY "Providers can delete their own documents"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'service-documents'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Scoped to the uploader's own folder, matching the existing SELECT policy on
-- the same bucket and the DELETE policy on `service-images`. Documents are
-- written to `<user_id>/<timestamp>_doc_<name>` by createService, so
-- foldername(name)[1] is the owning user.
