import { env } from '../../config/env';
import { lookupIndiaPostPincode } from '../../lib/pincodeDirectory';
import { supabase } from '../../lib/supabase';
import {
  EVEREST_CATEGORIES,
  EVEREST_DEMO_PRODUCTS,
  EVEREST_DEMO_RECIPES,
} from '../../data/everestCatalog';

const PRODUCT_CARD_SELECT = `
  id, title, slug, sku, summary, mrp, selling_price, weight_grams, currency, status, is_featured, created_at,
  ingredients, allergen_info, nutritional_info, storage_instructions, is_veg, hsn_code,
  category_id, subcategory_id, brand_id, tax_category_id,
  categories!products_category_id_fkey(id, name, slug),
  subcategory:categories!products_subcategory_id_fkey(id, name, slug),
  brands(id, name, slug, logo_url),
  tax_categories(id, name, hsn_sac_code, tax_rates(id, label, gst_percentage, cgst_percentage, sgst_percentage, igst_percentage, effective_from, effective_to, is_active)),
  product_images(id, public_url, alt_text, is_primary, sort_order),
  product_variants(
    id, sku, variant_name, weight_grams, weight_label, mrp, selling_price, is_default, is_active, is_archived,
    inventory_balances(quantity_on_hand, reserved_quantity),
    inventory_batches(id, batch_number, manufacturing_date, expiry_date, quantity_on_hand, reserved_quantity, status)
  ),
  product_reviews(rating, is_approved)
`;

export function getVariantAvailableStock(variant, now = new Date()) {
  if (!variant) return 0;
  const batches = variant.inventory_batches || [];
  if (batches.length > 0) {
    const todayIso = now.toISOString().slice(0, 10);
    return batches.reduce((sum, b) => {
      if (b.status !== 'active') return sum;
      if (b.expiry_date && String(b.expiry_date).slice(0, 10) <= todayIso) return sum;
      return sum + Math.max(0, Number(b.quantity_on_hand || 0) - Number(b.reserved_quantity || 0));
    }, 0);
  }
  return (variant.inventory_balances || []).reduce(
    (sum, bal) => sum + Math.max(0, Number(bal.quantity_on_hand || 0) - Number(bal.reserved_quantity || 0)),
    0
  );
}

export function getVariantEarliestValidBatch(variant, now = new Date()) {
  const batches = variant?.inventory_batches || [];
  if (batches.length === 0) return null;
  const todayIso = now.toISOString().slice(0, 10);
  return (
    batches
      .filter(
        (b) =>
          b.status === 'active' &&
          (!b.expiry_date || String(b.expiry_date).slice(0, 10) > todayIso) &&
          Number(b.quantity_on_hand || 0) - Number(b.reserved_quantity || 0) > 0
      )
      .sort((a, b) => String(a.expiry_date || '').localeCompare(String(b.expiry_date || '')))[0] || null
  );
}

export function computeProductSummary(product) {
  const images = [...(product.product_images || [])].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0);
  });

  const activeVariants = (product.product_variants || []).filter(
    (v) => v.is_active && !v.is_archived
  );

  const defaultVariant = activeVariants.find((v) => v.is_default) || activeVariants[0] || null;

  let totalAvailableStock = 0;
  if (activeVariants.length > 0) {
    for (const v of activeVariants) {
      totalAvailableStock += getVariantAvailableStock(v);
    }
  }

  const approvedReviews = (product.product_reviews || []).filter((r) => r.is_approved);
  const reviewCount = approvedReviews.length;
  const averageRating =
    reviewCount > 0
      ? Number(
          (
            approvedReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / reviewCount
          ).toFixed(1)
        )
      : 0;

  return {
    ...product,
    sortedImages: images,
    primaryImage: images[0]?.public_url || null,
    activeVariants,
    defaultVariant,
    totalAvailableStock,
    inStock: activeVariants.length === 0 ? true : totalAvailableStock > 0,
    reviewCount,
    averageRating,
  };
}

export async function fetchStorefrontSettings() {
  if (!supabase || !env.isConfigured) {
    return {
      site_name: 'Everest Spices (Demo)',
      tagline: 'Bring home the rich taste of Indian cooking.',
      default_currency: 'INR',
      announcement_active: true,
      announcement_text: 'Freshly Packed Indian Spices | Free Delivery on Orders Above ₹499 | Razorpay Test Mode Ready',
      platform_state: 'Maharashtra',
    };
  }
  const { data } = await supabase
    .from('website_settings')
    .select('*')
    .eq('setting_key', 'global')
    .maybeSingle();
  return data;
}

