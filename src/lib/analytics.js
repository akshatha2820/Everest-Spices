/**
 * Pure analytics aggregation utilities for Admin & Staff visualization charts.
 */

const ORDER_STATUS_COLORS = {
  pending: '#EFAF25',
  confirmed: '#C58A43',
  processing: '#B85A20',
  shipped: '#3B82F6',
  delivered: '#71833B',
  cancelled: '#E51B23',
  returned: '#9333EA',
};

const PAYMENT_METHOD_COLORS = {
  razorpay: '#3B82F6',
  cod: '#EFAF25',
  other: '#C58A43',
};

const BATCH_STATUS_COLORS = {
  healthy: '#71833B',
  expiring: '#EFAF25',
  expired: '#E51B23',
  depleted: '#8B735B',
};

function toDayKey(dateInput) {
  if (!dateInput) return '';
  if (typeof dateInput === 'string') return dateInput.slice(0, 10);
  return new Date(dateInput).toISOString().slice(0, 10);
}

function formatShortDay(dayKey) {
  if (!dayKey) return '';
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  const dt = new Date(`${dayKey}T00:00:00Z`);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

/**
 * Builds a continuous chronological daily revenue & order series for the last `days` days.
 * When `days` is null/0, aggregates all unique dates sorted chronologically.
 */
export function buildDailySalesSeries(
  orders = [],
  { days = 14, referenceDate = new Date() } = {}
) {
  const bucket = new Map();

  if (days && days > 0) {
    const end = new Date(referenceDate);
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(end.getTime() - i * 86400000);
      const key = toDayKey(d);
      bucket.set(key, {
        date: key,
        label: formatShortDay(key),
        paidRevenue: 0,
        grossRevenue: 0,
        paidOrders: 0,
        totalOrders: 0,
      });
    }
  }

  for (const ord of orders || []) {
    if (ord.status === 'cancelled') continue;
    const key = toDayKey(ord.placed_at || ord.created_at);
    if (!key) continue;

    if (!bucket.has(key)) {
      if (days && days > 0) continue;
      bucket.set(key, {
        date: key,
        label: formatShortDay(key),
        paidRevenue: 0,
        grossRevenue: 0,
        paidOrders: 0,
        totalOrders: 0,
      });
    }

    const row = bucket.get(key);
    const amount = Number(ord.grand_total || 0);
    row.totalOrders += 1;
    row.grossRevenue += amount;
    if (ord.payment_status === 'paid') {
      row.paidOrders += 1;
      row.paidRevenue += amount;
    }
  }

  return Array.from(bucket.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Groups records by a field (such as order.status or payment_method) into donut segments.
 */
export function buildOrderBreakdown(orders = [], field = 'status') {
  const counts = new Map();
  for (const ord of orders || []) {
    const raw = String(ord?.[field] || 'unknown').toLowerCase();
    counts.set(raw, (counts.get(raw) || 0) + 1);
  }

  const palette = field === 'payment_method' ? PAYMENT_METHOD_COLORS : ORDER_STATUS_COLORS;
  return Array.from(counts.entries())
    .map(([key, count]) => ({
      key,
      label:
        key === 'cod'
          ? 'Cash on Delivery'
          : key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      value: count,
      color: palette[key] || '#C58A43',
    }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Categorizes inventory batches into shelf-life health buckets for FEFO monitoring.
 */
export function buildBatchHealthBreakdown(batches = [], referenceDate = new Date()) {
  const today = toDayKey(referenceDate);
  const in60Days = toDayKey(new Date(new Date(`${today}T00:00:00Z`).getTime() + 60 * 86400000));

  const counts = {
    healthy: 0,
    expiring: 0,
    expired: 0,
    depleted: 0,
  };

  for (const b of batches || []) {
    const qty = Number(b.quantity_on_hand || 0);
    if (qty <= 0 || b.status === 'depleted') {
      counts.depleted += 1;
    } else if (String(b.expiry_date || '') <= today || b.status === 'expired') {
      counts.expired += 1;
    } else if (String(b.expiry_date || '') <= in60Days) {
      counts.expiring += 1;
    } else {
      counts.healthy += 1;
    }
  }

  return [
    { key: 'healthy', label: 'Healthy (>60d)', value: counts.healthy, color: BATCH_STATUS_COLORS.healthy },
    { key: 'expiring', label: 'Expiring ≤60d', value: counts.expiring, color: BATCH_STATUS_COLORS.expiring },
    { key: 'expired', label: 'Expired', value: counts.expired, color: BATCH_STATUS_COLORS.expired },
    { key: 'depleted', label: 'Depleted', value: counts.depleted, color: BATCH_STATUS_COLORS.depleted },
  ].filter((d) => d.value > 0);
}

/**
 * Aggregates order_items into ranked product bars.
 */
export function buildTopProductsSeries(orderItems = [], limit = 6) {
  const map = new Map();
  for (const it of orderItems || []) {
    const key = it.product_id || it.product_title_snapshot || 'spice';
    const cur = map.get(key) || {
      key,
      label: it.product_title_snapshot || 'Spice Product',
      units: 0,
      revenue: 0,
    };
    cur.units += Number(it.quantity || 0);
    cur.revenue += Number(it.line_total || 0);
    map.set(key, cur);
  }

  return Array.from(map.values())
    .sort((a, b) => b.revenue - a.revenue || b.units - a.units)
    .slice(0, limit);
}

/**
 * Extracts lowest-stock and healthiest inventory balances for bar visualization.
 */
export function buildStockLevelBars(balances = [], limit = 8) {
  return (balances || [])
    .map((b, idx) => {
      const available = Math.max(
        0,
        Number(b.quantity_on_hand || 0) - Number(b.reserved_quantity || 0)
      );
      const threshold = Number(b.low_stock_threshold ?? 5);
      const title = b.product_variants?.products?.title || 'Variant';
      const variant = b.product_variants?.variant_name || b.product_variants?.sku || '';
      return {
        key: b.id || b.product_variants?.sku || `bal-${idx}`,
        label: variant ? `${title} (${variant})` : title,
        value: available,
        threshold,
        tone: available <= 0 ? 'danger' : available <= threshold ? 'warning' : 'success',
      };
    })
    .sort((a, b) => a.value - b.value)
    .slice(0, limit);
}
