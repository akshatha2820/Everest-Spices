import { describe, expect, it } from 'vitest';
import {
  buildBatchHealthBreakdown,
  buildOrderBreakdown,
  buildDailySalesSeries,
  buildTopProductsSeries,
} from '../analytics';

describe('analytics aggregation helpers', () => {
  it('builds continuous daily sales series excluding cancelled orders', () => {
    const ref = new Date('2026-12-30T12:00:00Z');
    const orders = [
      { status: 'confirmed', payment_status: 'paid', grand_total: 450, placed_at: '2026-12-29T10:00:00Z' },
      { status: 'pending', payment_status: 'pending', grand_total: 300, placed_at: '2026-12-29T14:00:00Z' },
      { status: 'cancelled', payment_status: 'pending', grand_total: 999, placed_at: '2026-12-30T09:00:00Z' },
      { status: 'delivered', payment_status: 'paid', grand_total: 600, placed_at: '2026-12-30T11:00:00Z' },
    ];

    const series = buildDailySalesSeries(orders, { days: 3, referenceDate: ref });
    expect(series).toHaveLength(3);
    expect(series[0]).toMatchObject({ date: '2026-12-28', paidRevenue: 0, totalOrders: 0 });
    expect(series[1]).toMatchObject({
      date: '2026-12-29',
      paidRevenue: 450,
      grossRevenue: 750,
      paidOrders: 1,
      totalOrders: 2,
    });
    expect(series[2]).toMatchObject({
      date: '2026-12-30',
      paidRevenue: 600,
      paidOrders: 1,
      totalOrders: 1,
    });
  });

  it('categorizes order statuses and payment methods for donut charts', () => {
    const orders = [
      { status: 'delivered', payment_method: 'razorpay' },
      { status: 'pending', payment_method: 'cod' },
      { status: 'pending', payment_method: 'cod' },
    ];

    const statuses = buildOrderBreakdown(orders, 'status');
    expect(statuses[0]).toMatchObject({ key: 'pending', value: 2 });

    const methods = buildOrderBreakdown(orders, 'payment_method');
    expect(methods[0]).toMatchObject({ key: 'cod', label: 'Cash on Delivery', value: 2 });
  });

  it('splits inventory batches into healthy, expiring, expired, and depleted buckets', () => {
    const ref = new Date('2026-12-30T00:00:00Z');
    const batches = [
      { quantity_on_hand: 20, status: 'active', expiry_date: '2027-06-01' },
      { quantity_on_hand: 15, status: 'active', expiry_date: '2027-01-15' },
      { quantity_on_hand: 5, status: 'active', expiry_date: '2026-12-20' },
      { quantity_on_hand: 0, status: 'depleted', expiry_date: '2027-05-01' },
    ];

    const health = buildBatchHealthBreakdown(batches, ref);
    expect(health.map((h) => [h.key, h.value])).toEqual([
      ['healthy', 1],
      ['expiring', 1],
      ['expired', 1],
      ['depleted', 1],
    ]);
  });

  it('ranks top selling products by revenue and units sold', () => {
    const items = [
      { product_id: 'p1', product_title_snapshot: 'Everest Chilli', quantity: 2, line_total: 90 },
      { product_id: 'p1', product_title_snapshot: 'Everest Chilli', quantity: 3, line_total: 135 },
      { product_id: 'p2', product_title_snapshot: 'Everest Saffron', quantity: 1, line_total: 325 },
    ];

    const top = buildTopProductsSeries(items, 5);
    expect(top[0]).toMatchObject({ key: 'p2', revenue: 325, units: 1 });
    expect(top[1]).toMatchObject({ key: 'p1', revenue: 225, units: 5 });
  });
});