export async function fetchPublicCategories() {
  if (!supabase || !env.isConfigured) return EVEREST_CATEGORIES;
  const { data, error } = await supabase
    .from('categories')
    .select('id, parent_id, name, slug, description, image_url, display_order')
    .eq('is_active', true)
    .eq('is_archived', false)
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) throw error;
  return data?.length ? data : EVEREST_CATEGORIES;
}

export async function fetchPublicBrands() {
  if (!supabase || !env.isConfigured) {
    return [
      {
        id: 'brand-everest',
        name: 'Everest (Demo Reference)',
        slug: 'everest',
        description: 'Demonstration spice range modeled after Everest Spices official categories.',
      },
    ];
  }
  const { data, error } = await supabase
    .from('brands')
    .select('id, name, slug, description, logo_url')
    .eq('is_active', true)
    .eq('is_archived', false)
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function fetchPublicRecipes() {
  if (!supabase || !env.isConfigured) return EVEREST_DEMO_RECIPES;
  const { data, error } = await supabase
    .from('recipes')
    .select('*')
    .eq('is_published', true)
    .order('created_at', { ascending: false });
  if (error) return EVEREST_DEMO_RECIPES;
  return data?.length ? data : EVEREST_DEMO_RECIPES;
}

export async function fetchHomepageData() {
  if (!supabase || !env.isConfigured) {
    const summarized = EVEREST_DEMO_PRODUCTS.map(computeProductSummary);
    return {
      banners: [],
      promotions: [],
      featuredProducts: summarized.filter((p) => p.is_featured || p.is_bestseller),
      newArrivals: summarized,
      allProducts: summarized,
    };
  }

  const [bannersRes, promosRes, featuredRes, newestRes] = await Promise.all([
    supabase
      .from('banners')
      .select('*')
      .eq('is_active', true)
      .order('display_order', { ascending: true }),
    supabase
      .from('promotions')
      .select('*, coupons(code, description, discount_type, discount_value)')
      .eq('is_active', true)
      .order('starts_at', { ascending: false }),
    supabase
      .from('products')
      .select(PRODUCT_CARD_SELECT)
      .eq('status', 'active')
      .eq('moderation_status', 'approved')
      .eq('is_archived', false)
      .eq('is_featured', true)
      .order('updated_at', { ascending: false })
      .limit(12),
    supabase
      .from('products')
      .select(PRODUCT_CARD_SELECT)
      .eq('status', 'active')
      .eq('moderation_status', 'approved')
      .eq('is_archived', false)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (bannersRes.error) throw bannersRes.error;
  if (promosRes.error) throw promosRes.error;
  if (featuredRes.error) throw featuredRes.error;
  if (newestRes.error) throw newestRes.error;

  const featured = (featuredRes.data || []).map(computeProductSummary);
  const newest = (newestRes.data || []).map(computeProductSummary);

  return {
    banners: bannersRes.data || [],
    promotions: promosRes.data || [],
    featuredProducts: featured.length ? featured : newest.slice(0, 8),
    newArrivals: newest,
    allProducts: newest,
  };
}

export async function searchSuggestions(query) {
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return { products: [], categories: [], brands: [] };

  if (!supabase || !env.isConfigured) {
    return {
      products: EVEREST_DEMO_PRODUCTS.filter(
        (p) => p.title.toLowerCase().includes(q) || p.summary.toLowerCase().includes(q)
      )
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          title: p.title,
          slug: p.slug,
          selling_price: p.selling_price,
          image: p.product_images?.[0]?.public_url || null,
        })),
      categories: EVEREST_CATEGORIES.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 4),
      brands: [],
    };
  }

  const pattern = `%${q}%`;
  const [prodRes, catRes, brandRes] = await Promise.all([
    supabase
      .from('products')
      .select('id, title, slug, selling_price, product_images(public_url, is_primary)')
      .eq('status', 'active')
      .eq('moderation_status', 'approved')
      .eq('is_archived', false)
      .ilike('title', pattern)
      .limit(5),
    supabase
      .from('categories')
      .select('id, name, slug, parent_id')
      .eq('is_active', true)
      .eq('is_archived', false)
      .ilike('name', pattern)
      .limit(4),
    supabase
      .from('brands')
      .select('id, name, slug')
      .eq('is_active', true)
      .eq('is_archived', false)
      .ilike('name', pattern)
      .limit(4),
  ]);

  return {
    products: (prodRes.data || []).map((p) => ({
      ...p,
      image:
        p.product_images?.find((i) => i.is_primary)?.public_url ||
        p.product_images?.[0]?.public_url ||
        null,
    })),
    categories: catRes.data || [],
    brands: brandRes.data || [],
  };
}

