import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, Layers, PackageCheck, TrendingUp } from 'lucide-react';
import { supabase, getErrorMessage } from '../lib/supabase';
import {
  buildBatchHealthBreakdown,
  buildDailySalesSeries,
  buildOrderBreakdown,
  buildStockLevelBars,
  buildTopProductsSeries,
} from '../lib/analytics';
import { formatDate, formatINR } from '../lib/formatters';
import { env } from '../config/env';
import { PageHeader } from '../layouts/PageHeader';
import { Card, MetricCard } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { AreaLineChart, DonutChart, HorizontalBarChart } from '../components/ui/Charts';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/ui/StateViews';

const WINDOW_OPTIONS = [
  { id: '7', label: '7 Days', days: 7 },
  { id: '14', label: '14 Days', days: 14 },
  { id: '30', label: '30 Days', days: 30 },
  { id: 'all', label: 'All Time', days: 0 },
];

export function ReportsAnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [orders, setOrders] = useState([]);
  const [orderItems, setOrderItems] = useState([]);
  const [inventorySummary, setInventorySummary] = useState([]);
  const [expiryReport, setExpiryReport] = useState([]);
  const [windowKey, setWindowKey] = useState('14');
  const [metricMode, setMetricMode] = useState('paidRevenue'); // paidRevenue | grossRevenue

  const loadReports = useCallback(async () => {
    if (!supabase || !env.isConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ordersRes, itemsRes, balRes, batchRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id, status, payment_status, payment_method, grand_total, placed_at')
          .order('placed_at', { ascending: false }),
        supabase
          .from('order_items')
          .select('product_id, product_title_snapshot, quantity, line_total'),
        supabase
          .from('inventory_balances')
          .select(
            'id, quantity_on_hand, reserved_quantity, low_stock_threshold, product_variants(sku, variant_name, products(title))'
          ),
        supabase
          .from('inventory_batches')
          .select(
            'batch_number, manufacturing_date, expiry_date, quantity_on_hand, status, product_variants(sku, variant_name, products(title))'
          )
          .order('expiry_date', { ascending: true }),
      ]);
      if (ordersRes.error) throw ordersRes.error;
      if (balRes.error) throw balRes.error;

      setOrders(ordersRes.data || []);
      setOrderItems(itemsRes.error ? [] : itemsRes.data || []);
      setInventorySummary(balRes.data || []);
      setExpiryReport(batchRes.error ? [] : batchRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const activeWindow = WINDOW_OPTIONS.find((w) => w.id === windowKey) || WINDOW_OPTIONS[1];

  const totals = useMemo(() => {
    const paidOrders = orders.filter((o) => o.status !== 'cancelled' && o.payment_status === 'paid');
    const paidRev = paidOrders.reduce((s, o) => s + Number(o.grand_total || 0), 0);
    const grossNonCancelled = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((s, o) => s + Number(o.grand_total || 0), 0);
    const unitsOnHand = inventorySummary.reduce((s, b) => s + Number(b.quantity_on_hand || 0), 0);

    return {
      revenue: paidRev,
      grossRevenue: grossNonCancelled,
      orders: paidOrders.length,
      totalOrders: orders.length,
      avgOrderValue: paidOrders.length > 0 ? paidRev / paidOrders.length : 0,
      unitsOnHand,
    };
  }, [orders, inventorySummary]);

  const salesSeries = useMemo(
    () => buildDailySalesSeries(orders, { days: activeWindow.days }),
    [orders, activeWindow.days]
  );

  const orderStatusSegments = useMemo(() => buildOrderBreakdown(orders, 'status'), [orders]);
  const paymentMethodSegments = useMemo(
    () => buildOrderBreakdown(orders, 'payment_method'),
    [orders]
  );
  const batchHealthSegments = useMemo(
    () => buildBatchHealthBreakdown(expiryReport),
    [expiryReport]
  );
  const topProducts = useMemo(() => buildTopProductsSeries(orderItems, 6), [orderItems]);
  const stockLevelBars = useMemo(
    () => buildStockLevelBars(inventorySummary, 8),
    [inventorySummary]
  );

  const downloadSalesCsv = () => {
    const rows = [
      ['Date', 'Paid Orders', 'Total Non-Cancelled Orders', 'Paid Revenue (INR)', 'Gross Revenue (INR)'],
      ...salesSeries.map((d) => [
        d.date,
        d.paidOrders,
        d.totalOrders,
        d.paidRevenue.toFixed(2),
        d.grossRevenue.toFixed(2),
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `everest-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Sales, Inventory & Expiry Analytics"
        subtitle="Interactive visualizations & KPIs derived directly from verified PostgreSQL records."
        breadcrumbs={[{ label: 'Administration' }, { label: 'Analytics & Reports' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-surface1 p-0.5">
              {WINDOW_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWindowKey(w.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    windowKey === w.id
                      ? 'bg-accent text-accentText'
                      : 'text-textSecondary hover:text-textPrimary'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <Button size="sm" variant="secondary" onClick={downloadSalesCsv}>
              <span className="inline-flex items-center gap-1.5">
                <Download className="h-4 w-4" /> Export Sales CSV
              </span>
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadReports} />}
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Paid Revenue"
              value={formatINR(totals.revenue)}
              hint={`${formatINR(totals.grossRevenue)} gross incl. pending COD`}
              icon={TrendingUp}
              tone="success"
            />
            <MetricCard
              label="Paid Orders"
              value={totals.orders}
              hint={`${totals.totalOrders} total orders placed`}
              icon={BarChart3}
              tone="accent"
            />
            <MetricCard
              label="Average Order Value"
              value={formatINR(totals.avgOrderValue)}
              hint="Across paid orders"
              icon={PackageCheck}
            />
            <MetricCard
              label="Total Units in Stock"
              value={totals.unitsOnHand}
              hint={`${inventorySummary.length} tracked SKUs`}
              icon={Layers}
            />
          </div>

          {/* Primary Trend + Status / Payment Split */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Card
                title={`Sales Trend (${activeWindow.label})`}
                subtitle="Hover data points for daily revenue & order count"
                action={
                  <div className="inline-flex rounded-lg border border-border bg-surface2 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMetricMode('paidRevenue')}
                      className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                        metricMode === 'paidRevenue'
                          ? 'bg-surface1 text-textPrimary shadow-sm'
                          : 'text-textMuted hover:text-textPrimary'
                      }`}
                    >
                      Paid Revenue
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetricMode('grossRevenue')}
                      className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                        metricMode === 'grossRevenue'
                          ? 'bg-surface1 text-textPrimary shadow-sm'
                          : 'text-textMuted hover:text-textPrimary'
                      }`}
                    >
                      Gross Value
                    </button>
                  </div>
                }
              >
                <AreaLineChart
                  data={salesSeries}
                  valueKey={metricMode}
                  secondaryKey={metricMode === 'paidRevenue' ? 'paidOrders' : 'totalOrders'}
                  secondaryLabel={metricMode === 'paidRevenue' ? 'paid orders' : 'orders'}
                />
              </Card>
            </div>

            <div className="lg:col-span-5">
              <Card
                title="Order Pipeline Status"
                subtitle="Distribution across all recorded customer orders"
              >
                <DonutChart
                  segments={orderStatusSegments}
                  centerLabel="Orders"
                  emptyText="Order status breakdown will appear once orders are placed."
                />
              </Card>
            </div>
          </div>

          {/* Product Performance, Payment Method & Batch Shelf-Life Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card
              title="Top Selling Spices"
              subtitle="Ranked by order line revenue"
            >
              <HorizontalBarChart
                items={topProducts.map((p, idx) => ({
                  ...p,
                  tone: idx === 0 ? 'accent' : idx < 3 ? 'warning' : 'success',
                }))}
                valueKey="revenue"
                formatValue={(v) => formatINR(v)}
                subLabel={(it) => `${it.units} units`}
                emptyText="Top selling products appear after customer orders."
              />
            </Card>

            <Card
              title="Payment Method Mix"
              subtitle="Razorpay vs. Cash on Delivery orders"
            >
              <DonutChart
                segments={paymentMethodSegments}
                centerLabel="Payments"
                size={152}
                emptyText="Payment method split appears after orders."
              />
            </Card>

            <Card
              title="FEFO Batch Shelf-Life Health"
              subtitle="Active, ≤60d expiring, expired, and depleted batches"
            >
              <DonutChart
                segments={batchHealthSegments}
                centerLabel="Batches"
                size={152}
                emptyText="Add inventory batches to monitor shelf-life health."
              />
            </Card>
          </div>

          {/* Tightest Stock Levels + Expiry Risk List */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              title="Lowest Stock Variants"
              subtitle="Available units compared against restock thresholds"
            >
              <HorizontalBarChart
                items={stockLevelBars}
                formatValue={(v) => `${v} units`}
                subLabel={(it) => `min ${it.threshold}`}
                emptyText="Inventory stock bars appear once variants are tracked."
              />
            </Card>

            <Card title="Nearest Expiry Batches" subtitle="Upcoming FEFO dispatch priority">
              {expiryReport.length === 0 ? (
                <EmptyState
                  title="No batches recorded"
                  description="Add inventory batches to monitor shelf-life risk."
                />
              ) : (
                <ul className="divide-y divide-border text-xs">
                  {expiryReport.slice(0, 8).map((b, i) => {
                    const isExpired = String(b.expiry_date) <= new Date().toISOString().slice(0, 10);
                    return (
                      <li key={i} className="flex items-center justify-between py-2.5">
                        <div className="min-w-0 pr-3">
                          <p className="truncate font-semibold text-textPrimary">
                            {b.product_variants?.products?.title} ({b.batch_number})
                          </p>
                          <p className="text-[11px] text-textMuted">
                            Exp: {formatDate(b.expiry_date)} · Qty: {b.quantity_on_hand}
                          </p>
                        </div>
                        <Badge tone={isExpired ? 'danger' : 'success'}>
                          {isExpired ? 'Expired' : b.status}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Inventory Valuation & Stock Report">
            {inventorySummary.length === 0 ? (
              <EmptyState
                title="No inventory balances"
                description="Balances populate as variants and batches are created."
              />
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {inventorySummary.map((b, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg border border-border bg-surface2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-textPrimary">
                        {b.product_variants?.products?.title}
                      </p>
                      <p className="text-[11px] text-textMuted">
                        {b.product_variants?.variant_name} ({b.product_variants?.sku})
                      </p>
                    </div>
                    <Badge tone={b.quantity_on_hand <= b.low_stock_threshold ? 'warning' : 'success'}>
                      {b.quantity_on_hand}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
