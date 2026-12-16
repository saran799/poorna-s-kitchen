-- ============================================================================
-- POORNA'S KITCHEN — READ-ONLY LIVE SCHEMA & DATA DIAGNOSTIC QUERIES
-- ============================================================================
-- Run these read-only SELECT queries in the Supabase SQL Editor BEFORE applying
-- 001_production_hardening.sql. None of these statements modify data or schema.
-- ============================================================================

-- 1. Inspect existing tables and columns in public schema
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('staff_profiles', 'customers', 'visits', 'rewards', 'loyalty_settings')
ORDER BY table_name, ordinal_position;

-- 2. Inspect existing RLS status and policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Inspect existing RPC signatures, security mode, and definitions
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS arguments,
  p.prosecdef AS is_security_definer,
  p.proconfig AS config,
  pg_get_functiondef(p.oid) AS definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'add_customer_with_first_visit',
    'add_customer_visit',
    'complete_customer_reward',
    'archive_customer',
    'restore_customer',
    'is_active_staff',
    'is_active_owner',
    'get_dashboard_summary'
  )
ORDER BY p.proname;

-- 4. Check for duplicate customer phone numbers (must be 0 rows before unique index)
SELECT phone, COUNT(*) AS duplicate_count, array_agg(id) AS customer_ids
FROM public.customers
GROUP BY phone
HAVING COUNT(*) > 1;

-- 5. Check for duplicate rewards per visit_id (must be 0 rows before unique index)
SELECT visit_id, COUNT(*) AS duplicate_count, array_agg(id) AS reward_ids
FROM public.rewards
GROUP BY visit_id
HAVING COUNT(*) > 1;

-- 6. Check if pg_trgm extension is available / installed
SELECT name, default_version, installed_version
FROM pg_available_extensions
WHERE name = 'pg_trgm';

-- 7. Inspect CHECK and UNIQUE constraints on core tables
SELECT
  tc.table_name,
  con.conname AS constraint_name,
  con.contype AS constraint_type,
  pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
JOIN information_schema.tables tc
  ON tc.table_schema = nsp.nspname AND tc.table_name = rel.relname
WHERE nsp.nspname = 'public'
  AND tc.table_name IN ('staff_profiles', 'customers', 'visits', 'rewards', 'loyalty_settings')
ORDER BY tc.table_name, con.conname;
