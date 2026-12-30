-- =============================================================================
-- PHASE 8: EXPANDED RETURN WORKFLOW STATUSES, EVIDENCE UPLOAD & REALTIME ORDERS
-- Safe, additive migration preserving all existing tables, triggers & RLS.
-- =============================================================================

-- 1. Expand return_requests for item-level reference, photo evidence, & complete lifecycle statuses
ALTER TABLE public.return_requests
  ADD COLUMN IF NOT EXISTS order_item_id uuid REFERENCES public.order_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS evidence_urls jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.return_requests
  DROP CONSTRAINT IF EXISTS return_requests_status_check;

ALTER TABLE public.return_requests
  ADD CONSTRAINT return_requests_status_check CHECK (
    status IN (
      'pending',
      'submitted',
      'under_review',
      'approved',
      'rejected',
      'pickup_scheduled',
      'received',
      'replacement_in_progress',
      'refund_initiated',
      'refunded',
      'resolved'
    )
  );

ALTER TABLE public.return_requests
  ALTER COLUMN status SET DEFAULT 'submitted';

-- 2. Private authenticated storage bucket for customer return complaint photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'return-evidence',
  'return-evidence',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS return_evidence_customer_upload ON storage.objects;
CREATE POLICY return_evidence_customer_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'return-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS return_evidence_read_own_or_staff ON storage.objects;
CREATE POLICY return_evidence_read_own_or_staff ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'return-evidence'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_permission('orders.read')
      OR public.has_permission('support.read')
    )
  );

-- 3. Enable Supabase Realtime for orders table so Admin Dashboard & Orders sync live
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- 4. Backfill both 50g and 100g variants + FEFO stock batches for all standard spices
-- Preserves existing configured prices/SKUs and creates the companion 50g/100g SKU where absent.
DO $$
DECLARE
  v_loc_id uuid;
  v_sup_id uuid;
  p_rec record;
  base_var record;
  v_has_50 boolean;
  v_has_100 boolean;
  v_new_id uuid;
  v_50_mrp numeric;
  v_50_price numeric;
  v_100_mrp numeric;
  v_100_price numeric;
BEGIN
  SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  SELECT id INTO v_sup_id FROM public.suppliers LIMIT 1;

  FOR p_rec IN
    SELECT p.id, p.sku, p.mrp, p.selling_price, p.weight_grams, c.slug AS cat_slug
    FROM public.products p
    LEFT JOIN public.categories c ON c.id = p.category_id
    WHERE p.is_archived = false
      AND COALESCE(c.slug, '') <> 'paste'
      AND (p.weight_grams IS NULL OR p.weight_grams >= 25)
  LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.product_variants pv
      WHERE pv.product_id = p_rec.id AND pv.is_archived = false AND pv.weight_grams = 50
    ) INTO v_has_50;

    SELECT EXISTS (
      SELECT 1 FROM public.product_variants pv
      WHERE pv.product_id = p_rec.id AND pv.is_archived = false AND pv.weight_grams = 100
    ) INTO v_has_100;

    SELECT * INTO base_var
    FROM public.product_variants pv
    WHERE pv.product_id = p_rec.id AND pv.is_archived = false
    ORDER BY pv.is_default DESC, pv.created_at ASC
    LIMIT 1;

    IF NOT v_has_50 THEN
      IF COALESCE(base_var.weight_grams, p_rec.weight_grams, 100) = 100 THEN
        v_50_mrp := GREATEST(1, ROUND(COALESCE(base_var.mrp, p_rec.mrp, 50) * 0.55));
        v_50_price := GREATEST(1, ROUND(COALESCE(base_var.selling_price, p_rec.selling_price, 45) * 0.54));
      ELSE
        v_50_mrp := GREATEST(1, ROUND(COALESCE(base_var.mrp, p_rec.mrp, 50)));
        v_50_price := GREATEST(1, ROUND(COALESCE(base_var.selling_price, p_rec.selling_price, 45)));
      END IF;

      INSERT INTO public.product_variants (
        product_id, sku, variant_name, mrp, selling_price, weight_grams, weight_label, is_default, is_active
      ) VALUES (
        p_rec.id, p_rec.sku || '-50G', '50 g', v_50_mrp, LEAST(v_50_price, v_50_mrp), 50, '50 g', false, true
      )
      ON CONFLICT (sku) DO UPDATE
      SET weight_grams = 50, weight_label = '50 g', variant_name = '50 g', is_active = true, is_archived = false
      RETURNING id INTO v_new_id;

      IF v_loc_id IS NOT NULL AND v_new_id IS NOT NULL THEN
        INSERT INTO public.inventory_batches (
          variant_id, location_id, supplier_id, batch_number,
          manufacturing_date, expiry_date, quantity_received, quantity_on_hand, reserved_quantity, status
        ) VALUES (
          v_new_id, v_loc_id, v_sup_id, p_rec.sku || '-50G-B001',
          CURRENT_DATE - 12, CURRENT_DATE + 350, 100, 100, 0, 'active'
        )
        ON CONFLICT (variant_id, batch_number) DO NOTHING;

        PERFORM public.sync_variant_balance_from_batches(v_new_id, v_loc_id);
      END IF;
    END IF;

    IF NOT v_has_100 THEN
      IF COALESCE(base_var.weight_grams, p_rec.weight_grams, 50) <= 60 THEN
        v_100_mrp := GREATEST(1, ROUND(COALESCE(base_var.mrp, p_rec.mrp, 60) * 1.92));
        v_100_price := GREATEST(1, ROUND(COALESCE(base_var.selling_price, p_rec.selling_price, 52) * 1.90));
      ELSE
        v_100_mrp := GREATEST(1, ROUND(COALESCE(base_var.mrp, p_rec.mrp, 60)));
        v_100_price := GREATEST(1, ROUND(COALESCE(base_var.selling_price, p_rec.selling_price, 52)));
      END IF;

      INSERT INTO public.product_variants (
        product_id, sku, variant_name, mrp, selling_price, weight_grams, weight_label, is_default, is_active
      ) VALUES (
        p_rec.id, p_rec.sku || '-100G', '100 g', v_100_mrp, LEAST(v_100_price, v_100_mrp), 100, '100 g', false, true
      )
      ON CONFLICT (sku) DO UPDATE
      SET weight_grams = 100, weight_label = '100 g', variant_name = '100 g', is_active = true, is_archived = false
      RETURNING id INTO v_new_id;

      IF v_loc_id IS NOT NULL AND v_new_id IS NOT NULL THEN
        INSERT INTO public.inventory_batches (
          variant_id, location_id, supplier_id, batch_number,
          manufacturing_date, expiry_date, quantity_received, quantity_on_hand, reserved_quantity, status
        ) VALUES (
          v_new_id, v_loc_id, v_sup_id, p_rec.sku || '-100G-B001',
          CURRENT_DATE - 12, CURRENT_DATE + 350, 100, 100, 0, 'active'
        )
        ON CONFLICT (variant_id, batch_number) DO NOTHING;

        PERFORM public.sync_variant_balance_from_batches(v_new_id, v_loc_id);
      END IF;
    END IF;
  END LOOP;
END $$;
