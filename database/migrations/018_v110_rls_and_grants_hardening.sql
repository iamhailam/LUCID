-- ==============================================================================
-- Migration 018: v1.1.0 RLS, Role Grants & Routine Hardening
-- Ensures all 7 new v1.1.0 tables (migrations 015 & 016) match LUCID's Supabase
-- production security posture (zero rls_disabled_in_public findings, explicit
-- REVOKE from PUBLIC/anon/authenticated, and least-privilege grants + policies
-- for lucid_app / lucid_vercel and lucid_report_reader).
-- Never modifies applied migrations 001..017.
-- ==============================================================================

-- 1. Enable Row Level Security on all 7 new v1.1.0 tables
ALTER TABLE public.membership_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_provenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_provenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_cleanup_jobs ENABLE ROW LEVEL SECURITY;

-- 2. Revoke default/public/Supabase API role access on new tables and routines
REVOKE ALL ON TABLE
  public.membership_tiers,
  public.customer_memberships,
  public.membership_history,
  public.catalog_sources,
  public.product_provenance,
  public.image_provenance,
  public.storage_cleanup_jobs
FROM PUBLIC;

DO $$
DECLARE
  r TEXT;
  tbl TEXT;
  app_tables TEXT[] := ARRAY[
    'membership_tiers', 'customer_memberships', 'membership_history',
    'catalog_sources', 'product_provenance', 'image_provenance', 'storage_cleanup_jobs'
  ];
  report_tables TEXT[] := ARRAY[
    'membership_tiers', 'customer_memberships', 'membership_history',
    'catalog_sources', 'product_provenance', 'image_provenance'
  ];
BEGIN
  -- Explicitly block Supabase PostgREST roles (anon, authenticated) if present
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE public.membership_tiers, public.customer_memberships, public.membership_history, public.catalog_sources, public.product_provenance, public.image_provenance, public.storage_cleanup_jobs FROM %I;',
        r
      );
      EXECUTE format(
        'REVOKE ALL ON SEQUENCE public.membership_history_history_id_seq, public.catalog_sources_source_id_seq, public.storage_cleanup_jobs_cleanup_id_seq FROM %I;',
        r
      );
      EXECUTE format(
        'REVOKE EXECUTE ON FUNCTION public.fn_membership_spending(BIGINT), public.fn_refresh_membership(BIGINT, TEXT), public.fn_membership_financial_change(), public.fn_membership_new_customer(), public.fn_order_membership_guard(), public.fn_cart_membership_guard(), public.fn_membership_policy_integrity(), public.fn_membership_financial_identity(), public.fn_membership_payment_identity(), public.fn_membership_refund_identity() FROM %I;',
        r
      );
    END IF;
  END LOOP;

  -- Least-privilege table/sequence/routine grants + RLS policies for lucid_app (inherited by lucid_vercel)
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lucid_app') THEN
    GRANT SELECT, INSERT, UPDATE ON public.membership_tiers, public.customer_memberships TO lucid_app;
    GRANT SELECT, INSERT ON public.membership_history TO lucid_app;
    GRANT SELECT, INSERT, UPDATE ON public.storage_cleanup_jobs TO lucid_app;
    GRANT SELECT ON public.catalog_sources, public.product_provenance, public.image_provenance TO lucid_app;
    GRANT USAGE, SELECT ON SEQUENCE
      public.membership_history_history_id_seq,
      public.storage_cleanup_jobs_cleanup_id_seq
    TO lucid_app;
    GRANT EXECUTE ON FUNCTION
      public.fn_membership_spending(BIGINT),
      public.fn_refresh_membership(BIGINT, TEXT),
      public.fn_membership_financial_change(),
      public.fn_membership_new_customer(),
      public.fn_order_membership_guard(),
      public.fn_cart_membership_guard(),
      public.fn_membership_policy_integrity(),
      public.fn_membership_financial_identity(),
      public.fn_membership_payment_identity(),
      public.fn_membership_refund_identity()
    TO lucid_app;

    FOREACH tbl IN ARRAY app_tables LOOP
      EXECUTE format('DROP POLICY IF EXISTS lucid_app_access ON public.%I;', tbl);
      EXECUTE format('CREATE POLICY lucid_app_access ON public.%I FOR ALL TO lucid_app USING (true) WITH CHECK (true);', tbl);
    END LOOP;
  END IF;

  -- Read-only grants + RLS policies for lucid_report_reader (excluding internal storage_cleanup_jobs)
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lucid_report_reader') THEN
    GRANT SELECT ON
      public.membership_tiers,
      public.customer_memberships,
      public.membership_history,
      public.catalog_sources,
      public.product_provenance,
      public.image_provenance
    TO lucid_report_reader;

    FOREACH tbl IN ARRAY report_tables LOOP
      EXECUTE format('DROP POLICY IF EXISTS lucid_report_read ON public.%I;', tbl);
      EXECUTE format('CREATE POLICY lucid_report_read ON public.%I FOR SELECT TO lucid_report_reader USING (true);', tbl);
    END LOOP;
  END IF;
END;
$$;
