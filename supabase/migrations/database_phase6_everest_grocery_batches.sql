-- =============================================================================
-- EVEREST SPICES PLATFORM — PHASE 6 MIGRATION
-- Spice/Grocery Product Metadata, Batch-Wise FEFO Inventory, Expiry Blocking,
-- Purchase Orders, Return & Refund Requests, Recipes & Newsletter
-- =============================================================================

-- 1. Extend products & product_variants for Indian Spices & Grocery compliance
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ingredients text,
  ADD COLUMN IF NOT EXISTS allergen_info text,
  ADD COLUMN IF NOT EXISTS nutritional_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS storage_instructions text,
  ADD COLUMN IF NOT EXISTS shelf_life_days integer,
  ADD COLUMN IF NOT EXISTS origin_region text,
  ADD COLUMN IF NOT EXISTS spice_level text,
  ADD COLUMN IF NOT EXISTS is_veg boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS hsn_code text,
  ADD COLUMN IF NOT EXISTS gst_rate_hint numeric(5,2);

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS weight_grams integer,
  ADD COLUMN IF NOT EXISTS weight_label text;

-- 2. Purchase Orders & Purchase Order Items (Supplier Restocking)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  location_id uuid REFERENCES public.inventory_locations(id),
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  expected_date date,
  received_at timestamptz,
  subtotal_amount numeric(12,2) NOT NULL DEFAULT 0,
  tax_amount numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  ordered_qty integer NOT NULL CHECK (ordered_qty > 0),
  received_qty integer NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  batch_number text,
  manufacturing_date date,
  expiry_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 3. Batch-Wise Inventory & Expiry Tracking (FEFO)
CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.inventory_locations(id),
  supplier_id uuid REFERENCES public.suppliers(id),
  purchase_order_id uuid REFERENCES public.purchase_orders(id),
  batch_number text NOT NULL,
  manufacturing_date date,
  expiry_date date NOT NULL,
  quantity_received integer NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  reserved_quantity integer NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  unit_cost numeric(12,2),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'quarantined', 'expired', 'depleted')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (variant_id, batch_number)
);

CREATE INDEX IF NOT EXISTS idx_inventory_batches_fefo
  ON public.inventory_batches (variant_id, status, expiry_date ASC);

