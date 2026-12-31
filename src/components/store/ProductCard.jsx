import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Star } from 'lucide-react';
import { calculateDiscountPercent } from '../../lib/formatters';
import { useCart } from '../../hooks/useCart';
import { useWishlist } from '../../hooks/useWishlist';
import {
  getVariantAvailableStock,
  resolveWeightVariantOptions,
} from '../../features/store/storeService';

function formatCardPrice(amount) {
  const num = Number(amount || 0);
  const isWhole = Math.abs(num - Math.round(num)) < 0.005;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ProductCard({ product, darkSurface = false }) {
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();

  const variants = product.activeVariants || [];
  const { options: weightOptions } = useMemo(() => resolveWeightVariantOptions(product), [product]);
  const initialOption = useMemo(
    () =>
      weightOptions.find((o) => o.variant?.id === product.defaultVariant?.id) ||
      weightOptions.find((o) => o.configured) ||
      weightOptions[0] ||
      null,
    [weightOptions, product.defaultVariant]
  );
  const [selectedOptionKey, setSelectedOptionKey] = useState(initialOption?.key || '');

  useEffect(() => {
    setSelectedOptionKey(initialOption?.key || '');
  }, [product.id, initialOption?.key]);

  const activeOption =
    weightOptions.find((o) => o.key === selectedOptionKey) || initialOption || null;
  const activeVariant = activeOption?.variant || product.defaultVariant || variants[0] || null;
  const isVariantConfigured = activeOption ? activeOption.configured : Boolean(activeVariant);
  const mrp = Number(activeVariant?.mrp ?? product.mrp ?? 0);
  const price = Number(activeVariant?.selling_price ?? product.selling_price ?? 0);
  const discountPct = isVariantConfigured ? calculateDiscountPercent(mrp, price) : 0;
  const wishlisted = isWishlisted(product.id);
  const weightLabel =
    activeOption?.label ||
    activeVariant?.weight_label ||
    activeVariant?.variant_name ||
    (product.weight_grams ? `${product.weight_grams} g` : 'Standard Pack');
  const variantStock = !isVariantConfigured
    ? 0
    : activeVariant
    ? getVariantAvailableStock(activeVariant)
    : product.inStock
    ? 50
    : 0;
  const variantInStock = isVariantConfigured && variantStock > 0;

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await addItem({
      productId: product.id,
      variantId: activeVariant?.id || null,
      quantity: 1,
      maxStock: variantStock,
      productTitle: product.title,
      productSlug: product.slug,
      weightLabel,
      unitPrice: price,
      productImage: product.primaryImage,
    });
  };

  return (
    <article
      className={`group flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 ${
        darkSurface
          ? 'rounded-xl bg-transparent text-[#FFF8EC]'
          : 'rounded-xl border border-border bg-surface1 text-textPrimary shadow-sm hover:border-borderStrong hover:shadow-md'
      }`}
    >
      <Link
        to={`/product/${product.slug}`}
        className={`relative block overflow-hidden ${
          darkSurface
            ? 'aspect-[16/10] rounded-lg border border-[#C58A43]/25 bg-[#2A0803] shadow-lg group-hover:border-[#EFAF25]/60'
            : 'aspect-[16/11] bg-[#2E0B04]'
        }`}
      >
        {product.primaryImage ? (
          <img
            src={product.primaryImage}
            alt={product.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs font-medium text-[#F9E6C5]/70">
            Pack Preview
          </div>
        )}

        {/* Discount & Stock Badges */}
        <div className="absolute right-2 top-2 flex flex-wrap gap-1">
          {discountPct > 0 && (
            <span className="rounded bg-[#3F6A16] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#FFF8EC] shadow">
              {discountPct}% OFF
            </span>
          )}
          {!variantInStock && (
            <span className="rounded bg-[#C8141B] px-2 py-0.5 text-[10px] font-bold text-[#FFF8EC] shadow">
              Out of Stock
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product.id, activeVariant?.id || null);
          }}
          aria-label={wishlisted ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
          className={`absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
            wishlisted
              ? 'border-[#C8141B] bg-[#C8141B] text-[#FFF8EC] opacity-100'
              : 'border-[#FFF8EC]/35 bg-[#351006]/80 text-[#FFF8EC] opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 hover:border-[#EFAF25] hover:text-[#EFAF25]'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${wishlisted ? 'fill-current' : ''}`} />
        </button>
      </Link>

      <div className={`flex flex-1 flex-col ${darkSurface ? 'px-0.5 pt-2.5 pb-1' : 'p-3'}`}>
        <div className="flex items-start justify-between gap-2">
          <Link
            to={`/product/${product.slug}`}
            className={`line-clamp-1 font-semibold transition-colors ${
              darkSurface
                ? 'text-[13px] text-[#FFF8EC] hover:text-[#EFAF25]'
                : 'text-sm text-textPrimary hover:text-accent'
            }`}
          >
            {product.title}
          </Link>
          {product.reviewCount > 0 && !darkSurface && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-warning tabular-nums">
              <Star className="h-3 w-3 fill-[#EFAF25] text-[#EFAF25]" aria-hidden="true" />
              {product.averageRating}
            </span>
          )}
        </div>

        {/* 50g / 100g & Pack Variant Pills */}
        {weightOptions.length > 0 ? (
          <div
            className={darkSurface ? 'mt-0.5 flex flex-wrap items-center gap-1.5' : 'mt-2 flex flex-wrap gap-1.5'}
            role="group"
            aria-label={`Pack sizes for ${product.title}`}
          >
            {weightOptions.map((opt) => {
              const isSelected = activeOption?.key === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={isSelected}
                  title={
                    opt.configured
                      ? `${opt.label}${opt.inStock ? '' : ' (Out of stock)'}`
                      : `${opt.label} pack`
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedOptionKey(opt.key);
                  }}
                  className={
                    darkSurface
                      ? `rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                          isSelected
                            ? 'bg-[#FFF8EC]/15 font-semibold text-[#FFF8EC]'
                            : 'text-[#F9E6C5]/75 hover:text-[#FFF8EC]'
                        }`
                      : `rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          isSelected
                            ? 'border-accent bg-accent text-accentText shadow-sm'
                            : 'border-borderStrong bg-surface2 text-textPrimary hover:border-accent hover:bg-surface3'
                        }`
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : (
          <p className={`mt-1 text-xs ${darkSurface ? 'text-[#F9E6C5]/75' : 'text-textMuted'}`}>
            {weightLabel}
          </p>
        )}

        <div className={`mt-auto flex items-center justify-between gap-2 ${darkSurface ? 'pt-2' : 'pt-3'}`}>
          {isVariantConfigured ? (
            <div className="flex min-w-0 items-baseline gap-1.5 tabular-nums">
              <span
                className={`font-bold ${
                  darkSurface ? 'text-[17px] text-[#EFAF25]' : 'text-base text-warning'
                }`}
              >
                {formatCardPrice(price)}
              </span>
              {discountPct > 0 && (
                <span
                  className={`text-xs line-through ${
                    darkSurface ? 'text-[#F9E6C5]/75' : 'text-textMuted'
                  }`}
                >
                  {formatCardPrice(mrp)}
                </span>
              )}
            </div>
          ) : (
            <span className={`text-[11px] font-medium ${darkSurface ? 'text-[#F9E6C5]/85' : 'text-textMuted'}`}>
              Price pending in Admin
            </span>
          )}

          <button
            type="button"
            disabled={!variantInStock}
            onClick={handleQuickAdd}
            className="inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[#C8141B] px-3 text-[11px] font-semibold text-[#FFF8EC] shadow-sm transition-colors hover:bg-[#A81016] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {!isVariantConfigured ? 'Not Configured' : variantInStock ? 'Add to Cart' : 'Sold Out'}
          </button>
        </div>
      </div>
    </article>
  );
}
