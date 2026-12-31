-- ============================================================================
-- PHASE 10: SECURITY HARDENING & PRIVILEGE ESCALATION FIXES
-- Fixes SECURITY DEFINER EXECUTE privileges accidentally left open to PUBLIC
-- after DROP/CREATE in Phase 6, and adds permission guards on balance sync.
-- Run this in Supabase SQL Editor after Phases 1-9.
-- ============================================================================

-- 1. Lock down confirm_razorpay_payment_tx strictly to service_role
REVOKE ALL ON FUNCTION public.confirm_razorpay_payment_tx(
  uuid, text, text, text, numeric, boolean, jsonb, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.confirm_razorpay_payment_tx(
  uuid, text, text, text, numeric, boolean, jsonb, text, text
) TO service_role;

-- 2. Lock down allocate_fefo_batches_tx strictly to service_role / postgres
-- (Called internally by SECURITY DEFINER RPC place_customer_order)
REVOKE ALL ON FUNCTION public.allocate_fefo_batches_tx(
  uuid, uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.allocate_fefo_batches_tx(
  uuid, uuid, uuid, integer, text
) TO service_role;

-- 3. Guard sync_variant_balance_from_batches inside SECURITY DEFINER body
-- (Called from BatchManagementPage by inventory.write staff/admins AND internally)
CREATE OR REPLACE FUNCTION public.sync_variant_balance_from_batches(
  p_variant_id uuid,
  p_location_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_loc_id uuid := p_location_id;
  v_has_batches boolean;
  v_sum_on_hand integer := 0;
  v_sum_reserved integer := 0;
BEGIN
  IF COALESCE(NULLIF(auth.role(), ''), 'service_role') <> 'service_role'
     AND current_setting('trenzo.allow_stock_mutation', true) IS DISTINCT FROM 'on'
     AND NOT public.has_permission('inventory.write') THEN
    RAISE EXCEPTION 'Unauthorized to synchronize variant batch inventory balances.';
  END IF;

  IF v_loc_id IS NULL THEN
    SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  END IF;
  IF v_loc_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.inventory_batches
  SET status = 'expired'
  WHERE variant_id = p_variant_id
    AND status = 'active'
    AND expiry_date <= CURRENT_DATE;

  SELECT EXISTS(SELECT 1 FROM public.inventory_batches WHERE variant_id = p_variant_id) INTO v_has_batches;
  IF NOT v_has_batches THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(quantity_on_hand), 0),
    COALESCE(SUM(reserved_quantity), 0)
  INTO v_sum_on_hand, v_sum_reserved
  FROM public.inventory_batches
  WHERE variant_id = p_variant_id
    AND status = 'active'
    AND expiry_date > CURRENT_DATE;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  INSERT INTO public.inventory_balances (variant_id, location_id, quantity_on_hand, reserved_quantity)
  VALUES (p_variant_id, v_loc_id, v_sum_on_hand, v_sum_reserved)
  ON CONFLICT (variant_id, location_id) DO UPDATE
  SET quantity_on_hand = EXCLUDED.quantity_on_hand,
      reserved_quantity = EXCLUDED.reserved_quantity;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_variant_balance_from_batches(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_variant_balance_from_batches(uuid, uuid) TO authenticated, service_role;

-- 4. Make default Pan-India shipping rules apply globally when unlisted pincodes have zone_id IS NULL
UPDATE public.shipping_rules sr
SET zone_id = NULL
FROM public.shipping_zones sz
WHERE sr.zone_id = sz.id
  AND sz.name = 'Pan-India Spice Delivery';

