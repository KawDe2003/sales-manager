-- =========================================================================
-- RLS SECURITY FIX: QUOTATIONS & ANON POLICY CLEANUP
-- 1. Drop overly permissive "Full access on quotations" and any ALL/write
--    policies granted to anon across quotations, invoices, customers,
--    payments, leads, and cloud_push tables.
-- 2. Restrict anon SELECT on quotations strictly to valid share_token /
--    share_key header matches (while authenticated staff retain access).
-- =========================================================================

-- Drop known permissive anon policies on quotations
DROP POLICY IF EXISTS "Full access on quotations" ON public.quotations;
DROP POLICY IF EXISTS "Public anon view quote by token" ON public.quotations;
DROP POLICY IF EXISTS "Public quotation by share_key" ON public.quotations;

-- Audit & remove any remaining ALL or write (INSERT/UPDATE/DELETE) policies
-- granted to anon on core business & cloud_push tables
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        tablename IN ('quotations', 'invoices', 'customers', 'payments', 'leads', 'cloud_push')
        OR tablename LIKE 'cloud_push%'
      )
      AND 'anon' = ANY(roles)
      AND cmd IN ('ALL', 'INSERT', 'UPDATE', 'DELETE')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Ensure RLS is enabled on all audited tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename IN ('quotations', 'invoices', 'customers', 'payments', 'leads', 'cloud_push')
        OR tablename LIKE 'cloud_push%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Ensure authenticated staff retain full access on quotations
DROP POLICY IF EXISTS "Staff full access quotations" ON public.quotations;
CREATE POLICY "Staff full access quotations"
  ON public.quotations FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Allow anon SELECT on quotations ONLY when matching a valid share_token or share_key header
CREATE POLICY "Public anon view quote by token"
  ON public.quotations FOR SELECT TO anon
  USING (
    (
      share_token IS NOT NULL
      AND share_token = NULLIF(current_setting('request.headers', true)::json->>'x-share-token', '')
    )
    OR (
      share_key IS NOT NULL
      AND share_key = NULLIF(current_setting('request.headers', true)::json->>'x-share-key', '')
    )
  );
