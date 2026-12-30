-- =============================================================================
-- EVEREST SPICES E-COMMERCE PLATFORM — AUTHENTIC CATALOGUE & CONFIG SEED
-- Run AFTER database_setup.sql and database_phase2..6 migrations.
-- Note: Where official packaging/ingredients/nutritional/batch details are not
-- publicly verified, fields remain NULL / configurable in the Admin Panel.
-- =============================================================================

-- 1. Clean out unrelated TRENDZO template categories if unreferenced
DELETE FROM public.categories
WHERE slug IN (
  'electronics', 'wearables', 'clothing-and-fashion',
  'home-appliances', 'sports-and-fitness', 'gaming', 'furniture'
)
AND NOT EXISTS (
  SELECT 1 FROM public.products p WHERE p.category_id = public.categories.id
);

-- 2. Seed exact 7 Everest-inspired Categories
INSERT INTO public.categories (parent_id, name, slug, description, image_url, display_order, is_active)
VALUES
  (NULL, 'Blended Spices', 'blended-spices', 'Signature Indian spice blends for curries, street food, and regional delicacies.', '/assets/spices/cat-blended.jpg', 1, true),
  (NULL, 'Pure Spices', 'pure-spices', 'Single-origin ground spices including Turmeric, Red Chilli, and Coriander.', '/assets/spices/cat-pure.jpg', 2, true),
  (NULL, 'Asafoetida', 'asafoetida', 'Aromatic compounded hing powders crafted for authentic Indian tempering (tadka).', '/assets/spices/cat-asafoetida.jpg', 3, true),
  (NULL, 'Exotic Range', 'exotic-range', 'Specialty festive spices including pure Saffron and royal seasoning blends.', '/assets/spices/cat-exotic.jpg', 4, true),
  (NULL, 'Paste', 'paste', 'Convenient ready-to-cook culinary pastes including Ginger Garlic Paste.', '/assets/spices/cat-paste.jpg', 5, true),
  (NULL, 'Tasteeto', 'tasteeto', 'Modern Italian and continental herb seasonings for pasta, pizza, and snacks.', '/assets/spices/cat-tasteeto.jpg', 6, true),
  (NULL, 'Eazy Chef', 'eazy-chef', 'Instant restaurant-style cooking mixes for quick everyday meals.', '/assets/spices/cat-eazychef.svg', 7, true)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    display_order = EXCLUDED.display_order,
    is_active = true,
    is_archived = false;

-- 3. Seed Brand (Demonstration Reference — Configurable in Admin)
INSERT INTO public.brands (name, slug, description, is_active)
VALUES (
  'Everest (Demo Reference)',
  'everest',
  'Demonstration spice catalog modeled after Everest Spices official range. Brand assets and details are configurable in Admin.',
  true
)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    is_active = true;

-- 4. Seed HSN / GST Categories for Spices & Culinary Mixes (Configurable in Admin)
INSERT INTO public.tax_categories (id, name, hsn_sac_code, description, is_active)
SELECT gen_random_uuid(), v.name, v.hsn, v.descr, true
FROM (
  VALUES
    ('Spices & Masalas (HSN 0910)', '0910', 'Standard spice powders and blended masalas — rate configurable in Admin'),
    ('Chillies & Pepper (HSN 0904)', '0904', 'Red chilli powders and peppercorns — rate configurable in Admin'),
    ('Culinary Pastes & Mixes (HSN 2103)', '2103', 'Ready-to-cook mixes, sauces, and pastes — rate configurable in Admin')
) AS v(name, hsn, descr)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_categories tc WHERE tc.hsn_sac_code = v.hsn
);

INSERT INTO public.tax_rates (tax_category_id, label, gst_percentage, cgst_percentage, sgst_percentage, igst_percentage, effective_from, is_active, notes)
SELECT tc.id,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 'GST 12% (Pastes & Mixes)' ELSE 'GST 5% (Spices)' END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 12 ELSE 5 END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 6 ELSE 2.5 END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 6 ELSE 2.5 END,
  CASE WHEN tc.hsn_sac_code = '2103' THEN 12 ELSE 5 END,
  CURRENT_DATE - 30,
  true,
  'Default configurable GST rate; verify with tax advisor and update in Tax Settings.'
