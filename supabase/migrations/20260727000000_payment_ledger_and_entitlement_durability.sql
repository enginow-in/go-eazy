-- ============================================================================
-- 20260727000000_payment_ledger_and_entitlement_durability.sql
--
-- GoEazy captures real money through Razorpay (₹9 contact unlocks, ₹199 listing
-- placements) but has never persisted a single record of it. Before this
-- migration:
--
--   * No `razorpay_payment_id` was stored anywhere in the database. The only
--     payment-adjacent table, `payment_attempts`, logs *order creation* (which
--     happens BEFORE the user pays) and holds no Razorpay identifiers.
--   * If the post-payment write failed (`unlocked_properties` upsert in
--     verify-razorpay-payment, `properties` insert in verify-listing-payment),
--     the money was already captured and the user received a 500 with nothing
--     recorded. That money is unrecoverable — support cannot reconcile it
--     because the platform never learned the payment ID.
--   * `unlocked_properties.property_id` cascaded on delete, so a landlord
--     removing a listing silently destroyed every buyer's paid entitlement.
--
-- This migration establishes the missing financial substrate:
--   1. `public.payments` — an append-only ledger, keyed on the Razorpay payment
--      ID, that records money BEFORE any entitlement is granted.
--   2. Soft deletion for properties, so a listing can leave the marketplace
--      without vacuuming the entitlements people paid for.
--   3. Hard guarantees (FK + trigger) that a property backing a paid unlock
--      cannot be destroyed.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. THE PAYMENTS LEDGER
-- ----------------------------------------------------------------------------
-- Written exclusively by Edge Functions (service role). There are deliberately
-- no INSERT/UPDATE/DELETE policies, so no client can forge or alter a record.
--
-- `user_id` and `property_id` are ON DELETE SET NULL rather than CASCADE: the
-- whole point of a ledger is that it outlives the rows it references. The
-- snapshot columns (`user_email`, `property_title`) keep a receipt readable
-- even after the referenced row is gone.

CREATE TABLE IF NOT EXISTS public.payments (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Who paid (nullable so the ledger survives account deletion)
  user_id             uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email          text,

  -- What they paid for
  purpose             text        NOT NULL
                                  CHECK (purpose IN ('property_unlock', 'property_listing')),
  property_id         uuid        REFERENCES public.properties(id) ON DELETE SET NULL,
  property_title      text,

  -- Razorpay identifiers. `razorpay_payment_id` is UNIQUE, which makes the
  -- ledger itself the idempotency key: the client callback and the webhook can
  -- both race to record the same payment and exactly one will win.
  razorpay_order_id   text        NOT NULL,
  razorpay_payment_id text        NOT NULL,

  -- Money, as reported by the Razorpay API (never by the client)
  amount_paise        integer     NOT NULL CHECK (amount_paise > 0),
  currency            text        NOT NULL DEFAULT 'INR',

  -- Lifecycle:
  --   captured            money taken, entitlement not granted yet
  --   fulfilled           money taken, entitlement granted
  --   fulfillment_failed  money taken, grant failed — needs retry or refund
  --   refunded            money returned
  status              text        NOT NULL DEFAULT 'captured'
                                  CHECK (status IN ('captured', 'fulfilled', 'fulfillment_failed', 'refunded')),
  failure_reason      text,
  fulfilled_at        timestamptz,

  -- Which path recorded it, so client/webhook double-writes are attributable
  source              text        NOT NULL DEFAULT 'client'
                                  CHECK (source IN ('client', 'webhook')),

  created_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT payments_razorpay_payment_id_key UNIQUE (razorpay_payment_id)
);

-- Receipt list for a user, newest first
CREATE INDEX IF NOT EXISTS idx_payments_user_created
  ON public.payments (user_id, created_at DESC);

-- Operator query: "what did we take money for but fail to deliver?"
CREATE INDEX IF NOT EXISTS idx_payments_unfulfilled
  ON public.payments (created_at DESC)
  WHERE status IN ('captured', 'fulfillment_failed');

-- Resume path: look up an in-flight payment by its Razorpay order
CREATE INDEX IF NOT EXISTS idx_payments_order
  ON public.payments (razorpay_order_id);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own payments" ON public.payments;
CREATE POLICY "Users can view own payments"
  ON public.payments FOR SELECT
  USING (auth.uid() = user_id);

-- No INSERT / UPDATE / DELETE policies. Ledger writes are service-role only.


