-- ============================================================================
-- POORNA'S KITCHEN — PRODUCTION HARDENING & SETTINGS MIGRATION (PROPOSAL)
-- ============================================================================
-- IMPORTANT:
--   1. Run supabase/migrations/000_inspect_live_schema.sql FIRST to verify
--      your existing table columns, RLS policies, RPC signatures, pg_trgm
--      availability, and zero duplicate phones/rewards.
--   2. Do NOT execute directly on production without testing in a staging
--      Supabase project first.
--   3. This migration is additive and non-destructive (no DROP TABLE or
--      DELETE of customer/visit/reward/staff records).
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. LOYALTY SETTINGS TABLE (SINGLETON)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.loyalty_settings (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton            boolean NOT NULL DEFAULT true UNIQUE CHECK (singleton = true),
  business_name        text NOT NULL DEFAULT 'Poorna''s Kitchen',
  cycle_length         integer NOT NULL DEFAULT 5 CHECK (cycle_length BETWEEN 1 AND 20),
  default_discount_pct numeric(5,2) NOT NULL DEFAULT 10 CHECK (default_discount_pct >= 0 AND default_discount_pct <= 100),
  max_discount_pct     numeric(5,2) NOT NULL DEFAULT 100 CHECK (max_discount_pct >= 0 AND max_discount_pct <= 100),
  loyalty_enabled      boolean NOT NULL DEFAULT true,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid REFERENCES auth.users(id),
  CONSTRAINT chk_default_le_max CHECK (default_discount_pct <= max_discount_pct)
);

-- Ensure only one authoritative settings row exists
INSERT INTO public.loyalty_settings (singleton, business_name, cycle_length, default_discount_pct, max_discount_pct, loyalty_enabled)
SELECT true, 'Poorna''s Kitchen', 5, 10, 100, true
WHERE NOT EXISTS (SELECT 1 FROM public.loyalty_settings);

-- Audit trigger for loyalty_settings updates
CREATE OR REPLACE FUNCTION public.set_loyalty_settings_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_loyalty_settings_audit ON public.loyalty_settings;
CREATE TRIGGER trg_loyalty_settings_audit
  BEFORE INSERT OR UPDATE ON public.loyalty_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_loyalty_settings_audit();

-- ----------------------------------------------------------------------------
-- 2. DATA INTEGRITY CONSTRAINTS & PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
-- Widen existing 0-5 / 1-5 cycle CHECK constraints to 0-20 / 1-20 so
-- configurable loyalty_settings.cycle_length (1..20) works without errors.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT con.conname, rel.relname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND con.contype = 'c'
      AND (
        (rel.relname = 'customers' AND pg_get_constraintdef(con.oid) ILIKE '%current_cycle_visits%')
        OR (rel.relname = 'visits' AND pg_get_constraintdef(con.oid) ILIKE '%cycle_position%')
      )
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.relname, r.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.customers
  ADD CONSTRAINT chk_customers_cycle_visits_range CHECK (current_cycle_visits BETWEEN 0 AND 20);

ALTER TABLE public.visits
  ADD CONSTRAINT chk_visits_cycle_position_range CHECK (cycle_position BETWEEN 1 AND 20);

-- Phone uniqueness is already enforced by the existing `customers_phone_key`
-- unique constraint on `public.customers`; no duplicate index needed.

-- Fast active customer listing & near-reward queries
CREATE INDEX IF NOT EXISTS idx_customers_active_last_visit
  ON public.customers (is_active, last_visit_at DESC);

-- Fast case-insensitive name autocomplete (pg_trgm for %name% ILIKE)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_customers_name_trgm
  ON public.customers USING gin (name gin_trgm_ops);