export async function fetchCatalogProducts({
  search = '',
  categoryId = '',
  subcategoryId = '',
  brandIds = [],
  minPrice = '',
  maxPrice = '',
  weightGrams = '',
  inStockOnly = false,
  minRating = 0,
  sort = 'newest',
  page = 1,
  pageSize = 12,
}) {
  if (!supabase || !env.isConfigured) {
    let items = EVEREST_DEMO_PRODUCTS.map(computeProductSummary);
    const q = search.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.summary || '').toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q)
      );
    }
    if (categoryId) {
      items = items.filter((p) => p.category_id === categoryId || p.categories?.slug === categoryId);
    }
    if (subcategoryId) {
      items = items.filter((p) => p.subcategory_id === subcategoryId);
    }
    if (Array.isArray(brandIds) && brandIds.length > 0) {
      items = items.filter((p) => brandIds.includes(p.brand_id));
    }
    if (minPrice !== '' && Number.isFinite(Number(minPrice))) {
      items = items.filter((p) => Number(p.selling_price) >= Number(minPrice));
    }
    if (maxPrice !== '' && Number.isFinite(Number(maxPrice))) {
      items = items.filter((p) => Number(p.selling_price) <= Number(maxPrice));
    }
    if (weightGrams !== '' && Number.isFinite(Number(weightGrams))) {
      const targetG = Number(weightGrams);
      items = items.filter(
        (p) =>
          Number(p.weight_grams) === targetG ||
          p.activeVariants?.some((v) => Number(v.weight_grams) === targetG)
      );
    }
    if (inStockOnly) items = items.filter((p) => p.inStock);
    if (minRating > 0) items = items.filter((p) => p.averageRating >= minRating);
    if (sort === 'price_asc') items.sort((a, b) => a.selling_price - b.selling_price);
    if (sort === 'price_desc') items.sort((a, b) => b.selling_price - a.selling_price);
    if (sort === 'featured') items.sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), totalCount: items.length };
  }

  let query = supabase
    .from('products')
    .select(PRODUCT_CARD_SELECT, { count: 'exact' })
    .eq('status', 'active')
    .eq('moderation_status', 'approved')
    .eq('is_archived', false);

  const sanitizedSearch = search.replace(/[,()*]/g, ' ').replace(/\s+/g, ' ').trim();
  if (sanitizedSearch) {
    const pattern = `%${sanitizedSearch}%`;
    query = query.or(`title.ilike.${pattern},summary.ilike.${pattern},sku.ilike.${pattern}`);
  }
  if (categoryId) query = query.eq('category_id', categoryId);
  if (subcategoryId) query = query.eq('subcategory_id', subcategoryId);
  if (brandIds.length > 0) query = query.in('brand_id', brandIds);
  if (minPrice !== '' && Number.isFinite(Number(minPrice))) query = query.gte('selling_price', Number(minPrice));
  if (maxPrice !== '' && Number.isFinite(Number(maxPrice))) query = query.lte('selling_price', Number(maxPrice));

  switch (sort) {
    case 'price_asc':
      query = query.order('selling_price', { ascending: true });
      break;
    case 'price_desc':
      query = query.order('selling_price', { ascending: false });
      break;
    case 'featured':
      query = query.order('is_featured', { ascending: false }).order('created_at', { ascending: false });
      break;
    default:
      query = query.order('created_at', { ascending: false });
      break;
  }

  const hasClientSideFilter =
    (weightGrams !== '' && Number.isFinite(Number(weightGrams))) ||
    inStockOnly ||
    minRating > 0;

  if (!hasClientSideFilter) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);
  }

  const { data, count, error } = await query;
  if (error) throw error;

  let items = (data || []).map(computeProductSummary);
  if (weightGrams !== '' && Number.isFinite(Number(weightGrams))) {
    const targetG = Number(weightGrams);
    items = items.filter(
      (item) =>
        Number(item.weight_grams) === targetG ||
        item.activeVariants?.some((v) => Number(v.weight_grams) === targetG)
    );
  }
  if (inStockOnly) items = items.filter((item) => item.inStock);
  if (minRating > 0) items = items.filter((item) => item.averageRating >= minRating);

  if (hasClientSideFilter) {
    const total = items.length;
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), totalCount: total };
  }

  return { items, totalCount: count || items.length };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchProductsByIds(ids = []) {
  if (ids.length === 0) return [];
  if (!supabase || !env.isConfigured) {
    return EVEREST_DEMO_PRODUCTS.filter((p) => ids.includes(p.id)).map(computeProductSummary);
  }
  const validIds = ids.filter((id) => UUID_RE.test(String(id || '')));
  if (validIds.length === 0) return [];
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_CARD_SELECT)
    .in('id', validIds)
    .eq('status', 'active')
    .eq('moderation_status', 'approved')
    .eq('is_archived', false);
  if (error) return [];
  const map = Object.fromEntries((data || []).map((p) => [p.id, computeProductSummary(p)]));
  return validIds.map((id) => map[id]).filter(Boolean);
}

