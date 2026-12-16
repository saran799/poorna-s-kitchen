-- ============================================================================
-- POORNA'S KITCHEN — STAGING BASELINE SCHEMA (`poornas-kitchen-staging`)
-- ============================================================================
-- Purpose:
--   Reproduces the exact baseline production tables, columns, defaults,
--   nullability, foreign keys, and CHECK constraints in a fresh staging
--   Supabase project BEFORE applying `001_production_hardening.sql`.
--   Contains NO production customer data or credentials.
--
-- Execution Order:
--   1. Run THIS file (`000_staging_baseline_schema.sql`) in `poornas-kitchen-staging`.
--   2. Run `001_production_hardening.sql` in `poornas-kitchen-staging`.
--   3. Create test Auth users (`owner`, `manager`, `staff`) and insert their
--      `staff_profiles` rows.
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. STAFF PROFILES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name  text NOT NULL,
  role       text NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'manager', 'staff')),
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. CUSTOMERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 text NOT NULL,
  phone                character varying NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),
  created_at           timestamptz NOT NULL DEFAULT now(),
  last_visit_at        timestamptz,
  lifetime_visits      integer NOT NULL DEFAULT 0 CHECK (lifetime_visits >= 0),
  current_cycle_visits integer NOT NULL DEFAULT 0 CHECK (current_cycle_visits BETWEEN 0 AND 5),
  rewards_earned       integer NOT NULL DEFAULT 0 CHECK (rewards_earned >= 0),
  is_active            boolean NOT NULL DEFAULT true,
  created_by           uuid REFERENCES auth.users(id),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_phone_key UNIQUE (phone)
);

-- ----------------------------------------------------------------------------
-- 3. VISITS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.visits (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  visit_at       timestamptz NOT NULL DEFAULT now(),
  visit_number   integer NOT NULL CHECK (visit_number > 0),
  cycle_number   integer NOT NULL CHECK (cycle_number > 0),
  cycle_position integer NOT NULL CHECK (cycle_position BETWEEN 1 AND 5),
  created_by     uuid REFERENCES auth.users(id)
);

-- ----------------------------------------------------------------------------
-- 4. REWARDS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rewards (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id         uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  visit_id            uuid REFERENCES public.visits(id),
  bill_amount         numeric(12,2) NOT NULL CHECK (bill_amount > 0),
  discount_percentage numeric(5,2) NOT NULL CHECK (discount_percentage BETWEEN 0 AND 100),
  discount_amount     numeric(12,2) NOT NULL CHECK (discount_amount >= 0),
  final_amount        numeric(12,2) NOT NULL CHECK (final_amount >= 0),
  status              text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'cancelled')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid REFERENCES auth.users(id)
);

COMMIT;