-- Fast visit & reward chronological queries and customer history
CREATE INDEX IF NOT EXISTS idx_visits_visit_at_desc
  ON public.visits (visit_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_customer_visit_at
  ON public.visits (customer_id, visit_at DESC);
CREATE INDEX IF NOT EXISTS idx_rewards_created_at_desc
  ON public.rewards (created_at DESC);

-- Prevent duplicate rewards for the same qualifying visit.
-- (Pre-check with 000_inspect_live_schema.sql query #5 before running.)
CREATE UNIQUE INDEX IF NOT EXISTS idx_rewards_visit_id_unique
  ON public.rewards (visit_id);

-- ----------------------------------------------------------------------------
-- 3. AUTHORIZATION HELPER FUNCTIONS (SECURITY DEFINER, SAFE SEARCH_PATH)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.staff_profiles sp
    WHERE sp.user_id = auth.uid()
      AND sp.is_active = true
      AND sp.role IN ('owner', 'manager', 'staff')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.staff_profiles sp
    WHERE sp.user_id = auth.uid()
      AND sp.is_active = true
      AND sp.role = 'owner'
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated;
REVOKE ALL ON FUNCTION public.is_active_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_owner() TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.loyalty_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards          ENABLE ROW LEVEL SECURITY;

-- Remove any legacy permissive direct-mutation policies on core tables
-- before creating strict read-only policies.
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('staff_profiles', 'customers', 'visits', 'rewards')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END;
$$;

-- loyalty_settings: active staff can read; only active owners can insert/update (no DELETE)
REVOKE ALL ON TABLE public.loyalty_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.loyalty_settings TO authenticated;

DROP POLICY IF EXISTS "staff_read_loyalty_settings" ON public.loyalty_settings;
CREATE POLICY "staff_read_loyalty_settings"
  ON public.loyalty_settings FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "owner_insert_loyalty_settings" ON public.loyalty_settings;
CREATE POLICY "owner_insert_loyalty_settings"
  ON public.loyalty_settings FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_owner());

DROP POLICY IF EXISTS "owner_update_loyalty_settings" ON public.loyalty_settings;
CREATE POLICY "owner_update_loyalty_settings"
  ON public.loyalty_settings FOR UPDATE
  TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

-- staff_profiles, customers, visits, rewards: least-privilege SELECT only for authenticated.
-- Revoke all from PUBLIC and anon; all mutations go through SECURITY DEFINER RPCs.
REVOKE ALL ON TABLE public.staff_profiles, public.customers, public.visits, public.rewards FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.staff_profiles, public.customers, public.visits, public.rewards TO authenticated;

-- staff_profiles: users read own profile; owners read all.
-- No INSERT/UPDATE/DELETE policies for authenticated -> users cannot self-promote or self-activate.
DROP POLICY IF EXISTS "staff_read_own_profile" ON public.staff_profiles;
CREATE POLICY "staff_read_own_profile"
  ON public.staff_profiles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_active_owner());

-- customers, visits, rewards: active staff read-only via PostgREST;
-- all mutations must go through validated SECURITY DEFINER RPCs.
DROP POLICY IF EXISTS "active_staff_read_customers" ON public.customers;
CREATE POLICY "active_staff_read_customers"
  ON public.customers FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "active_staff_read_visits" ON public.visits;
CREATE POLICY "active_staff_read_visits"
  ON public.visits FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "active_staff_read_rewards" ON public.rewards;
CREATE POLICY "active_staff_read_rewards"
  ON public.rewards FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