export async function fetchProductDetailBySlug(slug) {
  if (!supabase || !env.isConfigured) {
    const found = EVEREST_DEMO_PRODUCTS.find((p) => p.slug === slug);
    if (!found) return null;
    const related = EVEREST_DEMO_PRODUCTS.filter(
      (p) => p.id !== found.id && p.category_id === found.category_id
    )
      .slice(0, 4)
      .map(computeProductSummary);
    return {
      ...computeProductSummary(found),
      relatedProducts: related,
    };
  }

  const { data: prod, error } = await supabase
    .from('products')
    .select(
      `
      *,
      categories!products_category_id_fkey(id, name, slug),
      subcategory:categories!products_subcategory_id_fkey(id, name, slug),
      brands(id, name, slug, logo_url, description),
      tax_categories(id, name, hsn_sac_code, tax_rates(id, label, gst_percentage, cgst_percentage, sgst_percentage, igst_percentage, effective_from, effective_to, is_active)),
      product_images(id, variant_id, public_url, alt_text, is_primary, sort_order),
      product_variants(
        *,
        inventory_balances(quantity_on_hand, reserved_quantity),
        inventory_batches(id, batch_number, manufacturing_date, expiry_date, quantity_on_hand, reserved_quantity, status),
        variant_attribute_values(
          id, custom_value,
          attributes(id, name, code, input_type),
          attribute_options(id, label, value, swatch_hex)
        )
      ),
      product_reviews(
        id, rating, title, comment, is_verified_purchase, is_approved, created_at,
        profiles(full_name)
      )
    `
    )
    .eq('slug', slug)
    .eq('status', 'active')
    .eq('moderation_status', 'approved')
    .eq('is_archived', false)
    .maybeSingle();

  if (error) throw error;
  if (!prod) return null;

  const { data: related } = await supabase
    .from('products')
    .select(PRODUCT_CARD_SELECT)
    .eq('category_id', prod.category_id)
    .neq('id', prod.id)
    .eq('status', 'active')
    .eq('moderation_status', 'approved')
    .eq('is_archived', false)
    .limit(4);

  return {
    ...computeProductSummary(prod),
    relatedProducts: (related || []).map(computeProductSummary),
  };
}