FROM public.tax_categories tc
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rates tr WHERE tr.tax_category_id = tc.id
);

-- 5. Seed Attributes (Pack Weight)
INSERT INTO public.attributes (name, code, input_type, is_filterable, is_variant_axis, is_active)
VALUES ('Pack Weight', 'pack_weight', 'select', true, true, true)
ON CONFLICT (code) DO NOTHING;

-- 6. Seed Default Shipping Zone & Sample Serviceable Pincodes (Configurable in Admin)
INSERT INTO public.shipping_zones (name, description, states, is_active)
VALUES ('Pan-India Spice Delivery', 'Standard domestic spice shipping zone', ARRAY['Maharashtra', 'Karnataka', 'Gujarat', 'Delhi', 'Tamil Nadu'], true)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.shipping_rules (zone_id, name, rule_type, min_order_value, max_order_value, charge_amount, estimated_days_min, estimated_days_max, first_order_free_enabled, is_active)
SELECT z.id, 'Standard Spice Delivery (Under ₹499)', 'order_value_slab', 0, 498.99, 40, 2, 5, false, true
FROM public.shipping_zones z
WHERE z.name = 'Pan-India Spice Delivery'
  AND NOT EXISTS (SELECT 1 FROM public.shipping_rules sr WHERE sr.name = 'Standard Spice Delivery (Under ₹499)');

INSERT INTO public.shipping_rules (zone_id, name, rule_type, min_order_value, max_order_value, charge_amount, estimated_days_min, estimated_days_max, first_order_free_enabled, is_active)
SELECT z.id, 'Free Spice Delivery (₹499 & Above)', 'order_value_slab', 499, NULL, 0, 2, 5, false, true
FROM public.shipping_zones z
WHERE z.name = 'Pan-India Spice Delivery'
  AND NOT EXISTS (SELECT 1 FROM public.shipping_rules sr WHERE sr.name = 'Free Spice Delivery (₹499 & Above)');

INSERT INTO public.serviceable_pincodes (pincode, city, state, zone_id, is_serviceable, is_cod_available, estimated_days)
SELECT v.pin, v.city, v.state, z.id, true, true, v.days
FROM (
  VALUES
    ('400001', 'Mumbai', 'Maharashtra', 2),
    ('560001', 'Bengaluru', 'Karnataka', 3),
    ('110001', 'New Delhi', 'Delhi', 4),
    ('380001', 'Ahmedabad', 'Gujarat', 3),
    ('600001', 'Chennai', 'Tamil Nadu', 4)
) AS v(pin, city, state, days)
CROSS JOIN (SELECT id FROM public.shipping_zones WHERE name = 'Pan-India Spice Delivery' LIMIT 1) z
ON CONFLICT (pincode) DO NOTHING;

-- 7. Update Global Website Settings for Everest Demo Identity
UPDATE public.website_settings
SET site_name = 'Everest Spices (Demo)',
    tagline = 'Authentic Indian Spices & Masalas — Bring home the rich taste of Indian cooking.',
    default_theme = 'light',
    platform_legal_name = 'Everest Spices Reference Demo Store',
    platform_state = 'Maharashtra',
    platform_state_code = '27',
    gst_pricing_mode = 'inclusive',
    invoice_prefix = 'EVR',
    razorpay_enabled = true,
    razorpay_mode = 'test',
    cod_enabled = true,
    announcement_text = 'Freshly Packed Indian Spices | Free Delivery on Orders Above ₹499 | Razorpay Test Mode Active',
    announcement_active = true
WHERE setting_key = 'global';

-- 8. Seed Verified Product Catalogue + Weight Variants + Non-Expired FEFO Batches
DO $$
DECLARE
  v_brand_id uuid;
  v_loc_id uuid;
  v_tax_spice uuid;
  v_tax_paste uuid;
  v_cat_blended uuid;
  v_cat_pure uuid;
  v_cat_hing uuid;
  v_cat_exotic uuid;
  v_cat_paste uuid;
  v_cat_tasteeto uuid;
  v_cat_eazy uuid;
  v_sup_id uuid;
  v_prod_id uuid;
  v_var_id uuid;
  rec record;
