-- 3 Pedals Auto KE Launch Readiness RLS & Public Display Policy Audit
-- Run in Supabase SQL Editor (Project: dlejmelyeaaxcvelvzia) before going live.
-- Fixes public read access for active chauffeur hire vehicles (which returned 401
-- for anonymous visitors) and ensures safe read-only policies for public catalog tables.

DO $$
BEGIN
  IF to_regclass('public.chauffeur_vehicles') IS NOT NULL THEN
    ALTER TABLE public.chauffeur_vehicles ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Public can view active chauffeur vehicles" ON public.chauffeur_vehicles;
    CREATE POLICY "Public can view active chauffeur vehicles"
      ON public.chauffeur_vehicles
      FOR SELECT
      TO anon, authenticated
      USING (is_active = true);

    IF to_regprocedure('public.is_3pedals_admin()') IS NOT NULL THEN
      DROP POLICY IF EXISTS "Admins can view all chauffeur vehicles" ON public.chauffeur_vehicles;
      CREATE POLICY "Admins can view all chauffeur vehicles"
        ON public.chauffeur_vehicles
        FOR SELECT
        TO authenticated
        USING ((SELECT public.is_3pedals_admin()));
    END IF;

    GRANT SELECT ON public.chauffeur_vehicles TO anon, authenticated;
  END IF;

  IF to_regclass('public.site_settings') IS NOT NULL THEN
    ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Public can read site settings" ON public.site_settings;
    CREATE POLICY "Public can read site settings"
      ON public.site_settings
      FOR SELECT
      TO anon, authenticated
      USING (true);

    GRANT SELECT ON public.site_settings TO anon, authenticated;
  END IF;

  IF to_regclass('public.garage_services') IS NOT NULL THEN
    ALTER TABLE public.garage_services ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Public can read active garage services" ON public.garage_services;
    CREATE POLICY "Public can read active garage services"
      ON public.garage_services
      FOR SELECT
      TO anon, authenticated
      USING (true);

    GRANT SELECT ON public.garage_services TO anon, authenticated;
  END IF;

  IF to_regclass('public.mechanics') IS NOT NULL THEN
    ALTER TABLE public.mechanics ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "Public can read active verified mechanics" ON public.mechanics;
    CREATE POLICY "Public can read active verified mechanics"
      ON public.mechanics
      FOR SELECT
      TO anon, authenticated
      USING (active = true AND verified = true);

    IF to_regprocedure('public.is_3pedals_admin()') IS NOT NULL THEN
      DROP POLICY IF EXISTS "Admins can read all mechanics" ON public.mechanics;
      CREATE POLICY "Admins can read all mechanics"
        ON public.mechanics
        FOR SELECT
        TO authenticated
        USING ((SELECT public.is_3pedals_admin()));
    END IF;

    GRANT SELECT ON public.mechanics TO anon, authenticated;
  END IF;
END $$;
