import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { env } from '../config/env';
import { getVariantAvailableStock } from '../features/store/storeService';
import { resolveEffectiveTaxRate } from '../lib/gst';
import { getErrorMessage, supabase } from '../lib/supabase';
import { useAuth } from './useAuth';
import { useToast } from './useToast';

const CartContext = createContext(null);
const LEGACY_GUEST_CART_KEY = 'everest_guest_cart_v1';
const PENDING_CART_INTENT_KEY = 'everest_pending_cart_v1';

function readPendingCartIntent() {
  try {
    const raw = sessionStorage.getItem(PENDING_CART_INTENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePendingCartIntent(intent) {
  try {
    if (!intent) {
      sessionStorage.removeItem(PENDING_CART_INTENT_KEY);
    } else {
      sessionStorage.setItem(PENDING_CART_INTENT_KEY, JSON.stringify(intent));
    }
  } catch {
    // Ignore storage errors
  }
}

export function CartProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [cartId, setCartId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pendingCartAction, setPendingCartAction] = useState(() => readPendingCartIntent());

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_GUEST_CART_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const ensureAuthCart = useCallback(async (userId) => {
    const { data: existing, error: selErr } = await supabase
      .from('carts')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    if (selErr) throw selErr;
    if (existing) return existing.id;

    const { data: created, error: insErr } = await supabase
      .from('carts')
      .insert({ user_id: userId })
      .select('id')
      .single();
    if (insErr) throw insErr;
    return created.id;
  }, []);

  const loadCart = useCallback(async () => {
    if (!user || !supabase || !env.isConfigured) {
      setCartId(null);
      setItems([]);
      return;
    }

    setLoading(true);
    try {
      const cId = await ensureAuthCart(user.id);
      setCartId(cId);

      const { data: rows, error } = await supabase
        .from('cart_items')
        .select(
          `
          id, product_id, variant_id, quantity,
          product:products(
            id, title, slug, sku, mrp, selling_price, status, moderation_status, is_archived, tax_category_id,
            brands(name),
            tax_categories(hsn_sac_code, tax_rates(gst_percentage, is_active, effective_from, effective_to)),
            product_images(variant_id, public_url, is_primary, sort_order),
            product_variants(
              id, sku, variant_name, weight_label, weight_grams, mrp, selling_price, is_active, is_archived,
              inventory_balances(quantity_on_hand, reserved_quantity),
              inventory_batches(id, batch_number, expiry_date, quantity_on_hand, reserved_quantity, status)
            )
          ),
          variant:product_variants(
            id, sku, variant_name, weight_label, weight_grams, mrp, selling_price, is_active, is_archived,
            inventory_balances(quantity_on_hand, reserved_quantity),
            inventory_batches(id, batch_number, expiry_date, quantity_on_hand, reserved_quantity, status)
          )
        `
        )
        .eq('cart_id', cId)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setItems(rows || []);
    } catch (err) {
      toast.error('Unable to load cart', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user, ensureAuthCart, toast]);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  const enrichedItems = useMemo(() => {
    return items.map((item) => {
      const p = item.product;
      const v = item.variant;
      const images = [...(p?.product_images || [])].sort((a, b) => {
        if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
        return (a.sort_order ?? 0) - (b.sort_order ?? 0);
      });
      const image =
        images.find((img) => item.variant_id && img.variant_id === item.variant_id)?.public_url ||
        images[0]?.public_url ||
        null;

      const unitMrp = Number(v?.mrp ?? p?.mrp ?? 0);
      const unitPrice = Number(v?.selling_price ?? p?.selling_price ?? 0);

      let availableStock = 0;
      if (v) {
        availableStock = getVariantAvailableStock(v);
      } else if ((p?.product_variants || []).length === 0) {
        availableStock = 50;
      }

      const activeGstRate = resolveEffectiveTaxRate(p?.tax_categories);
      const isSellable =
        Boolean(p) &&
        p.status === 'active' &&
        !p.is_archived &&
        (!v || (v.is_active && !v.is_archived)) &&
        availableStock > 0;

      return {
        ...item,
        image,
        unitMrp,
        unitPrice,
        lineMrp: unitMrp * item.quantity,
        lineSubtotal: unitPrice * item.quantity,
        lineTotal: unitPrice * item.quantity,
        availableStock,
        gstRate: activeGstRate,
        isSellable,
        isAvailable: isSellable,
      };
    });
  }, [items]);

  const summary = useMemo(() => {
    const itemCount = enrichedItems.reduce((acc, i) => acc + i.quantity, 0);
    const mrpTotal = enrichedItems.reduce((acc, i) => acc + i.lineMrp, 0);
    const subtotal = enrichedItems.reduce((acc, i) => acc + i.lineSubtotal, 0);
    const productSavings = Math.max(0, mrpTotal - subtotal);
    const estimatedTax = Number(
      enrichedItems
        .reduce((acc, i) => {
          const rate = Number(i.gstRate || 0);
          if (rate <= 0) return acc;
          return acc + (i.lineSubtotal * rate) / (100 + rate);
        }, 0)
        .toFixed(2)
    );
    const hasUnavailableItems = enrichedItems.some(
      (i) => !i.isSellable || i.quantity > i.availableStock
    );
    return {
      itemCount,
      mrpTotal,
      subtotal,
      productSavings,
      estimatedTax,
      hasUnavailableItems,
    };
  }, [enrichedItems]);

  const persistPendingIntent = useCallback((intent) => {
    writePendingCartIntent(intent);
    setPendingCartAction(intent);
  }, []);

  const clearPendingCartAction = useCallback(() => {
    persistPendingIntent(null);
  }, [persistPendingIntent]);

  const insertAuthenticatedCartItem = useCallback(
    async ({ productId, variantId = null, quantity = 1, maxStock = 50 }) => {
      const qty = Math.max(1, Math.min(50, Number(quantity || 1)));
      if (maxStock <= 0) {
        toast.warning('Unavailable', 'No non-expired stock is currently available for this pack.');
        return false;
      }

      if (!supabase || !env.isConfigured || !user) {
        toast.error('Authentication required', 'Please sign in to add items to your cart.');
        return false;
      }

      try {
        const cId = cartId || (await ensureAuthCart(user.id));
        let query = supabase
          .from('cart_items')
          .select('id, quantity')
          .eq('cart_id', cId)
          .eq('product_id', productId);
        query = variantId ? query.eq('variant_id', variantId) : query.is('variant_id', null);

        const { data: existing } = await query.maybeSingle();
        if (existing) {
          const nextQty = Math.min(maxStock, Math.min(50, existing.quantity + qty));
          const { error } = await supabase
            .from('cart_items')
            .update({ quantity: nextQty })
            .eq('id', existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('cart_items').insert({
            cart_id: cId,
            product_id: productId,
            variant_id: variantId || null,
            quantity: Math.min(maxStock, qty),
          });
          if (error) throw error;
        }
        await loadCart();
        toast.success('Added to cart', 'Your selected spice pack is now in your shopping cart.');
        return true;
      } catch (err) {
        toast.error('Could not add to cart', getErrorMessage(err));
        return false;
      }
    },
    [user, cartId, ensureAuthCart, loadCart, toast]
  );

  const addItem = useCallback(
    async ({
      productId,
      variantId = null,
      quantity = 1,
      maxStock = 50,
      productTitle = '',
      productSlug = '',
      weightLabel = '',
      unitPrice = null,
      productImage = null,
      goToCheckout = false,
    }) => {
      const qty = Math.max(1, Math.min(50, Number(quantity || 1)));
      if (maxStock <= 0) {
        toast.warning('Unavailable', 'No non-expired stock is currently available for this pack.');
        return false;
      }

      // Section 2: Compulsory customer login before adding to cart
      if (!user) {
        const intent = {
          productId,
          variantId: variantId || null,
          quantity: qty,
          maxStock,
          productTitle: productTitle || 'Selected spice',
          productSlug: productSlug || '',
          weightLabel: weightLabel || '',
          unitPrice,
          productImage,
          goToCheckout: Boolean(goToCheckout),
          createdAt: Date.now(),
        };
        persistPendingIntent(intent);
        toast.info(
          'Sign in required',
          'Please log in or create an account to add products to your cart.'
        );
        navigate('/login', {
          state: {
            authReason: 'add_to_cart',
            from: productSlug ? { pathname: `/product/${productSlug}` } : undefined,
          },
        });
        return false;
      }

      return insertAuthenticatedCartItem({ productId, variantId, quantity: qty, maxStock });
    },
    [user, persistPendingIntent, toast, navigate, insertAuthenticatedCartItem]
  );

  const completePendingCartAction = useCallback(async () => {
    if (!user || !pendingCartAction) return { ok: false };
    const { productId, variantId, quantity, maxStock, goToCheckout, productSlug } = pendingCartAction;
    const ok = await insertAuthenticatedCartItem({
      productId,
      variantId,
      quantity,
      maxStock: maxStock || 50,
    });
    if (ok) {
      persistPendingIntent(null);
      return { ok: true, goToCheckout: Boolean(goToCheckout), productSlug };
    }
    return { ok: false };
  }, [user, pendingCartAction, insertAuthenticatedCartItem, persistPendingIntent]);

  const updateQuantity = useCallback(
    async (itemId, nextQuantity) => {
      if (!user || !supabase || !env.isConfigured) {
        toast.error('Sign in required', 'Log in to update your shopping cart.');
        return false;
      }
      const existingItem = enrichedItems.find((i) => i.id === itemId);
      const maxAllowed = existingItem
        ? Math.min(50, Math.max(0, existingItem.availableStock))
        : 50;
      const requestedQty = Math.max(0, Math.min(50, Number(nextQuantity || 0)));
      const qty =
        requestedQty === 0
          ? 0
          : existingItem && requestedQty > existingItem.quantity && maxAllowed > 0
          ? Math.min(requestedQty, maxAllowed)
          : requestedQty;

      try {
        if (qty === 0) {
          const { error } = await supabase.from('cart_items').delete().eq('id', itemId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('cart_items')
            .update({ quantity: qty })
            .eq('id', itemId);
          if (error) throw error;
        }
        await loadCart();
        return true;
      } catch (err) {
        toast.error('Failed to update quantity', getErrorMessage(err));
        return false;
      }
    },
    [user, enrichedItems, loadCart, toast]
  );

  const removeItem = useCallback(
    async (itemId) => {
      const removed = await updateQuantity(itemId, 0);
      if (removed) {
        toast.info('Removed from cart');
      }
    },
    [updateQuantity, toast]
  );

  const clearCart = useCallback(async () => {
    if (!user || !supabase || !env.isConfigured || !cartId) {
      setItems([]);
      return;
    }
    await supabase.from('cart_items').delete().eq('cart_id', cartId);
    setItems([]);
  }, [user, cartId]);

  const value = useMemo(
    () => ({
      items: enrichedItems,
      summary,
      loading,
      pendingCartAction,
      clearPendingCartAction,
      completePendingCartAction,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      refreshCart: loadCart,
    }),
    [
      enrichedItems,
      summary,
      loading,
      pendingCartAction,
      clearPendingCartAction,
      completePendingCartAction,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      loadCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