-- ----------------------------------------------------------------------------
-- 2. LINK ENTITLEMENTS BACK TO THE MONEY
-- ----------------------------------------------------------------------------
-- An unlock row on its own says "this user has access" but not "why". Pointing
-- it at the ledger row means every entitlement is auditable back to a payment.

ALTER TABLE public.unlocked_properties
  ADD COLUMN IF NOT EXISTS payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_unlocked_properties_property
  ON public.unlocked_properties (property_id);


-- ----------------------------------------------------------------------------
-- 3. SOFT DELETION FOR PROPERTIES
-- ----------------------------------------------------------------------------
-- Landlords legitimately need to take listings down. They must not be able to
-- do that by deleting rows other people paid for. `deleted_at` gives them an
-- exit that removes the listing from the marketplace while leaving the record
-- (and every entitlement attached to it) intact.

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Partial index: every public listing query filters on `deleted_at IS NULL`
CREATE INDEX IF NOT EXISTS idx_properties_active
  ON public.properties (created_at DESC)
  WHERE deleted_at IS NULL;

-- Archived listings disappear from the marketplace, but stay readable for the
-- landlord who owns them and for anyone who already paid to unlock them.
-- Without this second clause, an archived listing would 404 for the very people
-- who bought access to it.
DROP POLICY IF EXISTS "Public properties are viewable by everyone." ON public.properties;
DROP POLICY IF EXISTS "Active properties are viewable by everyone" ON public.properties;
CREATE POLICY "Active properties are viewable by everyone"
  ON public.properties FOR SELECT
  USING (
    deleted_at IS NULL
    OR auth.uid() = landlord_id
    OR EXISTS (
      SELECT 1 FROM public.unlocked_properties u
      WHERE u.property_id = properties.id
        AND u.user_id = auth.uid()
    )
  );


-- ----------------------------------------------------------------------------
-- 4. MAKE PAID ENTITLEMENTS UNDESTROYABLE
-- ----------------------------------------------------------------------------
-- Three independent layers, because each one covers a hole the others don't:
--
--   (a) RLS  — stops the landlord's own `DELETE` from the client.
--   (b) FK   — stops a service-role delete and any cascade arriving from
--              `profiles` / `auth.users`. RLS does not apply to service role.
--   (c) Trigger — turns the FK's opaque "violates foreign key constraint" into
--              an actionable message telling the caller to archive instead.

-- (a) RLS: a landlord may only hard-delete a listing nobody has paid for.
DROP POLICY IF EXISTS "Landlords can delete own property" ON public.properties;
CREATE POLICY "Landlords can delete own property"
  ON public.properties FOR DELETE
  USING (
    auth.uid() = landlord_id
    AND NOT EXISTS (
      SELECT 1 FROM public.unlocked_properties u
      WHERE u.property_id = properties.id
    )
  );

-- (b) FK: flip `unlocked_properties.property_id` from CASCADE to RESTRICT.
-- The constraint is dropped by lookup rather than by name — it was created
-- inline in 20260407072800, so its generated name is not guaranteed.
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_attribute a
    ON a.attrelid = c.conrelid
   AND a.attnum = ANY (c.conkey)
  WHERE c.conrelid = 'public.unlocked_properties'::regclass
    AND c.contype = 'f'
    AND a.attname = 'property_id'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.unlocked_properties DROP CONSTRAINT %I',
      constraint_name
    );
  END IF;

  ALTER TABLE public.unlocked_properties
    ADD CONSTRAINT unlocked_properties_property_id_fkey
    FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE RESTRICT;
END $$;

-- (c) Trigger: fail loudly and usefully.
CREATE OR REPLACE FUNCTION public.block_delete_of_paid_property()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  paid_unlocks integer;
BEGIN
  SELECT count(*) INTO paid_unlocks
  FROM public.unlocked_properties
  WHERE property_id = OLD.id;

  IF paid_unlocks > 0 THEN
    RAISE EXCEPTION
      'Property % cannot be deleted: % user(s) have paid to unlock it. Archive it instead by setting deleted_at.',
      OLD.id, paid_unlocks
      USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_delete_of_paid_property ON public.properties;
CREATE TRIGGER trg_block_delete_of_paid_property
  BEFORE DELETE ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION public.block_delete_of_paid_property();


-- ----------------------------------------------------------------------------
-- 5. BACKFILL
-- ----------------------------------------------------------------------------
-- Unlocks that predate the ledger have no recoverable Razorpay ID — that data
-- was never captured and cannot be reconstructed. They keep `payment_id NULL`,
-- which is exactly the signal an operator needs: "entitlement exists, money
-- untraceable". Everything granted from here on is fully traceable.