export async function checkPincodeDelivery(pincode) {
  const clean = String(pincode || '').trim();
  if (!/^\d{6}$/.test(clean)) return null;

  const dirRec = await lookupIndiaPostPincode(clean);

  if (!supabase || !env.isConfigured) {
    const pincodeRecord = dirRec
      ? {
          pincode: clean,
          city: dirRec.city,
          state: dirRec.state,
          is_serviceable: dirRec.isDeliveryOffice,
          is_cod_available: dirRec.isDeliveryOffice,
          estimated_days: dirRec.estimatedDays,
          estimated_days_min: dirRec.estimatedDaysMin,
          estimated_days_max: dirRec.estimatedDaysMax,
          distance_km: dirRec.distanceKm,
          tier: dirRec.tier,
          source: 'india_post_directory',
        }
      : {
          pincode: clean,
          city: 'Sample Service Area',
          state: 'Maharashtra',
          is_serviceable: true,
          is_cod_available: true,
          estimated_days: 3,
        };

    return {
      pincodeRecord,
      activeRules: [
        {
          id: 'rule-std-499',
          name: 'Standard Spice Delivery (Under ₹499)',
          rule_type: 'order_value_slab',
          min_order_value: 0,
          max_order_value: 498.99,
          charge_amount: 40,
          estimated_days_min: 2,
          estimated_days_max: 4,
          is_active: true,
        },
        {
          id: 'rule-free-499',
          name: 'Free Spice Delivery (₹499 & Above)',
          rule_type: 'order_value_slab',
          min_order_value: 499,
          max_order_value: null,
          charge_amount: 0,
          estimated_days_min: 2,
          estimated_days_max: 4,
          is_active: true,
        },
      ],
    };
  }

  const [{ data: pinRec, error: pinErr }, { data: rules, error: ruleErr }, { data: wsData }] =
    await Promise.all([
      supabase
        .from('serviceable_pincodes')
        .select('*, shipping_zones(*)')
        .eq('pincode', clean)
        .maybeSingle(),
      supabase.from('shipping_rules').select('*').eq('is_active', true),
      supabase.from('website_settings').select('cod_enabled').eq('setting_key', 'global').maybeSingle(),
    ]);

  if (pinErr) throw pinErr;
  if (ruleErr) throw ruleErr;

  const globalCodEnabled = wsData ? wsData.cod_enabled !== false : true;
  let mergedRecord = null;

  if (pinRec) {
    mergedRecord = {
      ...pinRec,
      city: pinRec.city || dirRec?.city || '',
      state: pinRec.state || dirRec?.state || '',
      is_cod_available: globalCodEnabled && Boolean(pinRec.is_serviceable) && Boolean(pinRec.is_cod_available),
      estimated_days_min: pinRec.estimated_days ?? dirRec?.estimatedDaysMin ?? null,
      estimated_days_max: pinRec.estimated_days ?? dirRec?.estimatedDaysMax ?? null,
      distance_km: dirRec?.distanceKm ?? null,
      tier: dirRec?.tier || null,
      source: 'admin_override',
    };
  } else if (dirRec) {
    mergedRecord = {
      pincode: clean,
      city: dirRec.city,
      state: dirRec.state,
      zone_id: null,
      is_serviceable: dirRec.isDeliveryOffice,
      is_cod_available: globalCodEnabled && dirRec.isDeliveryOffice,
      estimated_days: dirRec.estimatedDays,
      estimated_days_min: dirRec.estimatedDaysMin,
      estimated_days_max: dirRec.estimatedDaysMax,
      distance_km: dirRec.distanceKm,
      tier: dirRec.tier,
      source: 'india_post_directory',
    };
  } else {
    mergedRecord = {
      pincode: clean,
      city: null,
      state: null,
      zone_id: null,
      is_serviceable: false,
      is_cod_available: false,
      notFoundInDirectory: true,
      estimated_days: null,
      source: 'unlisted',
    };
  }

  return { pincodeRecord: mergedRecord, activeRules: rules || [], globalCodEnabled };
}

