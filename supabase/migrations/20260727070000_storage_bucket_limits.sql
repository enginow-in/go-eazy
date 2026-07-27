-- ============================================================================
-- 20260727070000_storage_bucket_limits.sql
--
-- All three buckets are created with nothing but an id, a name and a public
-- flag:
--
--   INSERT INTO storage.buckets (id, name, public)
--   VALUES ('property-images', 'property-images', true)     -- remote_schema
--   VALUES ('service-images',  'service-images',  true)     -- service_images
--   VALUES ('service-documents','service-documents', false) -- services
--
-- `file_size_limit` and `allowed_mime_types` are never set, so every bucket
-- accepts a file of any size and any content type. The upload policies check
-- only `auth.role() = 'authenticated'`, so the practical rule today is: any
-- logged-in account may store arbitrary bytes of arbitrary type, unbounded.
--
-- The `accept` attributes in the UI (`image/*` on the property and poster
-- pickers, `.pdf,.jpg,.jpeg,.png` on the document picker) are a file-chooser
-- filter, not a control — they are trivially bypassed by calling
-- `supabase.storage.from(...).upload(...)` directly, and they say nothing about
-- size at all.
--
-- Note this is a different layer from the client-side upload validation helper
-- in PR #198. That improves the user experience by rejecting a bad file before
-- it is sent; this makes the storage service itself refuse it. Client
-- validation is advisory, bucket configuration is enforcement, and the anon key
-- is public — so the second one is what actually holds.
--
-- Limits are derived from what the app genuinely uploads:
--   * property images  — PropertyForm allows 1 to 3 photos, `accept="image/*"`
--   * service posters  — ServiceNew, `accept="image/*"`
--   * service documents — ServiceNew, `accept=".pdf,.jpg,.jpeg,.png"`
-- ============================================================================

-- Public image buckets. 5 MB is comfortably above a phone photo after the
-- browser has encoded it, and well below "free CDN hosting".
UPDATE storage.buckets
SET
  file_size_limit    = 5242880,  -- 5 MiB
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
WHERE id IN ('property-images', 'service-images');

-- Verification documents. Larger, because a scanned multi-page PDF is bigger
-- than a photo, and PDF is added to the type list to match the document picker.
UPDATE storage.buckets
SET
  file_size_limit    = 10485760, -- 10 MiB
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']
WHERE id = 'service-documents';

-- ----------------------------------------------------------------------------
-- Notes
-- ----------------------------------------------------------------------------
-- image/avif and image/webp are included on the image buckets because modern
-- phone browsers will hand those over for a plain `image/*` picker, and
-- rejecting them would break uploads that work today.
--
-- image/gif and image/svg+xml are deliberately excluded. SVG in particular is
-- an active content type: it can carry script, and `property-images` is a
-- public bucket whose objects are served straight to visitors, so an SVG there
-- is a stored-XSS vector rather than a photo.
--
-- Existing objects are unaffected — these limits apply at upload time. If any
-- object already in a bucket exceeds them it stays and continues to serve.
--
-- This does not replace per-request validation. It bounds a single object; it
-- does not bound how many objects one account may create. Rate limiting uploads
-- is a separate concern.