BEGIN
  SELECT id INTO v_brand_id FROM public.brands WHERE slug = 'everest' LIMIT 1;
  SELECT id INTO v_loc_id FROM public.inventory_locations WHERE is_default = true LIMIT 1;
  SELECT id INTO v_tax_spice FROM public.tax_categories WHERE hsn_sac_code = '0910' LIMIT 1;
  SELECT id INTO v_tax_paste FROM public.tax_categories WHERE hsn_sac_code = '2103' LIMIT 1;

  SELECT id INTO v_cat_blended FROM public.categories WHERE slug = 'blended-spices' LIMIT 1;
  SELECT id INTO v_cat_pure FROM public.categories WHERE slug = 'pure-spices' LIMIT 1;
  SELECT id INTO v_cat_hing FROM public.categories WHERE slug = 'asafoetida' LIMIT 1;
  SELECT id INTO v_cat_exotic FROM public.categories WHERE slug = 'exotic-range' LIMIT 1;
  SELECT id INTO v_cat_paste FROM public.categories WHERE slug = 'paste' LIMIT 1;
  SELECT id INTO v_cat_tasteeto FROM public.categories WHERE slug = 'tasteeto' LIMIT 1;
  SELECT id INTO v_cat_eazy FROM public.categories WHERE slug = 'eazy-chef' LIMIT 1;

  INSERT INTO public.suppliers (business_name, contact_person, city, state, is_active)
  VALUES ('Spice Mill Supply Co. (Configurable)', 'Procurement Desk', 'Mumbai', 'Maharashtra', true)
  ON CONFLICT DO NOTHING;
  SELECT id INTO v_sup_id FROM public.suppliers LIMIT 1;

  FOR rec IN
    SELECT * FROM (
      VALUES
        ('Everest Chilli Powder', 'everest-chilli-powder', 'EVR-PURE-CHL', v_cat_pure, v_tax_spice, 50, 45, 100, '100 g', true, '/assets/spices/pack-chilli.jpg', 'Fine ground red chilli powder for vibrant colour and sharp heat. Full ingredients & nutritional details configurable in Admin.'),
        ('Everest Turmeric Powder', 'everest-turmeric-powder', 'EVR-PURE-TRM', v_cat_pure, v_tax_spice, 45, 40, 100, '100 g', true, '/assets/spices/pack-turmeric.jpg', 'Golden turmeric powder selected for high curcumin colour and earthy aroma. Full details configurable in Admin.'),
        ('Everest Garam Masala', 'everest-garam-masala', 'EVR-BLND-GRM', v_cat_blended, v_tax_spice, 74, 65, 100, '100 g', true, '/assets/spices/pack-garam.jpg', 'Aromatic finishing blend of warm whole spices. Full ingredients & nutritional details configurable in Admin.'),
        ('Everest Coriander Powder', 'everest-coriander-powder', 'EVR-PURE-COR', v_cat_pure, v_tax_spice, 42, 38, 100, '100 g', true, '/assets/spices/pack-coriander.jpg', 'Fragrant ground coriander seeds adding natural body to curries. Full details configurable in Admin.'),
        ('Everest Shahi Biryani Masala', 'everest-shahi-biryani-masala', 'EVR-BLND-BRY', v_cat_blended, v_tax_spice, 61, 52, 50, '50 g', true, '/assets/spices/pack-biryani.jpg', 'Royal spice blend tailored for layered biryanis and pulao. Full details configurable in Admin.'),
        ('Everest Kitchen King Masala', 'everest-kitchen-king-masala', 'EVR-BLND-KKM', v_cat_blended, v_tax_spice, 88, 78, 100, '100 g', true, '/assets/spices/pack-kitchenking.jpg', 'Versatile everyday vegetable curry masala blend. Full details configurable in Admin.'),
        ('Everest Pav Bhaji Masala', 'everest-pav-bhaji-masala', 'EVR-BLND-PBM', v_cat_blended, v_tax_spice, 85, 76, 100, '100 g', false, '/assets/spices/pack-pavbhaji.jpg', 'Classic Mumbai street-style spice blend for rich bhaji. Full details configurable in Admin.'),
        ('Everest Chhole Masala', 'everest-chhole-masala', 'EVR-BLND-CHL', v_cat_blended, v_tax_spice, 82, 74, 100, '100 g', false, '/assets/spices/pack-chhole.jpg', 'Tangy, robust blend crafted for Punjabi chickpea curry. Full details configurable in Admin.'),
        ('Everest Sambhar Masala', 'everest-sambhar-masala', 'EVR-BLND-SBM', v_cat_blended, v_tax_spice, 80, 72, 100, '100 g', false, '/assets/spices/pack-sambhar.jpg', 'Traditional South Indian lentil and vegetable stew masala. Full details configurable in Admin.'),
        ('Everest Kashmiri Lal Chilli', 'everest-kashmiri-lal', 'EVR-PURE-KSH', v_cat_pure, v_tax_spice, 110, 98, 100, '100 g', true, '/assets/spices/pack-chilli.jpg', 'Rich deep-red chilli powder with gentle heat. Full details configurable in Admin.'),
        ('Everest Yellow Hing Powder', 'everest-yellow-hing', 'EVR-HING-YLW', v_cat_hing, v_tax_spice, 95, 88, 50, '50 g', false, '/assets/spices/pack-hing.jpg', 'Compounded asafoetida for aromatic tempering in dals and curries. Full details configurable in Admin.'),
        ('Everest Saffron (Kesar)', 'everest-saffron-kesar', 'EVR-EXOT-SFR', v_cat_exotic, v_tax_spice, 350, 325, 1, '1 g', false, '/assets/spices/pack-exotic.jpg', 'Specialty saffron strands for royal desserts and biryanis. Price & specs configurable in Admin.'),
        ('Everest Ginger Garlic Paste', 'everest-ginger-garlic-paste', 'EVR-PAST-GGP', v_cat_paste, v_tax_paste, 65, 58, 200, '200 g', false, '/assets/spices/pack-paste.jpg', 'Ready-to-use culinary ginger garlic paste. Full details configurable in Admin.'),
        ('Everest Tasteeto Pasta Spice Mix', 'everest-tasteeto-pasta', 'EVR-TAST-PST', v_cat_tasteeto, v_tax_paste, 99, 89, 55, '55 g', true, '/assets/spices/pack-tasteeto.jpg', 'Herb-rich seasoning blend with oregano, basil, and garlic notes. Full details configurable in Admin.'),
        ('Everest Eazy Chef Paneer Tikka Mix', 'everest-eazy-chef-paneer-tikka', 'EVR-EAZY-PTM', v_cat_eazy, v_tax_paste, 60, 54, 60, '60 g', true, '/assets/spices/pack-eazychef.jpg', 'Instant restaurant-style Paneer Tikka Masala cooking mix. Full details configurable in Admin.')
    ) AS t(title, slug, sku, cat_id, tax_id, mrp, price, weight_g, weight_lbl, featured, img, summary)
  LOOP
    INSERT INTO public.products (
      title, slug, sku, summary, description, category_id, brand_id, is_platform_owned,
      tax_category_id, currency, mrp, selling_price, weight_grams, status, moderation_status, is_featured,
      storage_instructions, is_veg, hsn_code
    ) VALUES (
      rec.title, rec.slug, rec.sku, rec.summary,
      rec.summary || ' Manufactured date, expiry date, batch number, ingredients, and nutrition facts are tracked via Admin batch & product management.',
      rec.cat_id, v_brand_id, true, rec.tax_id, 'INR', rec.mrp, rec.price, rec.weight_g,
      'active', 'approved', rec.featured,
      'Store in a cool, dry place away from direct sunlight.', true,
      CASE WHEN rec.tax_id = v_tax_paste THEN '2103' ELSE '0910' END
    )
    ON CONFLICT (slug) DO UPDATE
    SET title = EXCLUDED.title,
        mrp = EXCLUDED.mrp,
        selling_price = EXCLUDED.selling_price,
        is_featured = EXCLUDED.is_featured,
        status = 'active',
        moderation_status = 'approved'
    RETURNING id INTO v_prod_id;

    INSERT INTO public.product_images (product_id, storage_path, public_url, alt_text, is_primary, sort_order)
    SELECT v_prod_id, rec.slug || '.svg', rec.img, rec.title, true, 0
    WHERE NOT EXISTS (
      SELECT 1 FROM public.product_images pi WHERE pi.product_id = v_prod_id AND pi.is_primary = true
    );

    INSERT INTO public.product_variants (
      product_id, sku, variant_name, mrp, selling_price, weight_grams, weight_label, is_default, is_active
    ) VALUES (
      v_prod_id, rec.sku || '-' || rec.weight_g || 'G', rec.weight_lbl, rec.mrp, rec.price, rec.weight_g, rec.weight_lbl, true, true
    )
    ON CONFLICT (sku) DO UPDATE
    SET mrp = EXCLUDED.mrp,
        selling_price = EXCLUDED.selling_price,
        weight_grams = EXCLUDED.weight_grams,
        weight_label = EXCLUDED.weight_label
    RETURNING id INTO v_var_id;

    IF v_loc_id IS NOT NULL AND v_var_id IS NOT NULL THEN
      INSERT INTO public.inventory_batches (
        variant_id, location_id, supplier_id, batch_number,
        manufacturing_date, expiry_date, quantity_received, quantity_on_hand, reserved_quantity, status
      ) VALUES (
        v_var_id, v_loc_id, v_sup_id, rec.sku || '-B001',
        CURRENT_DATE - 15, CURRENT_DATE + 350, 120, 120, 0, 'active'
      )
      ON CONFLICT (variant_id, batch_number) DO NOTHING;

      PERFORM public.sync_variant_balance_from_batches(v_var_id, v_loc_id);
    END IF;

    -- Also ensure companion 50g / 100g variant exists for standard spice packs
    IF rec.weight_g >= 25 AND rec.cat_id IS DISTINCT FROM v_cat_paste THEN
      IF rec.weight_g <> 50 THEN
        INSERT INTO public.product_variants (
          product_id, sku, variant_name, mrp, selling_price, weight_grams, weight_label, is_default, is_active
        ) VALUES (
          v_prod_id, rec.sku || '-50G', '50 g', GREATEST(1, ROUND(rec.mrp * 0.55)), GREATEST(1, ROUND(rec.price * 0.54)), 50, '50 g', false, true
        )
        ON CONFLICT (sku) DO NOTHING
        RETURNING id INTO v_var_id;

        IF v_loc_id IS NOT NULL AND v_var_id IS NOT NULL THEN
          INSERT INTO public.inventory_batches (
            variant_id, location_id, supplier_id, batch_number,
            manufacturing_date, expiry_date, quantity_received, quantity_on_hand, reserved_quantity, status
          ) VALUES (
            v_var_id, v_loc_id, v_sup_id, rec.sku || '-50G-B001',
            CURRENT_DATE - 15, CURRENT_DATE + 350, 100, 100, 0, 'active'
          )
          ON CONFLICT (variant_id, batch_number) DO NOTHING;
          PERFORM public.sync_variant_balance_from_batches(v_var_id, v_loc_id);
        END IF;
      END IF;

      IF rec.weight_g <> 100 THEN
        INSERT INTO public.product_variants (
          product_id, sku, variant_name, mrp, selling_price, weight_grams, weight_label, is_default, is_active
        ) VALUES (
          v_prod_id, rec.sku || '-100G', '100 g', ROUND(rec.mrp * 1.92), ROUND(rec.price * 1.90), 100, '100 g', false, true
        )
        ON CONFLICT (sku) DO NOTHING
        RETURNING id INTO v_var_id;

        IF v_loc_id IS NOT NULL AND v_var_id IS NOT NULL THEN
          INSERT INTO public.inventory_batches (
            variant_id, location_id, supplier_id, batch_number,
            manufacturing_date, expiry_date, quantity_received, quantity_on_hand, reserved_quantity, status
          ) VALUES (
            v_var_id, v_loc_id, v_sup_id, rec.sku || '-100G-B001',
            CURRENT_DATE - 15, CURRENT_DATE + 350, 100, 100, 0, 'active'
          )
          ON CONFLICT (variant_id, batch_number) DO NOTHING;
          PERFORM public.sync_variant_balance_from_batches(v_var_id, v_loc_id);
        END IF;
      END IF;
    END IF;
  END LOOP;