function formatShortDeliveryDate(baseDate, offsetDays) {
  const dt = new Date(baseDate.getTime());
  dt.setDate(dt.getDate() + offsetDays);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function computeDeliveryEstimate({
  pincodeRecord = null,
  activeRules = [],
  orderSubtotal = null,
  isFirstOrder = false,
  referenceDate = new Date(),
}) {
  const zoneId = pincodeRecord?.zone_id || null;
  const subtotalNum = orderSubtotal == null ? null : Number(orderSubtotal);

  let eligibleRules = (activeRules || []).filter((rule) => {
    if (!rule) return false;
    if (rule.zone_id && rule.zone_id !== zoneId) return false;
    if (subtotalNum != null) {
      if (rule.min_order_value != null && subtotalNum < Number(rule.min_order_value)) return false;
      if (rule.max_order_value != null && subtotalNum > Number(rule.max_order_value)) return false;
    }
    return true;
  });

  if (eligibleRules.length === 0 && !zoneId && (activeRules || []).length > 0) {
    eligibleRules = (activeRules || []).filter((rule) => {
      if (!rule) return false;
      if (subtotalNum != null) {
        if (rule.min_order_value != null && subtotalNum < Number(rule.min_order_value)) return false;
        if (rule.max_order_value != null && subtotalNum > Number(rule.max_order_value)) return false;
      }
      return true;
    });
  }

  eligibleRules.sort((a, b) => {
    const zoneDiff = Number(Boolean(b.zone_id)) - Number(Boolean(a.zone_id));
    if (zoneDiff !== 0) return zoneDiff;
    return Number(a.min_order_value || 0) - Number(b.min_order_value || 0);
  });
  const matchingRule = eligibleRules[0] || null;

  let chargeAmount = 0;
  if (matchingRule) {
    if (matchingRule.first_order_free_enabled && isFirstOrder) {
      chargeAmount = 0;
    } else if (
      ['free_above_threshold', 'order_value_slab'].includes(matchingRule.rule_type) &&
      subtotalNum != null &&
      matchingRule.min_order_value != null &&
      subtotalNum >= Number(matchingRule.min_order_value) &&
      Number(matchingRule.charge_amount || 0) === 0
    ) {
      chargeAmount = 0;
    } else {
      chargeAmount = Number(matchingRule.charge_amount || 0);
    }
  }

  let minDays = null;
  let maxDays = null;
  if (pincodeRecord?.estimated_days_min != null || pincodeRecord?.estimated_days_max != null) {
    minDays = Number(pincodeRecord.estimated_days_min ?? pincodeRecord.estimated_days_max);
    maxDays = Number(pincodeRecord.estimated_days_max ?? minDays);
  } else if (pincodeRecord?.estimated_days != null) {
    minDays = Number(pincodeRecord.estimated_days);
    maxDays = minDays;
  } else if (matchingRule?.estimated_days_min != null || matchingRule?.estimated_days_max != null) {
    minDays =
      matchingRule.estimated_days_min != null
        ? Number(matchingRule.estimated_days_min)
        : Number(matchingRule.estimated_days_max);
    maxDays =
      matchingRule.estimated_days_max != null
        ? Number(matchingRule.estimated_days_max)
        : minDays;
  }

  let daysLabel = null;
  let estimatedDateLabel = null;
  if (minDays != null && maxDays != null) {
    daysLabel = minDays === maxDays ? `${minDays} day(s)` : `${minDays}–${maxDays} days`;
    const startLabel = formatShortDeliveryDate(referenceDate, minDays);
    const endLabel = formatShortDeliveryDate(referenceDate, maxDays);
    estimatedDateLabel = minDays === maxDays ? startLabel : `${startLabel} – ${endLabel}`;
  }

  return {
    serviceable: pincodeRecord ? Boolean(pincodeRecord.is_serviceable) : null,
    codAvailable: Boolean(pincodeRecord?.is_serviceable !== false && pincodeRecord?.is_cod_available),
    notFoundInDirectory: Boolean(pincodeRecord?.notFoundInDirectory),
    city: pincodeRecord?.city || null,
    state: pincodeRecord?.state || null,
    distanceKm: pincodeRecord?.distance_km ?? null,
    tier: pincodeRecord?.tier || null,
    matchingRule,
    chargeAmount,
    minDays,
    maxDays,
    daysLabel,
    estimatedDateLabel,
    etaLabel: daysLabel ? `Estimated ${daysLabel}` : null,
  };
}

export async function fetchActivePublicCoupons() {
  if (!supabase || !env.isConfigured) return [];
  const { data, error } = await supabase
    .from('coupons')
    .select('id, code, description, discount_type, discount_value, max_discount_amount, min_order_amount, valid_until')
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  if (error) return [];
  return data || [];
}

function normalizeSpecRows(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => ({
      key: String(item?.key ?? '').trim(),
      value: String(item?.value ?? '').trim(),
    }))
    .filter((item) => item.key && item.value);
}

export function mergeProductSpecifications(product, selectedVariant = null) {
  const base = normalizeSpecRows(product?.specifications);
  const overrides = normalizeSpecRows(selectedVariant?.specifications);
  const merged = [];
  const indexByKey = new Map();

  for (const row of base) {
    const norm = row.key.toLowerCase();
    if (indexByKey.has(norm)) {
      merged[indexByKey.get(norm)] = row;
    } else {
      indexByKey.set(norm, merged.length);
      merged.push(row);
    }
  }

  for (const row of overrides) {
    const norm = row.key.toLowerCase();
    if (indexByKey.has(norm)) {
      merged[indexByKey.get(norm)] = row;
    } else {
      indexByKey.set(norm, merged.length);
      merged.push(row);
    }
  }

  return merged;
}