-- ----------------------------------------------------------------------------
-- 5. SERVER-SIDE DASHBOARD SUMMARY RPC (ACCURATE PAST 1,000 ROWS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
  p_today_start timestamptz DEFAULT NULL,
  p_month_start timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cycle_len integer := 5;
  v_today_start timestamptz;
  v_month_start timestamptz;
  v_visits_today bigint;
  v_visits_month bigint;
  v_active_customers bigint;
  v_rewards_count bigint;
  v_total_discount numeric(14,2);
  v_near jsonb;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized staff account' USING ERRCODE = '42501';
  END IF;

  v_today_start := COALESCE(
    p_today_start,
    date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
  );
  v_month_start := COALESCE(
    p_month_start,
    date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
  );

  SELECT COALESCE(cycle_length, 5) INTO v_cycle_len
  FROM public.loyalty_settings
  LIMIT 1;

  SELECT COUNT(*) INTO v_visits_today
  FROM public.visits
  WHERE visit_at >= v_today_start;

  SELECT COUNT(*) INTO v_visits_month
  FROM public.visits
  WHERE visit_at >= v_month_start;

  SELECT COUNT(*) INTO v_active_customers
  FROM public.customers
  WHERE is_active = true;

  SELECT COUNT(*), COALESCE(SUM(discount_amount), 0)
  INTO v_rewards_count, v_total_discount
  FROM public.rewards
  WHERE status = 'completed';

  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
  INTO v_near
  FROM (
    SELECT id, name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active
    FROM public.customers
    WHERE is_active = true
      AND current_cycle_visits >= GREATEST(1, v_cycle_len - 1)
    ORDER BY current_cycle_visits DESC, last_visit_at DESC
    LIMIT 4
  ) c;

  RETURN jsonb_build_object(
    'visits_today', v_visits_today,
    'visits_month', v_visits_month,
    'active_customers', v_active_customers,
    'rewards_count', v_rewards_count,
    'total_discount', v_total_discount,
    'near_customers', v_near
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_summary(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_summary(timestamptz, timestamptz) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. HARDENED BUSINESS RPCs (ATOMIC, CONCURRENCY-SAFE, SETTINGS-DRIVEN)
-- ----------------------------------------------------------------------------
-- Exact signature match: add_customer_with_first_visit(text, character varying)
CREATE OR REPLACE FUNCTION public.add_customer_with_first_visit(
  p_name text,
  p_phone character varying
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := btrim(p_name);
  v_phone character varying := btrim(p_phone);
  v_enabled boolean := true;
  v_customer public.customers%ROWTYPE;
  v_visit public.visits%ROWTYPE;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized staff account' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(loyalty_enabled, true) INTO v_enabled
  FROM public.loyalty_settings
  LIMIT 1;

  IF NOT COALESCE(v_enabled, true) THEN
    RAISE EXCEPTION 'Loyalty programme is currently paused' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'Customer name must be at least 2 characters' USING ERRCODE = '22023';
  END IF;

  IF v_phone !~ '^[6-9][0-9]{9}$' THEN
    RAISE EXCEPTION 'Invalid 10-digit mobile number' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.customers (name, phone, created_at, last_visit_at, lifetime_visits, current_cycle_visits, rewards_earned, is_active)
  VALUES (v_name, v_phone, now(), now(), 1, 1, 0, true)
  RETURNING * INTO v_customer;

  INSERT INTO public.visits (customer_id, visit_at, visit_number, cycle_number, cycle_position)
  VALUES (v_customer.id, now(), 1, 1, 1)
  RETURNING * INTO v_visit;

  RETURN jsonb_build_object(
    'customer', to_jsonb(v_customer),
    'visit', to_jsonb(v_visit)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.add_customer_visit(
  p_customer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer public.customers%ROWTYPE;
  v_visit public.visits%ROWTYPE;
  v_cycle_len integer := 5;
  v_enabled boolean := true;
  v_new_lifetime integer;
  v_new_cycle_pos integer;
  v_cycle_num integer;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized staff account' USING ERRCODE = '42501';
  END IF;

  SELECT cycle_length, loyalty_enabled
  INTO v_cycle_len, v_enabled
  FROM public.loyalty_settings
  LIMIT 1;

  v_cycle_len := COALESCE(v_cycle_len, 5);
  IF NOT COALESCE(v_enabled, true) THEN
    RAISE EXCEPTION 'Loyalty programme is currently paused' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_customer.is_active THEN
    RAISE EXCEPTION 'Active customer not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_customer.current_cycle_visits >= v_cycle_len THEN
    RAISE EXCEPTION 'Customer has a completed card awaiting reward' USING ERRCODE = 'P0001';
  END IF;

  v_new_lifetime := v_customer.lifetime_visits + 1;
  v_new_cycle_pos := v_customer.current_cycle_visits + 1;
  v_cycle_num := v_customer.rewards_earned + 1;

  UPDATE public.customers
  SET lifetime_visits = v_new_lifetime,
      current_cycle_visits = v_new_cycle_pos,
      last_visit_at = now()
  WHERE id = v_customer.id
  RETURNING * INTO v_customer;

  INSERT INTO public.visits (customer_id, visit_at, visit_number, cycle_number, cycle_position)
  VALUES (v_customer.id, now(), v_new_lifetime, v_cycle_num, v_new_cycle_pos)
  RETURNING * INTO v_visit;

  RETURN jsonb_build_object(
    'customer', to_jsonb(v_customer),
    'visit', to_jsonb(v_visit)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_customer_reward(
  p_customer_id uuid,
  p_visit_id uuid,
  p_bill_amount numeric,
  p_discount_percentage numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer public.customers%ROWTYPE;
  v_visit public.visits%ROWTYPE;
  v_reward public.rewards%ROWTYPE;
  v_cycle_len integer := 5;
  v_max_pct numeric(5,2) := 100;
  v_discount numeric(12,2);
  v_final numeric(12,2);
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized staff account' USING ERRCODE = '42501';
  END IF;

  SELECT cycle_length, max_discount_pct
  INTO v_cycle_len, v_max_pct
  FROM public.loyalty_settings
  LIMIT 1;

  v_cycle_len := COALESCE(v_cycle_len, 5);
  v_max_pct := COALESCE(v_max_pct, 100);

  IF p_bill_amount IS NULL OR p_bill_amount <= 0 THEN
    RAISE EXCEPTION 'Bill amount must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF p_discount_percentage IS NULL OR p_discount_percentage < 0 OR p_discount_percentage > v_max_pct THEN
    RAISE EXCEPTION 'Discount percentage exceeds allowed limit (% %%)', v_max_pct USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_customer.is_active THEN
    RAISE EXCEPTION 'Active customer not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_customer.current_cycle_visits < v_cycle_len THEN
    RAISE EXCEPTION 'Customer card is not complete' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_visit
  FROM public.visits
  WHERE id = p_visit_id AND customer_id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_visit.cycle_position < v_cycle_len
     OR v_visit.cycle_number <> (v_customer.rewards_earned + 1) THEN
    RAISE EXCEPTION 'Qualifying visit not found for this customer and cycle' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.rewards WHERE visit_id = p_visit_id) THEN
    RAISE EXCEPTION 'Reward has already been completed for this visit' USING ERRCODE = '23505';
  END IF;

  v_discount := ROUND((p_bill_amount * p_discount_percentage) / 100.0, 2);
  v_final := GREATEST(0, ROUND(p_bill_amount - v_discount, 2));

  INSERT INTO public.rewards (customer_id, visit_id, bill_amount, discount_percentage, discount_amount, final_amount, status, created_at)
  VALUES (p_customer_id, p_visit_id, ROUND(p_bill_amount, 2), p_discount_percentage, v_discount, v_final, 'completed', now())
  RETURNING * INTO v_reward;

  UPDATE public.customers
  SET current_cycle_visits = 0,
      rewards_earned = rewards_earned + 1
  WHERE id = p_customer_id
  RETURNING * INTO v_customer;

  RETURN jsonb_build_object(
    'customer', to_jsonb(v_customer),
    'reward', to_jsonb(v_reward)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_customer(p_customer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer public.customers%ROWTYPE;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized staff account' USING ERRCODE = '42501';
  END IF;

  UPDATE public.customers
  SET is_active = false
  WHERE id = p_customer_id AND is_active = true
  RETURNING * INTO v_customer;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active customer not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_customer(p_customer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer public.customers%ROWTYPE;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Unauthorized staff account' USING ERRCODE = '42501';
  END IF;

  UPDATE public.customers
  SET is_active = true
  WHERE id = p_customer_id AND is_active = false
  RETURNING * INTO v_customer;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Archived customer not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN to_jsonb(v_customer);
END;
$$;

REVOKE ALL ON FUNCTION public.add_customer_with_first_visit(text, character varying) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_customer_with_first_visit(text, character varying) TO authenticated;

REVOKE ALL ON FUNCTION public.add_customer_visit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_customer_visit(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_customer_reward(uuid, uuid, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_customer_reward(uuid, uuid, numeric, numeric) TO authenticated;

REVOKE ALL ON FUNCTION public.archive_customer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_customer(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.restore_customer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_customer(uuid) TO authenticated;

COMMIT;

-- ============================================================================
-- ROLLBACK & REVERSIBILITY NOTES:
--   * Reversible: Indexes (`DROP INDEX IF EXISTS ...`), policies (`DROP POLICY`),
--     `get_dashboard_summary` (`DROP FUNCTION`), and `loyalty_settings` table
--     (`DROP TABLE IF EXISTS public.loyalty_settings`) can be reverted cleanly.
--   * RPCs: Re-apply your exported prior `pg_get_functiondef` definitions from
--     step #3 of `000_inspect_live_schema.sql` to roll back RPC behavior.
--   * Do NOT drop `customers`, `visits`, `rewards`, or `staff_profiles`.
-- ============================================================================
