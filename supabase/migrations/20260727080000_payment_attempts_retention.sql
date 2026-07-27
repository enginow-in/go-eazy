-- ============================================================================
-- 20260727080000_payment_attempts_retention.sql
--
-- `payment_attempts` exists only to power the rate limiter in
-- create-razorpay-order, which counts a user's rows from the last hour:
--
--   const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
--   const { count: recentOrders } = await supabaseAdmin
--     .from('payment_attempts')
--     .select('id', { count: 'exact', head: true })
--     .eq('user_id', user.id)
--     .gte('created_at', oneHourAgo)
--
-- Nothing older than an hour is ever read. But nothing ever deletes either —
-- the original migration left it as a note and no follow-up landed:
--
--   -- Auto-cleanup: delete attempts older than 30 days to keep table lean
--   -- (Optional: set up a pg_cron job or handle via periodic Supabase function)
--   -- supabase/migrations/20260408000000_add_payment_attempts.sql
--
-- So the table grows for the lifetime of the project, and every row beyond the
-- last hour is dead weight that the rate-limit count still has to work around.
--
-- This is not #1026. That issue is about the rate-limit check being
-- non-atomic — concurrent requests all reading a count of 0 and slipping past
-- the limit together. That is a correctness bug in how the limit is evaluated
-- and needs a different fix. This is retention: the rows are never removed.
-- Neither change resolves the other.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. INDEX FOR THE DELETE
-- ----------------------------------------------------------------------------
-- The existing index is (user_id, created_at DESC), which serves the rate-limit
-- lookup but not a sweep across all users on created_at alone.
CREATE INDEX IF NOT EXISTS idx_payment_attempts_created_at
  ON public.payment_attempts (created_at);


-- ----------------------------------------------------------------------------
-- 2. THE CLEANUP FUNCTION
-- ----------------------------------------------------------------------------
-- 30 days, matching the retention the original migration intended. That is far
-- longer than the one hour the limiter reads, which is deliberate: the rows are
-- useful for looking into "why was I rate limited" reports after the fact.

CREATE OR REPLACE FUNCTION public.delete_old_payment_attempts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.payment_attempts
  WHERE created_at < now() - INTERVAL '30 days';
END;
$$;

REVOKE ALL ON FUNCTION public.delete_old_payment_attempts() FROM PUBLIC, anon, authenticated;


-- ----------------------------------------------------------------------------
-- 3. SCHEDULE IT — IDEMPOTENTLY
-- ----------------------------------------------------------------------------
-- Deliberately not the pattern used by 20260409224200, which calls
-- cron.schedule() unguarded and therefore stacks a duplicate job every time the
-- migration is replayed (that is #1028). Unscheduling any existing job with
-- this name first makes re-running this migration a no-op instead.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'cleanup-payment-attempts';

    PERFORM cron.schedule(
      'cleanup-payment-attempts',
      '30 3 * * *',                                  -- daily, off-peak
      'SELECT public.delete_old_payment_attempts()'
    );
  ELSE
    RAISE NOTICE 'pg_cron not installed — delete_old_payment_attempts() created but not scheduled';
  END IF;
END $$;
