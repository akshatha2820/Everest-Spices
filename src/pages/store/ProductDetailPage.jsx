import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  Heart,
  ShieldCheck,
  ShoppingBag,
  Star,
  ZoomIn,
} from 'lucide-react';
import {
  buildVariantAttributeAxes,
  fetchProductDetailBySlug,
  getVariantAvailableStock,
  getVariantEarliestValidBatch,
  mergeProductSpecifications,
  resolveWeightVariantOptions,
} from '../../features/store/storeService';
import { calculateDiscountPercent, formatDate, formatINR } from '../../lib/formatters';
import { getErrorMessage, supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useCart } from '../../hooks/useCart';
import { useWishlist } from '../../hooks/useWishlist';
import { useToast } from '../../hooks/useToast';
import { ProductCard } from '../../components/store/ProductCard';
import { PincodeChecker } from '../../components/store/PincodeChecker';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input, Textarea } from '../../components/ui/FormFields';
import { QuantitySelector } from '../../components/ui/QuantitySelector';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';

const RECENTLY_VIEWED_KEY = 'trenzo_recently_viewed_v1';

export function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [selectedWeightKey, setSelectedWeightKey] = useState('');
  const [activeImageUrl, setActiveImageUrl] = useState(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProductDetailBySlug(slug);
      setProduct(data);
      if (data) {
        const defVar = data.defaultVariant;
        setSelectedVariantId(defVar?.id || null);
        const { options: wOpts } = resolveWeightVariantOptions(data);
        const defOpt =
          wOpts.find((o) => o.variant?.id === defVar?.id) ||
          wOpts.find((o) => o.configured) ||
          wOpts[0];
        setSelectedWeightKey(defOpt?.key || '');
        const variantImg = defVar
          ? data.sortedImages.find((img) => img.variant_id === defVar.id)
          : null;
        setActiveImageUrl(variantImg?.public_url || data.primaryImage || null);

        try {
          const existing = JSON.parse(localStorage.getItem(RECENTLY_VIEWED_KEY) || '[]');
          const next = [data.id, ...(Array.isArray(existing) ? existing.filter((x) => x !== data.id) : [])].slice(0, 8);
          localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadProduct();
    setQuantity(1);
  }, [loadProduct]);

  const weightBundle = useMemo(
    () => (product ? resolveWeightVariantOptions(product) : { options: [], hasMissingStandardWeight: false }),
    [product]
  );

  const attributeAxes = useMemo(
    () => buildVariantAttributeAxes(product?.activeVariants || []),
    [product]
  );

  const usesAttributeAxes = Boolean(product && attributeAxes.length > 0 && product.activeVariants.length > 1);

  const selectedWeightOpt = useMemo(
    () => (usesAttributeAxes ? null : weightBundle.options.find((o) => o.key === selectedWeightKey) || null),
    [usesAttributeAxes, weightBundle.options, selectedWeightKey]
  );

  const isSelectedWeightConfigured = usesAttributeAxes || (selectedWeightOpt ? selectedWeightOpt.configured : true);

  const selectedVariant = useMemo(() => {
    if (!product) return null;
    if (!usesAttributeAxes && selectedWeightOpt) {
      return selectedWeightOpt.configured ? selectedWeightOpt.variant : null;
    }
    return (
      product.activeVariants.find((v) => v.id === selectedVariantId) ||
      product.defaultVariant ||
      null
    );
  }, [product, usesAttributeAxes, selectedVariantId, selectedWeightOpt]);

  const variantImages = useMemo(() => {
    if (!product) return [];
    if (!selectedVariant) return product.sortedImages;
    const specific = product.sortedImages.filter((i) => i.variant_id === selectedVariant.id);
    const general = product.sortedImages.filter((i) => !i.variant_id);
    return specific.length > 0 ? [...specific, ...general] : product.sortedImages;
  }, [product, selectedVariant]);

  const selectedAttributeMap = useMemo(() => {
    const map = {};
    for (const vav of selectedVariant?.variant_attribute_values || []) {
      const attrId = vav.attributes?.id;
      const label = vav.attribute_options?.label || vav.custom_value;
      const optionKey = vav.attribute_options?.id || (label ? `custom:${label}` : null);
      if (attrId && optionKey) map[attrId] = optionKey;
    }
    return map;
  }, [selectedVariant]);

  const mergedSpecs = useMemo(
    () => mergeProductSpecifications(product, selectedVariant),
    [product, selectedVariant]
  );

  const handleSelectVariant = (variant) => {
    setSelectedVariantId(variant.id);
    setQuantity(1);
    const specificImg = product?.sortedImages.find((img) => img.variant_id === variant.id);
    const fallbackImg =
      product?.sortedImages.find((img) => !img.variant_id) || product?.sortedImages[0];
    if (specificImg) {
      setActiveImageUrl(specificImg.public_url);
    } else if (fallbackImg) {
      setActiveImageUrl(fallbackImg.public_url);
    }
  };

  const handleSelectAttributeOption = (attributeId, optionKey) => {
    if (!product?.activeVariants?.length) return;
    const desired = { ...selectedAttributeMap, [attributeId]: optionKey };

    const matchesOption = (v, aId, oKey) =>
      (v.variant_attribute_values || []).some((vav) => {
        if (vav.attributes?.id !== aId) return false;
        const lbl = vav.attribute_options?.label || vav.custom_value;
        const key = vav.attribute_options?.id || (lbl ? `custom:${lbl}` : null);
        return key === oKey;
      });

    const hasStock = (v) => getVariantAvailableStock(v) > 0;

    // 1. Exact match for all currently selected attribute axes
    const exactAll = product.activeVariants.filter((v) =>
      Object.entries(desired).every(([aId, oKey]) => matchesOption(v, aId, oKey))
    );
    if (exactAll.length > 0) {
      handleSelectVariant(exactAll.find(hasStock) || exactAll[0]);
      return;
    }

    // 2. Fallback: first available variant carrying the newly clicked option
    const matchingClicked = product.activeVariants.filter((v) =>
      matchesOption(v, attributeId, optionKey)
    );
    if (matchingClicked.length > 0) {
      handleSelectVariant(matchingClicked.find(hasStock) || matchingClicked[0]);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8">
        <LoadingSkeleton rows={8} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:px-8">
        {error ? (
          <ErrorBanner message={error} onRetry={loadProduct} />
        ) : (
          <EmptyState
            title="Product not found"
            description="This product may be archived, inactive, or removed."
            action={
              <Link to="/shop">
                <Button size="sm">Browse Catalog</Button>
              </Link>
            }
          />
        )}
      </div>
    );
  }

  const mrp = Number(selectedVariant?.mrp ?? product.mrp ?? 0);
  const price = Number(selectedVariant?.selling_price ?? product.selling_price ?? 0);
  const discountPct = isSelectedWeightConfigured ? calculateDiscountPercent(mrp, price) : 0;

  const variantStock = !isSelectedWeightConfigured
    ? 0
    : selectedVariant
    ? getVariantAvailableStock(selectedVariant)
    : product.activeVariants.length === 0
    ? 50
    : 0;
  const earliestBatch = getVariantEarliestValidBatch(selectedVariant);
  const isAvailable = isSelectedWeightConfigured && variantStock > 0;

  const activeTaxRate = (product.tax_categories?.tax_rates || []).find((r) => r.is_active) || null;
  const approvedReviews = (product.product_reviews || []).filter((r) => r.is_approved);
  const wishlisted = isWishlisted(product.id);

  const activeWeightLabel =
    selectedWeightOpt?.label ||
    selectedVariant?.weight_label ||
    selectedVariant?.variant_name ||
    (product.weight_grams ? `${product.weight_grams} g` : 'Standard');

  const handleAddToCart = async (goToCheckout = false) => {
    const ok = await addItem({
      productId: product.id,
      variantId: selectedVariant?.id || null,
      quantity,
      maxStock: variantStock,
      productTitle: product.title,
      productSlug: product.slug,
      weightLabel: activeWeightLabel,
      unitPrice: price,
      productImage: activeImageUrl || product.primaryImage,
      goToCheckout,
    });
    if (ok && goToCheckout) {
      navigate('/checkout');
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    if (!reviewComment.trim()) {
      toast.error('Comment required', 'Please share your experience with this product.');
      return;
    }
    setSubmittingReview(true);
    try {
      const { error: err } = await supabase.rpc('submit_product_review', {
        p_product_id: product.id,
        p_rating: Number(reviewRating),
        p_title: reviewTitle.trim(),
        p_comment: reviewComment.trim(),
      });
      if (err) throw err;
      toast.success('Review submitted');
      setReviewTitle('');
      setReviewComment('');
      loadProduct();
    } catch (err) {
      toast.error('Could not submit review', getErrorMessage(err));
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-12 px-4 py-6 sm:px-6 lg:px-8">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-textMuted">
        <Link to="/" className="hover:text-textPrimary">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        {product.categories && (
          <>
            <Link to={`/category/${product.categories.slug}`} className="hover:text-textPrimary">
              {product.categories.name}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
          </>
        )}
        <span className="font-medium text-textPrimary">{product.title}</span>
      </nav>

      {/* Main Split: Gallery & Purchase Details */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Gallery */}
        <div className="lg:col-span-6">
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            {variantImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto sm:w-20 sm:flex-col">
                {variantImages.map((img) => {
                  const selected = (activeImageUrl || product.primaryImage) === img.public_url;
                  return (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setActiveImageUrl(img.public_url)}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-surface2 transition-colors sm:h-20 sm:w-20 ${
                        selected ? 'border-accent' : 'border-border hover:border-borderStrong'
                      }`}
                    >
                      <img
                        src={img.public_url}
                        alt={img.alt_text || product.title}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}

            <div className="relative flex-1 overflow-hidden rounded-2xl border border-border bg-surface1">
              {activeImageUrl || product.primaryImage ? (
                <>
                  <img
                    src={activeImageUrl || product.primaryImage}
                    alt={product.title}
                    className="aspect-square w-full object-contain p-4"
                  />
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    aria-label="Zoom product image"
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface1/90 px-2.5 py-1.5 text-xs font-medium text-textPrimary hover:border-accent"
                  >
                    <ZoomIn className="h-3.5 w-3.5" /> Zoom
                  </button>
                </>
              ) : (
                <div className="flex aspect-square items-center justify-center text-sm text-textMuted">
                  No product images uploaded yet
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Purchase Panel */}
        <div className="space-y-5 lg:col-span-6">
          <div>
            {product.categories && (
              <span className="text-xs font-semibold uppercase tracking-wider text-warning">
                {product.categories.name}
              </span>
            )}
            <h1 className="mt-1 font-display text-2xl font-bold text-textPrimary sm:text-3xl">
              {product.title}
            </h1>
            {product.summary && (
              <p className="mt-2 text-sm text-textSecondary">{product.summary}</p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-3">
              {product.reviewCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface2 px-2.5 py-1 text-xs font-semibold tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-gold text-gold" />
                  {product.averageRating} ({product.reviewCount} review{product.reviewCount > 1 ? 's' : ''})
                </span>
              )}
              <Badge tone={!isSelectedWeightConfigured ? 'warning' : isAvailable ? 'success' : 'danger'}>
                {!isSelectedWeightConfigured
                  ? `${activeWeightLabel} Price Pending Admin Setup`
                  : isAvailable
                  ? `In Stock (${variantStock} available)`
                  : 'Out of Stock'}
              </Badge>
              <span className="font-mono text-xs text-textMuted">
                SKU: {isSelectedWeightConfigured ? selectedVariant?.sku || product.sku || '—' : 'Pending Configuration'}
              </span>
            </div>
          </div>

          {/* Pricing Block */}
          <div className="rounded-xl border border-border bg-surface1 p-4">
            {isSelectedWeightConfigured ? (
              <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
                <span className="font-display text-3xl font-extrabold text-textPrimary">
                  {formatINR(price)}
                </span>
                {discountPct > 0 && (
                  <>
                    <span className="text-base text-textMuted line-through">{formatINR(mrp)}</span>
                    <Badge tone="accent">{discountPct}% OFF</Badge>
                  </>
                )}
              </div>
            ) : (
              <p className="text-sm font-semibold text-textPrimary">
                Price &amp; SKU for {activeWeightLabel} can be configured in Admin Products (or run Phase 8 SQL migration).
              </p>
            )}
            <p className="mt-1.5 text-xs text-textMuted">
              {activeTaxRate
                ? `Configured GST (${product.tax_categories?.name}${
                    product.tax_categories?.hsn_sac_code
                      ? ` · HSN ${product.tax_categories.hsn_sac_code}`
                      : ''
                  }): ${activeTaxRate.gst_percentage}% (CGST ${activeTaxRate.cgst_percentage}% + SGST ${activeTaxRate.sgst_percentage}% / IGST ${activeTaxRate.igst_percentage}%)`
                : 'INR pricing · Tax classification configured per product'}
            </p>
          </div>

          {/* Weight & Variant Selection (Consistent 50g / 100g Options) */}
          {(() => {
            if (attributeAxes.length > 0 && product.activeVariants.length > 1) {
              return (
                <div className="space-y-3">
                  {attributeAxes.map((axis) => {
                    const activeOptKey = selectedAttributeMap[axis.attributeId];
                    const activeOpt = axis.options.find((o) => o.optionKey === activeOptKey);
                    return (
                      <div key={axis.attributeId} className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                          {axis.name}:{' '}
                          <span className="text-textPrimary">
                            {activeOpt?.label || selectedVariant?.variant_name}
                          </span>
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {axis.options.map((opt) => {
                            const isSel = opt.optionKey === activeOptKey;
                            return (
                              <button
                                key={opt.optionKey}
                                type="button"
                                onClick={() =>
                                  handleSelectAttributeOption(axis.attributeId, opt.optionKey)
                                }
                                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                                  isSel
                                    ? 'border-accent bg-accent text-accentText shadow-sm'
                                    : !opt.hasStock
                                    ? 'border-border bg-surface2 text-textMuted opacity-70'
                                    : 'border-border bg-surface1 text-textPrimary hover:border-borderStrong'
                                }`}
                              >
                                {opt.swatchHex && (
                                  <span
                                    className="h-3.5 w-3.5 rounded-full border border-borderStrong"
                                    style={{ backgroundColor: opt.swatchHex }}
                                  />
                                )}
                                <span>{opt.label}</span>
                                {!opt.hasStock && <span className="text-[10px] text-danger">(Out)</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            if (weightBundle.options.length > 0) {
              const weightOptions = weightBundle.options;
              return (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                    Select Pack Weight:{' '}
                    <span className="text-textPrimary">{activeWeightLabel}</span>
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {weightOptions.map((opt) => {
                      const isSel = selectedWeightOpt?.key === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={isSel}
                          onClick={() => {
                            setSelectedWeightKey(opt.key);
                            if (opt.configured && opt.variant) {
                              handleSelectVariant(opt.variant);
                            } else {
                              setQuantity(1);
                            }
                          }}
                          className={`inline-flex items-center gap-2 rounded-xl border px-5 py-2.5 text-xs font-bold transition-all ${
                            isSel
                              ? 'border-accent bg-accent text-accentText shadow-sm'
                              : 'border-borderStrong bg-surface1 text-textPrimary hover:border-accent hover:bg-surface2'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {opt.configured && !opt.inStock && (
                            <span className={`text-[10px] font-semibold ${isSel ? 'text-[#FFF8EC]/90' : 'text-danger'}`}>
                              (Out of stock)
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }
            return null;
          })()}

          {/* Quantity & Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <QuantitySelector
              value={quantity}
              min={1}
              max={Math.max(1, variantStock)}
              disabled={!isAvailable}
              onChange={setQuantity}
            />

            <Button
              size="lg"
              disabled={!isAvailable}
              onClick={() => handleAddToCart(false)}
              className="flex-1 min-w-[160px]"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag className="h-4 w-4" /> Add to Cart
              </span>
            </Button>

            <Button
              size="lg"
              variant="secondary"
              disabled={!isAvailable}
              onClick={() => handleAddToCart(true)}
            >
              Buy Now
            </Button>

            <Button
              size="lg"
              variant={wishlisted ? 'primary' : 'secondary'}
              onClick={() => toggleWishlist(product.id, selectedVariant?.id || null)}
              aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            >
              <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} />
            </Button>
          </div>

          {/* All-India Pincode Serviceability, Delivery Date & COD Checker */}
          <PincodeChecker orderSubtotal={isSelectedWeightConfigured ? price * quantity : null} />
        </div>
      </div>

      {/* Description, Spice & Batch Info, Specifications */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 rounded-2xl border border-border bg-surface1 p-6 lg:col-span-7">
          <div>
            <h2 className="font-display text-lg font-bold text-textPrimary">Product Overview</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-textSecondary">
              {product.description || product.summary || 'No extended description provided.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface2/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-textMuted">Ingredients</p>
              <p className="mt-1 text-xs leading-relaxed text-textPrimary">
                {product.ingredients || 'Configurable in Admin Panel (not publicly invented).'}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface2/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-textMuted">Allergen &amp; Dietary Info</p>
              <p className="mt-1 text-xs leading-relaxed text-textPrimary">
                {product.is_veg !== false ? '100% Vegetarian · ' : ''}
                {product.allergen_info || 'Allergen notes configurable in Admin Panel.'}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface2/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-textMuted">Storage Instructions</p>
              <p className="mt-1 text-xs leading-relaxed text-textPrimary">
                {product.storage_instructions || 'Store in a cool, dry place away from direct sunlight.'}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface2/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-textMuted">Active Batch &amp; Freshness (FEFO)</p>
              {earliestBatch ? (
                <div className="mt-1 space-y-0.5 text-xs text-textPrimary">
                  <p className="font-mono font-semibold">Batch: {earliestBatch.batch_number}</p>
                  {earliestBatch.manufacturing_date && (
                    <p className="text-textSecondary">MFG: {formatDate(earliestBatch.manufacturing_date)}</p>
                  )}
                  <p className="font-medium text-success">Best Before: {formatDate(earliestBatch.expiry_date)}</p>
                </div>
              ) : (
                <p className="mt-1 text-xs text-textMuted">
                  {isAvailable ? 'Batch details tracked in warehouse.' : 'No active non-expired batch available.'}
                </p>
              )}
            </div>
          </div>

          {product.nutritional_info && Object.keys(product.nutritional_info).length > 0 && (
            <div className="border-t border-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-textMuted">
                Nutritional Information
              </h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(product.nutritional_info).map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-border bg-surface2 px-3 py-2 text-xs">
                    <span className="block text-[10px] text-textMuted">{k}</span>
                    <span className="font-semibold text-textPrimary">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface1 p-6 lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-textPrimary">Specifications</h2>
          <dl className="mt-3 divide-y divide-border text-xs">
            <div className="flex justify-between py-2">
              <dt className="text-textMuted">Category</dt>
              <dd className="font-medium text-textPrimary">{product.categories?.name || '—'}</dd>
            </div>
            {product.subcategory && (
              <div className="flex justify-between py-2">
                <dt className="text-textMuted">Subcategory</dt>
                <dd className="font-medium text-textPrimary">{product.subcategory.name}</dd>
              </div>
            )}
            <div className="flex justify-between py-2">
              <dt className="text-textMuted">SKU</dt>
              <dd className="font-mono text-textPrimary">{selectedVariant?.sku || product.sku || '—'}</dd>
            </div>
            {(selectedVariant?.weight_grams != null || product.weight_grams != null) && (
              <div className="flex justify-between py-2">
                <dt className="text-textMuted">Pack Weight</dt>
                <dd className="font-medium text-textPrimary">{activeWeightLabel}</dd>
              </div>
            )}
            {(selectedVariant?.variant_attribute_values || []).map((vav) => (
              <div key={vav.id} className="flex justify-between py-2">
                <dt className="text-textMuted">{vav.attributes?.name}</dt>
                <dd className="font-medium text-textPrimary">
                  {vav.attribute_options?.label || vav.custom_value}
                </dd>
              </div>
            ))}
            {mergedSpecs.map((spec) => (
              <div key={spec.key} className="flex justify-between gap-4 py-2">
                <dt className="text-textMuted">{spec.key}</dt>
                <dd className="text-right font-medium text-textPrimary">{spec.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* Ratings & Reviews */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-surface1 p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-textPrimary">
              Customer Reviews ({approvedReviews.length})
            </h2>
            {product.reviewCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-textPrimary">
                <Star className="h-4 w-4 fill-gold text-gold" /> {product.averageRating} / 5
              </span>
            )}
          </div>

          {approvedReviews.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No reviews yet"
                description="Be the first verified customer to review this product."
              />
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {approvedReviews.map((rev) => (
                <li key={rev.id} className="py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded bg-surface2 px-2 py-0.5 text-xs font-bold text-gold">
                        {rev.rating} <Star className="h-3 w-3 fill-gold" />
                      </span>
                      <span className="text-sm font-semibold text-textPrimary">
                        {rev.title || rev.profiles?.full_name || rev.reviewer_name || 'Customer Review'}
                      </span>
                      {rev.is_verified_purchase && (
                        <Badge tone="success">
                          <CheckCircle2 className="h-3 w-3" /> Verified Purchase
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-textMuted">{formatDate(rev.created_at)}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-textSecondary">{rev.comment}</p>
                  <p className="mt-1 text-[11px] text-textMuted">
                    By {rev.profiles?.full_name || rev.reviewer_name || 'Verified Customer'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface1 p-6 lg:col-span-5">
          <h3 className="font-display text-base font-bold text-textPrimary">Write a Review</h3>
          {!user ? (
            <div className="mt-4 space-y-3 text-xs text-textSecondary">
              <p>Sign in to submit or update your review for this product.</p>
              <Link to="/login">
                <Button size="sm" variant="secondary">
                  Sign In to Review
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmitReview} className="mt-4 space-y-4">
              <div>
                <label className="text-xs font-semibold uppercase tracking-wide text-textSecondary">
                  Rating
                </label>
                <div className="mt-1.5 flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      aria-label={`${star} stars`}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        reviewRating >= star
                          ? 'border-gold bg-gold/15 text-gold'
                          : 'border-border bg-surface2 text-textMuted'
                      }`}
                    >
                      {star}★
                    </button>
                  ))}
                </div>
              </div>
              <Input
                id="rev-title"
                label="Headline (optional)"
                value={reviewTitle}
                onChange={(e) => setReviewTitle(e.target.value)}
              />
              <Textarea
                id="rev-comment"
                label="Your Review"
                required
                rows={3}
                placeholder="Share build quality, sizing, or delivery impressions..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
              />
              <Button type="submit" size="sm" loading={submittingReview}>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" /> Submit Review
                </span>
              </Button>
            </form>
          )}
        </div>
      </section>

      {/* Related Products */}
      {product.relatedProducts?.length > 0 && (
        <section>
          <h2 className="mb-5 font-display text-xl font-bold text-textPrimary">Related Products</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {product.relatedProducts.map((rel) => (
              <ProductCard key={rel.id} product={rel} />
            ))}
          </div>
        </section>
      )}

      {/* Image Zoom Lightbox */}
      <Modal
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={product.title}
        maxWidth="max-w-3xl"
      >
        <div className="flex items-center justify-center bg-surface2 rounded-xl p-4">
          <img
            src={activeImageUrl || product.primaryImage}
            alt={product.title}
            className="max-h-[70vh] w-auto object-contain"
          />
        </div>
      </Modal>
    </div>
  );
}
