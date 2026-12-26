-- Migration: 002_whatsapp_consent_update_policy.sql
-- Target: STAGING ONLY (trxuyqccimnnirufevzv)
-- Purpose: Allow authenticated active staff to update ONLY WhatsApp consent columns on public.customers.
-- Preserves all existing RLS policies, table grants, and customer data.

BEGIN;

-- 1. Least-privilege column-level UPDATE grant for authenticated role only.
--    Other columns (name, phone, visits, rewards, is_active, etc.) remain protected.
GRANT UPDATE (
  whatsapp_opt_in,
  whatsapp_opted_in_at,
  whatsapp_opted_out_at,
  whatsapp_opt_in_source
) ON TABLE public.customers TO authenticated;

-- 2. Row-level policy restricting UPDATE to authenticated active staff.
DROP POLICY IF EXISTS "active_staff_update_customer_whatsapp_consent" ON public.customers;
CREATE POLICY "active_staff_update_customer_whatsapp_consent"
  ON public.customers
  FOR UPDATE
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

COMMIT;