export function buildVariantAttributeAxes(activeVariants = []) {
  const axesMap = new Map();

  for (const variant of activeVariants) {
    const stock = getVariantAvailableStock(variant);

    for (const vav of variant.variant_attribute_values || []) {
      const attrId = vav.attributes?.id;
      const attrName = vav.attributes?.name;
      const label = vav.attribute_options?.label || vav.custom_value;
      const optionKey = vav.attribute_options?.id || (label ? `custom:${label}` : null);
      if (!attrId || !attrName || !optionKey || !label) continue;

      if (!axesMap.has(attrId)) {
        axesMap.set(attrId, { attributeId: attrId, name: attrName, options: new Map() });
      }
      const axis = axesMap.get(attrId);
      if (!axis.options.has(optionKey)) {
        axis.options.set(optionKey, {
          optionKey,
          label,
          swatchHex: vav.attribute_options?.swatch_hex || null,
          variants: [],
          hasStock: false,
        });
      }
      const opt = axis.options.get(optionKey);
      opt.variants.push(variant);
      if (stock > 0) opt.hasStock = true;
    }
  }

  return Array.from(axesMap.values()).map((axis) => ({
    attributeId: axis.attributeId,
    name: axis.name,
    options: Array.from(axis.options.values()),
  }));
}

function parseWeightGramsFromVariant(variant, fallbackGrams = null) {
  if (variant?.weight_grams != null && Number.isFinite(Number(variant.weight_grams))) {
    return Number(variant.weight_grams);
  }
  const text = `${variant?.weight_label || ''} ${variant?.variant_name || ''} ${variant?.sku || ''}`;
  const match = text.match(/\b(1|50|55|60|100|200|250|500)\s*g\b/i);
  if (match) return Number(match[1]);
  return fallbackGrams != null ? Number(fallbackGrams) : null;
}

/**
 * Builds consistent 50g / 100g (+ additional configured weights) selector pills
 * without inventing prices, SKUs, or inventory when a variant hasn't been configured yet.
 */
export function resolveWeightVariantOptions(product) {
  const variants = (product?.activeVariants || []).length
    ? product.activeVariants
    : (product?.product_variants || []).filter((v) => v.is_active && !v.is_archived);

  const catSlug = String(product?.categories?.slug || '').toLowerCase();
  const baseGrams = product?.weight_grams != null ? Number(product.weight_grams) : null;
  const isSpecialtySmallOrPaste =
    (baseGrams != null && baseGrams < 25) ||
    ['paste'].includes(catSlug);

  const options = [];
  const usedIds = new Set();

  for (const targetGrams of [50, 100]) {
    const match = variants.find((v) => parseWeightGramsFromVariant(v) === targetGrams) || null;
    if (match) {
      usedIds.add(match.id);
      const stock = getVariantAvailableStock(match);
      options.push({
        key: `${targetGrams}g`,
        label: `${targetGrams}g`,
        grams: targetGrams,
        configured: true,
        variant: match,
        stock,
        inStock: stock > 0,
      });
    } else if (!isSpecialtySmallOrPaste) {
      options.push({
        key: `${targetGrams}g`,
        label: `${targetGrams}g`,
        grams: targetGrams,
        configured: false,
        variant: null,
        stock: 0,
        inStock: false,
      });
    }
  }

  for (const v of variants) {
    if (usedIds.has(v.id)) continue;
    const grams = parseWeightGramsFromVariant(v, baseGrams);
    const label = v.weight_label || v.variant_name || (grams ? `${grams}g` : 'Standard');
    const stock = getVariantAvailableStock(v);
    options.push({
      key: v.id,
      label,
      grams,
      configured: true,
      variant: v,
      stock,
      inStock: stock > 0,
    });
  }

  const configuredCount = options.filter((o) => o.configured).length;
  const hasMissingStandardWeight = !isSpecialtySmallOrPaste && options.some((o) => !o.configured);

  return {
    options,
    configuredCount,
    hasMissingStandardWeight,
  };
}
