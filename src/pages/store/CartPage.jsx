import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ShoppingCart, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useCart } from '../../hooks/useCart';
import { formatINR } from '../../lib/formatters';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { PincodeChecker } from '../../components/store/PincodeChecker';
import { QuantitySelector } from '../../components/ui/QuantitySelector';
import { EmptyState, LoadingSkeleton } from '../../components/ui/StateViews';

export function CartPage() {
  const { user } = useAuth();
  const { items, loading, summary, updateQuantity, removeItem, clearCart } = useCart();
  const navigate = useNavigate();

  const estimatedTotal = Math.max(0, summary.subtotal);

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-textPrimary">Shopping Cart</h1>
          <p className="mt-1 text-xs text-textMuted">{summary.itemCount} item(s) in your bag</p>
        </div>
        {user && items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearCart}>
            Clear Cart
          </Button>
        )}
      </div>

      {!user ? (
        <div className="rounded-2xl border border-border bg-surface1 p-8 text-center">
          <EmptyState
            icon={ShoppingCart}
            title="Sign in to view your cart"
            description="Customer login is required to add spices to your cart and proceed to checkout."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Link to="/login">
                  <Button size="sm">Log In</Button>
                </Link>
                <Link to="/register">
                  <Button size="sm" variant="secondary">Create Account</Button>
                </Link>
              </div>
            }
          />
        </div>
      ) : loading ? (
        <LoadingSkeleton rows={4} />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface1">
          <EmptyState
            icon={ShoppingCart}
            title="Your cart is empty"
            description="Browse our Indian spices and masalas and add 50g or 100g packs to your cart."
            action={
              <Link to="/shop">
                <Button size="sm">Continue Shopping</Button>
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Items List */}
          <div className="space-y-4 lg:col-span-8">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-4 rounded-xl border border-border bg-surface1 p-4 sm:flex-row sm:items-center"
              >
                <Link
                  to={`/product/${item.product?.slug}`}
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-surface2"
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.product?.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-textMuted">
                      No IMG
                    </div>
                  )}
                </Link>

                <div className="min-w-0 flex-1">
                  <Link
                    to={`/product/${item.product?.slug}`}
                    className="block truncate text-sm font-semibold text-textPrimary hover:text-accent"
                  >
                    {item.product?.title}
                  </Link>
                  {item.variant && (
                    <p className="mt-0.5 text-xs text-textSecondary">
                      Pack Weight: <strong>{item.variant.weight_label || item.variant.variant_name}</strong>{' '}
                      <span className="font-mono text-textMuted">({item.variant.sku})</span>
                    </p>
                  )}
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="font-semibold tabular-nums text-textPrimary">
                      {formatINR(item.unitPrice)}
                    </span>
                    {item.unitMrp > item.unitPrice && (
                      <span className="text-xs text-textMuted line-through tabular-nums">
                        {formatINR(item.unitMrp)}
                      </span>
                    )}
                    {!item.isAvailable ? (
                      <Badge tone="danger">Unavailable</Badge>
                    ) : item.quantity > item.availableStock ? (
                      <Badge tone="warning">Only {item.availableStock} left</Badge>
                    ) : (
                      <Badge tone="success">In Stock</Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                  <QuantitySelector
                    size="sm"
                    value={item.quantity}
                    min={1}
                    max={Math.max(1, item.availableStock)}
                    disabled={!item.isAvailable}
                    onChange={(nextQty) => updateQuantity(item.id, nextQty)}
                  />

                  <div className="flex items-center gap-3">
                    <span className="font-display text-sm font-bold tabular-nums text-textPrimary">
                      {formatINR(item.lineTotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label="Remove item"
                      className="rounded p-1 text-textMuted hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Order Summary */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-border bg-surface1 p-5 space-y-4">
              <h2 className="font-display text-lg font-bold text-textPrimary">Order Summary</h2>

              <div className="space-y-2 text-sm tabular-nums">
                <div className="flex justify-between text-textSecondary">
                  <span>Subtotal</span>
                  <span>{formatINR(summary.subtotal)}</span>
                </div>
                {summary.productSavings > 0 && (
                  <div className="flex justify-between text-success">
                    <span>MRP Savings</span>
                    <span>-{formatINR(summary.productSavings)}</span>
                  </div>
                )}
                <div className="flex justify-between text-textSecondary">
                  <span>Included GST (Est.)</span>
                  <span>{formatINR(summary.estimatedTax)}</span>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-textPrimary">
                  <span>Estimated Total</span>
                  <span>{formatINR(estimatedTotal)}</span>
                </div>
              </div>

              <p className="text-[11px] text-textMuted">
                Final item prices, non-expired batch stock, GST, and shipping charges are verified on
                the server at checkout.
              </p>

              <PincodeChecker orderSubtotal={summary.subtotal} compact />

              <Button
                size="lg"
                className="w-full"
                disabled={summary.hasUnavailableItems || summary.subtotal <= 0}
                onClick={() => navigate('/checkout')}
              >
                <span className="inline-flex items-center gap-2">
                  Proceed to Checkout <ArrowRight className="h-4 w-4" />
                </span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