CREATE TABLE IF NOT EXISTS public.order_batch_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_item_id uuid REFERENCES public.order_items(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  batch_id uuid NOT NULL REFERENCES public.inventory_batches(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  allocation_state text NOT NULL DEFAULT 'reserved' CHECK (allocation_state IN ('reserved', 'deducted', 'released')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_order_batch_allocations_order
  ON public.order_batch_allocations (order_id);

-- 4. Return & Refund Requests (Customer -> Staff/Admin Workflow)
CREATE TABLE IF NOT EXISTS public.return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number text NOT NULL UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL,
  description text,
  requested_resolution text NOT NULL DEFAULT 'refund' CHECK (requested_resolution IN ('refund', 'replacement')),
  items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  refund_amount numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'pickup_scheduled', 'received', 'refunded', 'rejected')),
  admin_note text,
  assigned_staff_id uuid REFERENCES public.profiles(id),
  resolved_by uuid REFERENCES public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- 5. Recipes & Newsletter Subscribers
CREATE TABLE IF NOT EXISTS public.recipes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  category_tag text,
  prep_time_minutes integer,
  cook_time_minutes integer,
  servings integer,
  difficulty text DEFAULT 'Medium',
  image_url text,
  summary text,
  ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  featured_product_slugs jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  subscribed_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Updated_at triggers
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'purchase_orders',
    'inventory_batches',
    'order_batch_allocations',
    'return_requests',
    'recipes'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 6. RLS Policies for New Tables
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_batch_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- Purchase orders: inventory/suppliers staff & admin
DROP POLICY IF EXISTS purchase_orders_read ON public.purchase_orders;
CREATE POLICY purchase_orders_read ON public.purchase_orders
  FOR SELECT USING (public.has_permission('inventory.read') OR public.has_permission('suppliers.read'));

DROP POLICY IF EXISTS purchase_orders_write ON public.purchase_orders;
CREATE POLICY purchase_orders_write ON public.purchase_orders
  FOR ALL USING (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'))
  WITH CHECK (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'));

DROP POLICY IF EXISTS purchase_order_items_read ON public.purchase_order_items;
CREATE POLICY purchase_order_items_read ON public.purchase_order_items
  FOR SELECT USING (public.has_permission('inventory.read') OR public.has_permission('suppliers.read'));

DROP POLICY IF EXISTS purchase_order_items_write ON public.purchase_order_items;
CREATE POLICY purchase_order_items_write ON public.purchase_order_items
  FOR ALL USING (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'))
  WITH CHECK (public.has_permission('inventory.write') OR public.has_permission('suppliers.write'));

-- Inventory batches: public can read non-sensitive stock/expiry summary for active products; write restricted
DROP POLICY IF EXISTS inventory_batches_read ON public.inventory_batches;
CREATE POLICY inventory_batches_read ON public.inventory_batches
  FOR SELECT USING (true);

DROP POLICY IF EXISTS inventory_batches_write ON public.inventory_batches;
CREATE POLICY inventory_batches_write ON public.inventory_batches
  FOR ALL USING (public.has_permission('inventory.write'))
  WITH CHECK (public.has_permission('inventory.write'));

-- Order batch allocations: customer sees own order allocations, staff/admin sees permitted
DROP POLICY IF EXISTS order_batch_allocations_read ON public.order_batch_allocations;
CREATE POLICY order_batch_allocations_read ON public.order_batch_allocations
  FOR SELECT USING (
    public.has_permission('orders.read') OR public.has_permission('inventory.read')
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.customer_id = auth.uid())
  );

-- Return requests: customer owns or staff/admin with orders/support
DROP POLICY IF EXISTS return_requests_customer_read ON public.return_requests;
CREATE POLICY return_requests_customer_read ON public.return_requests
  FOR SELECT USING (
    customer_id = auth.uid()
    OR public.has_permission('orders.read')
    OR public.has_permission('support.read')
  );

DROP POLICY IF EXISTS return_requests_customer_insert ON public.return_requests;
CREATE POLICY return_requests_customer_insert ON public.return_requests
  FOR INSERT WITH CHECK (
    customer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND o.customer_id = auth.uid() AND o.status = 'delivered'
    )
  );

DROP POLICY IF EXISTS return_requests_staff_update ON public.return_requests;
CREATE POLICY return_requests_staff_update ON public.return_requests
  FOR UPDATE USING (
    public.has_permission('orders.write') OR public.has_permission('support.write')
  );

-- Recipes: public read published, admin write
DROP POLICY IF EXISTS recipes_public_read ON public.recipes;
CREATE POLICY recipes_public_read ON public.recipes
  FOR SELECT USING (is_published = true OR public.has_permission('content.read'));

DROP POLICY IF EXISTS recipes_admin_write ON public.recipes;
CREATE POLICY recipes_admin_write ON public.recipes
  FOR ALL USING (public.has_permission('content.write'))
  WITH CHECK (public.has_permission('content.write'));

-- Newsletter: anyone can subscribe; admin can view
DROP POLICY IF EXISTS newsletter_public_insert ON public.newsletter_subscribers;
CREATE POLICY newsletter_public_insert ON public.newsletter_subscribers
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS newsletter_admin_read ON public.newsletter_subscribers;
CREATE POLICY newsletter_admin_read ON public.newsletter_subscribers
  FOR SELECT USING (public.has_permission('marketing.read') OR public.has_permission('customers.read'));

-- 7. Sync Helper: Recalculate inventory_balances from active non-expired batches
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
  IF v_loc_id IS NULL THEN
    SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  END IF;
  IF v_loc_id IS NULL THEN
    RETURN;
  END IF;

  -- Mark any expired active batches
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

-- 8. Receive Purchase Order -> Create Batch + Update Balance + Ledger
CREATE OR REPLACE FUNCTION public.receive_purchase_order_tx(
  p_purchase_order_id uuid
)
RETURNS public.purchase_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_po public.purchase_orders;
  v_item record;
  v_loc_id uuid;
  v_bal public.inventory_balances;
  v_before integer;
  v_batch_num text;
BEGIN
  IF NOT (public.has_permission('inventory.write') OR public.has_permission('suppliers.write')) THEN
    RAISE EXCEPTION 'Unauthorized: missing inventory.write or suppliers.write permission.';
  END IF;

  SELECT * INTO v_po FROM public.purchase_orders WHERE id = p_purchase_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase order not found.';
  END IF;
  IF v_po.status = 'received' THEN
    RETURN v_po;
  END IF;

  v_loc_id := v_po.location_id;
  IF v_loc_id IS NULL THEN
    SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  END IF;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  FOR v_item IN
    SELECT * FROM public.purchase_order_items WHERE purchase_order_id = p_purchase_order_id
  LOOP
    v_batch_num := COALESCE(
      NULLIF(trim(v_item.batch_number), ''),
      'BAT-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 4))
    );

    INSERT INTO public.inventory_batches (
      variant_id, location_id, supplier_id, purchase_order_id,
      batch_number, manufacturing_date, expiry_date,
      quantity_received, quantity_on_hand, reserved_quantity, unit_cost, status
    ) VALUES (
      v_item.variant_id, v_loc_id, v_po.supplier_id, v_po.id,
      v_batch_num, v_item.manufacturing_date,
      COALESCE(v_item.expiry_date, (CURRENT_DATE + INTERVAL '365 days')::date),
      v_item.ordered_qty, v_item.ordered_qty, 0, v_item.unit_cost,
      CASE WHEN COALESCE(v_item.expiry_date, CURRENT_DATE + 365) <= CURRENT_DATE THEN 'expired' ELSE 'active' END
    )
    ON CONFLICT (variant_id, batch_number) DO UPDATE
    SET quantity_received = public.inventory_batches.quantity_received + EXCLUDED.quantity_received,
        quantity_on_hand = public.inventory_batches.quantity_on_hand + EXCLUDED.quantity_on_hand,
        expiry_date = EXCLUDED.expiry_date,
        manufacturing_date = COALESCE(EXCLUDED.manufacturing_date, public.inventory_batches.manufacturing_date),
        status = CASE WHEN EXCLUDED.expiry_date <= CURRENT_DATE THEN 'expired' ELSE 'active' END;

    UPDATE public.purchase_order_items
    SET received_qty = ordered_qty,
        batch_number = v_batch_num
    WHERE id = v_item.id;

    SELECT * INTO v_bal FROM public.inventory_balances
    WHERE variant_id = v_item.variant_id AND location_id = v_loc_id FOR UPDATE;
    v_before := COALESCE(v_bal.quantity_on_hand, 0);

    PERFORM public.sync_variant_balance_from_batches(v_item.variant_id, v_loc_id);

    SELECT * INTO v_bal FROM public.inventory_balances
    WHERE variant_id = v_item.variant_id AND location_id = v_loc_id;

    IF FOUND THEN
      INSERT INTO public.inventory_movements (
        inventory_balance_id, variant_id, location_id, movement_type,
        quantity_delta, balance_before, balance_after, reason,
        reference_type, reference_id, actor_id
      ) VALUES (
        v_bal.id, v_item.variant_id, v_loc_id, 'restock',
        v_item.ordered_qty, v_before, v_bal.quantity_on_hand,
        format('Received PO %s (Batch %s)', v_po.po_number, v_batch_num),
        'purchase_order', v_po.id, auth.uid()
      );
    END IF;
  END LOOP;

  UPDATE public.purchase_orders
  SET status = 'received',
      received_at = timezone('utc', now())
  WHERE id = p_purchase_order_id
  RETURNING * INTO v_po;

  PERFORM public.log_admin_activity('purchase_order.received', 'purchase_order', v_po.id::text, jsonb_build_object('po_number', v_po.po_number));
  RETURN v_po;
END;
$$;

-- 9. FEFO Batch Allocation Function (Used by place_customer_order)
CREATE OR REPLACE FUNCTION public.allocate_fefo_batches_tx(
  p_order_id uuid,
  p_order_item_id uuid,
  p_variant_id uuid,
  p_qty integer,
  p_mode text DEFAULT 'reserve' -- 'reserve' | 'deduct'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_has_batches boolean;
  v_remaining integer := p_qty;
  v_batch record;
  v_avail integer;
  v_take integer;
BEGIN
  SELECT EXISTS(SELECT 1 FROM public.inventory_batches WHERE variant_id = p_variant_id) INTO v_has_batches;
  IF NOT v_has_batches THEN
    RETURN;
  END IF;

  -- Mark expired batches so they can never be allocated
  UPDATE public.inventory_batches
  SET status = 'expired'
  WHERE variant_id = p_variant_id
    AND status = 'active'
    AND expiry_date <= CURRENT_DATE;

  -- FEFO: First-Expired-First-Out strictly among non-expired active batches
  FOR v_batch IN
    SELECT *
    FROM public.inventory_batches
    WHERE variant_id = p_variant_id
      AND status = 'active'
      AND expiry_date > CURRENT_DATE
      AND (quantity_on_hand - reserved_quantity) > 0
    ORDER BY expiry_date ASC, created_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_avail := v_batch.quantity_on_hand - v_batch.reserved_quantity;
    v_take := LEAST(v_remaining, v_avail);

    IF p_mode = 'reserve' THEN
      UPDATE public.inventory_batches
      SET reserved_quantity = reserved_quantity + v_take
      WHERE id = v_batch.id;
    ELSE
      UPDATE public.inventory_batches
      SET quantity_on_hand = quantity_on_hand - v_take,
          status = CASE WHEN (quantity_on_hand - v_take) <= 0 THEN 'depleted' ELSE status END
      WHERE id = v_batch.id;
    END IF;

    INSERT INTO public.order_batch_allocations (
      order_id, order_item_id, variant_id, batch_id, quantity, allocation_state
    ) VALUES (
      p_order_id, p_order_item_id, p_variant_id, v_batch.id, v_take,
      CASE WHEN p_mode = 'reserve' THEN 'reserved' ELSE 'deducted' END
    );

    v_remaining := v_remaining - v_take;
  END LOOP;

  IF v_remaining > 0 THEN
    RAISE EXCEPTION 'Insufficient non-expired batch stock for variant %.', p_variant_id;
  END IF;
END;
$$;

-- 10. Patch place_customer_order to enforce FEFO & block expired batches
DROP FUNCTION IF EXISTS public.place_customer_order(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_address_id uuid,
  p_coupon_code text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_payment_method text DEFAULT 'cod'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles;
  v_existing_order public.orders;
  v_address public.customer_addresses;
  v_cart public.carts;
  v_pricing jsonb;
  v_method text := lower(trim(COALESCE(p_payment_method, 'cod')));
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_order_number text;
  v_order public.orders;
  v_order_item_id uuid;
  v_coupon public.coupons;
  v_line jsonb;
  v_balance public.inventory_balances;
  v_qty integer;
  v_variant_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to place an order.';
  END IF;

  IF v_method NOT IN ('razorpay', 'cod') THEN
    RAISE EXCEPTION 'Unsupported payment method.';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_user_id;
  IF NOT FOUND OR NOT v_profile.is_active THEN
    RAISE EXCEPTION 'Your account is inactive or unavailable.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = v_user_id AND idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing_order;
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF v_method = 'razorpay' AND NOT COALESCE(v_settings.razorpay_enabled, true) THEN
    RAISE EXCEPTION 'Online Razorpay payment is currently disabled.';
  END IF;

  v_pricing := public.calculate_order_pricing_preview(p_address_id, p_coupon_code, v_method);

  IF v_method = 'cod' AND NOT COALESCE((v_pricing ->> 'cod_allowed')::boolean, false) THEN
    RAISE EXCEPTION 'Cash on Delivery is unavailable for this delivery pincode or currently disabled.';
  END IF;

  SELECT * INTO v_address FROM public.customer_addresses WHERE id = p_address_id AND user_id = v_user_id;
  SELECT * INTO v_cart FROM public.carts WHERE user_id = v_user_id;
  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  v_order_number := 'EVR-' || to_char(timezone('utc', now()), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_number, customer_id, status, payment_status, payment_method, currency,
    subtotal_amount, discount_amount, tax_mode, taxable_amount,
    cgst_total, sgst_total, igst_total, tax_amount, shipping_amount, shipping_tax_amount, grand_total,
    business_state_snapshot, place_of_supply_state, stock_state, coupon_code_snapshot,
    shipping_address_snapshot, billing_address_snapshot, idempotency_key
  ) VALUES (
    v_order_number, v_user_id, 'pending', 'pending', v_method, 'INR',
    (v_pricing ->> 'subtotal_amount')::numeric, (v_pricing ->> 'discount_amount')::numeric,
    COALESCE(v_pricing ->> 'tax_mode', 'inclusive'), (v_pricing ->> 'taxable_amount')::numeric,
    (v_pricing ->> 'cgst_total')::numeric, (v_pricing ->> 'sgst_total')::numeric,
    (v_pricing ->> 'igst_total')::numeric, (v_pricing ->> 'tax_amount')::numeric,
    (v_pricing ->> 'shipping_amount')::numeric, (v_pricing ->> 'shipping_tax_amount')::numeric,
    (v_pricing ->> 'grand_total')::numeric, v_pricing ->> 'business_state',
    v_pricing ->> 'place_of_supply_state',
    CASE WHEN v_method = 'razorpay' THEN 'reserved' ELSE 'deducted' END,
    v_pricing ->> 'coupon_code',
    jsonb_build_object(
      'label', v_address.label, 'recipient_name', v_address.recipient_name, 'phone', v_address.phone,
      'address_line1', v_address.address_line1, 'address_line2', v_address.address_line2,
      'landmark', v_address.landmark, 'city', v_address.city, 'state', v_address.state, 'pincode', v_address.pincode
    ),
    jsonb_build_object(
      'recipient_name', v_address.recipient_name, 'city', v_address.city, 'state', v_address.state, 'pincode', v_address.pincode
    ),
    NULLIF(trim(COALESCE(p_idempotency_key, '')), '')
  )
  RETURNING * INTO v_order;

  PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

  FOR v_line IN SELECT * FROM jsonb_array_elements(v_pricing -> 'items') LOOP
    v_qty := (v_line ->> 'quantity')::integer;
    v_variant_id := NULLIF(v_line ->> 'variant_id', '')::uuid;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, seller_id,
      product_title_snapshot, sku_snapshot, variant_description_snapshot, hsn_sac_snapshot,
      quantity, unit_mrp, unit_price, discount_amount,
      tax_mode_snapshot, taxable_value, tax_rate_snapshot,
      cgst_amount, sgst_amount, igst_amount, tax_amount, line_total
    ) VALUES (
      v_order.id, NULLIF(v_line ->> 'product_id', '')::uuid, v_variant_id,
      NULLIF(v_line ->> 'seller_id', '')::uuid, v_line ->> 'product_title', v_line ->> 'sku',
      NULLIF(v_line ->> 'variant_name', ''), NULLIF(v_line ->> 'hsn_sac', ''), v_qty,
      (v_line ->> 'unit_mrp')::numeric, (v_line ->> 'unit_price')::numeric,
      (v_line ->> 'discount_amount')::numeric, COALESCE(v_pricing ->> 'tax_mode', 'inclusive'),
      (v_line ->> 'taxable_value')::numeric, (v_line ->> 'gst_rate')::numeric,
      (v_line ->> 'cgst_amount')::numeric, (v_line ->> 'sgst_amount')::numeric,
      (v_line ->> 'igst_amount')::numeric, (v_line ->> 'tax_amount')::numeric,
      (v_line ->> 'line_total')::numeric
    )
    RETURNING id INTO v_order_item_id;

    IF v_variant_id IS NOT NULL AND v_default_loc_id IS NOT NULL THEN
      -- Sync & expire check first if batches exist
      PERFORM public.sync_variant_balance_from_batches(v_variant_id, v_default_loc_id);

      SELECT * INTO v_balance
      FROM public.inventory_balances
      WHERE variant_id = v_variant_id AND location_id = v_default_loc_id
      FOR UPDATE;

      IF FOUND THEN
        IF (v_balance.quantity_on_hand - v_balance.reserved_quantity) < v_qty THEN
          RAISE EXCEPTION 'Insufficient non-expired stock for "%".', v_line ->> 'product_title';
        END IF;

        PERFORM public.allocate_fefo_batches_tx(
          v_order.id,
          v_order_item_id,
          v_variant_id,
          v_qty,
          CASE WHEN v_method = 'razorpay' THEN 'reserve' ELSE 'deduct' END
        );

        IF v_method = 'razorpay' THEN
          UPDATE public.inventory_balances
          SET reserved_quantity = reserved_quantity + v_qty
          WHERE id = v_balance.id;
        ELSE
          UPDATE public.inventory_balances
          SET quantity_on_hand = quantity_on_hand - v_qty
          WHERE id = v_balance.id;

          INSERT INTO public.inventory_movements (
            inventory_balance_id, variant_id, location_id, movement_type,
            quantity_delta, balance_before, balance_after, reason,
            reference_type, reference_id, actor_id
          ) VALUES (
            v_balance.id, v_variant_id, v_default_loc_id, 'order_deduction',
            -v_qty, v_balance.quantity_on_hand, v_balance.quantity_on_hand - v_qty,
            format('COD order %s placed (FEFO)', v_order_number), 'order', v_order.id, v_user_id
          );
        END IF;
      END IF;
    END IF;
  END LOOP;

  IF v_method = 'cod' THEN
    INSERT INTO public.payments (
      order_id, customer_id, provider, amount, currency, payment_method, status, signature_verified
    ) VALUES (
      v_order.id, v_user_id, 'cod', v_order.grand_total, v_order.currency, 'cod', 'pending', false
    );
  END IF;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (
    v_order.id, NULL, 'pending', v_user_id,
    CASE WHEN v_method = 'razorpay'
      THEN 'Order created; awaiting Razorpay payment confirmation'
      ELSE 'COD order placed via customer checkout'
    END
  );

  IF v_pricing ->> 'coupon_code' IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons WHERE code = v_pricing ->> 'coupon_code' FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.coupon_redemptions (coupon_id, user_id, order_id, discount_amount)
      VALUES (v_coupon.id, v_user_id, v_order.id, (v_pricing ->> 'discount_amount')::numeric);

      UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon.id;
    END IF;
  END IF;

  DELETE FROM public.cart_items WHERE cart_id = v_cart.id;
  RETURN v_order;
END;
$$;

-- 11. Extend confirm_razorpay_payment_tx to also finalize FEFO batch allocations
DROP FUNCTION IF EXISTS public.confirm_razorpay_payment_tx(uuid, text, text, text, numeric, boolean, jsonb, text, text);
CREATE OR REPLACE FUNCTION public.confirm_razorpay_payment_tx(
  p_order_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_payment_method text,
  p_amount numeric,
  p_signature_verified boolean,
  p_provider_metadata jsonb DEFAULT '{}'::jsonb,
  p_source text DEFAULT 'verify_api',
  p_razorpay_qr_id text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_payment public.payments;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_alloc record;
  v_balance public.inventory_balances;
  v_next_status public.order_status_enum;
  v_clean_rzp_order_id text := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_clean_qr_id text := NULLIF(trim(COALESCE(p_razorpay_qr_id, '')), '');
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  IF v_order.payment_status = 'paid' AND v_order.razorpay_payment_id = p_razorpay_payment_id THEN
    RETURN v_order;
  END IF;

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE order_id = p_order_id
    AND (
      (v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id)
      OR razorpay_payment_id = p_razorpay_payment_id
    )
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;

  IF FOUND THEN
    UPDATE public.payments
    SET razorpay_order_id = COALESCE(v_clean_rzp_order_id, razorpay_order_id),
        razorpay_qr_id = COALESCE(v_clean_qr_id, razorpay_qr_id),
        razorpay_payment_id = p_razorpay_payment_id,
        payment_method = COALESCE(NULLIF(trim(p_payment_method), ''), payment_method),
        status = 'paid',
        signature_verified = COALESCE(p_signature_verified, signature_verified),
        captured_at = COALESCE(captured_at, timezone('utc', now())),
        provider_metadata = COALESCE(p_provider_metadata, provider_metadata)
    WHERE id = v_payment.id RETURNING * INTO v_payment;
  ELSE
    INSERT INTO public.payments (
      order_id, customer_id, provider, razorpay_order_id, razorpay_qr_id, razorpay_payment_id,
      amount, currency, payment_method, status, signature_verified, captured_at, provider_metadata
    ) VALUES (
      p_order_id, v_order.customer_id, 'razorpay', v_clean_rzp_order_id, v_clean_qr_id, p_razorpay_payment_id,
      p_amount, v_order.currency, p_payment_method, 'paid', p_signature_verified,
      timezone('utc', now()), COALESCE(p_provider_metadata, '{}'::jsonb)
    ) RETURNING * INTO v_payment;
  END IF;

  UPDATE public.payment_attempts
  SET payment_id = v_payment.id, status = 'paid', completed_at = COALESCE(completed_at, timezone('utc', now()))
  WHERE order_id = p_order_id
    AND ((v_clean_rzp_order_id IS NOT NULL AND razorpay_order_id = v_clean_rzp_order_id)
      OR (v_clean_qr_id IS NOT NULL AND razorpay_qr_id = v_clean_qr_id));

  IF v_order.stock_state = 'reserved' AND v_default_loc_id IS NOT NULL THEN
    PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

    -- Finalize FEFO batch allocations
    FOR v_alloc IN
      SELECT * FROM public.order_batch_allocations
      WHERE order_id = v_order.id AND allocation_state = 'reserved' FOR UPDATE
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
            format('Payment verified (%s) for order %s', p_razorpay_payment_id, v_order.order_number),
            'order', v_order.id, v_order.customer_id
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  v_next_status := CASE
    WHEN v_order.status = 'pending' AND COALESCE(v_settings.auto_confirm_paid_orders, true) THEN 'confirmed'
    ELSE v_order.status
  END;

  UPDATE public.orders
  SET payment_status = 'paid',
      payment_method = 'razorpay',
      razorpay_order_id = COALESCE(v_clean_rzp_order_id, razorpay_order_id),
      razorpay_payment_id = p_razorpay_payment_id,
      paid_at = COALESCE(paid_at, timezone('utc', now())),
      stock_state = CASE WHEN stock_state = 'reserved' THEN 'deducted' ELSE stock_state END,
      status = v_next_status
  WHERE id = v_order.id RETURNING * INTO v_order;

  IF v_next_status IS DISTINCT FROM 'pending' THEN
    INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
    VALUES (
      v_order.id, 'pending', v_next_status, v_order.customer_id,
      format('Payment verified (%s via %s)', p_razorpay_payment_id, p_source)
    );
  END IF;

  IF COALESCE(v_settings.invoice_generation_event, 'payment_confirmed') = 'payment_confirmed' THEN
    PERFORM public.generate_invoice_for_order(v_order.id, 'payment_confirmed');
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_order.customer_id, 'system', 'payment.verified', 'order', v_order.id::text,
    jsonb_build_object('order_number', v_order.order_number, 'razorpay_payment_id', p_razorpay_payment_id, 'amount', p_amount, 'source', p_source)
  );

  RETURN v_order;
END;
$$;

-- 12. Patch update_order_status_safe to also release/restore FEFO batch allocations on cancellation
DROP FUNCTION IF EXISTS public.update_order_status_safe(uuid, public.order_status_enum, text);
CREATE OR REPLACE FUNCTION public.update_order_status_safe(
  p_order_id uuid,
  p_new_status public.order_status_enum,
  p_note text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_old_status public.order_status_enum;
  v_allowed boolean := false;
  v_settings public.website_settings;
  v_default_loc_id uuid;
  v_item record;
  v_alloc record;
  v_balance public.inventory_balances;
BEGIN
  IF p_new_status = 'cancelled' THEN
    IF NOT (public.has_permission('orders.cancel') OR public.has_permission('orders.write')) THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.cancel or orders.write permission.';
    END IF;
  ELSE
    IF NOT public.has_permission('orders.write') THEN
      RAISE EXCEPTION 'Unauthorized: missing orders.write permission.';
    END IF;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  v_old_status := v_order.status;
  IF v_old_status = p_new_status THEN
    RETURN v_order;
  END IF;

  v_allowed := CASE v_old_status
    WHEN 'pending' THEN p_new_status IN ('confirmed', 'processing', 'cancelled')
    WHEN 'confirmed' THEN p_new_status IN ('processing', 'shipped', 'cancelled')
    WHEN 'processing' THEN p_new_status IN ('shipped', 'cancelled')
    WHEN 'shipped' THEN p_new_status IN ('delivered', 'returned')
    WHEN 'delivered' THEN p_new_status IN ('returned')
    ELSE false
  END;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Invalid order status transition: % -> %.', v_old_status, p_new_status;
  END IF;

  IF p_new_status = 'cancelled' AND v_order.stock_state IN ('reserved', 'deducted') THEN
    SELECT id INTO v_default_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
    IF v_default_loc_id IS NOT NULL THEN
      PERFORM set_config('trenzo.allow_stock_mutation', 'on', true);

      -- Restore FEFO batch allocations
      FOR v_alloc IN
        SELECT * FROM public.order_batch_allocations
        WHERE order_id = v_order.id AND allocation_state IN ('reserved', 'deducted') FOR UPDATE
      LOOP
        IF v_alloc.allocation_state = 'reserved' THEN
          UPDATE public.inventory_batches
          SET reserved_quantity = GREATEST(0, reserved_quantity - v_alloc.quantity)
          WHERE id = v_alloc.batch_id;
        ELSE
          UPDATE public.inventory_batches
          SET quantity_on_hand = quantity_on_hand + v_alloc.quantity,
              status = CASE WHEN expiry_date > CURRENT_DATE THEN 'active' ELSE 'expired' END
          WHERE id = v_alloc.batch_id;
        END IF;

        UPDATE public.order_batch_allocations
        SET allocation_state = 'released'
        WHERE id = v_alloc.id;
      END LOOP;

      FOR v_item IN SELECT variant_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
        IF v_item.variant_id IS NOT NULL THEN
          SELECT * INTO v_balance FROM public.inventory_balances
          WHERE variant_id = v_item.variant_id AND location_id = v_default_loc_id FOR UPDATE;
          IF FOUND THEN
            IF v_order.stock_state = 'reserved' THEN
              UPDATE public.inventory_balances
              SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity)
              WHERE id = v_balance.id;
            ELSE
              UPDATE public.inventory_balances
              SET quantity_on_hand = quantity_on_hand + v_item.quantity
              WHERE id = v_balance.id;

              INSERT INTO public.inventory_movements (
                inventory_balance_id, variant_id, location_id, movement_type,
                quantity_delta, balance_before, balance_after, reason,
                reference_type, reference_id, actor_id
              ) VALUES (
                v_balance.id, v_item.variant_id, v_default_loc_id, 'return_restock',
                v_item.quantity, v_balance.quantity_on_hand, v_balance.quantity_on_hand + v_item.quantity,
                format('Order %s cancelled; stock restored', v_order.order_number),
                'order', v_order.id, auth.uid()
              );
            END IF;
          END IF;
        END IF;
      END LOOP;
    END IF;
  END IF;

  UPDATE public.orders
  SET status = p_new_status,
      stock_state = CASE WHEN p_new_status = 'cancelled' THEN 'released' ELSE stock_state END
  WHERE id = p_order_id RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (p_order_id, v_old_status, p_new_status, auth.uid(), p_note);

  SELECT * INTO v_settings FROM public.website_settings WHERE setting_key = 'global' LIMIT 1;
  IF (p_new_status = 'shipped' AND v_settings.invoice_generation_event = 'order_dispatched')
     OR (p_new_status = 'delivered' AND v_settings.invoice_generation_event IN ('order_dispatched', 'order_delivered')) THEN
    PERFORM public.generate_invoice_for_order(v_order.id, v_settings.invoice_generation_event);
  END IF;

  PERFORM public.log_admin_activity(
    'order.status_updated', 'order', p_order_id::text,
    jsonb_build_object('order_number', v_order.order_number, 'from', v_old_status, 'to', p_new_status, 'note', p_note)
  );

  RETURN v_order;
END;
$$;
