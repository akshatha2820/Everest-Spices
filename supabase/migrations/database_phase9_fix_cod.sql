-- =============================================================================
-- PHASE 9: FIX CASH ON DELIVERY (COD) ELIGIBILITY, SWITCH-TO-COD & DELIVERY SYNC
-- Safe, idempotent, additive migration for Everest Spices.
-- Run in Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- 1. Allow COD by default for unlisted serviceable pincodes (unless blocked or
--    explicitly marked is_cod_available = false, or cod_enabled = false globally).
ALTER TABLE public.serviceable_pincodes
  ALTER COLUMN is_cod_available SET DEFAULT true;

CREATE OR REPLACE FUNCTION public.calculate_order_pricing_preview(
  p_address_id uuid,
  p_coupon_code text DEFAULT NULL,
  p_payment_method text DEFAULT 'razorpay'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_address public.customer_addresses;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_balance public.inventory_balances;
  v_tax_rate numeric(6,3);
  v_hsn_sac text;
  v_subtotal numeric(12,2) := 0;
  v_raw_lines jsonb := '[]'::jsonb;
  v_count integer := 0;
  v_coupon_res jsonb;
  v_discount_total numeric(12,2) := 0;
  v_coupon_applied text := NULL;
  v_remaining_discount numeric(12,2) := 0;
  v_idx integer;
  v_line jsonb;
  v_line_gross numeric(12,2);
  v_alloc_discount numeric(12,2);
  v_line_net numeric(12,2);
  v_line_taxable numeric(12,2);
  v_line_tax numeric(12,2);
  v_line_cgst numeric(12,2);
  v_line_sgst numeric(12,2);
  v_line_igst numeric(12,2);
  v_line_total numeric(12,2);
  v_taxable_total numeric(12,2) := 0;
  v_cgst_total numeric(12,2) := 0;
  v_sgst_total numeric(12,2) := 0;
  v_igst_total numeric(12,2) := 0;
  v_tax_total numeric(12,2) := 0;
  v_items jsonb := '[]'::jsonb;
  v_tax_mode text := 'inclusive';
  v_is_intra boolean := true;
  v_pincode_rec public.serviceable_pincodes;
  v_cod_allowed boolean := true;
  v_ship_rule public.shipping_rules;
  v_prior_orders integer := 0;
  v_shipping_base numeric(12,2) := 0;
  v_shipping_tax numeric(12,2) := 0;
  v_shipping_cgst numeric(12,2) := 0;
  v_shipping_sgst numeric(12,2) := 0;
  v_shipping_igst numeric(12,2) := 0;
  v_days_min integer;
  v_days_max integer;
  v_grand_total numeric(12,2) := 0;
  v_cart public.carts;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_address
  FROM public.customer_addresses
  WHERE id = p_address_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected delivery address was not found.';
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  v_tax_mode := COALESCE(v_settings.gst_pricing_mode, 'inclusive');

  IF COALESCE(trim(v_settings.platform_state), '') <> '' AND COALESCE(trim(v_address.state), '') <> '' THEN
    v_is_intra := lower(trim(v_settings.platform_state)) = lower(trim(v_address.state));
  ELSE
    v_is_intra := true;
  END IF;

  SELECT * INTO v_cart FROM public.carts WHERE user_id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Your shopping cart is empty.';
  END IF;

  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  FOR v_item IN
    SELECT
      ci.product_id,
      ci.variant_id,
      ci.quantity,
      p.title AS product_title,
      p.sku AS product_sku,
      p.mrp AS product_mrp,
      p.selling_price AS product_price,
      p.seller_id,
      p.tax_category_id,
      p.status AS product_status,
      p.moderation_status,
      p.is_archived AS product_archived,
      pv.sku AS variant_sku,
      pv.variant_name,
      pv.mrp AS variant_mrp,
      pv.selling_price AS variant_price,
      pv.is_active AS variant_active,
      pv.is_archived AS variant_archived
    FROM public.cart_items ci
    JOIN public.products p ON p.id = ci.product_id
    LEFT JOIN public.product_variants pv ON pv.id = ci.variant_id
    WHERE ci.cart_id = v_cart.id
    ORDER BY ci.created_at
  LOOP
    IF v_item.product_status <> 'active' OR v_item.moderation_status <> 'approved' OR v_item.product_archived THEN
      RAISE EXCEPTION 'Product "%" is currently unavailable.', v_item.product_title;
    END IF;
    IF v_item.variant_id IS NULL AND EXISTS (
      SELECT 1 FROM public.product_variants pv_req
      WHERE pv_req.product_id = v_item.product_id AND pv_req.is_active = true AND pv_req.is_archived = false
    ) THEN
      RAISE EXCEPTION 'Please select an available variant for "%".', v_item.product_title;
    END IF;
    IF v_item.variant_id IS NOT NULL THEN
      IF NOT COALESCE(v_item.variant_active, false) OR COALESCE(v_item.variant_archived, false) THEN
        RAISE EXCEPTION 'Selected variant for "%" is unavailable.', v_item.product_title;
      END IF;
      IF v_default_loc_id IS NOT NULL THEN
        SELECT * INTO v_balance FROM public.inventory_balances
        WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id;
        IF NOT FOUND OR (v_balance.quantity_on_hand - v_balance.reserved_quantity) < v_item.quantity THEN
          RAISE EXCEPTION 'Insufficient stock for "% (%)"', v_item.product_title, v_item.variant_name;
        END IF;
      END IF;
    END IF;

    v_tax_rate := 0;
    v_hsn_sac := NULL;
    IF v_item.tax_category_id IS NOT NULL THEN
      SELECT tc.hsn_sac_code INTO v_hsn_sac FROM public.tax_categories tc WHERE tc.id = v_item.tax_category_id;
      SELECT tr.gst_percentage INTO v_tax_rate
      FROM public.tax_rates tr
      WHERE tr.tax_category_id = v_item.tax_category_id
        AND tr.is_active = true
        AND tr.effective_from <= CURRENT_DATE
        AND (tr.effective_to IS NULL OR tr.effective_to >= CURRENT_DATE)
      ORDER BY tr.effective_from DESC
      LIMIT 1;
      v_tax_rate := COALESCE(v_tax_rate, 0);
    END IF;

    v_line_gross := ROUND(COALESCE(v_item.variant_price, v_item.product_price) * v_item.quantity, 2);
    v_subtotal := v_subtotal + v_line_gross;
    v_count := v_count + 1;

    v_raw_lines := v_raw_lines || jsonb_build_object(
      'product_id', v_item.product_id,
      'variant_id', v_item.variant_id,
      'seller_id', v_item.seller_id,
      'product_title', v_item.product_title,
      'sku', COALESCE(v_item.variant_sku, v_item.product_sku, 'SKU-UNSET'),
      'variant_name', v_item.variant_name,
      'hsn_sac', v_hsn_sac,
      'quantity', v_item.quantity,
      'unit_mrp', COALESCE(v_item.variant_mrp, v_item.product_mrp),
      'unit_price', COALESCE(v_item.variant_price, v_item.product_price),
      'line_gross', v_line_gross,
      'gst_rate', v_tax_rate
    );
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Your shopping cart is empty.';
  END IF;

  IF p_coupon_code IS NOT NULL AND length(trim(p_coupon_code)) > 0 THEN
    v_coupon_res := public.validate_coupon_for_customer(p_coupon_code, v_subtotal);
    IF NOT COALESCE((v_coupon_res ->> 'valid')::boolean, false) THEN
      RAISE EXCEPTION '%', COALESCE(v_coupon_res ->> 'message', 'Invalid coupon.');
    END IF;
    v_discount_total := LEAST(v_subtotal, COALESCE((v_coupon_res ->> 'discount_amount')::numeric, 0));
    v_coupon_applied := v_coupon_res ->> 'code';
  END IF;

  v_remaining_discount := v_discount_total;
  FOR v_idx IN 0 .. (v_count - 1) LOOP
    v_line := v_raw_lines -> v_idx;
    v_line_gross := (v_line ->> 'line_gross')::numeric;
    v_tax_rate := (v_line ->> 'gst_rate')::numeric;

    IF v_idx = v_count - 1 THEN
      v_alloc_discount := v_remaining_discount;
    ELSIF v_subtotal > 0 THEN
      v_alloc_discount := ROUND((v_line_gross / v_subtotal) * v_discount_total, 2);
      v_alloc_discount := LEAST(v_alloc_discount, v_remaining_discount);
    ELSE
      v_alloc_discount := 0;
    END IF;
    v_remaining_discount := v_remaining_discount - v_alloc_discount;
    v_line_net := GREATEST(0, v_line_gross - v_alloc_discount);

    IF v_tax_mode = 'inclusive' THEN
      IF v_tax_rate > 0 THEN
        v_line_taxable := ROUND(v_line_net / (1.0 + (v_tax_rate / 100.0)), 2);
        v_line_tax := v_line_net - v_line_taxable;
      ELSE
        v_line_taxable := v_line_net;
        v_line_tax := 0;
      END IF;
      v_line_total := v_line_net;
    ELSE
      v_line_taxable := v_line_net;
      v_line_tax := ROUND((v_line_taxable * v_tax_rate) / 100.0, 2);
      v_line_total := v_line_taxable + v_line_tax;
    END IF;

    IF v_is_intra THEN
      v_line_cgst := ROUND(v_line_tax / 2.0, 2);
      v_line_sgst := v_line_tax - v_line_cgst;
      v_line_igst := 0;
    ELSE
      v_line_cgst := 0;
      v_line_sgst := 0;
      v_line_igst := v_line_tax;
    END IF;

    v_taxable_total := v_taxable_total + v_line_taxable;
    v_cgst_total := v_cgst_total + v_line_cgst;
    v_sgst_total := v_sgst_total + v_line_sgst;
    v_igst_total := v_igst_total + v_line_igst;
    v_tax_total := v_tax_total + v_line_tax;

    v_items := v_items || jsonb_build_object(
      'product_id', v_line -> 'product_id',
      'variant_id', v_line -> 'variant_id',
      'seller_id', v_line -> 'seller_id',
      'product_title', v_line ->> 'product_title',
      'sku', v_line ->> 'sku',
      'variant_name', v_line ->> 'variant_name',
      'hsn_sac', v_line ->> 'hsn_sac',
      'quantity', (v_line ->> 'quantity')::integer,
      'unit_mrp', (v_line ->> 'unit_mrp')::numeric,
      'unit_price', (v_line ->> 'unit_price')::numeric,
      'discount_amount', v_alloc_discount,
      'taxable_value', v_line_taxable,
      'gst_rate', v_tax_rate,
      'cgst_amount', v_line_cgst,
      'sgst_amount', v_line_sgst,
      'igst_amount', v_line_igst,
      'tax_amount', v_line_tax,
      'line_total', v_line_total
    );
  END LOOP;

  -- Pincode & COD evaluation (unlisted pincodes allow COD unless globally disabled or explicitly blocked)
  SELECT * INTO v_pincode_rec FROM public.serviceable_pincodes WHERE pincode = v_address.pincode LIMIT 1;
  IF FOUND AND NOT v_pincode_rec.is_serviceable THEN
    RAISE EXCEPTION 'Delivery is currently unavailable for pincode %.', v_address.pincode;
  END IF;

  v_cod_allowed := COALESCE(v_settings.cod_enabled, true)
    AND (v_pincode_rec.id IS NULL OR (v_pincode_rec.is_serviceable AND COALESCE(v_pincode_rec.is_cod_available, true)));

  SELECT COUNT(*) INTO v_prior_orders
  FROM public.orders
  WHERE customer_id = v_user_id AND status NOT IN ('cancelled', 'returned');

  SELECT * INTO v_ship_rule
  FROM public.shipping_rules sr
  WHERE sr.is_active = true
    AND (sr.zone_id IS NULL OR sr.zone_id = v_pincode_rec.zone_id)
    AND (sr.min_order_value IS NULL OR v_subtotal >= sr.min_order_value)
    AND (sr.max_order_value IS NULL OR v_subtotal <= sr.max_order_value)
  ORDER BY (sr.zone_id IS NOT NULL) DESC, sr.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF v_ship_rule.first_order_free_enabled AND v_prior_orders = 0 THEN
      v_shipping_base := 0;
    ELSE
      v_shipping_base := COALESCE(v_ship_rule.charge_amount, 0);
    END IF;
    v_days_min := COALESCE(v_pincode_rec.estimated_days, v_ship_rule.estimated_days_min);
    v_days_max := COALESCE(v_pincode_rec.estimated_days, v_ship_rule.estimated_days_max, v_days_min);
  ELSE
    v_days_min := v_pincode_rec.estimated_days;
    v_days_max := v_pincode_rec.estimated_days;
  END IF;

  IF COALESCE(v_settings.shipping_tax_enabled, false) AND v_shipping_base > 0 AND COALESCE(v_settings.shipping_gst_rate, 0) > 0 THEN
    v_shipping_tax := ROUND((v_shipping_base * v_settings.shipping_gst_rate) / 100.0, 2);
    IF v_is_intra THEN
      v_shipping_cgst := ROUND(v_shipping_tax / 2.0, 2);
      v_shipping_sgst := v_shipping_tax - v_shipping_cgst;
      v_shipping_igst := 0;
    ELSE
      v_shipping_cgst := 0;
      v_shipping_sgst := 0;
      v_shipping_igst := v_shipping_tax;
    END IF;
    v_cgst_total := v_cgst_total + v_shipping_cgst;
    v_sgst_total := v_sgst_total + v_shipping_sgst;
    v_igst_total := v_igst_total + v_shipping_igst;
    v_tax_total := v_tax_total + v_shipping_tax;
  END IF;

  IF v_tax_mode = 'inclusive' THEN
    v_grand_total := GREATEST(0, ROUND((v_subtotal - v_discount_total) + v_shipping_base + v_shipping_tax, 2));
  ELSE
    v_grand_total := GREATEST(0, ROUND((v_subtotal - v_discount_total) + (v_tax_total - v_shipping_tax) + v_shipping_base + v_shipping_tax, 2));
  END IF;

  RETURN jsonb_build_object(
    'currency', 'INR',
    'tax_mode', v_tax_mode,
    'business_state', NULLIF(COALESCE(v_settings.platform_state, ''), ''),
    'place_of_supply_state', v_address.state,
    'is_intra_state', v_is_intra,
    'coupon_code', v_coupon_applied,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_total,
    'taxable_amount', v_taxable_total,
    'cgst_total', v_cgst_total,
    'sgst_total', v_sgst_total,
    'igst_total', v_igst_total,
    'shipping_amount', v_shipping_base,
    'shipping_tax_amount', v_shipping_tax,
    'tax_amount', v_tax_total,
    'grand_total', v_grand_total,
    'cod_allowed', v_cod_allowed,
    'razorpay_enabled', COALESCE(v_settings.razorpay_enabled, true),
    'estimated_days_min', v_days_min,
    'estimated_days_max', v_days_max,
    'items', v_items
  );
END;
$$;

-- 2. Safely switch an unpaid pending order (e.g. failed/cancelled Razorpay attempt) to Cash on Delivery
CREATE OR REPLACE FUNCTION public.switch_order_to_cod(p_order_id uuid)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order public.orders;
  v_settings public.website_settings;
  v_pincode text;
  v_pincode_rec public.serviceable_pincodes;
  v_default_loc_id uuid;
  v_item record;
  v_balance public.inventory_balances;
  v_alloc record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.customer_id <> v_user_id THEN
    RAISE EXCEPTION 'Order not found or unauthorized.';
  END IF;

  IF v_order.payment_status = 'paid' THEN
    RAISE EXCEPTION 'This order has already been paid.';
  END IF;

  IF v_order.status IN ('cancelled', 'returned') THEN
    RAISE EXCEPTION 'Cannot switch a % order to Cash on Delivery.', v_order.status;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF NOT COALESCE(v_settings.cod_enabled, true) THEN
    RAISE EXCEPTION 'Cash on Delivery is currently disabled.';
  END IF;

  v_pincode := NULLIF(trim(COALESCE(v_order.shipping_address_snapshot ->> 'pincode', '')), '');
  IF v_pincode IS NOT NULL THEN
    SELECT * INTO v_pincode_rec FROM public.serviceable_pincodes WHERE pincode = v_pincode LIMIT 1;
    IF FOUND AND (NOT v_pincode_rec.is_serviceable OR NOT COALESCE(v_pincode_rec.is_cod_available, true)) THEN
      RAISE EXCEPTION 'Cash on Delivery is unavailable for pincode %.', v_pincode;
    END IF;
  END IF;

  IF v_order.payment_method = 'cod' AND v_order.stock_state = 'deducted' THEN
    RETURN v_order;
  END IF;

  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  IF v_order.stock_state = 'reserved' AND v_default_loc_id IS NOT NULL THEN
    PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

    FOR v_alloc IN
      SELECT * FROM public.order_batch_allocations
      WHERE order_id = v_order.id AND allocation_state = 'reserved'
      FOR UPDATE
    LOOP
      UPDATE public.inventory_batches
      SET reserved_quantity = GREATEST(0, reserved_quantity - v_alloc.quantity),
          quantity_on_hand = GREATEST(0, quantity_on_hand - v_alloc.quantity),
          status = CASE WHEN GREATEST(0, quantity_on_hand - v_alloc.quantity) <= 0 THEN 'depleted' ELSE status END
      WHERE id = v_alloc.batch_id;

      UPDATE public.order_batch_allocations
      SET allocation_state = 'deducted'
      WHERE id = v_alloc.id;
    END LOOP;

    FOR v_item IN SELECT variant_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
      IF v_item.variant_id IS NOT NULL THEN
        SELECT * INTO v_balance FROM public.inventory_balances
        WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id FOR UPDATE;
        IF FOUND THEN
          UPDATE public.inventory_balances
          SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity),
              quantity_on_hand = GREATEST(0, quantity_on_hand - v_item.quantity)
          WHERE id = v_balance.id;

          INSERT INTO public.inventory_movements (
            inventory_balance_id, variant_id, location_id, movement_type,
            quantity_delta, balance_before, balance_after, reason,
            reference_type, reference_id, actor_id
          ) VALUES (
            v_balance.id, v_item.variant_id, v_default_loc_id, 'order_deduction',
            -v_item.quantity, v_balance.quantity_on_hand, GREATEST(0, v_balance.quantity_on_hand - v_item.quantity),
            format('Order %s switched to COD', v_order.order_number),
            'order', v_order.id, v_user_id
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.payments WHERE order_id = v_order.id AND provider = 'cod') THEN
    INSERT INTO public.payments (
      order_id, customer_id, provider, amount, currency, payment_method, status, signature_verified
    ) VALUES (
      v_order.id, v_user_id, 'cod', v_order.grand_total, v_order.currency, 'cod', 'pending', false
    );
  END IF;

  UPDATE public.orders
  SET payment_method = 'cod',
      payment_status = 'pending',
      stock_state = CASE WHEN stock_state = 'reserved' THEN 'deducted' ELSE stock_state END
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (v_order.id, v_order.status, v_order.status, v_user_id, 'Customer switched unpaid order to Cash on Delivery (COD)');

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.switch_order_to_cod(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.switch_order_to_cod(uuid) TO authenticated;

-- 3. Include order payment_method in get_my_assigned_deliveries() for clear COD collection cues
DROP FUNCTION IF EXISTS public.get_my_assigned_deliveries();
CREATE OR REPLACE FUNCTION public.get_my_assigned_deliveries()
RETURNS TABLE (
  shipment_id uuid,
  order_id uuid,
  order_number text,
  order_status public.order_status_enum,
  payment_method text,
  payment_status public.payment_status_enum,
  grand_total numeric,
  tracking_code text,
  carrier_name text,
  shipment_status public.shipment_status_enum,
  delivery_notes text,
  proof_note text,
  failure_reason text,
  cod_collected boolean,
  assigned_delivery_staff_id uuid,
  assigned_staff_name text,
  assigned_staff_email text,
  recipient_name text,
  recipient_phone text,
  delivery_address jsonb,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    s.id AS shipment_id,
    o.id AS order_id,
    o.order_number,
    o.status AS order_status,
    o.payment_method,
    o.payment_status,
    o.grand_total,
    s.tracking_code,
    s.carrier_name,
    s.status AS shipment_status,
    s.delivery_notes,
    s.proof_note,
    s.failure_reason,
    s.cod_collected,
    s.assigned_delivery_staff_id,
    ap.full_name AS assigned_staff_name,
    ap.email AS assigned_staff_email,
    o.shipping_address_snapshot ->> 'recipient_name' AS recipient_name,
    o.shipping_address_snapshot ->> 'phone' AS recipient_phone,
    o.shipping_address_snapshot AS delivery_address,
    s.dispatched_at,
    s.delivered_at,
    s.created_at,
    s.updated_at
  FROM public.shipments s
  JOIN public.orders o ON o.id = s.order_id
  LEFT JOIN public.profiles ap ON ap.id = s.assigned_delivery_staff_id
  WHERE (
    public.has_permission('delivery.read')
    OR public.has_permission('delivery.assign')
    OR public.is_admin_or_super()
  )
    AND (
      s.assigned_delivery_staff_id = auth.uid()
      OR public.has_permission('delivery.assign')
      OR public.is_admin_or_super()
    )
  ORDER BY s.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_assigned_deliveries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_assigned_deliveries() TO authenticated;