END $$;

-- 9. Seed Sample Recipes (Editable in Admin / Recipes)
INSERT INTO public.recipes (title, slug, category_tag, prep_time_minutes, cook_time_minutes, servings, difficulty, image_url, summary, ingredients, steps, featured_product_slugs, is_published)
VALUES
  (
    'Classic Punjabi Chhole Masala',
    'classic-punjabi-chhole',
    'Blended Spices',
    15, 30, 4, 'Easy', '/assets/spices/cat-blended.jpg',
    'Rich, tangy chickpea curry finished with aromatic Chhole Masala and a sizzling hing-ginger tadka.',
    '["250g soaked chickpeas (chana)", "2 finely chopped onions & 2 pureed tomatoes", "2 tbsp Everest Chhole Masala", "1 tsp Everest Kashmiri Lal Chilli", "1/2 tsp Everest Turmeric Powder", "Pinch of Everest Yellow Hing"]'::jsonb,
    '["Pressure cook soaked chickpeas with tea-bag or whole spices until tender.", "Sauté onions in oil until golden, add ginger-garlic paste and tomato puree.", "Stir in Turmeric, Kashmiri Lal, and Chhole Masala until oil separates.", "Simmer cooked chickpeas for 12 minutes and finish with hot hing tadka."]'::jsonb,
    '["everest-chhole-masala", "everest-kashmiri-lal", "everest-yellow-hing"]'::jsonb,
    true
  ),
  (
    'Royal Hyderabadi Veg Shahi Biryani',
    'royal-shahi-biryani',
    'Exotic Range',
    25, 35, 4, 'Medium', '/assets/spices/pack-biryani.jpg',
    'Fragrant aged basmati rice layered with spiced vegetables, saffron milk, and Shahi Biryani Masala.',
    '["2 cups aged basmati rice", "2 tbsp Everest Shahi Biryani Masala", "1/2 tsp Everest Turmeric Powder", "Few strands Everest Saffron (Kesar) soaked in warm milk", "Mint, coriander, fried onions (birista)"]'::jsonb,
    '["Parboil basmati rice to 70% doneness with whole spices.", "Cook mixed vegetables with yogurt, Shahi Biryani Masala, and turmeric.", "Layer rice over vegetable base, drizzle saffron milk and birista.", "Seal pot (dum) on low heat for 18 minutes and serve with raita."]'::jsonb,
    '["everest-shahi-biryani-masala", "everest-saffron-kesar", "everest-turmeric-powder"]'::jsonb,
    true
  ),
  (
    'Mumbai Street-Style Pav Bhaji',
    'mumbai-pav-bhaji',
    'Blended Spices',
    15, 25, 4, 'Easy', '/assets/spices/pack-pavbhaji.jpg',
    'Buttery mashed vegetable medley bursting with authentic Pav Bhaji Masala and Kashmiri Lal colour.',
    '["4 boiled potatoes, cauliflower, peas, capsicum", "2.5 tbsp Everest Pav Bhaji Masala", "1 tbsp Everest Kashmiri Lal Chilli", "1 tbsp Everest Ginger Garlic Paste", "Butter & toasted pav buns"]'::jsonb,
    '["Boil and mash vegetables smoothly.", "Sauté onions, capsicum, and Ginger Garlic Paste in generous butter.", "Add tomatoes, Pav Bhaji Masala, and Kashmiri Lal; mash well on tawa.", "Simmer with mashed veggies, top with butter, and serve with toasted pav."]'::jsonb,
    '["everest-pav-bhaji-masala", "everest-kashmiri-lal", "everest-ginger-garlic-paste"]'::jsonb,
    true
  )
ON CONFLICT (slug) DO NOTHING;
